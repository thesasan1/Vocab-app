// Deterministic, non-secret configuration for integration tests.
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-0123456789abcdef0123';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-0123456789abcdef012';
process.env.WEB_ORIGIN ??= 'http://localhost:3000';
process.env.AUTH_RATE_LIMIT_PER_MINUTE ??= '1000';
process.env.RATE_LIMIT_PER_MINUTE ??= '10000';
process.env.JOB_WORKER = 'false'; // tests drive the job queue themselves (JobsService.drain)
process.env.STORAGE_DRIVER = 'memory'; // uploads stay in memory (D-057)
delete process.env.REDIS_URL; // tests opt in per app via createTestApp overrides
