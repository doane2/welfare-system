import 'dotenv/config';

const pick = (...names: string[]) => names.map((n) => process.env[n]?.trim()).find(Boolean);
const resendKey = pick('RESEND_API_KEY');
const emailFrom = pick('ECO_EMAIL_FROM', 'RESEND_FROM_EMAIL', 'RESEND_FROM', 'EMAIL_FROM', 'MAIL_FROM', 'FROM_EMAIL');
const atKey = pick('AT_API_KEY', 'AFRICASTALKING_API_KEY', 'AFRICAS_TALKING_API_KEY', 'AT_KEY');
const atUser = pick('AT_USERNAME', 'AFRICASTALKING_USERNAME', 'AFRICAS_TALKING_USERNAME');
const sender = pick('AT_SENDER_ID', 'AFRICASTALKING_SENDER_ID', 'SMS_SENDER_ID');

export const channels = { email: !!(resendKey && emailFrom), sms: !!(atKey && atUser) };

async function post(url: string, headers: Record<string, string>, body: string) {
  const res = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}: ${await res.text()}`);
}

export async function notify(to: { email?: string | null; phone?: string | null }, subject: string, text: string) {
  const jobs: Promise<void>[] = [];
  if (channels.email && to.email) {
    jobs.push(post('https://api.resend.com/emails',
      { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      JSON.stringify({ from: emailFrom, to: [to.email], subject, text })));
  }
  if (channels.sms && to.phone) {
    const host = atUser === 'sandbox' ? 'api.sandbox.africastalking.com' : 'api.africastalking.com';
    const form = new URLSearchParams({ username: atUser!, to: '+' + to.phone.replace(/\D/g, '').replace(/^0/, '254'), message: text });
    if (sender) form.set('from', sender);
    jobs.push(post(`https://${host}/version1/messaging`,
      { apiKey: atKey!, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, form.toString()));
  }
  if (!jobs.length) {
    if (process.env.NODE_ENV === 'production') throw new Error('No email or SMS channel is configured');
    console.log(`[no channel configured] ${text}`);
    return;
  }
  const results = await Promise.allSettled(jobs);
  results.forEach((r) => { if (r.status === 'rejected') console.error(r.reason.message); });
  if (results.every((r) => r.status === 'rejected')) throw new Error('The message could not be sent');
}