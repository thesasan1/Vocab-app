/** Liveness for the web container (the API has its own /api/v1/health/*). */
export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json({ status: 'ok' });
}
