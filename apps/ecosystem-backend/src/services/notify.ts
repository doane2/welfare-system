import 'dotenv/config';
import { prisma } from '../lib/prisma';

async function track(phone: string, subject: string, job: Promise<void>) {
  let ok = false;
  try { await job; ok = true; } finally {
    const user = await prisma.user.findFirst({ where: { phone: { endsWith: phone.replace(/\D/g, '').slice(-9) } } }).catch(() => null);
    if (user) await prisma.notification.create({ data: { userId: user.id, channel: 'SMS', title: subject, body: subject, status: ok ? 'SENT' : 'FAILED', attempts: 1, sentAt: ok ? new Date() : null } }).catch(() => {});
  }
}

// Placeholder values such as "your_sender_id" count as not set.
const pick = (...names: string[]) => names.map((n) => process.env[n]?.trim()).find((v) => v && !/^your[_-]/i.test(v));
const isProd = process.env.NODE_ENV === 'production';

const resendKey = pick('RESEND_API_KEY');
// The sdacrater.org sender is already verified in Resend (Welfare and Tally use it), so it is the safe default.
const emailFrom = pick('ECO_EMAIL_FROM', 'RESEND_FROM_EMAIL', 'RESEND_FROM', 'EMAIL_FROM', 'MAIL_FROM', 'FROM_EMAIL')
  ?? (resendKey ? 'Crater SDA Church <support@sdacrater.org>' : undefined);

const atKey = pick('AT_API_KEY', 'AFRICASTALKING_API_KEY', 'AFRICAS_TALKING_API_KEY', 'AT_KEY');
const atUserRaw = pick('AT_USERNAME', 'AFRICASTALKING_USERNAME', 'AFRICAS_TALKING_USERNAME');
const sender = pick('AT_SENDER_ID', 'AFRICASTALKING_SENDER_ID', 'SMS_SENDER_ID');
const atEnv = (process.env.AT_ENVIRONMENT ?? '').trim().toLowerCase() || (atUserRaw === 'sandbox' ? 'sandbox' : 'live');

/** Africa's Talking sandbox accepts messages but never delivers them to real phones. */
export const smsSandbox = atEnv === 'sandbox';
const atUser = smsSandbox ? 'sandbox' : atUserRaw;

export const channels = { email: !!(resendKey && emailFrom), sms: !!(atKey && atUser) };

async function post(url: string, headers: Record<string, string>, body: string) {
  const res = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(15_000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}: ${text}`);
  return text;
}

const toE164 = (phone: string) => {
  const d = phone.replace(/\D/g, '');
  if (d.startsWith('254')) return `+${d}`;
  if (d.startsWith('0')) return `+254${d.slice(1)}`;
  if (d.length === 9) return `+254${d}`;
  return `+${d}`;
};

export type Delivery = { email: boolean; sms: boolean; smsSandbox: boolean; reached: boolean; skipped?: boolean };

/** respectPrefs: apply the person's notification settings. Only callers that opt in are filtered, so sign-in codes and invitations are never held back. */
export type NotifyOpts = { respectPrefs?: boolean; reminder?: boolean; userId?: string; memberId?: string };
type Target = { email?: string | null; phone?: string | null };

async function applyPrefs(to: Target, opts: NotifyOpts): Promise<Target> {
  try {
    let userId = opts.userId;
    if (!userId && opts.memberId) userId = (await prisma.user.findUnique({ where: { memberId: opts.memberId }, select: { id: true } }))?.id;
    if (!userId) {
      const or: any[] = [];
      if (to.email) or.push({ email: to.email.toLowerCase() });
      const tail = (to.phone ?? '').replace(/\D/g, '').slice(-9);
      if (tail.length === 9) or.push({ phone: { endsWith: tail } });
      if (or.length) userId = (await prisma.user.findFirst({ where: { OR: or }, select: { id: true } }))?.id;
    }
    if (!userId) return to;
    const p = await prisma.notificationPreference.findUnique({ where: { userId } });
    if (!p) return to;
    if (opts.reminder && p.reminders === false) return { email: null, phone: null };
    return { email: p.email === false ? null : to.email, phone: p.sms === false ? null : to.phone };
  } catch (e) {
    console.error('[notify prefs]', (e as Error).message);
    return to;
  }
}

/** Sends to every configured channel (email and SMS together when both are set up). */
export async function notify(target: Target, subject: string, text: string, html?: string, opts: NotifyOpts = {}): Promise<Delivery> {
  let to: Target = target;
  if (opts.respectPrefs) {
    to = await applyPrefs(target, opts);
    if ((target.email || target.phone) && !to.email && !to.phone) return { email: false, sms: false, smsSandbox, reached: false, skipped: true };
  }
  const jobs: { kind: 'email' | 'sms'; run: Promise<void> }[] = [];

  if (channels.email && to.email) {
    jobs.push({
      kind: 'email',
      run: post('https://api.resend.com/emails',
        { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        JSON.stringify({ from: emailFrom, to: [to.email], subject, text, ...(html ? { html } : {}) })).then(() => undefined),
    });
  }
  if (channels.sms && to.phone) {
    const host = smsSandbox ? 'api.sandbox.africastalking.com' : 'api.africastalking.com';
    const form = new URLSearchParams({ username: atUser!, to: toE164(to.phone), message: text });
    if (sender) form.set('from', sender);
    jobs.push({
      kind: 'sms',
      run: track(to.phone, subject, post(`https://${host}/version1/messaging`,
        { apiKey: atKey!, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, form.toString())
        .then((body) => {
          let recipients: { status?: string }[] | undefined;
          try { recipients = JSON.parse(body)?.SMSMessageData?.Recipients; } catch { /* not JSON */ }
          if (Array.isArray(recipients) && recipients.length && !recipients.some((r) => r.status === 'Success'))
            throw new Error(`Africa's Talking refused the message: ${recipients[0]?.status}`);
        })),
    });
  }

  const out: Delivery = { email: false, sms: false, smsSandbox, reached: false };
  if (!jobs.length) {
    if (isProd) throw new Error('No email or SMS channel is configured');
    console.log(`[no channel configured] ${subject}: ${text}`);
    return out;
  }

  const results = await Promise.allSettled(jobs.map((j) => j.run));
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') out[jobs[i].kind] = true;
    else console.error(`[${jobs[i].kind}] ${r.reason?.message ?? r.reason}`);
  });
  out.reached = out.email || (out.sms && !smsSandbox);
  if (smsSandbox && out.sms) console.warn('[sms] Africa\'s Talking is in SANDBOX mode: nothing reaches real phones. Set AT_ENVIRONMENT=production with the live username and key.');
  if (!out.reached && !isProd) console.log(`[development: not delivered to a real inbox or phone] ${subject}: ${text}`);
  if (results.every((r) => r.status === 'rejected')) throw new Error('The message could not be sent');
  return out;
}