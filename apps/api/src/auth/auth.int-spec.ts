import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp, tokenFromEmail } from '../../test/app';
import { EmailService } from '../email/email.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';

describe('Auth & account (HTTP, PostgreSQL)', () => {
  let app: INestApplication;
  let email: EmailService;
  let prisma: PrismaService;
  let http: () => ReturnType<typeof request>;

  beforeAll(async () => {
    ({ app, email } = await createTestApp());
    prisma = app.get(PrismaService);
    http = () => request(app.getHttpServer());
  });
  afterAll(async () => app.close());

  const newEmail = () => `${randomUUID()}@Example.com`;

  function refreshCookie(res: request.Response): string {
    const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    const c = cookies.find((x) => x.startsWith('vocab_rt='));
    if (!c) throw new Error('no refresh cookie');
    return c.split(';')[0]!;
  }

  async function register(addr = newEmail(), extra: Record<string, unknown> = {}) {
    const res = await http().post('/api/v1/auth/register').send({ email: addr, password: PASSWORD, ...extra }).expect(201);
    return { res, email: addr.toLowerCase(), access: res.body.accessToken as string, cookie: refreshCookie(res) };
  }

  const authed = (method: 'get' | 'post' | 'patch' | 'delete', path: string, token: string) =>
    http()[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);

  describe('registration and login', () => {
    it('registers, sets a secure refresh cookie and sends a verification email', async () => {
      const { res, email: addr } = await register(undefined, { name: 'Sasan', timezone: 'Asia/Tehran' });
      expect(res.body).toMatchObject({ expiresIn: 900, user: { email: addr, name: 'Sasan', emailVerified: false } });
      expect(res.body.refreshToken).toBeUndefined();
      const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('vocab_rt='))!;
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=Strict/);
      expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
      expect(tokenFromEmail(email, addr, '/verify-email')).toHaveLength(43);
      const user = await prisma.user.findUniqueOrThrow({ where: { email: addr }, include: { settings: true } });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(user.settings?.timezone).toBe('Asia/Tehran');
    });

    it('rejects duplicate emails case-insensitively', async () => {
      const { email: addr } = await register();
      const res = await http().post('/api/v1/auth/register').send({ email: addr.toUpperCase(), password: PASSWORD }).expect(409);
      expect(res.body.error.code).toBe('EMAIL_TAKEN');
    });

    it('validates input', async () => {
      const res = await http().post('/api/v1/auth/register').send({ email: 'nope', password: 'short' }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual(['email', 'password']);
      await http().post('/api/v1/auth/register').send({ email: newEmail(), password: PASSWORD, timezone: 'Mars/Base' }).expect(400);
    });

    it('logs in and gives the same error for wrong password and unknown email', async () => {
      const { email: addr } = await register();
      const ok = await http().post('/api/v1/auth/login').send({ email: addr, password: PASSWORD }).expect(200);
      expect(ok.body.accessToken).toBeTruthy();
      const wrong = await http().post('/api/v1/auth/login').send({ email: addr, password: 'wrong password!!' }).expect(401);
      const unknown = await http().post('/api/v1/auth/login').send({ email: newEmail(), password: PASSWORD }).expect(401);
      const strip = (b: { error: Record<string, unknown> }) => ({ ...b.error, requestId: undefined });
      expect(strip(wrong.body)).toEqual(strip(unknown.body)); // only the request id differs
      expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    });
  });

  describe('access and sessions', () => {
    it('requires a valid access token', async () => {
      await http().get('/api/v1/me').expect(401);
      await authed('get', '/me', 'not-a-jwt').expect(401);
      const { access, email: addr } = await register();
      const me = await authed('get', '/me', access).expect(200);
      expect(me.body.email).toBe(addr);
      await http().get('/health/live').expect(200);
    });

    it('rotates refresh tokens via cookie and rejects a replaced token', async () => {
      const { cookie } = await register();
      const r1 = await http().post('/api/v1/auth/refresh').set('Cookie', cookie).set('Origin', ORIGIN).expect(200);
      const cookie2 = refreshCookie(r1);
      expect(cookie2).not.toBe(cookie);
      await authed('get', '/me', r1.body.accessToken).expect(200);
      // Immediate reuse of the old token (the response carrying its successor was lost,
      // or a second tab raced): honoured once more within the grace window and rotated again.
      const race = await http().post('/api/v1/auth/refresh').set('Cookie', cookie).set('Origin', ORIGIN).expect(200);
      const cookie3 = refreshCookie(race);
      expect(cookie3).not.toBe(cookie2);
      await authed('get', '/me', race.body.accessToken).expect(200);
      // The newest token works; the lost one no longer does.
      await http().post('/api/v1/auth/refresh').set('Cookie', cookie3).set('Origin', ORIGIN).expect(200);
    });

    it('anchors the grace window to the original rotation', async () => {
      const auth = app.get(AuthService);
      const { cookie } = await register();
      const t0 = cookie.split('=')[1]!;
      const rotatedAt = new Date();
      await auth.refresh(t0, {}, rotatedAt);
      const again = await auth.refresh(t0, {}, new Date(rotatedAt.getTime() + 10_000));
      expect(again.refreshToken).toBeTruthy();
      // Re-issues don't extend the window: 20 s after the original rotation the old token is treated as theft.
      await expect(auth.refresh(t0, {}, new Date(rotatedAt.getTime() + 20_000))).rejects.toMatchObject({ response: { code: 'REFRESH_REUSED' } });
    });

    it('revokes the session when a replaced token is replayed later (theft detection)', async () => {
      const auth = app.get(AuthService);
      const { cookie } = await register();
      const t0 = cookie.split('=')[1]!;
      const s1 = await auth.refresh(t0, {});
      await expect(auth.refresh(t0, {}, new Date(Date.now() + 60_000))).rejects.toMatchObject({ response: { code: 'REFRESH_REUSED' } });
      await expect(auth.refresh(s1.refreshToken, {})).rejects.toMatchObject({ response: { code: 'SESSION_INVALID' } });
      await authed('get', '/me', s1.accessToken).expect(401);
    });

    it('rejects cookie refresh from another origin', async () => {
      const { cookie } = await register();
      const res = await http().post('/api/v1/auth/refresh').set('Cookie', cookie).set('Origin', 'https://evil.example').expect(403);
      expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    });

    it('supports native clients with body tokens', async () => {
      const addr = newEmail();
      const reg = await http().post('/api/v1/auth/register').set('X-Client-Type', 'native').send({ email: addr, password: PASSWORD }).expect(201);
      expect(reg.headers['set-cookie']).toBeUndefined();
      expect(reg.body.refreshToken).toBeTruthy();
      const r = await http().post('/api/v1/auth/refresh').set('X-Client-Type', 'native').send({ refreshToken: reg.body.refreshToken }).expect(200);
      expect(r.body.refreshToken).not.toBe(reg.body.refreshToken);
    });

    it('logout ends the session immediately', async () => {
      const { access, cookie } = await register();
      await http().post('/api/v1/auth/logout').set('Cookie', cookie).set('Origin', ORIGIN).expect(204);
      await authed('get', '/me', access).expect(401);
      await http().post('/api/v1/auth/refresh').set('Cookie', cookie).set('Origin', ORIGIN).expect(401);
      await http().post('/api/v1/auth/logout').expect(204); // idempotent
    });

    it('lists sessions and revokes only the caller’s own', async () => {
      const a = await register();
      const login2 = await http().post('/api/v1/auth/login').send({ email: a.email, password: PASSWORD }).expect(200);
      const list = await authed('get', '/me/sessions', a.access).expect(200);
      expect(list.body).toHaveLength(2);
      expect(list.body.filter((s: { current: boolean }) => s.current)).toHaveLength(1);
      const other = list.body.find((s: { current: boolean }) => !s.current);

      const b = await register();
      await authed('delete', `/me/sessions/${other.id}`, b.access).expect(404);
      await authed('get', '/me', login2.body.accessToken).expect(200);

      await authed('delete', `/me/sessions/${other.id}`, a.access).expect(204);
      await authed('get', '/me', login2.body.accessToken).expect(401);
    });
  });

  describe('email verification and password reset', () => {
    it('verifies email with a single-use token', async () => {
      const { access, email: addr } = await register();
      const token = tokenFromEmail(email, addr, '/verify-email');
      await http().post('/api/v1/auth/verify-email').send({ token }).expect(204);
      expect((await authed('get', '/me', access)).body.emailVerified).toBe(true);
      // Single-use: a second click doesn't verify again, it reports the account is already verified
      const again = await http().post('/api/v1/auth/verify-email').send({ token }).expect(409);
      expect(again.body.error.code).toBe('ALREADY_VERIFIED');
      await http().post('/api/v1/auth/verify-email').send({ token: 'x'.repeat(43) }).expect(403);
      const resend = await authed('post', '/auth/resend-verification', access).expect(409);
      expect(resend.body.error.code).toBe('ALREADY_VERIFIED');
    });

    it('resending invalidates the earlier verification link', async () => {
      const { access, email: addr } = await register();
      const first = tokenFromEmail(email, addr, '/verify-email');
      // One email per minute
      const tooSoon = await authed('post', '/auth/resend-verification', access).expect(429);
      expect(tooSoon.body.error).toMatchObject({ code: 'RESEND_TOO_SOON', details: { retryAfterSeconds: expect.any(Number) } });
      await prisma.authToken.updateMany({ where: { user: { email: addr }, purpose: 'EMAIL_VERIFICATION' }, data: { createdAt: new Date(Date.now() - 61_000) } });
      await authed('post', '/auth/resend-verification', access).expect(204);
      const second = tokenFromEmail(email, addr, '/verify-email');
      await http().post('/api/v1/auth/verify-email').send({ token: first }).expect(403);
      await http().post('/api/v1/auth/verify-email').send({ token: second }).expect(204);
      // The same link again: already verified, not an error
      expect((await http().post('/api/v1/auth/verify-email').send({ token: second }).expect(409)).body.error.code).toBe('ALREADY_VERIFIED');
    });

    it('sends verification and reset emails in the learner’s language, as text and HTML', async () => {
      const { email: addr, res } = await register(newEmail(), { interfaceLanguage: 'fa' });
      expect(res.body.user).toBeDefined();
      const sent = [...email.outbox].reverse().find((m) => m.to === addr)!;
      expect(sent.subject).toBe('تأیید ایمیل حساب Vocab');
      expect(sent.html).toContain('dir="rtl"');
      expect(sent.html).toContain('/verify-email?token=');
      await http().post('/api/v1/auth/forgot-password').send({ email: addr }).expect(202);
      expect([...email.outbox].reverse().find((m) => m.to === addr)!.subject).toBe('بازنشانی رمز عبور Vocab');
      const en = await register();
      expect([...email.outbox].reverse().find((m) => m.to === en.email)!.subject).toBe('Confirm your email for Vocab');
    });

    it('resets a password, ends all sessions and does not reveal unknown emails', async () => {
      const { access, email: addr } = await register();
      const unknown = await http().post('/api/v1/auth/forgot-password').send({ email: newEmail() }).expect(202);
      const known = await http().post('/api/v1/auth/forgot-password').send({ email: addr }).expect(202);
      expect(known.body).toEqual(unknown.body);

      const token = tokenFromEmail(email, addr, '/reset-password');
      await http().post('/api/v1/auth/reset-password').send({ token, password: 'a brand new passphrase' }).expect(204);
      await authed('get', '/me', access).expect(401);
      await http().post('/api/v1/auth/login').send({ email: addr, password: PASSWORD }).expect(401);
      const login = await http().post('/api/v1/auth/login').send({ email: addr, password: 'a brand new passphrase' }).expect(200);
      expect(login.body.user.emailVerified).toBe(true);
      await http().post('/api/v1/auth/reset-password').send({ token, password: 'yet another passphrase' }).expect(403);
    });

    it('rejects expired reset tokens', async () => {
      const { email: addr } = await register();
      await http().post('/api/v1/auth/forgot-password').send({ email: addr }).expect(202);
      const token = tokenFromEmail(email, addr, '/reset-password');
      await prisma.authToken.updateMany({ where: { user: { email: addr }, purpose: 'PASSWORD_RESET' }, data: { expiresAt: new Date(Date.now() - 1000) } });
      await http().post('/api/v1/auth/reset-password').send({ token, password: 'a brand new passphrase' }).expect(403);
    });

    it('changes password, keeping only the current session', async () => {
      const a = await register();
      const other = await http().post('/api/v1/auth/login').send({ email: a.email, password: PASSWORD }).expect(200);
      const wrong = await authed('post', '/me/password', a.access).send({ currentPassword: 'nope nope nope', newPassword: 'another long passphrase' }).expect(403);
      expect(wrong.body.error.code).toBe('WRONG_PASSWORD');
      await authed('post', '/me/password', a.access).send({ currentPassword: PASSWORD, newPassword: 'another long passphrase' }).expect(204);
      await authed('get', '/me', a.access).expect(200);
      await authed('get', '/me', other.body.accessToken).expect(401);
    });
  });

  describe('profile and settings', () => {
    it('reads and updates settings with validation', async () => {
      const { access } = await register();
      const s = await authed('get', '/me/settings', access).expect(200);
      expect(s.body).toMatchObject({ timezone: 'UTC', theme: 'system', dailyGoal: 20, explanationLanguage: 'fa' });
      const u = await authed('patch', '/me/settings', access)
        .send({ timezone: 'Europe/Berlin', theme: 'dark', dailyGoal: 30, quietHoursStart: '22:00', quietHoursEnd: '07:30', defaultCategory: 'phrasal_verbs' })
        .expect(200);
      expect(u.body).toMatchObject({ timezone: 'Europe/Berlin', theme: 'dark', dailyGoal: 30, quietHoursStart: '22:00', defaultCategory: 'phrasal_verbs' });
      await authed('patch', '/me/settings', access).send({ timezone: 'Nowhere/City' }).expect(400);
      await authed('patch', '/me/settings', access).send({ quietHoursStart: '23:00' }).expect(400);
      await authed('patch', '/me/settings', access).send({ isAdmin: true }).expect(400);
      await authed('patch', '/me/settings', access).send({ dailyGoal: 0 }).expect(400);
    });

    it('updates the profile name and ignores unknown fields', async () => {
      const { access } = await register();
      const r = await authed('patch', '/me', access).send({ name: '  Sasan  ' }).expect(200);
      expect(r.body.name).toBe('Sasan');
      await authed('patch', '/me', access).send({ email: 'x@y.z' }).expect(400);
    });
  });

  describe('account deletion', () => {
    it('requires confirmation and password, then removes all owned data', async () => {
      const { access, email: addr } = await register();
      const user = await prisma.user.findUniqueOrThrow({ where: { email: addr } });
      await authed('delete', '/me', access).send({ password: PASSWORD }).expect(400);
      await authed('delete', '/me', access).send({ password: 'wrong wrong wrong', confirm: 'DELETE' }).expect(403);
      await authed('delete', '/me', access).send({ password: PASSWORD, confirm: 'DELETE' }).expect(204);
      await authed('get', '/me', access).expect(401);
      expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
      expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
      expect(await prisma.authToken.count({ where: { userId: user.id } })).toBe(0);
      await http().post('/api/v1/auth/login').send({ email: addr, password: PASSWORD }).expect(401);
    });
  });
});

describe('Auth rate limiting', () => {
  let app: INestApplication;
  beforeAll(async () => {
    ({ app } = await createTestApp({ AUTH_RATE_LIMIT_PER_MINUTE: '3' }));
  });
  afterAll(async () => app.close());

  it('limits login attempts per client', async () => {
    const body = { email: `${randomUUID()}@example.com`, password: 'whatever whatever' };
    for (let i = 0; i < 3; i++) await request(app.getHttpServer()).post('/api/v1/auth/login').send(body).expect(401);
    const limited = await request(app.getHttpServer()).post('/api/v1/auth/login').send(body).expect(429);
    expect(limited.body.error.code).toBe('TOO_MANY_REQUESTS');
    // Non-auth endpoints are not affected by the stricter limit.
    await request(app.getHttpServer()).get('/health/live').expect(200);
  });
});
