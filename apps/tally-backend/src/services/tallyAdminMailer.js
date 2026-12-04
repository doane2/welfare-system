const { Resend } = require("resend")

let client = null
const getClient = () => {
  if (!process.env.RESEND_API_KEY) return null
  if (!client) client = new Resend(process.env.RESEND_API_KEY)
  return client
}
const FROM = () => process.env.TALLY_FROM_EMAIL || "Crater LED Display Mission <support@sdacrater.org>"
const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))

async function send({ to, subject, text, html }) {
  const c = getClient()
  if (!c) throw new Error("Email not configured (RESEND_API_KEY missing)")
  const { error } = await c.emails.send({ from: FROM(), to, subject, text, html })
  if (error) throw new Error(error.message)
}

const wrap = (heading, inner) => `
  <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px">
    <div style="background:#f5f6f8;border-top:4px solid #d9a441;border-radius:12px;padding:24px;text-align:center;margin-bottom:24px">
      <div style="font-family:Georgia,serif;font-size:20px;color:#247a58;font-weight:700">Crater LED Display Mission</div>
      <div style="font-size:12px;color:#6b7280;margin-top:4px;letter-spacing:.1em;text-transform:uppercase">${esc(heading)}</div>
    </div>
    ${inner}
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 12px"/>
    <p style="font-size:12px;color:#9ca3af;text-align:center;margin:0">SDA Church Crater &middot; Nakuru, Kenya</p>
  </div>`

exports.sendOtpEmail = ({ email, fullName, otp, expiryMins }) =>
  send({
    to: email,
    subject: `Your login code: ${otp}`,
    text: `Hello ${fullName},\n\nYour Crater LED Display Mission verification code is ${otp}.\nIt is valid for ${expiryMins} minutes. Never share it with anyone.\n\nIf you did not try to log in, tell the primary administrator immediately.`,
    html: wrap("Verification code", `
      <p style="font-size:15px;color:#374151">Hello <strong>${esc(fullName)}</strong>,</p>
      <div style="background:#fff;border:2px solid #247a58;border-radius:12px;padding:24px;text-align:center;margin:16px 0">
        <div style="font-size:40px;font-weight:700;letter-spacing:12px;color:#247a58;font-family:monospace">${esc(otp)}</div>
      </div>
      <p style="font-size:13px;color:#6b7280">Valid for <strong>${expiryMins} minutes</strong>. Never share this code.</p>`),
  })

exports.sendAdminInviteEmail = ({ email, fullName, roleLabel, inviteLink, tempPassword, expiryHours }) =>
  send({
    to: email,
    subject: "Your Crater LED Display Mission admin account",
    text: `Hello ${fullName},\n\nYou have been added as ${roleLabel}.\n\nTemporary password: ${tempPassword}\n\nOpen this link, enter the temporary password and choose your own password:\n${inviteLink}\n\nThe link expires in ${expiryHours} hours. Sign-in also needs a one-time code sent to your email. Never share your password or codes.`,
    html: wrap("Administrator invitation", `
      <p style="font-size:15px;color:#374151">Hello <strong>${esc(fullName)}</strong>, you have been added as <strong>${esc(roleLabel)}</strong>.</p>
      <div style="background:#fff;border:2px solid #d9a441;border-radius:12px;padding:20px;text-align:center;margin:16px 0">
        <div style="font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:.1em">Temporary password</div>
        <div style="font-size:24px;font-weight:700;color:#1f2937;font-family:monospace;margin-top:6px">${esc(tempPassword)}</div>
      </div>
      <div style="text-align:center;margin:20px 0">
        <a href="${esc(inviteLink)}" style="display:inline-block;background:#247a58;color:#fff;text-decoration:none;padding:13px 30px;border-radius:8px;font-weight:600">Set up my account</a>
      </div>
      <p style="font-size:13px;color:#6b7280">This link expires in <strong>${expiryHours} hours</strong>.</p>`),
  })

// Phase 7: notify the church fundraising inbox about a new contact-form message.
// TALLY_CONTACT_INBOX can hold one address or several separated by commas.
exports.sendInquiryNotification = async ({ fullName, email, phone, subject, message }) => {
  const inbox = process.env.TALLY_CONTACT_INBOX
  if (!inbox) return
  const c = getClient()
  if (!c) throw new Error("Email not configured (RESEND_API_KEY missing)")
  const payload = {
    from: FROM(),
    to: inbox.split(",").map((s) => s.trim()).filter(Boolean),
    subject: `New message: ${subject}`,
    text: `From: ${fullName}\nEmail: ${email || "-"}\nPhone: ${phone || "-"}\n\n${message}`,
    html: wrap("New contact message", `
      <p style="font-size:14px;color:#374151"><strong>${esc(fullName)}</strong><br/>${esc(email || "")} ${esc(phone || "")}</p>
      <p style="font-size:14px;color:#111827"><strong>${esc(subject)}</strong></p>
      <div style="background:#f5f6f8;border-radius:12px;padding:16px;font-size:14px;color:#374151;white-space:pre-line">${esc(message)}</div>`),
  }
  if (email) payload.replyTo = email
  const { error } = await c.emails.send(payload)
  if (error) throw new Error(error.message)
}