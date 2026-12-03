import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { LearningService } from '../learning/learning.service';
import { PrismaService } from '../prisma/prisma.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';

async function signUp(app: INestApplication) {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .set('X-Client-Type', 'native')
    .send({ email: `${randomUUID()}@example.com`, password: 'correct horse battery', timezone: 'UTC' })
    .expect(201);
  const token = res.body.accessToken as string;
  const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string) => request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
  return { call, userId: res.body.user.id as string };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Card = { type: string; [k: string]: any };
type Reply = { conversation: { id: string }; messages: { role: string; content: string; cards: Card[] }[] };

describe('Learning assistant (D-059)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
  });
  afterAll(async () => app.close());

  const ask = async (call: Awaited<ReturnType<typeof signUp>>['call'], message: string, extra: object = {}) =>
    (await call('post', '/assistant/messages').send({ message, ...extra }).expect(200)).body as Reply;
  const cardsOf = (r: Reply) => r.messages[1]!.cards;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const card = (r: Reply, type: string): any => cardsOf(r).find((c) => c.type === type);

  it('searches the notebook through the tool layer and keeps the conversation', async () => {
    const { call } = await signUp(app);
    await call('post', '/vocabulary').send({ category: 'phrasal_verbs', term: 'put off', data: { meaningFa: 'به تعویق انداختن' } }).expect(201);
    await call('post', '/vocabulary').send({ category: 'expressions', term: 'break the ice', data: {} }).expect(201);

    const r = await ask(call, 'Find "put off"', { language: 'fa' });
    expect(r.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(r.messages[1]!.content).toContain('[Mock]');
    const entries = card(r, 'entries');
    expect(entries.total).toBe(1);
    expect(entries.items[0]).toMatchObject({ term: 'put off', meaning: 'به تعویق انداختن' });

    const r2 = await ask(call, 'show my progress', { conversationId: r.conversation.id });
    expect(cardsOf(r2).find((c) => c.type === 'summary')).toMatchObject({ total: 2 });
    const convo = (await call('get', `/assistant/conversations/${r.conversation.id}`).expect(200)).body;
    expect(convo.messages).toHaveLength(4);
    expect((await call('get', '/assistant/conversations').expect(200)).body.items[0].id).toBe(r.conversation.id);
  });

  it('asks the app to switch theme or language or open a page, from a fixed list of pages (D-061)', async () => {
    const { call, userId } = await signUp(app);
    expect(card(await ask(call, 'switch to dark theme'), 'app')).toEqual({ type: 'app', kind: 'theme', theme: 'dark' });
    expect(card(await ask(call, 'زبان برنامه رو فارسی کن', { language: 'fa' }), 'app')).toEqual({ type: 'app', kind: 'language', language: 'fa' });
    const page = await ask(call, 'open the page to add a new word');
    expect(card(page, 'app')).toEqual({ type: 'app', kind: 'page', page: 'add_entry', href: '/notebook/new' });
    // Done at once, recorded, and nothing waits for confirmation.
    const actions = await prisma.assistantAction.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
    expect(actions.map((x) => [x.tool, x.status])).toEqual([
      ['set_theme', 'EXECUTED'],
      ['set_language', 'EXECUTED'],
      ['open_page', 'EXECUTED'],
    ]);
    expect(cardsOf(page).some((c) => c.type === 'action')).toBe(false);
  });

  it('proposes changes, runs them only on confirmation, once, and keeps an audit trail', async () => {
    const { call, userId } = await signUp(app);
    const business = (await call('post', '/collections').send({ name: 'Business English' }).expect(201)).body.id as string;

    const r = await ask(call, 'Add "it\'s not my cup of tea" to business english');
    const action = card(r, 'action');
    expect(action).toMatchObject({ status: 'proposed', summary: "it's not my cup of tea (expressions) → Business English" });
    expect((await call('get', '/vocabulary?q=cup').expect(200)).body.items).toHaveLength(0);

    const done = (await call('post', `/assistant/actions/${action.actionId}/confirm`).expect(200)).body;
    expect(done.status).toBe('executed');
    const entry = (await call('get', `/vocabulary/${done.result.entryId}`).expect(200)).body;
    expect(entry.collections.map((c: { id: string }) => c.id)).toEqual([business]);
    expect(entry.fieldSources.meaningEn).toBe('ai');
    expect((await call('post', `/assistant/actions/${action.actionId}/confirm`).expect(400)).body.error.code).toBe('ACTION_DECIDED');

    // A second identical proposal fails safely on confirm (duplicate), and cancel is final.
    const again = card(await ask(call, 'Add "it\'s not my cup of tea"'), 'action');
    expect((await call('post', `/assistant/actions/${again.actionId}/confirm`).expect(200)).body).toMatchObject({ status: 'failed', error: 'DUPLICATE_ENTRY' });
    const third = card(await ask(call, 'create a new collection "Negotiation"'), 'action');
    expect((await call('post', `/assistant/actions/${third.actionId}/cancel`).expect(200)).body.status).toBe('cancelled');
    expect(await prisma.collection.count({ where: { userId, name: 'Negotiation' } })).toBe(0);

    const audit = await prisma.assistantAction.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => `${a.tool}:${a.status}`)).toEqual(['create_entry:EXECUTED', 'create_entry:FAILED', 'create_collection:CANCELLED']);
  });

  it('uses the page the learner is on, and never touches another learner\'s data', async () => {
    const a = await signUp(app);
    const b = await signUp(app);
    const entry = (await a.call('post', '/vocabulary').send({ category: 'expressions', term: 'call it a day', data: {} }).expect(201)).body.id as string;
    const target = (await a.call('post', '/collections').send({ name: 'Work' }).expect(201)).body.id as string;

    const r = await ask(a.call, 'move this to work', { context: { path: `/notebook/${entry}`, entryId: entry } });
    const action = card(r, 'action');
    expect(action.summary).toBe('call it a day → Work');
    await b.call('post', `/assistant/actions/${action.actionId}/confirm`).expect(404);
    await b.call('get', `/assistant/conversations/${r.conversation.id}`).expect(404);
    await b.call('post', '/assistant/messages').send({ message: 'hi', conversationId: r.conversation.id }).expect(404);
    expect((await a.call('post', `/assistant/actions/${action.actionId}/confirm`).expect(200)).body.status).toBe('executed');
    expect((await a.call('get', `/vocabulary?collectionId=${target}`).expect(200)).body.items.map((i: { id: string }) => i.id)).toEqual([entry]);

    // Another learner's entry as "context" is ignored: no proposal is made for it.
    const rb = await ask(b.call, 'move this to work', { context: { path: `/notebook/${entry}`, entryId: entry } });
    expect(cardsOf(rb).some((c) => c.type === 'action')).toBe(false);

    // Links are validated too, and deleting a conversation keeps the audit trail.
    const link = cardsOf(await ask(a.call, 'start an overdue review')).find((c) => c.type === 'link');
    expect(link).toMatchObject({ kind: 'review', focus: 'overdue' });
    await a.call('delete', `/assistant/conversations/${r.conversation.id}`).expect(204);
    expect(await prisma.assistantAction.count({ where: { userId: a.userId, tool: 'add_to_collection', status: 'EXECUTED' } })).toBe(1);
  });

  it('counts toward the AI quota and validates input', async () => {
    const { call, userId } = await signUp(app);
    await call('post', '/assistant/messages').send({ message: '' }).expect(400);
    await call('post', '/assistant/messages').send({ message: 'hi', context: { path: 'javascript:alert(1)' } }).expect(400);
    await ask(call, 'what can you do?');
    expect(await prisma.aIRequest.count({ where: { userId, purpose: 'assistant.plan' } })).toBe(1);
    // "analyse" asks to read the results first: a second request answers with them.
    await ask(call, 'analyze my difficult items');
    expect(await prisma.aIRequest.count({ where: { userId, purpose: { startsWith: 'assistant.' } } })).toBe(3);
  });

  it('analyses recent reviews and builds a quiz answered with the practice endpoint (D-060)', async () => {
    const { call, userId } = await signUp(app);
    const vocabulary = app.get(VocabularyService);
    const learning = app.get(LearningService);
    const now = Date.now();
    const terms = ['put off', 'take up', 'give in', 'look after'];
    const ids: string[] = [];
    for (const t of terms) ids.push((await vocabulary.create(userId, { category: 'phrasal_verbs', term: t, data: { explanationEn: `meaning of ${t}`, example: `They ${t} things.` }, tags: [] }, new Date(now - 4 * 86_400_000))).id);
    await learning.submitReview({ userId, entryId: ids[0]!, outcome: 'forgotten', idempotencyKey: randomUUID(), now: new Date(now - 3 * 86_400_000) });
    await learning.submitReview({ userId, entryId: ids[0]!, outcome: 'difficult', idempotencyKey: randomUUID(), now: new Date(now - 2 * 86_400_000) });
    await learning.submitReview({ userId, entryId: ids[1]!, outcome: 'remembered', idempotencyKey: randomUUID(), now: new Date(now - 3 * 86_400_000) });

    const r = await ask(call, 'analyze my recent mistakes');
    const insights = card(r, 'insights');
    expect(insights).toMatchObject({ days: 30, reviews: 3, repeated: [{ term: 'put off', misses: 3 }] });
    expect(insights.recent.map((x: { outcome: string }) => x.outcome)).toEqual(['difficult', 'forgotten']);
    expect(await prisma.aIRequest.count({ where: { userId, purpose: 'assistant.answer' } })).toBe(1);

    const quiz = card(await ask(call, 'give me a quiz'), 'quiz');
    expect(quiz.mode).toBe('meaning_choice');
    expect(quiz.questions.length).toBe(4);
    const q = quiz.questions[0];
    const res = (await call('post', '/practice/answer').send({ entryId: q.entryId, mode: q.mode, choice: q.options[0] }).expect(200)).body;
    expect(typeof res.correct).toBe('boolean');
    // The quiz never touches the review schedule (D-028).
    expect(await prisma.reviewAttempt.count({ where: { userId } })).toBe(3);
  });

  it('moves, removes and updates only after confirmation, showing old and new values (D-060)', async () => {
    const { call, userId } = await signUp(app);
    const a = (await call('post', '/collections').send({ name: 'Friends' }).expect(201)).body.id as string;
    const b = (await call('post', '/collections').send({ name: 'Business' }).expect(201)).body.id as string;
    const entry = (await call('post', '/vocabulary').send({ category: 'expressions', term: 'touch base', data: { meaningEn: 'talk briefly' }, collectionIds: [a] }).expect(201)).body.id as string;
    const ctx = { context: { path: `/notebook/${entry}`, entryId: entry } };

    const move = card(await ask(call, 'move this from friends to business', ctx), 'action');
    expect(move.summary).toBe('touch base: Friends → Business');
    expect((await call('get', `/vocabulary/${entry}`).expect(200)).body.collections.map((c: { id: string }) => c.id)).toEqual([a]);
    await call('post', `/assistant/actions/${move.actionId}/confirm`).expect(200);
    expect((await call('get', `/vocabulary/${entry}`).expect(200)).body.collections.map((c: { id: string }) => c.id)).toEqual([b]);

    const upd = card(await ask(call, 'set the meaning of this to "contact someone briefly"', ctx), 'action');
    expect(upd.summary).toBe('touch base · meaningEn: “talk briefly” → “contact someone briefly”');
    expect((await call('get', `/vocabulary/${entry}`).expect(200)).body.data.meaningEn).toBe('talk briefly');
    expect((await call('post', `/assistant/actions/${upd.actionId}/confirm`).expect(200)).body.status).toBe('executed');
    const after = (await call('get', `/vocabulary/${entry}`).expect(200)).body;
    expect(after.data.meaningEn).toBe('contact someone briefly');
    expect(after.fieldSources.meaningEn).toBe('ai');
    const history = (await call('get', `/vocabulary/${entry}/history`).expect(200)).body;
    expect(JSON.stringify(history)).toContain('talk briefly');

    const rm = card(await ask(call, 'remove this from business', ctx), 'action');
    expect(rm.summary).toBe('touch base ✕ Business');
    await call('post', `/assistant/actions/${rm.actionId}/confirm`).expect(200);
    expect((await call('get', `/vocabulary/${entry}`).expect(200)).body.collections).toEqual([]);
    expect(await prisma.assistantAction.count({ where: { userId, status: 'EXECUTED', tool: { in: ['move_to_collection', 'update_entry', 'remove_from_collection'] } } })).toBe(3);
  });
});
