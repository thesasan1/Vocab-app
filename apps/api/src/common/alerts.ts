import { Global, Inject, Injectable, Logger, Module } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';

const THROTTLE_MS = 10 * 60_000;

/**
 * Operator alerts (D-035). When ALERT_WEBHOOK_URL is set, posts a short message to it
 * (`{"text","content"}` works for Slack and Discord incoming webhooks). The same alert
 * key is sent at most once per 10 minutes per instance. Never throws, never blocks a
 * request for long, and never includes learner data: only codes, paths and request ids.
 */
@Injectable()
export class AlertService {
  private readonly log = new Logger('Alerts');
  private readonly lastSent = new Map<string, number>();
  /** Sent alerts, for tests. */
  readonly sent: string[] = [];

  constructor(@Inject(ENV) private readonly env: Env) {}

  get enabled() {
    return !!this.env.ALERT_WEBHOOK_URL;
  }

  notify(key: string, message: string): void {
    if (!this.env.ALERT_WEBHOOK_URL) return;
    const now = Date.now();
    if ((this.lastSent.get(key) ?? 0) > now - THROTTLE_MS) return;
    this.lastSent.set(key, now);
    const text = `[Vocab ${this.env.ALERT_ENV_NAME ?? this.env.NODE_ENV}] ${message}`.slice(0, 1800);
    this.sent.push(text);
    void fetch(this.env.ALERT_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, content: text }),
      signal: AbortSignal.timeout(5000),
    })
      .then((r) => {
        if (!r.ok) this.log.warn(`Alert webhook answered ${r.status}`);
      })
      .catch((e: Error) => this.log.warn(`Alert webhook failed: ${e.message}`));
  }
}

@Global()
@Module({ providers: [AlertService], exports: [AlertService] })
export class AlertsModule {}
