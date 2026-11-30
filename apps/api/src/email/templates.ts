/**
 * Transactional email copy (D-033), in the user's interface language, as
 * plain text plus a simple, client-safe HTML version. The link is always on
 * its own line in the text part.
 */
export type MailLang = 'en' | 'fa';
export const mailLang = (l: string | null | undefined): MailLang => (l === 'fa' ? 'fa' : 'en');

interface Copy {
  subject: string;
  heading: string;
  intro: string;
  button: string;
  validity: string;
  footer: string;
}

const COPY: Record<'verify' | 'reset', Record<MailLang, Copy>> = {
  verify: {
    en: {
      subject: 'Confirm your email for Vocab',
      heading: 'Welcome to Vocab!',
      intro: 'Confirm your email address so you can recover your account if you ever forget your password.',
      button: 'Confirm email',
      validity: 'This link works once and expires in 24 hours.',
      footer: 'If you didn’t create a Vocab account, you can ignore this email.',
    },
    fa: {
      subject: 'تأیید ایمیل حساب Vocab',
      heading: 'به Vocab خوش آمدید!',
      intro: 'نشانی ایمیل خود را تأیید کنید تا اگر رمز عبورتان را فراموش کردید، بتوانید حسابتان را بازیابی کنید.',
      button: 'تأیید ایمیل',
      validity: 'این پیوند فقط یک بار کار می‌کند و تا ۲۴ ساعت معتبر است.',
      footer: 'اگر شما حساب Vocab نساخته‌اید، این ایمیل را نادیده بگیرید.',
    },
  },
  reset: {
    en: {
      subject: 'Reset your Vocab password',
      heading: 'Reset your password',
      intro: 'Someone asked to reset the password for your Vocab account.',
      button: 'Choose a new password',
      validity: 'This link works once and expires in 1 hour.',
      footer: 'If this wasn’t you, ignore this email. Your password stays the same.',
    },
    fa: {
      subject: 'بازنشانی رمز عبور Vocab',
      heading: 'بازنشانی رمز عبور',
      intro: 'درخواستی برای بازنشانی رمز عبور حساب Vocab شما ثبت شده است.',
      button: 'انتخاب رمز عبور تازه',
      validity: 'این پیوند فقط یک بار کار می‌کند و تا ۱ ساعت معتبر است.',
      footer: 'اگر این درخواست از طرف شما نبوده، این ایمیل را نادیده بگیرید. رمز عبورتان تغییری نمی‌کند.',
    },
  },
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function renderMail(kind: 'verify' | 'reset', lang: MailLang, link: string): { subject: string; text: string; html: string } {
  const c = COPY[kind][lang];
  const dir = lang === 'fa' ? 'rtl' : 'ltr';
  const font = lang === 'fa' ? "Tahoma, 'Segoe UI', sans-serif" : "-apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
  const text = `${c.heading}\n\n${c.intro}\n\n${c.button}:\n${link}\n\n${c.validity}\n\n${c.footer}\n`;
  const html = `<!doctype html>
<html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(c.subject)}</title></head>
<body style="margin:0;padding:24px;background:#f5f6fa;font-family:${font};color:#1c1f2a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
    <table role="presentation" width="100%" style="max-width:480px;background:#ffffff;border-radius:16px;padding:32px;" cellspacing="0" cellpadding="0">
      <tr><td dir="${dir}" style="text-align:${lang === 'fa' ? 'right' : 'left'};">
        <p style="margin:0 0 4px;font-size:14px;font-weight:600;color:#3b5bdb;">Vocab</p>
        <h1 style="margin:0 0 16px;font-size:22px;">${esc(c.heading)}</h1>
        <p style="margin:0 0 24px;font-size:15px;line-height:1.6;">${esc(c.intro)}</p>
        <p style="margin:0 0 24px;"><a href="${esc(link)}" style="display:inline-block;background:#3b5bdb;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px;">${esc(c.button)}</a></p>
        <p style="margin:0 0 8px;font-size:13px;color:#5c6170;">${esc(c.validity)}</p>
        <p style="margin:0 0 16px;font-size:13px;color:#5c6170;word-break:break-all;" dir="ltr">${esc(link)}</p>
        <p style="margin:0;font-size:12px;color:#8a8f9c;">${esc(c.footer)}</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
  return { subject: c.subject, text, html };
}

const NOTICE: Record<MailLang, { button: string; footer: string }> = {
  en: { button: 'Open Vocab', footer: 'You get this email because email notifications are on for this type. Change it any time in Settings → Notifications.' },
  fa: { button: 'باز کردن Vocab', footer: 'این ایمیل را می‌گیرید چون اعلان ایمیلی برای این نوع روشن است. هر وقت خواستید از تنظیمات ← اعلان‌ها تغییرش دهید.' },
};

/** A notification sent by email (D-043): the same title and body as in the app, plus a link and a way to turn it off. */
export function renderNotificationMail(lang: MailLang, title: string, body: string, link: string, settingsLink: string): { subject: string; text: string; html: string } {
  const c = NOTICE[lang];
  const dir = lang === 'fa' ? 'rtl' : 'ltr';
  const font = lang === 'fa' ? "Tahoma, 'Segoe UI', sans-serif" : "-apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
  const text = `${title}\n\n${body}\n\n${c.button}:\n${link}\n\n${c.footer}\n${settingsLink}\n`;
  const html = `<!doctype html>
<html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title></head>
<body style="margin:0;padding:24px;background:#f5f6fa;font-family:${font};color:#1c1f2a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
    <table role="presentation" width="100%" style="max-width:480px;background:#ffffff;border-radius:16px;padding:32px;" cellspacing="0" cellpadding="0">
      <tr><td dir="${dir}" style="text-align:${lang === 'fa' ? 'right' : 'left'};">
        <p style="margin:0 0 4px;font-size:14px;font-weight:600;color:#3b5bdb;">Vocab</p>
        <h1 style="margin:0 0 16px;font-size:22px;">${esc(title)}</h1>
        <p style="margin:0 0 24px;font-size:15px;line-height:1.6;">${esc(body)}</p>
        <p style="margin:0 0 24px;"><a href="${esc(link)}" style="display:inline-block;background:#3b5bdb;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px;">${esc(c.button)}</a></p>
        <p style="margin:0;font-size:12px;color:#8a8f9c;">${esc(c.footer)} <a href="${esc(settingsLink)}" style="color:#3b5bdb;">${esc(settingsLink)}</a></p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
  return { subject: title, text, html };
}
