import { prisma } from './prisma';

export async function tell(userIds: string[], title: string, body: string) {
  await prisma.notification.createMany({ data: [...new Set(userIds)].map((userId) => ({ userId, title, body, status: 'SENT' as const, sentAt: new Date() })) });
}
export async function tellClerks(title: string, body: string) {
  const rows = await prisma.roleAssignment.findMany({ where: { role: 'CHURCH_CLERK', revokedAt: null }, select: { userId: true } });
  await tell(rows.map((r) => r.userId), title, body);
}
export async function tellMember(memberId: string, title: string, body: string) {
  const u = await prisma.user.findUnique({ where: { memberId }, select: { id: true } });
  if (u) await tell([u.id], title, body);
}