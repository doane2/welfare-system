import { prisma } from '../src/lib/prisma';
import { sign } from '../src/middleware/auth';

const API = process.env.CHECK_API ?? 'http://localhost:4100/api';
const CELL = ['CELL_LEADER', 'CELL_SECRETARY'];
const OFF = ['CHURCH_CLERK', 'CHURCH_ADMIN'];
const PEOPLE = [...OFF, 'TREASURER', 'DEPARTMENT_LEADER', 'COMMITTEE_MEMBER', 'BOARD_MEMBER', 'PASTOR', 'ELDER', ...CELL, 'MEMBER'];
const CASES: [string, string[]][] = [
  ['/members', ['CHURCH_CLERK']], ['/prayer-cells', ['CHURCH_CLERK']], ['/users', ['SYSTEM_ADMIN', ...OFF]],
  ['/reconcile/history', ['TREASURER']], ['/harambees/overview', ['TREASURER', 'CHURCH_ADMIN']],
  ['/my-cells', CELL], ['/dashboard', ['MEMBER', ...CELL]],
  ['/departments', [...OFF, 'BOARD_MEMBER', 'TREASURER', 'DEPARTMENT_LEADER', 'COMMITTEE_MEMBER', 'PASTOR', 'ELDER']],
  ['/meetings', [...OFF, 'BOARD_MEMBER', 'COMMITTEE_MEMBER']],
  ['/treasury', [...OFF, 'TREASURER', 'DEPARTMENT_LEADER']],
  ['/church', PEOPLE], ['/records', PEOPLE], ['/ministry/pastor', ['PASTOR']], ['/ministry/elder', ['ELDER']], ['/transfers', [...OFF, 'BOARD_MEMBER', 'PASTOR']], ['/milestones', [...OFF, 'PASTOR']],
];

async function main() {
  const users = await prisma.user.findMany({ where: { status: 'ACTIVE', mustChangePassword: false }, include: { roles: { where: { revokedAt: null } } } });
  const cells = await prisma.prayerCell.findMany({ select: { id: true } });
  const offices = await prisma.churchOffice.findMany({ where: { revokedAt: null } });
  let failed = 0;
  for (const role of ['SYSTEM_ADMIN', ...PEOPLE]) {
    const u = users.find((x) => x.roles.some((r) => r.role === role) || offices.some((o) => o.office === role && o.memberId === x.memberId));
    if (!u) { console.log(`SKIP ${role}: no active account`); continue; }
    const get = (path: string) => fetch(API + path, { headers: { Authorization: `Bearer ${sign(u.id, u.tokenVersion)}`, 'X-Requested-With': 'crater' } });
    const held: string[] = (await (await get('/auth/me')).json()).roles;
    const report = (ok: boolean, path: string, status: number) => { if (!ok) { failed++; console.log(`FAIL ${role} ${path} -> ${status}`); } };
    for (const [path, allowed] of CASES) {
      const { status } = await get(path);
      const may = allowed.some((r) => held.includes(r));
      report(may ? status < 400 : status === 403, path, status);
    }
    // Scope: a cell officer must not open another cell.
    const other = cells.find((c) => !u.roles.some((r) => r.cellId === c.id));
    if (CELL.includes(role) && other) for (const path of [`/finance/${other.id}`, `/cell-activity/${other.id}`]) {
      const { status } = await get(path);
      report(status === 403 || status === 404, path, status);
    }
    // Scope: leaders and elders see their own departments only.
    if ((role === 'DEPARTMENT_LEADER' || role === 'ELDER') && !held.some((r) => [...OFF, 'TREASURER', 'PASTOR'].includes(r))) {
      const seen: string[] = (await (await get('/departments')).json()).items.map((i: { id: string }) => i.id);
      const own = new Set<string>(u.roles.flatMap((r) => (r.departmentId ? [r.departmentId] : [])));
      if (u.memberId) {
        for (const c of await prisma.elderCharge.findMany({ where: { elderMemberId: u.memberId, revokedAt: null } })) own.add(c.departmentId);
        for (const m of await prisma.departmentMember.findMany({ where: { memberId: u.memberId, role: 'SECRETARY', leftAt: null } })) own.add(m.departmentId);
      }
      if (!held.includes('COMMITTEE_MEMBER') && seen.some((id) => !own.has(id))) { failed++; console.log(`FAIL ${role} sees a department that is not theirs`); }
      const other = await prisma.department.findFirst({ where: { id: { notIn: seen } } });
      if (other) { const { status } = await get(`/departments/${other.id}`); report(status === 403, `/departments/${other.id}`, status); }
    }
    console.log(`done ${role}`);
  }
  console.log(failed ? `${failed} check(s) failed` : 'All checks passed');
  process.exitCode = failed ? 1 : 0;
}
main().finally(() => prisma.$disconnect());