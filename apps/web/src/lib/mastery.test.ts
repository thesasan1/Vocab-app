import { masteryEvidenceSchema } from '@vocab/shared';
import { describe, expect, it } from 'vitest';
import { MASTERY_CHECKS, masterySentenceProblem } from './mastery';

describe('mastery evidence', () => {
  it('asks for a real sentence of at least three words', () => {
    expect(masterySentenceProblem('', 'figure out')).toMatch(/Write a sentence/);
    expect(masterySentenceProblem('figure out', 'figure out')).toMatch(/three words/);
    expect(masterySentenceProblem('Figure It Out', 'figure it out')).toMatch(/not just the term/);
    expect(masterySentenceProblem('I finally figured out the bug.', 'figure out')).toBeNull();
  });

  it('covers every boolean criterion in the shared schema', () => {
    const booleans = Object.entries(masteryEvidenceSchema.shape)
      .filter(([, v]) => v._def.typeName === 'ZodBoolean')
      .map(([k]) => k)
      .sort();
    expect(MASTERY_CHECKS.map((c) => c.name).sort()).toEqual(booleans);
  });
});
