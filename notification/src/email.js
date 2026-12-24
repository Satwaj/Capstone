import nodemailer from "nodemailer";

const { EMAIL_USER, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env;

export const emailConfigured = () =>
  Boolean(EMAIL_USER && GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && GOOGLE_REFRESH_TOKEN);

const transporter = emailConfigured()
  ? nodemailer.createTransport({
      service: "gmail",
      auth: {
        type: "OAuth2",
        user: EMAIL_USER,
        clientId: GOOGLE_CLIENT_ID,
        clientSecret: GOOGLE_CLIENT_SECRET,
        refreshToken: GOOGLE_REFRESH_TOKEN,
      },
    })
  : null;

export function sendLoginAlert({ email, timestamp }) {
  const when = new Date(timestamp).toUTCString();
  const text = `We noticed a new sign-in to your Capstone account on ${when}. If this was you, there is nothing to do. If not, secure your Google account straight away.`;
  return transporter.sendMail({
    from: `"Capstone" <${EMAIL_USER}>`,
    to: email,
    subject: "New sign-in to your account",
    text,
    html: `<p>${text}</p>`,
  });
}
