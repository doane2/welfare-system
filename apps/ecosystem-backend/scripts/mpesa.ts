// npx tsx scripts/mpesa.ts check | register --yes | simulate [ACCOUNT]
import { callbackUrl, config, daraja, stkReady } from '../src/modules/mpesa/mpesa.service';

async function main() {
  const [command, arg] = process.argv.slice(2);
  if (command === 'check') {
    for (const k of ['ENV', 'CONSUMER_KEY', 'CONSUMER_SECRET', 'SHORTCODE', 'PASSKEY', 'CALLBACK_BASE_URL', 'CALLBACK_SECRET'])
      console.log(`ECO_MPESA_${k}: ${process.env[`ECO_MPESA_${k}`] ? 'set' : 'MISSING'}`);
    console.log(`Mode: ${config.live ? 'LIVE' : 'sandbox'}. STK ready: ${stkReady()}`);
  } else if (command === 'register' && arg === '--yes') {
    console.log(await daraja('/mpesa/c2b/v2/registerurl', {
      ShortCode: config.shortcode, ResponseType: 'Completed',
      ConfirmationURL: callbackUrl('confirmation'), ValidationURL: callbackUrl('validation'),
    }));
  } else if (command === 'simulate') {
    if (config.live) throw new Error('Simulation is blocked in live mode');
    const url = `http://localhost:${process.env.ECO_PORT ?? 4100}/api/pay/callback/${encodeURIComponent(config.callbackSecret)}/confirmation`;
    const body = JSON.stringify({ TransID: `SIM${Date.now()}`, TransAmount: '10', BusinessShortCode: config.shortcode, BillRefNumber: arg ?? 'MILIMANI', FirstName: 'Test' });
    for (const attempt of ['first', 'repeat']) {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      console.log(attempt, res.status, await res.text());
    }
  } else console.log('Use: check | register --yes | simulate [ACCOUNT]');
}
main().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });