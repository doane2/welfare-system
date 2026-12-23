// Usage: npx tsx scripts/daraja.ts register
//        npx tsx scripts/daraja.ts simulate SHABAAB     (sandbox only)
import { callbackUrl, config, daraja } from '../src/modules/mpesa/mpesa.service';

async function main() {
  const [command, ref] = process.argv.slice(2);
  if (command === 'register') {
    console.log(await daraja('/mpesa/c2b/v2/registerurl', {
      ShortCode: config.shortcode, ResponseType: 'Completed',
      ConfirmationURL: callbackUrl('confirmation'), ValidationURL: callbackUrl('validation'),
    }));
  } else if (command === 'simulate' && ref && !config.live) {
    console.log(await daraja('/mpesa/c2b/v2/simulate', {
      ShortCode: config.shortcode, CommandID: 'CustomerPayBillOnline',
      Amount: 1, Msisdn: '254708374149', BillRefNumber: ref,
    }));
  } else {
    throw new Error('Use: register, or simulate ACCOUNT (sandbox only)');
  }
}
main().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
