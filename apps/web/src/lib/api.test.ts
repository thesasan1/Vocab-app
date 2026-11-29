import { describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiError } from './api';

const json = (status: number, body: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const session = (token: string) => ({ accessToken: token, expiresIn: 900, user: { id: 'u', email: 'a@b.c', name: null, emailVerified: false, createdAt: '' } });

function client(handler: (url: string, init: RequestInit) => Response | Promise<Response>, onSessionLost = vi.fn()) {
  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => handler(String(url), init ?? {}));
  const c = new ApiClient({ fetch: fetchMock as unknown as typeof fetch, onSessionLost, sleep: async () => undefined });
  return { c, fetchMock, onSessionLost };
}

const auth = (init: RequestInit) => (init.headers as Record<string, string>).Authorization;

describe('ApiClient', () => {
  it('sends the access token and parses JSON', async () => {
    const { c } = client((_url, init) => json(200, { auth: auth(init) }));
    c.setAccessToken('t1');
    await expect(c.request('/me')).resolves.toEqual({ auth: 'Bearer t1' });
  });

  it('refreshes once on 401 and retries the request with the new token', async () => {
    const { c, fetchMock } = client((url, init) => {
      if (url.endsWith('/auth/refresh')) return json(200, session('t2'));
      return auth(init) === 'Bearer t2' ? json(200, { ok: true }) : json(401, { error: { code: 'UNAUTHENTICATED', message: 'x' } });
    });
    c.setAccessToken('expired');
    await expect(c.request('/me')).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('shares one refresh between concurrent 401s', async () => {
    let refreshes = 0;
    const { c } = client(async (url, init) => {
      if (url.endsWith('/auth/refresh')) {
        refreshes++;
        await new Promise((r) => setTimeout(r, 5));
        return json(200, session('fresh'));
      }
      return auth(init) === 'Bearer fresh' ? json(200, { url }) : json(401, { error: { code: 'UNAUTHENTICATED', message: 'x' } });
    });
    await Promise.all([c.request('/a'), c.request('/b'), c.request('/c')]);
    expect(refreshes).toBe(1);
  });

  it('retries a REFRESH_RACE once', async () => {
    let n = 0;
    const { c } = client((url) => {
      if (url.endsWith('/auth/refresh')) return ++n === 1 ? json(401, { error: { code: 'REFRESH_RACE', message: 'x' } }) : json(200, session('t3'));
      return json(200, {});
    });
    await expect(c.refresh()).resolves.toMatchObject({ accessToken: 't3' });
    expect(n).toBe(2);
  });

  it('reports a lost session and throws when refresh fails', async () => {
    const { c, onSessionLost } = client((url) =>
      url.endsWith('/auth/refresh') ? json(401, { error: { code: 'SESSION_INVALID', message: 'x' } }) : json(401, { error: { code: 'UNAUTHENTICATED', message: 'x' } }),
    );
    c.setAccessToken('t');
    await expect(c.request('/me')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(onSessionLost).toHaveBeenCalledOnce();
    expect(c.hasAccessToken()).toBe(false);
  });

  it('maps validation details to field errors', async () => {
    const { c } = client(() => json(400, { error: { code: 'VALIDATION_ERROR', message: 'Invalid', details: [{ path: 'email', message: 'Invalid email' }] } }));
    const err = await c.request('/auth/register', { method: 'POST', body: {}, noRefresh: true }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).fieldErrors()).toEqual({ email: 'Invalid email' });
  });

  it('returns undefined for 204', async () => {
    const { c } = client(() => new Response(null, { status: 204 }));
    await expect(c.request('/x', { method: 'DELETE' })).resolves.toBeUndefined();
  });
});
