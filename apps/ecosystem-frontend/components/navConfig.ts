export type NavItem = { href: string; label: string; icon: string; roles?: string[] };
export type NavGroup = { title: string; items: NavItem[] };

const CLERK = ['CHURCH_CLERK'];
const OFFICERS = ['CHURCH_CLERK', 'CHURCH_ADMIN'];
const CELL = ['CELL_LEADER', 'CELL_SECRETARY'];

export const NAV: NavGroup[] = [
  { title: 'Overview', items: [
    { href: '/admin', label: 'System overview', icon: 'shield', roles: ['SYSTEM_ADMIN'] },
    { href: '/church-admin', label: 'Church overview', icon: 'home', roles: ['CHURCH_ADMIN'] },
    { href: '/clerk', label: 'Clerk overview', icon: 'home', roles: CLERK },
    { href: '/treasurer/overview', label: 'Finance overview', icon: 'chart', roles: ['TREASURER'] },
    { href: '/overview', label: 'My overview', icon: 'home', roles: ['DEPARTMENT_LEADER', 'COMMITTEE_MEMBER', 'BOARD_MEMBER'] },
    { href: '/pastor', label: 'Pastor dashboard', icon: 'heart' },
    { href: '/elder', label: 'Elder dashboard', icon: 'users' },
    { href: '/leader', label: 'My cell', icon: 'cell', roles: CELL },
    { href: '/dashboard', label: 'My dashboard', icon: 'wallet', roles: ['MEMBER', ...CELL] },
  ] },
  { title: 'Church', items: [
    { href: '/clerk/members', label: 'Members', icon: 'users', roles: CLERK },
    { href: '/clerk/prayer-cells', label: 'Prayer cells', icon: 'cell', roles: CLERK },
    { href: '/clerk/import', label: 'Import register', icon: 'file', roles: CLERK },
    { href: '/clerk/governance', label: 'Governance', icon: 'scale', roles: CLERK },
    { href: '/councils', label: 'Department councils', icon: 'users' },
    { href: '/board', label: 'Church Board', icon: 'scale', roles: [...OFFICERS, 'BOARD_MEMBER'] },
    { href: '/committees', label: 'Committees', icon: 'users', roles: [...OFFICERS, 'BOARD_MEMBER', 'COMMITTEE_MEMBER', 'DEPARTMENT_LEADER'] },
    { href: '/governance', label: 'Agendas', icon: 'file', roles: ['DEPARTMENT_LEADER', 'COMMITTEE_MEMBER', 'BOARD_MEMBER'] },
    { href: '/meetings', label: 'Meetings', icon: 'calendar', roles: [...OFFICERS, 'BOARD_MEMBER', 'COMMITTEE_MEMBER'] },
    { href: '/departments', label: 'Departments', icon: 'building', roles: ['DEPARTMENT_LEADER', 'COMMITTEE_MEMBER', 'BOARD_MEMBER', 'TREASURER', ...OFFICERS] },
  ] },
  { title: 'Prayer cell', items: [
    { href: '/leader/contributions', label: 'Contributions', icon: 'wallet', roles: CELL },
    { href: '/leader/activity', label: 'Attendance', icon: 'tasks', roles: CELL },
    { href: '/leader/quick-attendance', label: 'Quick attendance', icon: 'check', roles: CELL },
    { href: '/reports', label: 'Reports', icon: 'chart', roles: ['MEMBER', ...CELL] },
    { href: '/dashboard/contributions', label: 'Give and statements', icon: 'wallet', roles: ['MEMBER', ...CELL] },
  ] },
  { title: 'Finance', items: [
    { href: '/treasurer/finance', label: 'Church books', icon: 'book', roles: ['TREASURER', 'CHURCH_ADMIN'] },
    { href: '/treasurer', label: 'Payments', icon: 'wallet', roles: ['TREASURER'] },
    { href: '/church-budget', label: 'Church budget', icon: 'book', roles: ['TREASURER', 'BOARD_MEMBER', ...OFFICERS] },
    { href: '/treasury', label: 'Budgets', icon: 'chart', roles: ['DEPARTMENT_LEADER', 'TREASURER', ...OFFICERS] },
    { href: '/treasurer/harambees', label: 'Harambee giving', icon: 'heart', roles: ['TREASURER', 'CHURCH_ADMIN'] },
  ] },
  { title: 'Workspace', items: [
    { href: '/church', label: 'Church portal', icon: 'building' },
    { href: '/records', label: 'Events and records', icon: 'book' },
    { href: '/hub', label: 'Calendar and tasks', icon: 'calendar' },
    { href: '/announcements', label: 'Announcements', icon: 'bell' },
    { href: '/notification-settings', label: 'Notification settings', icon: 'gear' },
  ] },
  { title: 'More', items: [
    { href: '/privacy-centre', label: 'Privacy centre', icon: 'shield' },
    { href: '/rosters', label: 'Duty rosters', icon: 'tasks' },
    { href: '/bookings', label: 'Venue booking', icon: 'calendar' },
    { href: '/nominations', label: 'Nominations', icon: 'users' },
    { href: '/pastoral', label: 'Pastoral care', icon: 'heart' },
    { href: '/clerk/privacy', label: 'Privacy requests', icon: 'shield', roles: OFFICERS },
    { href: '/clerk/transfers', label: 'Transfers', icon: 'users', roles: OFFICERS },
    { href: '/clerk/milestones', label: 'Milestones', icon: 'book', roles: OFFICERS },
    { href: '/clerk/dedications', label: 'Child dedications', icon: 'heart', roles: CLERK },
    { href: '/clerk/broadcast', label: 'Broadcast SMS', icon: 'mail', roles: CLERK },
    { href: '/clerk/bulk-import', label: 'Bulk import', icon: 'file', roles: CLERK },
  ] },
  { title: 'Administration', items: [
    { href: '/admin/admins', label: 'Offices and admins', icon: 'key', roles: ['SYSTEM_ADMIN', ...OFFICERS] },
    { href: '/admin/system', label: 'System and audit', icon: 'gear', roles: ['SYSTEM_ADMIN'] },
    { href: '/admin/audit-logs', label: 'Audit logs', icon: 'file', roles: ['SYSTEM_ADMIN'] },
  ] },
];