import { describe, expect, it } from 'vitest';
import { heuristicCollectionSuggestion, parseSourceTitle, validateCollectionSuggestion, type TreeNode } from './collection-suggestions.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const tree: TreeNode[] = [
  { id: id(1), name: 'Friends', parentId: null },
  { id: id(2), name: 'Season 1', parentId: id(1) },
  { id: id(3), name: 'Episode 3', parentId: id(2) },
  { id: id(4), name: 'Business English', parentId: null },
  { id: id(5), name: 'Negotiation', parentId: id(4) },
];

describe('collection suggestions (D-056)', () => {
  it('reads seasons, episodes and chapters from a source title', () => {
    expect(parseSourceTitle('Friends S01E03')).toEqual({ base: 'Friends', season: 1, episode: 3 });
    expect(parseSourceTitle('Friends – Season 2 Episode 10')).toEqual({ base: 'Friends', season: 2, episode: 10 });
    expect(parseSourceTitle('Friends 1x05')).toEqual({ base: 'Friends', season: 1, episode: 5 });
    expect(parseSourceTitle('Atomic Habits, Chapter 5')).toEqual({ base: 'Atomic Habits', chapter: 5 });
    expect(parseSourceTitle('The Office')).toEqual({ base: 'The Office' });
  });

  it('finds the episode, or proposes only the missing part of the chain', () => {
    expect(heuristicCollectionSuggestion(tree, { sourceTitle: 'Friends S01E03' })).toEqual({ existing: [{ collectionId: id(3), confidence: 0.95, reason: 'Matches the source' }], create: null });
    const s = heuristicCollectionSuggestion(tree, { sourceTitle: 'friends s01e04' });
    expect(s.existing[0]!.collectionId).toBe(id(2));
    expect(s.create).toEqual({ parentId: id(2), names: ['Episode 4'] });
    expect(heuristicCollectionSuggestion(tree, { sourceTitle: 'Breaking Bad S02E01' }).create).toEqual({ parentId: null, names: ['Breaking Bad', 'Season 2', 'Episode 1'] });
  });

  it('suggests collections named in the text, at most three', () => {
    const s = heuristicCollectionSuggestion(tree, { text: 'Notes from my negotiation class.' });
    expect(s).toEqual({ existing: [{ collectionId: id(5), confidence: 0.6, reason: 'Named in the text' }], create: null });
    expect(heuristicCollectionSuggestion([], { text: 'hello' })).toEqual({ existing: [], create: null });
  });

  it('drops unknown collections, keeps the best three, and never re-creates existing names', () => {
    const v = validateCollectionSuggestion(
      {
        existing: [
          { id: 'not-mine', confidence: 1, reason: 'x' },
          { id: id(5), confidence: 0.4, reason: 'a' },
          { id: id(4), confidence: 0.9, reason: 'b' },
          { id: id(4), confidence: 0.9, reason: 'dup' },
        ],
        create: { parentId: null, names: ['Friends', 'Season 1', 'Episode 9'] },
      },
      tree,
    );
    expect(v!.existing.map((e) => e.collectionId)).toEqual([id(2), id(4), id(5)]);
    expect(v!.create).toEqual({ parentId: id(2), names: ['Episode 9'] });
    expect(validateCollectionSuggestion({ existing: [], create: null }, tree)).toBeNull();
    expect(validateCollectionSuggestion({ nope: true }, tree)).toBeNull();
    expect(validateCollectionSuggestion({ existing: [], create: { parentId: 'unknown', names: ['New'] } }, tree)!.create).toEqual({ parentId: null, names: ['New'] });
  });
});
