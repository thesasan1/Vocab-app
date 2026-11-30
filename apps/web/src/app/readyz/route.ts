/**
 * Readiness of the whole app for external uptime monitors (D-035): the web server is up
 * AND the API answers /health/ready (which checks the database). 200 or 503, no details.
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  const api = process.env.API_URL ?? 'http://localhost:4000';
  try {
    const r = await fetch(`${api}/health/ready`, { cache: 'no-store', signal: AbortSignal.timeout(3000) });
    if (r.ok) return Response.json({ status: 'ok' });
  } catch {
    // fall through
  }
  return Response.json({ status: 'unavailable' }, { status: 503 });
}
