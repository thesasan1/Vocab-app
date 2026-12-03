/**
 * Typed API client for the browser.
 *
 * - Calls go to `/api/v1/*` on this origin (proxied to the API), so the refresh
 *   cookie (`vocab_rt`, HttpOnly, SameSite=Strict) is first-party.
 * - The access token lives only in memory, never in storage.
 * - A 401 triggers one shared refresh (single-flight across concurrent calls);
 *   the original request is retried once. `REFRESH_RACE` (another tab rotated
 *   the token a moment ago) is retried once after a short pause.
 */

import type { Dict } from './i18n/en';
import { serverFieldMessage } from './i18n/messages';

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Field errors from a VALIDATION_ERROR, keyed by field path (messages translated when a dictionary is given). */
  fieldErrors(t?: Dict): Record<string, string> {
    if (this.code !== 'VALIDATION_ERROR' || !Array.isArray(this.details)) return {};
    const out: Record<string, string> = {};
    for (const d of this.details as { path?: string; message?: string }[]) {
      if (d.path && d.message && !out[d.path]) out[d.path] = t ? serverFieldMessage(d.message, t) : d.message;
    }
    return out;
  }
}

export interface PublicUser {
  id: string;
  email: string;
  name: string | null;
  emailVerified: boolean;
  createdAt: string;
}

export interface SessionResponse {
  accessToken: string;
  expiresIn: number;
  user: PublicUser;
}

type Fetch = typeof fetch;

export interface ApiClientOptions {
  baseUrl?: string;
  fetch?: Fetch;
  /** Called when the session cannot be refreshed (signed out elsewhere, expired). */
  onSessionLost?: () => void;
  sleep?: (ms: number) => Promise<void>;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  /** Skip the automatic refresh-and-retry (used by the auth endpoints themselves). */
  noRefresh?: boolean;
  signal?: AbortSignal;
}

export class ApiClient {
  private accessToken: string | null = null;
  private refreshing: Promise<SessionResponse | null> | null = null;
  private readonly baseUrl: string;
  private readonly fetchImpl: Fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly opts: ApiClientOptions = {}) {
    this.baseUrl = opts.baseUrl ?? '/api/v1';
    this.fetchImpl = opts.fetch ?? ((...a) => fetch(...a));
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  setAccessToken(token: string | null) {
    this.accessToken = token;
  }

  hasAccessToken() {
    return this.accessToken !== null;
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const res = await this.send(path, options);
    if (res.status === 401 && !options.noRefresh) {
      const session = await this.refresh();
      if (!session) {
        this.opts.onSessionLost?.();
        throw await toError(res);
      }
      return parse<T>(await this.send(path, options));
    }
    return parse<T>(res);
  }

  /**
   * Rotates the refresh cookie and stores the new access token. Concurrent
   * callers share one request. Resolves null when there is no valid session.
   */
  refresh(): Promise<SessionResponse | null> {
    this.refreshing ??= this.doRefresh().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async doRefresh(attempt = 0): Promise<SessionResponse | null> {
    const res = await this.send('/auth/refresh', { method: 'POST', body: {}, noRefresh: true, anonymous: true });
    if (res.ok) {
      const session = (await res.json()) as SessionResponse;
      this.accessToken = session.accessToken;
      return session;
    }
    const err = await toError(res);
    if (err.code === 'REFRESH_RACE' && attempt === 0) {
      await this.sleep(400);
      return this.doRefresh(1);
    }
    this.accessToken = null;
    if (res.status === 401 || res.status === 403) return null;
    throw err;
  }

  private send(path: string, options: RequestOptions & { anonymous?: boolean }): Promise<Response> {
    const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
    const form = typeof FormData !== 'undefined' && options.body instanceof FormData;
    // A FormData body (file upload) sets its own multipart boundary.
    if (options.body !== undefined && !form) headers['Content-Type'] = 'application/json';
    if (this.accessToken && !options.anonymous) headers.Authorization = `Bearer ${this.accessToken}`;
    return this.fetchImpl(`${this.baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : form ? (options.body as FormData) : JSON.stringify(options.body),
      credentials: 'same-origin',
      signal: options.signal,
    });
  }
}

async function parse<T>(res: Response): Promise<T> {
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

async function toError(res: Response): Promise<ApiError> {
  try {
    const body = (await res.clone().json()) as { error?: ApiErrorBody };
    if (body.error?.code) return new ApiError(res.status, body.error.code, body.error.message, body.error.details);
  } catch {
    /* not JSON */
  }
  if (res.status === 429) return new ApiError(429, 'TOO_MANY_REQUESTS', 'Too many attempts. Please wait a minute and try again.');
  return new ApiError(res.status, 'NETWORK_ERROR', 'Something went wrong. Check your connection and try again.');
}

/** User-facing message for an error from any call, in the UI language. */
export function errorMessage(err: unknown, t: Dict): string {
  const e = t.errors;
  if (err instanceof ApiError) {
    switch (err.code) {
      case 'INVALID_CREDENTIALS':
        return e.invalidCredentials;
      case 'EMAIL_TAKEN':
        return e.emailTaken;
      case 'INVALID_TOKEN':
        return e.invalidToken;
      case 'TOO_MANY_REQUESTS':
        return e.tooManyRequests;
      case 'RESEND_TOO_SOON':
        return e.resendTooSoon;
      case 'VALIDATION_ERROR':
        return e.validation;
      case 'PLAN_LIMIT': {
        const d = err.details as { kind?: string; limit?: number } | undefined;
        const limit = d?.limit ?? 0;
        return d?.kind === 'ai' ? t.billing.limitAi(limit) : t.billing.limitEntries(limit);
      }
      case 'FILE_TYPE':
        return t.importFile.errors.type;
      case 'FILE_TOO_LARGE':
      case 'PAYLOAD_TOO_LARGE':
        return t.importFile.errors.tooLarge;
      case 'FILE_TOO_LONG':
        return t.importFile.errors.tooLong;
      case 'FILE_EMPTY':
        return t.importFile.errors.empty;
      case 'FILE_UNREADABLE':
        return t.importFile.errors.unreadable;
      case 'FILE_REQUIRED':
        return t.importFile.errors.required;
      case 'FILE_ENCRYPTED':
        return t.importFile.errors.encrypted;
      case 'FILE_NO_TEXT':
        return t.importFile.errors.noText;
      case 'AI_UNAVAILABLE':
        return t.ai.unavailable;
      case 'AI_RATE_LIMITED':
        return t.ai.rateLimited;
      case 'AI_INVALID_RESPONSE':
        return t.ai.invalid;
      case 'SERVICE_UNAVAILABLE':
        return e.unavailable;
      case 'NETWORK_ERROR':
      case 'INTERNAL_ERROR':
        return e.generic;
      default:
        // Domain errors without a translation: the server's English message is better than nothing.
        return err.message;
    }
  }
  return e.generic;
}
