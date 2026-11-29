import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { PrismaService } from '../prisma/prisma.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';

describe('Practice (HTTP, PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let vocabulary: VocabularyService;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
    vocabulary = app.get(VocabularyService);
  });
  afterAll(async () => app.close());

  async function signUp() {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .set('X-Client-Type', 'native')
      .send({ email: `${randomUUID()}@example.com`, password: 'correct horse battery', timezone: 'UTC' })
      .expect(201);
    const userId = res.body.user.id as string;
    const call = (method: 'get' | 'post', path: string) => request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${res.body.accessToken}`);
    return { userId, call };
  }

  it('builds quizzes from the learner’s own entries, checks answers server-side, and leaves the schedule alone', async () => {
    const { userId, call } = await signUp();
    const terms = ['put off', 'give up', 'look after', 'run into'];
    const ids: string[] = [];
    for (const [i, term] of terms.entries()) ids.push((await vocabulary.create(userId, { category: 'phrasal_verbs', term, data: { meaningFa: `معنی ${i}`, example: `We had to ${term} the plan.` }, tags: [] })).id);
    await vocabulary.create(userId, { category: 'common_mistakes', term: 'He go home.', data: { correctSentence: 'He goes home.' }, tags: [] });

    const modes = (await call('get', '/practice/modes').expect(200)).body;
    expect(modes).toEqual([
      { mode: 'meaning_choice', available: 4, minimum: 4 },
      { mode: 'complete_sentence', available: 4, minimum: 4 },
      { mode: 'correct_version', available: 1, minimum: 1 },
      { mode: 'sentence', available: 5, minimum: 1 },
    ]);

    const quiz = (await call('get', '/practice/quiz?mode=meaning_choice&count=3').expect(200)).body;
    expect(quiz.questions).toHaveLength(3);
    const q = quiz.questions[0];
    expect(q.options).toHaveLength(4);
    expect(q).not.toHaveProperty('answer');

    const idx = ids.indexOf(q.entryId);
    const right = (await call('post', '/practice/answer').send({ entryId: q.entryId, mode: 'meaning_choice', choice: `معنی ${idx}` }).expect(200)).body;
    expect(right).toEqual({ correct: true, correctAnswer: `معنی ${idx}` });
    const wrong = (await call('post', '/practice/answer').send({ entryId: q.entryId, mode: 'meaning_choice', choice: 'nope' }).expect(200)).body;
    expect(wrong.correct).toBe(false);

    const cs = (await call('get', '/practice/quiz?mode=complete_sentence&count=1').expect(200)).body.questions[0];
    expect(cs.prompt).toMatch(/We had to _____ the plan\./);

    expect(await prisma.practiceAttempt.count({ where: { userId } })).toBe(2);
    expect(await prisma.reviewAttempt.count({ where: { userId } })).toBe(0);
    const schedule = await prisma.reviewSchedule.findUniqueOrThrow({ where: { entryId: q.entryId } });
    expect(schedule.stage).toBe(1);
  });

  it('refuses other users’ entries, inapplicable modes and bad input', async () => {
    const a = await signUp();
    const b = await signUp();
    const entry = await vocabulary.create(a.userId, { category: 'common_mistakes', term: 'She don’t know.', data: { correctSentence: 'She doesn’t know.' }, tags: [] });
    await b.call('post', '/practice/answer').send({ entryId: entry.id, mode: 'correct_version', choice: 'x' }).expect(404);
    const r = await a.call('post', '/practice/answer').send({ entryId: entry.id, mode: 'meaning_choice', choice: 'x' }).expect(400);
    expect(r.body.error.code).toBe('MODE_NOT_APPLICABLE');
    await a.call('get', '/practice/quiz?mode=guess').expect(400);
    await a.call('get', '/practice/quiz?mode=meaning_choice&count=50').expect(400);
    expect((await a.call('get', '/practice/quiz?mode=meaning_choice').expect(200)).body.questions).toEqual([]);
  });

  it('gives AI feedback on the learner’s own sentence in their explanation language, and records it', async () => {
    const { userId, call } = await signUp();
    const entry = await vocabulary.create(userId, { category: 'phrasal_verbs', term: 'put off', data: {}, tags: [] });
    const good = (await call('post', '/practice/sentence').send({ entryId: entry.id, sentence: 'We put off the trip until May.' }).expect(200)).body;
    expect(good).toMatchObject({ verdict: 'correct', corrected: 'We put off the trip until May.', mock: true });

    await prisma.userSettings.update({ where: { userId }, data: { explanationLanguage: 'fa' } });
    const bad = (await call('post', '/practice/sentence').send({ entryId: entry.id, sentence: 'We delayed the trip.' }).expect(200)).body;
    expect(bad.verdict).toBe('incorrect');
    expect(bad.explanation).toMatch(/[\u0600-\u06FF]/);

    const rows = await prisma.practiceAttempt.findMany({ where: { userId, mode: 'SENTENCE' }, orderBy: { createdAt: 'asc' } });
    expect(rows.map((r) => r.correct)).toEqual([true, false]);
    expect(rows[1]!.sentence).toBe('We delayed the trip.');
    expect(await prisma.aIRequest.count({ where: { userId, purpose: 'practice.sentence', status: 'SUCCEEDED' } })).toBe(2);
    expect(await prisma.reviewAttempt.count({ where: { userId } })).toBe(0);

    await call('post', '/practice/sentence').send({ entryId: entry.id, sentence: 'x' }).expect(400);
    const other = await signUp();
    await other.call('post', '/practice/sentence').send({ entryId: entry.id, sentence: 'Hello there friend.' }).expect(404);
  });
});
