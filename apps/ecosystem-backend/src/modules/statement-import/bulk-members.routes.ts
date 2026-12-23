import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { readTable } from '../../services/tables';
import { NOTICE_VERSION } from '../../lib/consent';
import { nameKey } from '../../lib/unique';
import { nextSeq, pad } from '../../lib/guards';

export const bulkMemberRoutes = Router();
bulkMemberRoutes.use(authenticate, requireRole('CHURCH_CLERK'));
const key = (s: string) => s.replace(/\s+/g, '').toUpperCase();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseDate(s: string): Date | null | 'bad' {
  const t = s.trim();
  if (!t) return null;
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/), loc = t.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
  const parts = iso ? [iso[1], iso[2], iso[3]] : loc ? [loc[3], loc[2].padStart(2, '0'), loc[1].padStart(2, '0')] : null;
  if (!parts) return 'bad';
  const d = new Date(`${parts.join('-')}T00:00:00.000Z`);
  return Number.isNaN(+d) || !d.toISOString().startsWith(parts.join('-')) || d > new Date() ? 'bad' : d;
}

bulkMemberRoutes.get('/template', (_req, res) => {
  res.type('text/csv').attachment('members-template.csv').send(
    'Name,Phone,Prayer Cell,Gender,Date of Birth,Joined On,Baptism Date,Email,Next of Kin,Next of Kin Phone\r\n' +
    'Jane Wanjiru,0712345678,Milimani,Female,1990-05-14,2015-03-01,2014-12-20,jane@example.com,John Wanjiru,0722000111\r\n');
});

