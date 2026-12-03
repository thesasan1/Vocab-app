import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { JobsService } from '../jobs/jobs.service';
import { StorageService } from '../storage/storage.service';

const SRT = `1
00:00:01,000 --> 00:00:03,000
<i>We should put off</i> the party.

2
00:00:04,000 --> 00:00:06,000
- Someone has to break the ice.
`;

async function signUp(app: INestApplication) {
  const password = 'correct horse battery';
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .set('X-Client-Type', 'native')
    .send({ email: `${randomUUID()}@example.com`, password, timezone: 'UTC' })
    .expect(201);
  const token = res.body.accessToken as string;
  const call = (method: 'get' | 'post' | 'delete', path: string) => request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
  return { call, password, userId: res.body.user.id as string };
}

/** A long subtitle file: about 58k characters, read in three parts; "put off" appears in every part. */
function longSubtitles() {
  const cues: string[] = [];
  for (let i = 0; i < 900; i++) {
    const line = i % 300 === 0 ? 'We should put off the trip until next week, honestly.' : i === 750 ? 'Let us just hang out at home tonight, shall we?' : `This is an ordinary line number ${i} with nothing to learn here.`;
    cues.push(`${i + 1}\n00:00:${String(i % 60).padStart(2, '0')},000 --> 00:00:${String(i % 60).padStart(2, '0')},900\n${line}\n`);
  }
  return cues.join('\n');
}

describe('File import (D-057)', () => {
  let app: INestApplication;
  let jobs: JobsService;
  let storage: StorageService;
  beforeAll(async () => {
    ({ app } = await createTestApp());
    jobs = app.get(JobsService);
    storage = app.get(StorageService);
  });
  afterAll(async () => app.close());

  it('imports a subtitle file: keeps the original, reads the dialogue, titles it from the file name', async () => {
    const { call, userId } = await signUp(app);
    const res = await call('post', '/capture/file').attach('file', Buffer.from(SRT), 'Friends.S01E03.en.srt').expect(202);
    expect(res.body.capture).toMatchObject({ kind: 'file', status: 'processing', sourceTitle: 'Friends S01E03', file: { name: 'Friends.S01E03.en.srt', format: 'srt', size: SRT.length }, progress: { done: 0, total: 1 } });
    await jobs.drain();
    const c = (await call('get', `/capture/${res.body.capture.id}`).expect(200)).body;
    expect(c).toMatchObject({ status: 'ready', itemCount: 2, progress: { done: 1, total: 1 } });
    const items = (await call('get', `/inbox?captureId=${c.id}`).expect(200)).body.items as { term: string; sentence: string }[];
    expect(items.map((i) => i.term)).toEqual(['put off', 'break the ice']);
    expect(items[0]!.sentence).toBe('We should put off the party.');
    expect((await storage.get(`users/${userId}/captures/${c.id}/original.srt`))!.toString()).toBe(SRT);
    // The same file again is recognised
    expect((await call('post', '/capture/file').attach('file', Buffer.from(SRT), 'copy.srt').expect(200)).body).toMatchObject({ reused: true, capture: { id: c.id } });
    // A chosen title wins over the file name
    const csv = await call('post', '/capture/file').field('sourceTitle', 'Work notes').attach('file', Buffer.from('term,example\n"come up with","We came up with a plan, finally."\n'), 'list.csv').expect(202);
    expect(csv.body.capture.sourceTitle).toBe('Work notes');
  });

  it('rejects files it cannot read', async () => {
    const { call } = await signUp(app);
    expect((await call('post', '/capture/file').expect(400)).body.error.code).toBe('FILE_REQUIRED');
    expect((await call('post', '/capture/file').attach('file', Buffer.from('%PDF-1.7'), 'doc.pdf').expect(415)).body.error.code).toBe('FILE_TYPE');
    expect((await call('post', '/capture/file').attach('file', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x01]), 'zip.txt').expect(400)).body.error.code).toBe('FILE_UNREADABLE');
    expect((await call('post', '/capture/file').attach('file', Buffer.from('1\n00:00:01,000 --> 00:00:02,000\n[MUSIC]\n'), 'empty.srt').expect(400)).body.error.code).toBe('FILE_EMPTY');
    await call('post', '/capture/file').attach('file', Buffer.alloc(1_000_001, 'a'), 'big.txt').expect(413);
    expect((await call('post', '/capture/file').attach('file', Buffer.from('word '.repeat(17_000)), 'long.txt').expect(413)).body.error.code).toBe('FILE_TOO_LONG');
    // Windows-1252 subtitles still read
    const latin = Buffer.from('We should put off the caf\xe9 visit.', 'latin1');
    const r = await call('post', '/capture/file').attach('file', latin, 'old.txt').expect(202);
    await jobs.drain();
    expect((await call('get', `/inbox?captureId=${r.body.capture.id}`).expect(200)).body.items[0].sentence).toBe('We should put off the café visit.');
  });

  it('reads a long file in parts, skips repeats across parts, and can be stopped and resumed', async () => {
    const { call } = await signUp(app);
    const res = await call('post', '/capture/file').attach('file', Buffer.from(longSubtitles()), 'Movie.srt').expect(202);
    expect(res.body.capture.progress).toEqual({ done: 0, total: 3 });
    const id = res.body.capture.id as string;
    await jobs.runOnce();
    let c = (await call('get', `/capture/${id}`).expect(200)).body;
    expect(c).toMatchObject({ status: 'processing', progress: { done: 1, total: 3 }, itemCount: 1 });

    c = (await call('post', `/capture/${id}/cancel`).expect(200)).body;
    expect(c.status).toBe('cancelled');
    await jobs.drain();
    expect((await call('get', `/capture/${id}`).expect(200)).body.progress.done).toBe(1);
    await call('post', `/capture/${id}/cancel`).expect(409);

    await call('post', `/capture/${id}/retry`).expect(202);
    await jobs.drain();
    c = (await call('get', `/capture/${id}`).expect(200)).body;
    expect(c).toMatchObject({ status: 'ready', progress: { done: 3, total: 3 }, itemCount: 2 });
    const items = (await call('get', `/inbox?captureId=${id}`).expect(200)).body.items as { term: string }[];
    expect(items.map((i) => i.term)).toEqual(['put off', 'hang out']);
  });

  it('deletes uploaded files with the account', async () => {
    const { call, userId, password } = await signUp(app);
    const res = await call('post', '/capture/file').attach('file', Buffer.from(SRT), 'a.srt').expect(202);
    const key = `users/${userId}/captures/${res.body.capture.id}/original.srt`;
    expect(await storage.get(key)).not.toBeNull();
    await call('delete', '/me').send({ password, confirm: 'DELETE' }).expect(204);
    expect(await storage.get(key)).toBeNull();
  });
});
