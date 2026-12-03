/**
 * `pnpm --filter @vocab/api ai:check` (after `pnpm build`): sends one tiny request with the
 * current settings and says in plain words whether the AI works and, if not, what to fix.
 * Sends no user data. Never prints the key.
 */
import { loadDotEnv } from '../config/dotenv';
import { loadEnv } from '../config/env';
import { OpenAiProvider, describeAi, openRouterProvider } from './openai.provider';

export function hint(message: string): string {
  const m = message.toLowerCase();
  if (/ 401\b|user not found|invalid api key|no auth|unauthorized/.test(m)) return 'The key was refused. Copy it again from https://openrouter.ai/keys (OPENROUTER_API_KEY) with no spaces or quotes.';
  if (/ 402\b|credits/.test(m)) return 'The account has no credits for this model. Use a free model (its id ends in ":free", or "openrouter/free").';
  if (/no endpoints|data policy|privacy/.test(m)) return 'OpenRouter blocks free models by your privacy settings. At https://openrouter.ai/settings/privacy allow free endpoints that may train on inputs, or pick another model.';
  if (/ 404\b|not a valid model|model.*not found|does not exist/.test(m)) return 'The model id is wrong. Copy the exact id from the model page on openrouter.ai (for example "meta-llama/llama-3.3-70b-instruct:free") into OPENROUTER_MODEL.';
  if (/ 429\b|rate/.test(m)) return 'The free model is busy or the daily free limit is reached. Try again later, or set OPENROUTER_MODEL=openrouter/free to use any free model.';
  if (/timed out|network/.test(m)) return 'The server could not reach the AI service. Check the internet connection or firewall of the server.';
  return 'See the message above.';
}

async function main(): Promise<void> {
  loadDotEnv();
  const env = loadEnv();
  const provider =
    env.AI_PROVIDER === 'openrouter' && env.OPENROUTER_API_KEY
      ? openRouterProvider(env.OPENROUTER_API_KEY, env.OPENROUTER_MODEL, env.WEB_ORIGIN)
      : env.AI_PROVIDER === 'openai' && env.OPENAI_API_KEY
        ? new OpenAiProvider(env.OPENAI_API_KEY, env.AI_MODEL, env.AI_BASE_URL)
        : null;
  if (!provider) {
    console.log(describeAi({ name: env.AI_PROVIDER, isMock: env.AI_PROVIDER === 'mock' }));
    if (env.AI_PROVIDER !== 'none') process.exitCode = 1;
    return;
  }
  console.log(describeAi(provider));
  try {
    const r = await provider.complete({ system: 'Reply with a JSON object {"ok": true}.', user: 'ping', timeoutMs: Math.max(env.AI_TIMEOUT_MS, 30_000) });
    JSON.parse(r.text);
    console.log(`OK: the AI answered with valid JSON (model ${r.model}).`);
  } catch (e) {
    const message = (e as Error).message;
    console.log(`FAILED: ${message}`);
    console.log(`What to do: ${hint(message)}`);
    process.exitCode = 1;
  }
}

if (require.main === module) void main();
