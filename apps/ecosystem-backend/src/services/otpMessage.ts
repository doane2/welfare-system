const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export function otpMessage(name: string, code: string, purpose: 'login' | 'reset') {
  const what = purpose === 'login' ? 'sign-in' : 'password reset';
  const subject = `Your Crater SDA ${what} code: ${code}`;
  const text = `Crater SDA Church: your ${what} code is ${code}. It expires in 10 minutes. Never share it.`;
  const html = `
  <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:28px">
    <div style="background:#0b1b2b;border-radius:14px;padding:26px;text-align:center;margin-bottom:22px">
      <div style="font-family:Georgia,serif;font-size:22px;color:#19c3d9;font-weight:700">Crater SDA Church</div>
      <div style="font-size:12px;color:rgba(255,255,255,.55);margin-top:4px;letter-spacing:.1em;text-transform:uppercase">${esc(what)} code</div>
    </div>
    <p style="font-size:15px;color:#374151">Hello <strong>${esc(name || 'there')}</strong>,</p>
    <div style="background:#f8fafc;border:2px solid #123a5a;border-radius:12px;padding:24px;text-align:center;margin:16px 0">
      <div style="font-size:40px;font-weight:700;letter-spacing:12px;color:#0b1b2b;font-family:monospace">${esc(code)}</div>
    </div>
    <p style="font-size:13px;color:#64748b">Valid for <strong>10 minutes</strong>. Never share this code. If you did not try to sign in, tell the church administrator.</p>
    <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0 10px"/>
    <p style="font-size:12px;color:#94a3b8;text-align:center;margin:0">Powered and Maintained by Doane BrightPath Digital</p>
  </div>`;
  return { subject, text, html };
}