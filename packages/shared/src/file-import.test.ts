import { describe, expect, it } from 'vitest';
import { chunkText, csvText, importFormat, importText, subtitleText, titleFromFileName } from './file-import.js';

describe('file import (D-057)', () => {
  it('knows the supported formats and makes a title from the file name', () => {
    expect(importFormat('Friends.S01E03.en.SRT')).toBe('srt');
    expect(importFormat('notes.markdown')).toBe('md');
    expect(importFormat('report.pdf')).toBeNull();
    expect(importFormat('no-extension')).toBeNull();
    expect(titleFromFileName('Friends.S01E03.en.srt')).toBe('Friends S01E03');
    expect(titleFromFileName('C:\\subs\\The_Office_2x01.vtt')).toBe('The Office 2x01');
  });

  it('keeps only the spoken lines of SRT and WebVTT', () => {
    const srt = '\uFEFF1\n00:00:01,000 --> 00:00:02,500\n<i>We should put off</i>\nthe party.\n\n2\n00:00:03,000 --> 00:00:04,000\n[MUSIC]\n\n3\n00:00:05,000 --> 00:00:06,000\n- Let\'s hang out &amp; talk.\n';
    expect(importText('srt', srt)).toBe("We should put off the party.\nLet's hang out & talk.");
    const vtt = 'WEBVTT\nKind: captions\n\nNOTE a comment\nthat spans lines\n\ncue-1\n00:01.000 --> 00:02.000 align:start\n<v Ross>Break the ice.</v>\n\n00:02.000 --> 00:03.000\nBreak the ice.\n';
    expect(subtitleText(vtt)).toBe('Break the ice.');
  });

  it('reads CSV with quotes, commas inside cells, and semicolons', () => {
    expect(csvText('term,meaning\n"put off","to delay, postpone"\nbreak the ice,""\n')).toBe('term — meaning\nput off — to delay, postpone\nbreak the ice');
    expect(csvText('a;b\n"x ""quoted""";y')).toBe('a — b\nx "quoted" — y');
  });

  it('splits long text into parts at line boundaries', () => {
    const lines = Array.from({ length: 30 }, (_, i) => `Line ${i} `.padEnd(40, 'x'));
    const parts = chunkText(lines.join('\n'), 200);
    expect(parts.every((p) => p.length <= 200)).toBe(true);
    expect(parts.join('\n')).toBe(lines.join('\n'));
    expect(chunkText('short')).toEqual(['short']);
    expect(chunkText('a'.repeat(450), 200)).toHaveLength(3);
  });
});
