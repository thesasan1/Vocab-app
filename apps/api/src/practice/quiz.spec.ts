import { blanked, buildQuiz, correctAnswer, eligible, type QuizEntry } from './quiz';

const e = (id: string, category: string, term: string, data: Record<string, unknown>): QuizEntry => ({ id, category, term, data });
const entries: QuizEntry[] = [
  e('1', 'expressions', 'a piece of cake', { meaningFa: 'خیلی آسان', example: 'The test was a piece of cake.' }),
  e('2', 'phrasal_verbs', 'put off', { meaningFa: 'به تعویق انداختن', example: 'Don’t put off your homework.' }),
  e('3', 'phrasal_verbs', 'give up', { meaningFa: 'تسلیم شدن', example: 'Never give up.' }),
  e('4', 'expressions', 'by and large', { meaningFa: 'روی‌هم‌رفته', example: 'By and large, it worked.' }),
  e('5', 'expressions', 'no details', {}),
  e('6', 'common_mistakes', 'I am boring in class.', { correctSentence: 'I am bored in class.' }),
];

describe('practice quiz', () => {
  it('knows which entries fit each mode', () => {
    expect(eligible(entries, 'meaning_choice').map((x) => x.id)).toEqual(['1', '2', '3', '4']);
    expect(eligible(entries, 'complete_sentence').map((x) => x.id)).toEqual(['1', '2', '3', '4']);
    expect(eligible(entries, 'correct_version').map((x) => x.id)).toEqual(['6']);
    expect(blanked(entries[3]!)).toBe('_____, it worked.');
    expect(correctAnswer(entries[5]!, 'correct_version')).toBe('I am bored in class.');
  });

  it('builds questions with the right answer and distinct distractors', () => {
    const qs = buildQuiz(entries, 'meaning_choice', 10);
    expect(qs).toHaveLength(4);
    for (const q of qs) {
      const entry = entries.find((x) => x.id === q.entryId)!;
      expect(q.options).toContain(correctAnswer(entry, 'meaning_choice'));
      expect(new Set(q.options).size).toBe(q.options.length);
      expect(q.optionsFa).toBe(true);
    }
    const cs = buildQuiz(entries, 'complete_sentence', 2);
    expect(cs).toHaveLength(2);
    expect(cs[0]!.prompt).toContain('_____');
    expect(buildQuiz(entries, 'correct_version', 5)[0]!.options.sort()).toEqual(['I am bored in class.', 'I am boring in class.']);
  });

  it('returns nothing when there are too few entries for good distractors', () => {
    expect(buildQuiz(entries.slice(0, 3), 'meaning_choice', 10)).toEqual([]);
  });
});