bulkMemberRoutes.post('/', async (req, res) => {
  const { name, data, commit, consent } = req.body ?? {};
  if (commit && !consent) throw new HttpError(400, 'Confirm that the church holds these members’ consent');
  const table = await readTable(String(name), Buffer.from(String(data), 'base64'), {
    fullName: ['fullname', 'name', 'names', 'membername'],
    phone: ['phone', 'phonenumber', 'phoneno', 'mobile', 'mobilenumber', 'telephone', 'contact'],
    cell: ['prayercell', 'cell', 'cellname'], gender: ['gender', 'sex'],
    dob: ['dateofbirth', 'dob', 'birthdate'], joined: ['joinedon', 'joined', 'datejoined', 'membershipdate'],
    baptism: ['baptismdate', 'baptised', 'baptized', 'datebaptised'], email: ['email', 'emailaddress'],
    nok: ['nextofkin', 'nextofkinname', 'nok'], nokPhone: ['nextofkinphone', 'nokphone', 'nextofkincontact'],
  }, ['fullName', 'phone']);
  if (table.length > 1500) throw new HttpError(400, 'Import up to 1,500 rows at a time');
  const cells = await prisma.prayerCell.findMany({ where: { status: 'ACTIVE' }, include: { aliases: true } });
  const members = await prisma.member.findMany({ select: { membershipNo: true, fullName: true, phone: true, email: true } });

  // Phone, email and full name may each appear once across ALL members and across this file.
  const phones = new Map<string, string>(), emails = new Map<string, string>(), names = new Map<string, string>();
  for (const m of members) {
    if (m.phone) phones.set(m.phone, m.membershipNo);
    if (m.email) emails.set(m.email.toLowerCase(), m.membershipNo);
    names.set(nameKey(m.fullName), m.membershipNo);
  }
  const seenP = new Map<string, number>(), seenE = new Map<string, number>(), seenN = new Map<string, number>();

  const by = res.locals.user.id;
  const rows: any[] = [];
  let n = 0;
  for (const r of table) {
    if (!r.fullName.trim()) continue;
    const row = ++n, fullName = r.fullName.trim().replace(/\s+/g, ' ');
    const dob = parseDate(r.dob), joined = parseDate(r.joined), baptism = parseDate(r.baptism);
    const minor = dob instanceof Date && Date.now() - +dob < 18 * 365.25 * 864e5;
    const phone = r.phone.replace(/\D/g, '').replace(/^0/, '254').replace(/^(?=[17]\d{8}$)/, '254');
    const email = r.email.trim().toLowerCase();
    const nk = nameKey(fullName);
    const cell = r.cell ? cells.find((c) => key(c.name) === key(r.cell) || c.aliases.some((a) => a.alias === key(r.cell))) : undefined;
    const nokPhone = r.nokPhone ? r.nokPhone.replace(/\D/g, '').replace(/^0/, '254') : '';
    const gender = /^m/i.test(r.gender) ? 'Male' : /^f/i.test(r.gender) ? 'Female' : null;
    const base = { row, name: fullName, phone: r.phone, cell: r.cell };
    let status = 'new', note = '';
    if (dob === 'bad' || joined === 'bad' || baptism === 'bad') { status = 'invalid'; note = 'A date is not valid or is in the future (use YYYY-MM-DD)'; }
    else if (!phone && !minor) { status = 'invalid'; note = 'Phone is required for adults'; }
    else if (phone && !/^254[17]\d{8}$/.test(phone)) { status = 'invalid'; note = 'Phone number is not a valid Kenyan number'; }
    else if (email && !EMAIL.test(email)) { status = 'invalid'; note = 'Email is not valid'; }
    else if (r.cell && !cell) { status = 'invalid'; note = 'Unknown prayer cell'; }
    else if (nokPhone && !/^254[17]\d{8}$/.test(nokPhone)) { status = 'invalid'; note = 'Next of kin phone is not valid'; }
    else {
      const why =
        (phone && phones.has(phone) && `Phone already used by ${phones.get(phone)}`) ||
        (email && emails.has(email) && `Email already used by ${emails.get(email)}`) ||
        (names.has(nk) && `Name already registered as ${names.get(nk)}`) ||
        (phone && seenP.has(phone) && `Phone repeated at row ${seenP.get(phone)}`) ||
        (email && seenE.has(email) && `Email repeated at row ${seenE.get(email)}`) ||
        (seenN.has(nk) && `Name repeated at row ${seenN.get(nk)}`) || '';
      if (why) { status = 'duplicate'; note = why; }
      else { if (phone) seenP.set(phone, row); if (email) seenE.set(email, row); seenN.set(nk, row); }
    }
    if (commit && status === 'new') {
      try {
        await prisma.$transaction(async (db) => {
          const no = await nextSeq(db, 'MEMBER');
          const created = await db.member.create({
            data: {
              membershipNo: `CSDA-${pad(no)}`, fullName, phone: phone || null, email: email || null, gender,
              dateOfBirth: dob instanceof Date ? dob : null, joinedOn: joined instanceof Date ? joined : null, baptismDate: baptism instanceof Date ? baptism : null,
              nextOfKinName: r.nok.trim() || null, nextOfKinPhone: nokPhone || null, status: 'ACTIVE', consentAt: new Date(), verifiedById: by, verifiedAt: new Date(),
              cells: cell ? { create: { cellId: cell.id } } : undefined, history: { create: { toStatus: 'ACTIVE', reason: 'Bulk import', changedById: by } },
            },
          });
          await db.consentRecord.create({ data: { memberId: created.id, purpose: 'RECORDS', granted: true, noticeVersion: NOTICE_VERSION, source: 'BULK_IMPORT', recordedById: by } });
        });
        status = 'imported';
      } catch { status = 'invalid'; note = 'Could not import this row'; }
    }
    rows.push({ ...base, status, note, matches: [] });
  }
  const count = (s: string) => rows.filter((x) => x.status === s).length;
  const summary = { total: rows.length, new: count('new'), duplicate: count('duplicate'), review: 0, invalid: count('invalid'), imported: count('imported') };
  if (commit) await audit(by, 'MEMBER_IMPORT_V2', 'Member', undefined, { file: String(name), ...summary });
  res.json({ summary, rows });
});