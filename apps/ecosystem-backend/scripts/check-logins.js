// Read-only. Lists accounts whose email would be rejected at sign-in under the strict email rule.
// Run from apps/ecosystem-backend:  node scripts/check-logins.js
require('dotenv').config();
const { PrismaClient } = require('../src/generated/prisma');
const prisma = new PrismaClient();
const RE = /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

(async () => {
  const users = await prisma.user.findMany({ select: { fullName: true, email: true, status: true } });
  const bad = users.filter((u) => {
    const e = u.email || '';
    return e !== e.trim().toLowerCase() || e.includes('..') || e.length > 254 || !RE.test(e);
  });
  console.log(`${users.length} accounts checked; ${bad.length} would not be able to sign in.`);
  bad.forEach((u) => console.log(' -', u.fullName, '|', u.email, '|', u.status));
})()
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
