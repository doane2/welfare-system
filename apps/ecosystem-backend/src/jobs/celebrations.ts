import { prisma } from '../lib/prisma';
import { todayNairobi } from '../lib/guards';
import { messageMember } from '../services/messenger';

// The Sequence table records what was already sent, so restarts and retries never send a greeting twice.
const first = async (key: string) => (await prisma.sequence.createMany({ data: [{ key, value: 1 }], skipDuplicates: true })).count === 1;

const KINDS = [
  { field: 'dateOfBirth', kind: 'birthday', subject: 'Happy birthday from Crater SDA Church' },
  { field: 'baptismDate', kind: 'baptism_anniv', subject: 'Your baptism anniversary' },
  { field: 'joinedOn', kind: 'membership_anniv', subject: 'Your membership anniversary' },
] as const;

/** From 07:00 Nairobi time, sends each active member their birthday, baptism or membership greeting by email and SMS. */
export async function sendCelebrations() {
  const hour = Number(new Date().toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', hour12: false }));
  if (hour < 7) return 0;
  const [y, m, d] = todayNairobi().split('-').map(Number);
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const hit = (dt: Date) => {
    const mm = dt.getUTCMonth() + 1, dd = dt.getUTCDate();
    return (mm === m && dd === d) || (!leap && m === 2 && d === 28 && mm === 2 && dd === 29);
  };
  const members = await prisma.member.findMany({
    where: { status: 'ACTIVE', OR: [{ dateOfBirth: { not: null } }, { baptismDate: { not: null } }, { joinedOn: { not: null } }] },
    select: { id: true, fullName: true, dateOfBirth: true, baptismDate: true, joinedOn: true },
  });
  let sent = 0;
  for (const mb of members) {
    for (const k of KINDS) {
      const dt = mb[k.field];
      if (!dt || !hit(dt)) continue;
      const years = y - dt.getUTCFullYear();
      if (years < 1) continue;
      if (!(await first(`CEL-${k.kind}-${mb.id}-${y}`))) continue;
      await messageMember(mb.id, k.kind, {
        name: mb.fullName.split(' ')[0], years, unit: years === 1 ? 'year' : 'years', unitSw: years === 1 ? 'mwaka' : 'miaka',
      }, { subject: k.subject, related: ['Celebration', `${mb.id}:${k.kind}:${y}`] });
      sent++;
    }
  }
  return sent;
}

export function startCelebrations() {
  if (process.env.ECO_JOBS === 'off' || process.env.ECO_CELEBRATIONS === 'off') return;
  const run = () => sendCelebrations()
    .then((n) => { if (n) console.log(`Celebrations: ${n} greeting(s) sent`); })
    .catch((e) => console.error('Celebrations failed:', (e as Error).message));
  setTimeout(run, 90_000).unref();
  setInterval(run, 60 * 60_000).unref();
}

if (process.env.NODE_ENV !== 'test') startCelebrations();