import { prisma } from './prisma';

export const NOTICE_VERSION = '2026-12';
export const PURPOSES = ['RECORDS', 'NOTICES', 'FOLLOW_UP'] as const;

export async function consentState(memberId: string) {
  const rows = await prisma.consentRecord.findMany({ where: { memberId }, orderBy: { createdAt: 'desc' } });
  const out: Record<string, boolean | null> = {};
  for (const p of PURPOSES) out[p] = rows.find((r) => r.purpose === p)?.granted ?? null;
  return out;
}
/** No record means the member registered under the general notice, so messages are allowed until they opt out. */
export async function canMessage(memberId: string) {
  const last = await prisma.consentRecord.findFirst({ where: { memberId, purpose: 'NOTICES' }, orderBy: { createdAt: 'desc' } });
  return last ? last.granted : true;
}
