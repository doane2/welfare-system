import { HttpError } from '../../middleware/errorHandler';

export const DEPT_ROLES = ['LEADER', 'ASSISTANT_LEADER', 'SECRETARY', 'TREASURER', 'COMMITTEE_MEMBER', 'MEMBER'] as const;
export const WORK_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'DONE', 'BLOCKED', 'CANCELLED'] as const;

const bad = (m: string): never => { throw new HttpError(400, m); };
export const text = (v: unknown, label: string, max = 200): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return bad(`${label} is required`);
  return s.length > max ? bad(`${label} is too long`) : s;
};
export const optText = (v: unknown, label: string, max = 2000): string | null => {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string') return bad(`${label} is invalid`);
  const s = v.trim();
  return s.length > max ? bad(`${label} is too long`) : s || null;
};
export const whole = (v: unknown, label: string, min: number, max: number): number => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : bad(`${label} must be between ${min} and ${max}`);
};
export const day = (v: unknown, label: string): Date => {
  const s = String(v ?? '');
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00.000Z`) : null;
  return d && !Number.isNaN(d.getTime()) ? d : bad(`${label} must be a date (YYYY-MM-DD)`);
};
export const optDay = (v: unknown, label: string) => (v === undefined || v === null || v === '' ? null : day(v, label));
export const pick = <T extends string>(v: unknown, list: readonly T[], label: string): T =>
  list.includes(v as T) ? (v as T) : bad(`${label} is invalid`);
const colour = (v: unknown): string | null => {
  if (v === undefined || v === null || v === '') return null;
  return /^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v) : bad('Colour must look like #1d5f8a');
};
export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const deptBody = (b: any) => ({
  name: text(b?.name, 'Name', 80),
  description: optText(b?.description, 'Description', 500),
  mission: optText(b?.mission, 'Mission', 500),
  color: colour(b?.color),
  icon: optText(b?.icon, 'Icon', 8),
});
export const deptPatch = (b: any) => {
  const o = b ?? {}, p: any = {};
  if ('name' in o) p.name = text(o.name, 'Name', 80);
  if ('description' in o) p.description = optText(o.description, 'Description', 500);
  if ('mission' in o) p.mission = optText(o.mission, 'Mission', 500);
  if ('color' in o) p.color = colour(o.color);
  if ('icon' in o) p.icon = optText(o.icon, 'Icon', 8);
  return p;
};
export const memberBody = (b: any) => ({ memberId: text(b?.memberId, 'Member', 60), role: pick(b?.role ?? 'MEMBER', DEPT_ROLES, 'Role') });
export const objectiveBody = (b: any) => ({
  year: whole(b?.year, 'Year', 2000, 2100), title: text(b?.title, 'Objective', 160), description: optText(b?.description, 'Description', 800),
});
export const objectivePatch = (b: any) => {
  const o = b ?? {}, p: any = {};
  if ('title' in o) p.title = text(o.title, 'Objective', 160);
  if ('description' in o) p.description = optText(o.description, 'Description', 800);
  if ('status' in o) p.status = pick(o.status, WORK_STATUSES, 'Status');
  return p;
};
export const milestoneBody = (b: any) => ({ title: text(b?.title, 'Milestone', 160), dueOn: day(b?.dueOn, 'Due date') });
export const milestonePatch = (b: any) => {
  const o = b ?? {}, p: any = {};
  if ('title' in o) p.title = text(o.title, 'Milestone', 160);
  if ('dueOn' in o) p.dueOn = day(o.dueOn, 'Due date');
  if ('status' in o) p.status = pick(o.status, WORK_STATUSES, 'Status');
  return p;
};
export const activityBody = (b: any) => ({
  title: text(b?.title, 'Activity', 160), description: optText(b?.description, 'Description', 800), venue: optText(b?.venue, 'Venue', 120),
  startsOn: day(b?.startsOn, 'Start date'), endsOn: optDay(b?.endsOn, 'End date'),
});
export const activityPatch = (b: any) => {
  const o = b ?? {}, p: any = {};
  if ('title' in o) p.title = text(o.title, 'Activity', 160);
  if ('description' in o) p.description = optText(o.description, 'Description', 800);
  if ('venue' in o) p.venue = optText(o.venue, 'Venue', 120);
  if ('startsOn' in o) p.startsOn = day(o.startsOn, 'Start date');
  if ('endsOn' in o) p.endsOn = optDay(o.endsOn, 'End date');
  if ('status' in o) p.status = pick(o.status, WORK_STATUSES, 'Status');
  if ('progress' in o) p.progress = whole(o.progress, 'Progress', 0, 100);
  return p;
};