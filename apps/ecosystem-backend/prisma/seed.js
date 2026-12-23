// Safe to run more than once. Run from apps/ecosystem-backend: node prisma/seed.js
require('dotenv').config();
const bcrypt = require('bcrypt');
const { PrismaClient } = require('../src/generated/prisma');
const prisma = new PrismaClient();

// Starting data only. The Church Clerk manages cells from the dashboard afterwards.
const CELLS = [
  ['Church Area', 'CHURCHAREA'],
  ['Shabaab Kenlands and Beyond', 'SHABAAB'],
  ['Baraka Ngata and Beyond', 'BARAKA'],
  ['Section 58 and Beyond', 'SECTION58'],
  ['Milimani', 'MILIMANI'],
  ['Kiamunyi', 'KIAMUNYI'],
];

async function main() {
  const { ECO_PRIMARY_ADMIN_EMAIL: email, ECO_PRIMARY_ADMIN_PHONE: phone, ECO_PRIMARY_ADMIN_PASSWORD: password } = process.env;
  if (!email || !phone || !password || password.length < 12) {
    throw new Error('Set ECO_PRIMARY_ADMIN_EMAIL, _PHONE and _PASSWORD (12+ characters) in .env');
  }
  if (!/^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(email.trim().toLowerCase())) {
    throw new Error('ECO_PRIMARY_ADMIN_EMAIL is not a valid email address');
  }
  if (!/^[A-Za-z0-9!@#$%^&*_\-+=.?]{12,64}$/.test(password)) {
    throw new Error('ECO_PRIMARY_ADMIN_PASSWORD must be 12 to 64 characters: letters, numbers and ! @ # $ % ^ & * _ - + = . ? only');
  }

  if (!(await prisma.user.findFirst({ where: { isPrimary: true } }))) {
    await prisma.user.create({
      data: {
        fullName: 'Doane BrightPath Digital',
        email: email.toLowerCase(),
        phone,
        passwordHash: await bcrypt.hash(password, 12),
        status: 'ACTIVE',
        isPrimary: true,
        mustChangePassword: true,
        roles: { create: { role: 'SYSTEM_ADMIN' } },
      },
    });
  }

  // Cells are seeded only into an empty table, so renamed or revoked cells never come back.
  if ((await prisma.prayerCell.count()) === 0) {
    for (const [name, alias] of CELLS) {
      await prisma.prayerCell.create({ data: { name, aliases: { create: { alias, isPrimary: true } } } });
    }
  }
  console.log('Seed complete');
}

main()
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
