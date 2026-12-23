// Posts fake confirmations to a running API. Rows cannot be deleted: use a TEST database only.
// Usage: npx tsx scripts/test-receiver.ts [welfareMemberNumber]
import { prisma } from '../src/lib/prisma';
import { config, eatStamp } from '../src/modules/mpesa/mpesa.service';

const api = process.env.ECO_TEST_API ?? 'http://localhost:4100';
let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; };

async function send(TransID: string, BillRefNumber: string, secret = config.callbackSecret) {
  const res = await fetch(`${api}/api/pay/callback/${encodeURIComponent(secret)}/confirmation`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      TransID, BillRefNumber, TransAmount: '1.00', TransTime: eatStamp(),
      BusinessShortCode: config.shortcode, MSISDN: '254700000000', FirstName: 'TEST',
    }),
  });
  return res.status;
}
const find = (code: string) =>
  prisma.mpesaTransaction.findUnique({ where: { transactionCode: code }, include: { contribution: true } });

async function main() {
  if (process.env.ECO_ALLOW_TEST_PAYMENTS !== 'yes' || config.live)
    throw new Error('Set ECO_ALLOW_TEST_PAYMENTS=yes on a sandbox setup with a test database');
  const alias = await prisma.cellAccountAlias.findFirstOrThrow({ where: { cell: { status: 'ACTIVE' } } });
  const id = `TEST${Date.now()}`;

  check('cell payment accepted', await send(`${id}A`, alias.alias.toLowerCase()) === 200);
  check('posted to the cell with a receipt', !!(await find(`${id}A`))?.contribution);
  check('repeat accepted', await send(`${id}A`, alias.alias) === 200);
  check('repeat not counted twice', await prisma.mpesaTransaction.count({ where: { transactionCode: `${id}A` } }) === 1);
  await send(`${id}B`, 'NOSUCHACCOUNT');
  check('unknown account is unmatched', (await find(`${id}B`))?.route === 'UNMATCHED');
  await send(`${id}C`, 'Panel-26');
  check('tally reference is not posted to a cell', (await find(`${id}C`))?.route === 'TALLY');
  check('wrong secret refused', await send(`${id}D`, alias.alias, 'x'.repeat(32)) === 404);

  const welfareRef = process.argv[2];
  if (welfareRef) {
    await send(`${id}W`, welfareRef);
    await new Promise((r) => setTimeout(r, 8000));
    const tx = await find(`${id}W`);
    check(`welfare payment forwarded ${tx?.forwardError ?? ''}`, tx?.route === 'WELFARE' && !!tx.forwardedAt);
  }
}
main().then(() => process.exit(failed ? 1 : 0)).catch((e) => { console.error(e.message); process.exit(1); });
