import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { PrismaService } from '../prisma/prisma.service';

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
});
