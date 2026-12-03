import { AiPermanentError, type AiCompletion, type AiCompletionRequest, type AiProvider } from './provider';
import { heuristicCollectionSuggestion, type TreeNode } from '@vocab/shared';

/**
 * Deterministic stand-in for development and tests. Clearly labelled: every
 * value starts with "[Mock]" and the API reports `isMock`, so nobody mistakes
 * it for real content. Not allowed in production (env validation).
 */
export class MockAiProvider implements AiProvider {
  readonly name = 'mock';
  readonly isMock = true;

  async complete(req: AiCompletionRequest): Promise<AiCompletion> {
    const payload = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(req.user)?.[1] ?? '{}') as { task?: string; term?: string; fields?: string[]; sentence?: string; explanationLanguage?: string; text?: string };
    if (payload.task === 'assistant') return { text: JSON.stringify(mockAssistant(payload as unknown as MockAssistantInput)), model: 'mock-1' };
    if (payload.task === 'duplicates') {
      // Deterministic: "same" when the two terms share their first word.
      const p = payload as unknown as { term: string; existing: { id: string; term: string }[] };
      const first = (t: string) => t.trim().toLowerCase().split(/\s+/)[0];
      return { text: JSON.stringify({ judgements: p.existing.map((e) => ({ id: e.id, same: first(e.term) === first(p.term), reason: '[Mock] judged by the first word' })) }), model: 'mock-1' };
    }
    if (payload.task === 'extract') {
      // Collections (D-056): the same name rules the app uses without AI.
      const p = payload as unknown as { sourceTitle?: string | null; collections?: TreeNode[] };
      const s = heuristicCollectionSuggestion(p.collections ?? [], { sourceTitle: p.sourceTitle, text: payload.text });
      const collections = { existing: s.existing.map((e) => ({ id: e.collectionId, confidence: e.confidence, reason: `[Mock] ${e.reason}` })), create: s.create };
      return { text: JSON.stringify({ items: mockExtract(payload.text ?? ''), collections }), model: 'mock-1' };
    }
    const term = payload.term ?? '';
    if (payload.task === 'sentence') {
      const s = payload.sentence ?? '';
      const used = s.toLowerCase().includes(term.toLowerCase());
      const fa = payload.explanationLanguage === 'Persian';
      return {
        text: JSON.stringify({
          verdict: used ? 'correct' : 'incorrect',
          corrected: used ? s : `[Mock] A sentence that uses "${term}".`,
          explanation: fa ? (used ? '[Mock] «' + term + '» را درست به کار بردید.' : '[Mock] «' + term + '» در جمله نیامده است.') : used ? `[Mock] You used "${term}" correctly.` : `[Mock] Your sentence doesn't use "${term}".`,
        }),
        model: 'mock-1',
      };
    }
    const out: Record<string, unknown> = {};
    for (const f of payload.fields ?? []) {
      if (/^(additional|common|related|synonyms)/.test(f) || f === 'synonyms') out[f] = [`[Mock] ${f} 1 for "${term}"`, `[Mock] ${f} 2 for "${term}"`];
      else if (f === 'register') out[f] = 'neutral';
      else if (f === 'transitivity') out[f] = 'transitive';
      else if (f === 'separability') out[f] = 'separable';
      else if (f.endsWith('Fa')) out[f] = `[Mock] معنی «${term}»`;
      else out[f] = `[Mock] ${f} for "${term}"`;
    }
    if (term.toLowerCase().includes('ambiguous')) out._ambiguity = '[Mock] This term has more than one common meaning.';
    return { text: JSON.stringify(out), model: 'mock-1' };
  }
}

/** AI turned off (AI_PROVIDER=none): every call fails as unavailable, nothing is sent anywhere. */
export class DisabledAiProvider implements AiProvider {
  readonly name = 'none';
  readonly isMock = false;
  async complete(): Promise<AiCompletion> {
    throw new AiPermanentError('AI is disabled on this server');
  }
}

