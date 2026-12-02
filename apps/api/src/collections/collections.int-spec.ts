import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { COLLECTION_MAX_DEPTH } from '@vocab/shared';
import { createTestApp } from '../../test/app';
import { PrismaService } from '../prisma/prisma.service';

describe('Collections, memberships and occurrences (HTTP, PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
  });
  afterAll(async () => app.close());

  async function signUp() {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .set('X-Client-Type', 'native')
      .send({ email: `${randomUUID()}@example.com`, password: 'correct horse battery', timezone: 'UTC' })
      .expect(201);
    const token = res.body.accessToken as string;
    const call = (method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string) => request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
    const collection = async (name: string, parentId?: string) => (await call('post', '/collections').send({ name, parentId }).expect(201)).body as { id: string; depth: number };
    const entry = async (term: string, extra: Record<string, unknown> = {}) =>
      (await call('post', '/vocabulary').send({ category: 'phrasal_verbs', term, data: { meaningFa: 'معنی' }, ...extra }).expect(201)).body as { id: string };
    return { userId: res.body.user.id as string, call, collection, entry };
  }

  it('builds a tree with breadcrumbs, children and counts', async () => {
    const { call, collection, entry } = await signUp();
    const friends = await collection('Friends');
    const s1 = await collection('Season 1', friends.id);
    const e2 = await collection('Episode 2', s1.id);
    expect(e2.depth).toBe(2);
    const a = await entry('get along with', { collectionIds: [e2.id] });
    const b = await entry('hang out');
    await call('post', `/collections/${s1.id}/entries`).send({ entryIds: [b.id, a.id] }).expect(200);

    const list = (await call('get', '/collections').expect(200)).body as { id: string; entryCount: number; totalCount: number }[];
    const by = (id: string) => list.find((c) => c.id === id)!;
    expect(by(friends.id)).toMatchObject({ entryCount: 0, totalCount: 2 });
    expect(by(s1.id)).toMatchObject({ entryCount: 2, totalCount: 2 });
    expect(by(e2.id)).toMatchObject({ entryCount: 1, totalCount: 1 });

    const detail = (await call('get', `/collections/${e2.id}`).expect(200)).body;
    expect(detail.breadcrumbs.map((x: { name: string }) => x.name)).toEqual(['Friends', 'Season 1']);
    expect(detail.stats.byCategory).toEqual({ phrasal_verbs: 1 });
    expect((await call('get', `/collections/${friends.id}`).expect(200)).body.children.map((x: { name: string }) => x.name)).toEqual(['Season 1']);

    // One entry, two collections, one record; trails name the whole path.
    const cols = (await call('get', `/vocabulary/${a.id}`).expect(200)).body.collections as { trail: string[] }[];
    expect(cols.map((c) => c.trail.join(' › ')).sort()).toEqual(['Friends › Season 1', 'Friends › Season 1 › Episode 2']);
    expect(await prisma.vocabularyEntry.count({ where: { term: 'get along with', userId: (await prisma.collection.findUniqueOrThrow({ where: { id: friends.id } })).userId } })).toBe(1);

    // Notebook filter: nested by default, or only direct members.
    const nested = (await call('get', `/vocabulary?collectionId=${friends.id}`).expect(200)).body.items.map((i: { term: string }) => i.term).sort();
    expect(nested).toEqual(['get along with', 'hang out']);
    expect((await call('get', `/vocabulary?collectionId=${friends.id}&nested=false`).expect(200)).body.items).toEqual([]);
  });

  it('rejects duplicate sibling names, cycles and too-deep trees', async () => {
    const { call, collection } = await signUp();
    const root = await collection('Books');
    await collection('Atomic Habits', root.id);
    const dup = await call('post', '/collections').send({ name: 'atomic habits', parentId: root.id }).expect(409);
    expect(dup.body.error.code).toBe('COLLECTION_NAME_TAKEN');
    await collection('Atomic Habits'); // same name elsewhere is fine

    const child = await collection('Part 1', root.id);
    const cycle = await call('patch', `/collections/${root.id}`).send({ parentId: child.id }).expect(400);
    expect(cycle.body.error.code).toBe('COLLECTION_CYCLE');
    await call('patch', `/collections/${root.id}`).send({ parentId: root.id }).expect(400);

    let parent = root.id;
    for (let i = 1; i < COLLECTION_MAX_DEPTH; i++) parent = (await collection(`L${i}`, parent)).id;
    const deep = await call('post', '/collections').send({ name: 'too deep', parentId: parent }).expect(400);
    expect(deep.body.error.code).toBe('COLLECTION_TOO_DEEP');
  });

  it('moves a subtree with its paths and depths, and reorders siblings', async () => {
    const { call, collection } = await signUp();
    const a = await collection('A');
    const b = await collection('B');
    const a1 = await collection('A1', a.id);
    const a11 = await collection('A11', a1.id);
    await call('patch', `/collections/${a1.id}`).send({ parentId: b.id, name: 'Moved' }).expect(200);
    const moved = await prisma.collection.findUniqueOrThrow({ where: { id: a11.id } });
    expect(moved.path).toBe(`${b.id}/${a1.id}/${a11.id}`);
    expect(moved.depth).toBe(2);
    await call('patch', `/collections/${a1.id}`).send({ parentId: null }).expect(200);
    expect((await prisma.collection.findUniqueOrThrow({ where: { id: a11.id } })).depth).toBe(1);

    const c = await collection('C');
    await call('post', '/collections/reorder').send({ parentId: null, orderedIds: [c.id, a1.id, b.id, a.id] }).expect(200);
    const roots = (await call('get', '/collections').expect(200)).body.filter((x: { parentId: string | null }) => x.parentId === null);
    expect(roots.map((x: { name: string }) => x.name)).toEqual(['C', 'Moved', 'B', 'A']);
    await call('post', '/collections/reorder').send({ parentId: null, orderedIds: [c.id] }).expect(400);
  });

  it('archives and restores; deleting keeps the entries and their history', async () => {
    const { call, collection, entry } = await signUp();
    const top = await collection('Travel');
    const sub = await collection('Airports', top.id);
    const e = await entry('check in', { collectionIds: [sub.id] });

    await call('post', `/collections/${top.id}/archive`).expect(200);
    const visible = (await call('get', '/collections').expect(200)).body.map((x: { id: string }) => x.id);
    expect(visible).not.toContain(top.id);
    expect(visible).not.toContain(sub.id);
    expect((await call('get', '/collections?archived=include').expect(200)).body).toHaveLength(2);
    await call('post', `/collections/${top.id}/restore`).expect(200);

    const del = await call('delete', `/collections/${top.id}`).expect(200);
    expect(del.body).toEqual({ deletedCollections: 2 });
    const kept = (await call('get', `/vocabulary/${e.id}`).expect(200)).body;
    expect(kept.collections).toEqual([]);
    expect((await call('get', `/vocabulary/${e.id}/history`).expect(200)).body.events.length).toBeGreaterThan(0);
  });

  it('keeps several contexts for one entry, with sources found again by title', async () => {
    const { call, collection, entry } = await signUp();
    const ep3 = await collection('Episode 3');
    const e = await entry('look forward to');
    const first = await call('post', `/vocabulary/${e.id}/occurrences`)
      .send({ sentence: 'I’m looking forward to it.', source: { title: 'Friends', kind: 'manual' }, locator: { season: 1, episode: 3, timestamp: 754 }, collectionId: ep3.id })
      .expect(201);
    expect(first.body).toMatchObject({ source: { title: 'Friends' }, locator: { season: 1, episode: 3, timestamp: 754 }, collection: { id: ep3.id } });
    await call('post', `/vocabulary/${e.id}/occurrences`).send({ sentence: 'Looking forward to the trip.', source: { title: 'friends' } }).expect(201);
    await call('post', `/vocabulary/${e.id}/occurrences`).send({}).expect(400);

    const list = (await call('get', `/vocabulary/${e.id}/occurrences`).expect(200)).body;
    expect(list).toHaveLength(2);
    expect(new Set(list.map((o: { source: { id: string } }) => o.source.id)).size).toBe(1);
    expect((await call('get', '/sources').expect(200)).body).toEqual([expect.objectContaining({ title: 'Friends', occurrences: 2 })]);
    // A context inside a collection puts the entry in it.
    expect((await call('get', `/vocabulary/${e.id}`).expect(200)).body).toMatchObject({ occurrenceCount: 2, collections: [expect.objectContaining({ id: ep3.id })] });

    await call('delete', `/vocabulary/${e.id}/occurrences/${first.body.id}`).expect(204);
    await call('delete', `/vocabulary/${e.id}/occurrences/${first.body.id}`).expect(404);
  });

  it('sets an entry’s collections in one call', async () => {
    const { call, collection, entry } = await signUp();
    const x = await collection('X');
    const y = await collection('Y');
    const e = await entry('give up', { collectionIds: [x.id] });
    const res = await call('put', `/vocabulary/${e.id}/collections`).send({ collectionIds: [y.id] }).expect(200);
    expect(res.body.map((c: { id: string }) => c.id)).toEqual([y.id]);
    await call('post', `/collections/${y.id}/entries/remove`).send({ entryIds: [e.id] }).expect(200);
    expect((await call('get', `/vocabulary/${e.id}/collections`).expect(200)).body).toEqual([]);
  });

  it('keeps every user’s collections and entries apart', async () => {
    const alice = await signUp();
    const bob = await signUp();
    const mine = await alice.collection('Private');
    const aliceEntry = await alice.entry('carry on');
    const bobEntry = await bob.entry('carry out');

    await bob.call('get', `/collections/${mine.id}`).expect(404);
    await bob.call('patch', `/collections/${mine.id}`).send({ name: 'hacked' }).expect(404);
    await bob.call('delete', `/collections/${mine.id}`).expect(404);
    await bob.call('post', `/collections/${mine.id}/entries`).send({ entryIds: [bobEntry.id] }).expect(404);
    await bob.call('post', '/collections').send({ name: 'Child', parentId: mine.id }).expect(404);
    await bob.call('get', `/vocabulary?collectionId=${mine.id}`).expect(404);
    await bob.call('put', `/vocabulary/${bobEntry.id}/collections`).send({ collectionIds: [mine.id] }).expect(404);
    await bob.call('post', `/vocabulary/${aliceEntry.id}/occurrences`).send({ sentence: 'x' }).expect(404);
    // Alice can't add Bob's entry to her own collection either.
    await alice.call('post', `/collections/${mine.id}/entries`).send({ entryIds: [bobEntry.id] }).expect(404);
    expect((await bob.call('get', '/collections').expect(200)).body).toEqual([]);
  });
});
