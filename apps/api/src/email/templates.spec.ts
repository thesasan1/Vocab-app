import { mailLang, renderMail } from './templates';

describe('email templates', () => {
  const link = 'https://vocab.example.com/verify-email?token=abc"<x>';

  it('renders English and Persian, with the link on its own line and escaped in HTML', () => {
    const en = renderMail('verify', 'en', link);
    expect(en.subject).toBe('Confirm your email for Vocab');
    expect(en.text.split('\n')).toContain(link);
    expect(en.html).toContain('dir="ltr"');
    expect(en.html).not.toContain('<x>');
    expect(en.html).toContain('&lt;x&gt;');

    const fa = renderMail('reset', 'fa', link);
    expect(fa.subject).toBe('بازنشانی رمز عبور Vocab');
    expect(fa.html).toContain('lang="fa" dir="rtl"');
    expect(fa.text).toContain('۱ ساعت');
  });

  it('falls back to English for unknown languages', () => {
    expect(mailLang('fa')).toBe('fa');
    expect(mailLang('de')).toBe('en');
    expect(mailLang(null)).toBe('en');
  });
});