/** A few known phrasal verbs and expressions, so mock captures look like real ones in dev and tests. */
const MOCK_LEXICON: Array<[RegExp, 'phrasal_verbs' | 'expressions', string]> = [
  [/\b(put|puts|putting) (\w+ )?off\b/i, 'phrasal_verbs', 'put off'],
  [/\b(get|gets|got|getting) along with\b/i, 'phrasal_verbs', 'get along with'],
  [/\b(hang|hangs|hung|hanging) out\b/i, 'phrasal_verbs', 'hang out'],
  [/\b(come|comes|came|coming) up with\b/i, 'phrasal_verbs', 'come up with'],
  [/\bbreak(s|ing)? the ice\b|\bbroke the ice\b/i, 'expressions', 'break the ice'],
  [/\bcall(s|ed|ing)? it a day\b/i, 'expressions', 'call it a day'],
  [/\bon the same page\b/i, 'expressions', 'on the same page'],
];

function mockExtract(text: string) {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const items: unknown[] = [];
  for (const sentence of sentences) {
    for (const [re, category, term] of MOCK_LEXICON) {
      if (re.test(sentence)) items.push({ category, term, sentence, confidence: { category: 0.9, term: term === 'put off' ? 0.55 : 0.85 }, data: { meaningFa: `[Mock] معنی «${term}»` } });
    }
  }
  return items;
}

interface MockAssistantInput {
  language: string;
  message: string;
  page: { entryId?: string; entryTerm?: string; collectionId?: string; collectionName?: string } | null;
  collections: { id: string; name: string; path: string }[];
  results?: { tool: string; result: unknown }[];
}

/**
 * The assistant without a model (D-059): a few keyword rules that exercise every tool, so
 * development and tests run the real tool layer. Replies are labelled "[Mock]".
 */
