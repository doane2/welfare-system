import { prisma } from './prisma';
import { churchFunds } from './giving';

const key = (s: string) => s.replace(/[^a-z0-9]/gi, '').toUpperCase();
export type Match = { fund: string } | { cellId: string; harambeeId: string | null } | null;

/** MILIMANI, MILIMANI CAMP, OFFERING, CHURCH BUDGET... Anything unclear returns null or the general cell account. */
export async function matchAccount(account: string): Promise<Match> {
  const ref = key(account ?? '');
  if (!ref) return null;
  const fund = (await churchFunds()).find((f) => key(f.account) === ref || key(f.label) === ref);
  if (fund) return { fund: fund.account };
  const cells = await prisma.prayerCell.findMany({
    where: { status: 'ACTIVE' },
    include: { aliases: true, harambees: { where: { status: 'OPEN' }, select: { id: true, title: true } } },
  });
  const names = cells
    .flatMap((c) => [c.name, ...c.aliases.map((a) => a.alias)].map((n) => ({ c, n: key(n) })))
    .filter((x) => x.n && ref.startsWith(x.n))
    .sort((a, b) => b.n.length - a.n.length);
  const best = names[0];
  if (!best) return null;
  const rest = ref.slice(best.n.length);
  const open = best.c.harambees;
  if (!rest) return { cellId: best.c.id, harambeeId: open.length === 1 ? open[0].id : null };
  const hits = rest.length >= 4 ? open.filter((h) => key(h.title).includes(rest)) : [];
  return hits.length === 1 ? { cellId: best.c.id, harambeeId: hits[0].id } : null;
}