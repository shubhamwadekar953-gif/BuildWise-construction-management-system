import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../config/logger';

const transport = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : null;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Sends in the background: a mail outage must never fail a business operation. */
export function sendMail(to: string, subject: string, body: string, link?: { url: string; label: string }): void {
  if (!transport) {
    logger.info({ subject }, 'SMTP is not configured, e-mail skipped');
    return;
  }
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1b2733">
    <h2 style="font-size:18px">${esc(subject)}</h2><p style="line-height:1.5">${esc(body)}</p>
    ${link ? `<p><a href="${esc(link.url)}" style="background:#1b5a96;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">${esc(link.label)}</a></p>` : ''}
    <p style="font-size:12px;color:#667">Sent by BuildWise</p></div>`;
  transport.sendMail({ from: env.MAIL_FROM, to, subject, text: `${body}${link ? `\n\n${link.url}` : ''}`, html }).catch((err) => logger.error({ err, subject }, 'e-mail delivery failed'));
}
