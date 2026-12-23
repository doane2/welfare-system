import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { prisma } from '../../lib/prisma';
import { readToken } from '../../lib/verify';

export const publicVerifyRoutes = Router();
publicVerifyRoutes.use(rateLimit({ windowMs: 60_000, limit: 40, message: { error: 'Too many checks. Try again in a minute.' } }));
const first = (n?: string | null) => { const p = String(n ?? '').trim().split(/\s+/).filter(Boolean); return p.length ? `${p[0]}${p.length > 1 ? ` ${p[p.length - 1][0]}.` : ''}` : 'Not stated'; };
const when = (d?: Date | null) => (d ? d.toLocaleDateString('en-GB', { timeZone: d.getUTCHours() === 0 ? 'UTC' : 'Africa/Nairobi', day: 'numeric', month: 'long', year: 'numeric' }) : '-');
const kes = (n: unknown) => `KES ${Number(n).toLocaleString()}`;
const no = { valid: false };
const nice = (s: string) => s.toLowerCase().replace(/_/g, ' ');

publicVerifyRoutes.get('/verify/:token', async (req, res) => {
  const token = String(req.params.token);
  if (/^[0-9a-f]{24}$/.test(token)) {
    const r = await prisma.cellReport.findUnique({ where: { verifyCode: token } });
    if (!r) return void res.json(no);
    const s: any = r.snapshot;
    return void res.json({
      valid: true, kind: 'Prayer cell report', number: r.reportNo, current: r.status === 'PUBLISHED', status: r.status,
      details: [['Prayer cell', s.cell], ['Period', `${s.from} to ${s.to}`], ['Total received', kes(s.total)], ['Version', String(r.version)], ['Published', when(r.publishedAt)]],
      note: r.status === 'WITHDRAWN' ? 'This report was withdrawn and replaced by a newer version.' : undefined,
    });
  }
  const t = readToken(token);
  if (!t) return void res.json(no);
  if (t.kind === 'R' && t.ref.startsWith('CSDA-CH-')) {
    const g = await prisma.churchGift.findUnique({ where: { receiptNo: t.ref } });
    if (!g) return void res.json(no);
    return void res.json({
      valid: true, kind: 'Church giving receipt', number: g.receiptNo, current: g.status === 'POSTED', status: g.status,
      details: [['Amount', kes(g.amount)], ['Date', when(g.paidAt)], ['For', nice(g.fund)], ['Received from', first(g.contributorName)]],
    });
  }
  if (t.kind === 'R') {
    const c = await prisma.cellContribution.findUnique({ where: { receiptNo: t.ref }, include: { cell: true, harambee: true } });
    if (!c) return void res.json(no);
    return void res.json({
      valid: true, kind: 'Receipt', number: c.receiptNo, current: c.status === 'POSTED', status: c.status,
      details: [['Prayer cell', c.cell.name], ['Amount', kes(c.amount)], ['Date', when(c.paidAt)], ['For', c.harambee?.title ?? 'General'], ['Received from', first(c.contributorName)]],
      note: c.status === 'VOIDED' ? 'This receipt was voided and is no longer valid.' : undefined,
    });
  }
  if (t.kind === 'L') {
    const l = await prisma.membershipTransfer.findUnique({ where: { letterNo: t.ref } });
    if (!l) return void res.json(no);
    return void res.json({
      valid: true, kind: 'Transfer letter', number: l.letterNo, current: l.status === 'COMPLETED', status: l.status,
      details: [['Member', first(l.personName)], ['Direction', l.direction === 'OUT' ? 'Transfer out' : 'Transfer in'], ['Other church', l.otherChurch], ['Issued', when(l.letterIssuedAt)]],
    });
  }
  if (t.kind === 'C') {
    const m = await prisma.memberMilestone.findUnique({ where: { certificateNo: t.ref } });
    if (!m) return void res.json(no);
    const who = await prisma.member.findUnique({ where: { id: m.memberId }, select: { fullName: true } });
    return void res.json({
      valid: true, kind: 'Certificate', number: m.certificateNo, current: !m.voidedAt, status: m.voidedAt ? 'VOIDED' : 'ISSUED',
      details: [['Member', first(who?.fullName)], ['Record', nice(m.type)], ['Date', when(m.occurredOn)]],
      note: m.voidedAt ? 'This certificate was voided.' : undefined,
    });
  }
  res.json(no);
});