function mockAssistant(p: MockAssistantInput): { reply: string; calls: { tool: string; args: Record<string, unknown> }[]; followUp: boolean } {
  const fa = p.language === 'fa';
  const say = (en: string, faText: string) => `[Mock] ${fa ? faText : en}`;
  if (p.results) {
    const counts = p.results.map((r) => {
      const v = r.result as { total?: number; items?: unknown[]; streak?: number };
      return v?.items ? v.items.length : v?.streak ?? 0;
    });
    return { reply: say(`I looked at your data (${counts.join(', ')}). Review the hardest items first.`, `داده‌هایتان را دیدم (${counts.join('، ')}). اول سخت‌ترین‌ها را مرور کنید.`), calls: [], followUp: false };
  }
  const m = p.message.trim().replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const lower = m.toLowerCase();
  const q = /"([^"]+)"|“([^”]+)”|«([^»]+)»|‘([^’]+)’|'([^']+)'/.exec(m);
  const quoted = q?.slice(1).find(Boolean)?.trim();
  const collectionNamed = (text: string) => p.collections.find((c) => text.includes(c.name.toLowerCase()));
  const scope = p.page?.collectionId ? { collectionId: p.page.collectionId } : {};

  if (/^(add|save)\b/.test(lower) && quoted && !/\b(collection|folder)\b/.test(lower)) {
    const into = collectionNamed(lower.slice(lower.indexOf(quoted.toLowerCase()) + quoted.length));
    const category = /^\w+ (up|off|on|out|in|down|over|away|back|through)\b/i.test(quoted) ? 'phrasal_verbs' : 'expressions';
    return {
      reply: say(`I can add "${quoted}" to your notebook.`, `می‌توانم «${quoted}» را به دفترتان اضافه کنم.`),
      calls: [{ tool: 'create_entry', args: { term: quoted, category, meaningEn: `[Mock] meaning of "${quoted}"`, ...(into ? { collectionId: into.id } : {}) } }],
      followUp: false,
    };
  }
  if (/\b(new|create)\b.*\b(collection|folder)\b/.test(lower) && quoted) {
    return { reply: say(`Shall I create "${quoted}"?`, `«${quoted}» را بسازم؟`), calls: [{ tool: 'create_collection', args: { name: quoted, ...(p.page?.collectionId ? { parentId: p.page.collectionId } : {}) } }], followUp: false };
  }
  const moveFrom = /\bmove\b.*\bfrom\b(.+)\bto\b(.+)/.exec(lower);
  if (moveFrom && p.page?.entryId) {
    const from = collectionNamed(moveFrom[1]!);
    const to = collectionNamed(moveFrom[2]!);
    if (from && to) return { reply: say(`I can move it to ${to.path}.`, `می‌توانم آن را به ${to.path} ببرم.`), calls: [{ tool: 'move_to_collection', args: { entryIds: [p.page.entryId], fromCollectionId: from.id, toCollectionId: to.id } }], followUp: false };
  }
  if (/\bremove\b.*\b(this|it)\b.*\bfrom\b/.test(lower) && p.page?.entryId) {
    const c = collectionNamed(lower.slice(lower.lastIndexOf(' from ')));
    if (c) return { reply: say(`I can take it out of ${c.path}.`, `می‌توانم آن را از ${c.path} بیرون بیاورم.`), calls: [{ tool: 'remove_from_collection', args: { entryIds: [p.page.entryId], collectionId: c.id } }], followUp: false };
  }
  if (/\b(set|change|update)\b.*\b(meaning|example|context)\b|معنی|مثال/.test(lower) && quoted && p.page?.entryId) {
    const field = /example|مثال/.test(lower) ? 'example' : /context/.test(lower) ? 'context' : /[\u0600-\u06FF]/.test(quoted) ? 'meaningFa' : 'meaningEn';
    return { reply: say('Here is the change for you to confirm.', 'این تغییر را تأیید کنید.'), calls: [{ tool: 'update_entry', args: { entryId: p.page.entryId, fields: { [field]: quoted } } }], followUp: false };
  }
  if (/\b(move|put|file|add)\b.*\b(this|it)\b.*\bto\b/.test(lower) && p.page?.entryId) {
    const target = collectionNamed(lower.slice(lower.lastIndexOf(' to ')));
    if (target) return { reply: say(`I can file it in ${target.path}.`, `می‌توانم آن را در ${target.path} بگذارم.`), calls: [{ tool: 'add_to_collection', args: { entryIds: [p.page.entryId], collectionId: target.id } }], followUp: false };
  }
  // App actions (D-061).
  const theme = /\b(dark)\b|تیره|تاریک/.test(lower) ? 'dark' : /\b(light)\b|روشن/.test(lower) ? 'light' : /\bsystem\b|سیستم/.test(lower) ? 'system' : null;
  if (theme && /theme|mode|تم|حالت|پوسته/.test(lower)) return { reply: say(`Switched to the ${theme} theme.`, 'تم عوض شد.'), calls: [{ tool: 'set_theme', args: { theme } }], followUp: false };
  const language = /\b(persian|farsi)\b|فارسی/.test(lower) ? 'fa' : /\benglish\b|انگلیسی/.test(lower) ? 'en' : null;
  if (language && /language|زبان/.test(lower)) return { reply: language === 'fa' ? 'زبان برنامه فارسی شد.' : 'The app is now in English.', calls: [{ tool: 'set_language', args: { language } }], followUp: false };
  if ((/\b(add|new)\b.*\b(word|entry|expression)\b/.test(lower) && /\b(page|form|myself|open|go)\b/.test(lower)) || /صفحه.*(افزودن|اضافه)|(افزودن|اضافه کردن) (لغت|واژه)/.test(lower)) return { reply: say('Opening the form to add a new word.', 'فرم افزودن واژهٔ تازه را باز می‌کنم.'), calls: [{ tool: 'open_page', args: { page: 'add_entry' } }], followUp: false };
  if (/\b(open|go to)\b.*\bsettings\b|تنظیمات/.test(lower)) return { reply: say('Opening settings.', 'تنظیمات را باز می‌کنم.'), calls: [{ tool: 'open_page', args: { page: 'settings' } }], followUp: false };
  if (/\bmarkdown demo\b/.test(lower)) return { reply: '### Tips\n- **put off** means *postpone*\n- use `put sth off`', calls: [], followUp: false };
  if (/recent mistakes|analy[sz]e|insight|تحلیل|اشتباه/.test(lower)) {
    return { reply: say('Here is how your recent reviews went.', 'مرورهای اخیرتان این‌طور بوده است.'), calls: [{ tool: 'review_insights', args: { days: 30 } }], followUp: /analy[sz]e|تحلیل/.test(lower) };
  }
  if (/\b(quiz|test)\b|آزمون|کوییز/.test(lower)) return { reply: say('A quick quiz from your notebook:', 'یک آزمونک از دفترچهٔ شما:'), calls: [{ tool: 'make_quiz', args: { count: 5, ...scope } }], followUp: false };
  if (/difficult|hardest|mistakes|weak|سخت/.test(lower)) {
    return { reply: say('These are the items you find hardest.', 'این‌ها سخت‌ترین موارد شما هستند.'), calls: [{ tool: 'difficult_items', args: { limit: 5 } }], followUp: /analy[sz]e|why|تحلیل/.test(lower) };
  }
  const dm = /not reviewed[^0-9]*(\d{1,3})|(\d{1,3})\s*روز\s*مرور\s*نکرده/.exec(lower);
  const days = dm?.[1] ?? dm?.[2];
  if (days) return { reply: say(`Items you haven't reviewed for ${days} days.`, `مواردی که ${days} روز مرور نکرده‌اید.`), calls: [{ tool: 'search_vocabulary', args: { notReviewedDays: Number(days), limit: 20, ...scope } }], followUp: false };
  if (/progress|stats|streak|how am i|پیشرفت|آمار/.test(lower)) return { reply: say('Here is where you stand.', 'وضعیت شما این است.'), calls: [{ tool: 'learning_summary', args: {} }], followUp: false };
  if (/collections|folders|مجموعه/.test(lower)) return { reply: say('Your collections:', 'مجموعه‌های شما:'), calls: [{ tool: 'search_collections', args: quoted ? { query: quoted } : {} }], followUp: false };
  if (/\bpracti[cs]e\b|تمرین/.test(lower)) return { reply: say('Ready when you are.', 'هر وقت آماده بودید.'), calls: [{ tool: 'open_practice', args: { ...scope } }], followUp: false };
  if (/\breview\b|مرور/.test(lower)) return { reply: say('Ready when you are.', 'هر وقت آماده بودید.'), calls: [{ tool: 'open_review', args: { ...scope, focus: /overdue/.test(lower) ? 'overdue' : 'all' } }], followUp: false };
  if (/^(find|show|search|list)\b|پیدا|نشان/.test(lower)) {
    const query = quoted ?? m.replace(/^(find|show|search|list)( me)?( all)?( my)?/i, '').replace(/\b(entries|items|words|expressions)\b/gi, '').trim();
    return { reply: say('Here is what I found.', 'این‌ها را پیدا کردم.'), calls: [{ tool: 'search_vocabulary', args: { ...(query ? { query: query.slice(0, 200) } : {}), limit: 10, ...scope } }], followUp: false };
  }
  if (p.page?.entryTerm && /\b(this|it)\b|این/.test(lower)) return { reply: say(`"${p.page.entryTerm}" is used in everyday speech.`, `«${p.page.entryTerm}» در گفتار روزمره به کار می‌رود.`), calls: [], followUp: false };
  return { reply: say('I can find your words, show your progress, add entries, organise collections and start a review.', 'می‌توانم واژه‌هایتان را پیدا کنم، پیشرفتتان را نشان دهم، مورد اضافه کنم، مجموعه‌ها را مرتب کنم و مرور را شروع کنم.'), calls: [], followUp: false };
}
