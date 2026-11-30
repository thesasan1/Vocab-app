/** Console-mode emails land here so E2E can follow links (helpers.ts › emailLink). */
export const MAIL_OUTBOX = process.env.E2E_MAIL_OUTBOX ?? '/tmp/vocab-e2e-mail.jsonl';
