import { InvalidEnvironmentError, loadEnv } from './env';

const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
};

describe('loadEnv', () => {
  it('applies development defaults', () => {
    const env = loadEnv(base);
    expect(env).toMatchObject({ NODE_ENV: 'development', PORT: 4000, AI_PROVIDER: 'mock', EMAIL_PROVIDER: 'console' });
  });

  it('rejects short or identical secrets without printing them', () => {
    expect(() => loadEnv({ ...base, JWT_ACCESS_SECRET: 'short' })).toThrow(InvalidEnvironmentError);
    try {
      loadEnv({ ...base, JWT_REFRESH_SECRET: base.JWT_ACCESS_SECRET });
      fail('expected error');
    } catch (e) {
      expect((e as Error).message).toMatch(/must differ/);
      expect((e as Error).message).not.toContain('aaaa');
    }
  });

  it('requires real providers in production', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow(/mock AI is not allowed/);
    expect(() =>
      loadEnv({ ...base, NODE_ENV: 'production', AI_PROVIDER: 'openai', OPENAI_API_KEY: 'k', EMAIL_PROVIDER: 'smtp', SMTP_URL: 'smtp://x', REDIS_URL: 'redis://r:6379' }),
    ).not.toThrow();
  });

  it('requires provider credentials when a provider is selected', () => {
    expect(() => loadEnv({ ...base, AI_PROVIDER: 'openai' })).toThrow(/OPENAI_API_KEY/);
    expect(() => loadEnv({ ...base, AI_PROVIDER: 'openrouter' })).toThrow(/OPENROUTER_API_KEY/);
    expect(loadEnv({ ...base, AI_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'k' }).OPENROUTER_MODEL).toBe('openrouter/free');
    // Only the key and a model name: OpenRouter is chosen and either model variable works.
    expect(loadEnv({ ...base, OPENROUTER_API_KEY: ' k ', AI_MODEL: 'x/y:free' })).toMatchObject({ AI_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'k', OPENROUTER_MODEL: 'x/y:free' });
    expect(loadEnv({ ...base, OPENROUTER_API_KEY: 'k', OPENROUTER_MODEL: 'a:free', AI_MODEL: 'gpt-4o-mini' }).OPENROUTER_MODEL).toBe('a:free');
    // An older .env (AI_PROVIDER=mock, OPENROUTER_MODEL=openrouter/free, AI_MODEL edited) still works.
    expect(loadEnv({ ...base, AI_PROVIDER: 'mock', OPENROUTER_API_KEY: 'k', OPENROUTER_MODEL: 'openrouter/free', AI_MODEL: 'm/n:free' })).toMatchObject({ AI_PROVIDER: 'openrouter', OPENROUTER_MODEL: 'm/n:free' });
    expect(loadEnv({ ...base, OPENROUTER_API_KEY: 'k', AI_MODEL: 'gpt-4o-mini' }).OPENROUTER_MODEL).toBe('openrouter/free');
    expect(loadEnv({ ...base, AI_PROVIDER: 'none', OPENROUTER_API_KEY: 'k' }).AI_PROVIDER).toBe('none');
    expect(loadEnv({ ...base, AI_PROVIDER: 'OpenRouter', OPENROUTER_API_KEY: 'k' }).AI_PROVIDER).toBe('openrouter');
  });
});
