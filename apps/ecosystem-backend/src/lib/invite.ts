import { createHash, randomBytes } from 'crypto';
import { env } from '../config/env';
import { prisma } from './prisma';
import { audit } from './audit';
import { notify } from '../services/notify';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
export const sha = (t: string) => createHash('sha256').update(t).digest('hex');

export type InviteResult = { state: 'sent' | 'failed' | 'already' | 'skipped'; reason?: string; via?: string[]; link?: string };

export const inviteState = (u?: { status: string; inviteExpiry: Date | null } | null) =>
  !u ? 'NONE'
    : u.status === 'ACTIVE' ? 'ACTIVATED'
    : u.status === 'INVITED' ? (u.inviteExpiry && u.inviteExpiry < new Date() ? 'EXPIRED' : 'INVITED')
    : 'BLOCKED';

export function inviteMessage(name: string, link: string, appointment?: string) {
  const subject = appointment ? 'Your Crater SDA appointment and portal account' : 'Activate your Crater SDA Church portal account';
  const text = `Crater SDA Church: Hello ${name}, ${appointment ? `${appointment} ` : ''}your portal account is ready. Set your password within 7 days: ${link}`;
  const html = `
  <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:28px">
    <div style="background:#0b1b2b;border-radius:14px;padding:26px;text-align:center;margin-bottom:22px">
      <div style="font-family:Georgia,serif;font-size:22px;color:#19c3d9;font-weight:700">Crater SDA Church</div>
      <div style="font-size:12px;color:rgba(255,255,255,.55);margin-top:4px;letter-spacing:.1em;text-transform:uppercase">Church portal</div>
    </div>
    <p style="font-size:15px;color:#374151">Hello <strong>${esc(name)}</strong>,</p>
    ${appointment ? `<p style="font-size:15px;color:#374151">${esc(appointment)}</p>` : ''}
    <p style="font-size:15px;color:#374151">Your Crater SDA Church portal account is ready. Choose a password to activate it and sign in with this email address.</p>
    <p style="text-align:center;margin:26px 0"><a href="${esc(link)}" style="background:#123a5a;color:#fff;text-decoration:none;padding:13px 26px;border-radius:10px;font-weight:700;display:inline-block">Activate my account</a></p>
    <p style="font-size:13px;color:#64748b">The link works for <strong>7 days</strong> and only once. If the button does not work, copy this address into your browser:<br/><span style="word-break:break-all">${esc(link)}</span></p>
    <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0 10px"/>
    <p style="font-size:12px;color:#94a3b8;text-align:center;margin:0">Powered and Maintained by Doane BrightPath Digital</p>
  </div>`;
  return { subject, text, html };
}

/** Creates (or refreshes) a member's portal account and sends the activation link. Never throws for expected problems. */
export async function issueInvite(memberId: string, by: string, opts: { appointment?: string } = {}): Promise<InviteResult> {
  const m = await prisma.member.findUnique({ where: { id: memberId } });
  if (!m) return { state: 'skipped', reason: 'Member not found' };
  if (m.status !== 'ACTIVE') return { state: 'skipped', reason: 'Only active members can be invited' };
  if (!m.email) return { state: 'skipped', reason: 'Add an email address first. Members sign in with their email' };
  if (!m.phone) return { state: 'skipped', reason: 'Add a phone number first. It is needed for the portal account' };

  let user = await prisma.user.findUnique({ where: { memberId } });
  if (user && user.status === 'ACTIVE' && user.passwordHash) return { state: 'already' };
  if (user && !['INVITED', 'ACTIVE'].includes(user.status)) return { state: 'skipped', reason: `The portal account is ${user.status.toLowerCase()}` };
  if (!user) {
    const clash = await prisma.user.findFirst({ where: { OR: [{ email: m.email }, { phone: m.phone }] } });
    if (clash) return { state: 'skipped', reason: 'This email or phone already belongs to another portal account' };
  }

  const token = randomBytes(32).toString('base64url');
  const inviteTokenHash = sha(token);
  const inviteExpiry = new Date(Date.now() + 7 * 86_400_000);
  try {
    user = user
      ? await prisma.user.update({ where: { id: user.id }, data: { fullName: m.fullName, email: m.email, phone: m.phone, status: 'INVITED', inviteTokenHash, inviteExpiry } })
      : await prisma.user.create({
          data: {
            fullName: m.fullName, email: m.email, phone: m.phone, memberId: m.id, status: 'INVITED', mustChangePassword: false,
            inviteTokenHash, inviteExpiry, roles: { create: { role: 'MEMBER', assignedById: by } },
          },
        });
  } catch {
    return { state: 'skipped', reason: 'Could not create the account. The email or phone is already in use' };
  }

  const link = `${env.origin}/activate-account?token=${token}`;
  const msg = inviteMessage(m.fullName.split(' ')[0], link, opts.appointment);
  let delivery: Awaited<ReturnType<typeof notify>> | null = null;
  try { delivery = await notify({ email: m.email, phone: m.phone }, msg.subject, msg.text, msg.html); }
  catch (e) { console.error('Invite delivery failed:', (e as Error).message); }
  await audit(by, 'MEMBER_INVITE', 'Member', m.id, { delivered: !!delivery?.reached });
  if (delivery?.reached) {
    const via: string[] = [];
    if (delivery.email) via.push('email');
    if (delivery.sms && !delivery.smsSandbox) via.push('SMS');
    return { state: 'sent', via };
  }
  // Nothing reached the member (no channel configured, or delivery failed): hand the link to the clerk to share.
  return { state: 'failed', reason: 'The message could not be delivered', link };
}