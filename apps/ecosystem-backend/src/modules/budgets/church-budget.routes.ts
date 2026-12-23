import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { drawTable } from '../../lib/pdfTable';
import { boardApprovedIds } from '../board/approved';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

export const churchBudgetRoutes = Router();
churchBudgetRoutes.use(authenticate, requireRole('TREASURER', 'BOARD_MEMBER', 'CHURCH_ADMIN', 'CHURCH_CLERK'));
const CATS = ['SALARY', 'MAINTENANCE', 'UTILITIES', 'MINISTRY', 'WELFARE_SUPPORT', 'REMITTANCE', 'OTHER'];
const has = (u: any, ...r: string[]) => u.roles.some((x: any) => r.includes(x.role));
const sum = (xs: unknown[]) => xs.reduce<number>((t, x) => t + Math.round(Number(x ?? 0) * 100), 0) / 100;
const yearOf = (v: unknown) => { const y = Number(v); if (!Number.isInteger(y) || y < 2020 || y > 2100) throw new HttpError(400, 'Enter a year'); return y; };
const stored = async (year: number) => {
  const s = await prisma.setting.findUnique({ where: { key: `CHURCH_BUDGET_${year}` } });
  return s ? JSON.parse(s.value) : {};
};
const spentIn = (year: number) => prisma.expense.findMany({
  where: { status: 'APPROVED', paidOn: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } },
  select: { category: true, amount: true },
});

/** Department lines come live from their budgets. Church lines start from last year's spending. */
async function build(year: number, church: Record<string, number> = {}) {
  const [budgets, now, before] = await Promise.all([
    prisma.budget.findMany({
      where: { financialYear: { year }, id: { in: await boardApprovedIds() } },
      include: { department: true, items: { include: { requests: { include: { disbursement: true } } } } },
      orderBy: { department: { name: 'asc' } },
    }),
    spentIn(year), spentIn(year - 1),
  ]);
  const of = (xs: typeof now, c: string) => sum(xs.filter((x) => x.category === c).map((x) => x.amount));
  return [
    ...budgets.map((b) => ({
      key: b.departmentId, kind: 'department', name: b.department.name,
      amount: sum(b.items.map((i) => i.approvedAmount ?? i.requestedAmount)),
      spent: sum(b.items.flatMap((i) => i.requests.map((r) => r.disbursement?.amount))),
    })),
    ...CATS.map((c) => ({ key: c, kind: 'church', name: c.charAt(0) + c.slice(1).toLowerCase().replace(/_/g, ' '), amount: church[c] ?? of(before, c), spent: of(now, c) })),
  ];
}
async function published(year: number) {
  const s = await stored(year);
  if (!s.published) return null;
  const live = await build(year);
  return { at: s.published.at as string, rows: s.published.rows.map((r: any) => ({ ...r, spent: live.find((x) => x.key === r.key)?.spent ?? 0 })) };
}

churchBudgetRoutes.get('/:year', async (req, res) => {
  const year = yearOf(req.params.year), u = res.locals.user;
  const officer = has(u, 'TREASURER', 'CHURCH_ADMIN');
  res.json({ canEdit: has(u, 'TREASURER'), draft: officer ? await build(year, (await stored(year)).church) : null, published: await published(year) });
});

churchBudgetRoutes.post('/:year', async (req, res) => {
  const year = yearOf(req.params.year), u = res.locals.user;
  if (!has(u, 'TREASURER')) throw new HttpError(403, 'Only the Treasurer prepares the church budget');
  const church: Record<string, number> = {};
  for (const c of CATS) {
    const n = Number(req.body?.church?.[c] ?? 0);
    if (!(n >= 0 && n < 1e10)) throw new HttpError(400, 'Amounts must be zero or more');
    church[c] = Math.round(n * 100) / 100;
  }
  const data = await stored(year);
  data.church = church;
  if (req.body?.publish) data.published = { at: new Date().toISOString(), rows: (await build(year, church)).map(({ spent, ...r }) => r) };
  const key = `CHURCH_BUDGET_${year}`, value = JSON.stringify(data);
  await prisma.setting.upsert({ where: { key }, create: { key, value, updatedById: u.id }, update: { value, updatedById: u.id } });
  await audit(u.id, req.body?.publish ? 'CHURCH_BUDGET_PUBLISH' : 'CHURCH_BUDGET_SAVE', 'Setting', key, { church });
  if (req.body?.publish) {
    const board = await prisma.roleAssignment.findMany({ where: { role: 'BOARD_MEMBER', revokedAt: null }, select: { userId: true } });
    await prisma.notification.createMany({ data: [...new Set(board.map((b) => b.userId))].map((userId) => ({ userId, title: 'Church budget', body: `The ${year} church budget is ready to view.`, status: 'SENT' as const, sentAt: new Date() })) });
  }
  res.json({ ok: true });
});

churchBudgetRoutes.get('/:year/pdf', async (req, res) => {
  const year = yearOf(req.params.year), p = await published(year);
  if (!p) throw new HttpError(404, 'Not published yet');
  const kes = (n: number) => `KES ${n.toLocaleString('en-KE')}`;
  const doc = new PDFDocument({ size: 'A4', margins: { top: 40, left: 40, right: 40, bottom: 130 } });
  res.type('application/pdf').attachment(`church-budget-${year}.pdf`);
  doc.pipe(res);
  doc.fontSize(14).text(`Crater SDA Church budget ${year}`).moveDown();
  drawTable(doc, [{ title: 'Line', width: 200 }, { title: 'Budget', width: 105, align: 'right' }, { title: 'Spent', width: 105, align: 'right' }, { title: 'Balance', width: 105, align: 'right' }],
    p.rows.map((r: any) => [r.name, kes(r.amount), kes(r.spent), kes(sum([r.amount, -r.spent]))]),
    { total: ['Total', kes(sum(p.rows.map((r: any) => r.amount))), kes(sum(p.rows.map((r: any) => r.spent))), kes(sum(p.rows.map((r: any) => r.amount - r.spent)))] });
  doc.end();
});