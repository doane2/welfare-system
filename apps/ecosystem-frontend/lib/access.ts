const SYS = 'SYSTEM_ADMIN', ADMIN = 'CHURCH_ADMIN', CLERK = 'CHURCH_CLERK', TREAS = 'TREASURER';
const DEPT = 'DEPARTMENT_LEADER', COMM = 'COMMITTEE_MEMBER', BOARD = 'BOARD_MEMBER';
const CELL = ['CELL_LEADER', 'CELL_SECRETARY'];
const PEOPLE = ['PASTOR', 'ELDER', ADMIN, CLERK, TREAS, DEPT, COMM, BOARD, ...CELL, 'MEMBER'];
const ANY = [SYS, ...PEOPLE];

// The longest matching path wins, so /clerk/transfers overrides /clerk.
const RULES: Record<string, string[]> = {
  '/admin': [SYS], '/admin/admins': [SYS, ADMIN, CLERK],
  '/church-admin': [ADMIN], '/pastor': ['PASTOR'], '/elder': ['ELDER'],
  '/clerk': [CLERK], '/clerk/privacy': [CLERK, ADMIN], '/clerk/transfers': [CLERK, ADMIN, 'PASTOR'], '/clerk/milestones': [CLERK, ADMIN, 'PASTOR'],
  '/treasurer': [TREAS], '/treasurer/harambees': [TREAS, ADMIN], '/treasurer/finance': [TREAS, ADMIN], '/treasury': [DEPT, TREAS, ADMIN, CLERK],
  '/leader': CELL, '/dashboard': ['MEMBER', ...CELL], '/reports': ['MEMBER', ...CELL],
  '/overview': [DEPT, COMM, BOARD],
  '/church-budget': [TREAS, ADMIN, CLERK, BOARD],
  '/departments': [CLERK, BOARD, DEPT],
  '/board': [CLERK, BOARD], '/committees': [CLERK, BOARD],
  '/councils': PEOPLE,
  '/governance': [DEPT, BOARD], '/meetings': [CLERK, BOARD],
  '/check-in': PEOPLE, '/church': PEOPLE, '/records': PEOPLE, '/rosters': PEOPLE, '/bookings': PEOPLE, '/nominations': PEOPLE, '/pastoral': PEOPLE,
  '/hub': ANY, '/announcements': ANY, '/notification-settings': ANY, '/privacy-centre': ANY,
};
const PUBLIC = ['/login', '/verify', '/activate-account', '/privacy', '/join'];
const under = (path: string, base: string) => path === base || path.startsWith(base + '/');

export const isPublic = (path: string) => path === '/' || PUBLIC.some((p) => under(path, p));

export function canOpen(path: string, roles: string[]) {
  if (isPublic(path)) return true;
  const rule = Object.keys(RULES).filter((r) => under(path, r)).sort((a, b) => b.length - a.length)[0];
  return !!rule && RULES[rule].some((r) => roles.includes(r));
}