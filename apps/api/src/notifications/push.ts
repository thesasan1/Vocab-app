import webpush from 'web-push';

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPayload {
  title: string;
  body: string;
  link: string | null;
  tag: string;
}

/** Sends one push; resolves with the push service's HTTP status (201 on success). Swappable in tests. */
export interface PushSender {
  readonly enabled: boolean;
  readonly publicKey: string | null;
  send(target: PushTarget, payload: PushPayload): Promise<number>;
}

export const PUSH_SENDER = Symbol('PUSH_SENDER');

/** Web Push with VAPID (RFC 8292). Disabled when the keys aren't configured. */
export class WebPushSender implements PushSender {
  readonly enabled: boolean;
  readonly publicKey: string | null;

  constructor(publicKey?: string, privateKey?: string, subject = 'mailto:admin@example.com') {
    this.enabled = !!(publicKey && privateKey);
    this.publicKey = this.enabled ? publicKey! : null;
    if (this.enabled) webpush.setVapidDetails(subject, publicKey!, privateKey!);
  }

  async send(target: PushTarget, payload: PushPayload): Promise<number> {
    try {
      const res = await webpush.sendNotification({ endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } }, JSON.stringify(payload), { TTL: 6 * 60 * 60, urgency: 'normal', topic: payload.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) });
      return res.statusCode;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status) return status;
      throw e;
    }
  }
}
