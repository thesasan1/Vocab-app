import { describe, expect, it } from 'vitest';
import { chunkText, csvText, docxText, importFormat, importText, isDocumentFormat, pdfText, subtitleText, titleFromFileName, xlsxText } from './file-import.js';

describe('file import (D-057)', () => {
  it('knows the supported formats and makes a title from the file name', () => {
    expect(importFormat('Friends.S01E03.en.SRT')).toBe('srt');
    expect(importFormat('notes.markdown')).toBe('md');
    expect(importFormat('report.odt')).toBeNull();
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

describe('document text (D-058)', () => {
  it('reads Word paragraphs, tabs, breaks and entities', () => {
    const xml =
      '<w:document><w:body><w:p><w:r><w:t>We should </w:t></w:r><w:r><w:t xml:space="preserve">put off</w:t></w:r><w:r><w:tab/><w:t>the party &amp; more.</w:t></w:r></w:p>' +
      '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Break the ice</w:t><w:br/><w:t>&#8212; nicely</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>';
    expect(docxText(xml)).toBe('We should put off the party & more.\nBreak the ice\n— nicely');
  });

  it('reads Excel text cells across sheets and skips numbers', () => {
    const shared = '<sst><si><t>term</t></si><si><r><t>put </t></r><r><t>off</t></r></si><si><t>to delay</t></si></sst>';
    const s1 = '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>12</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" t="s"><v>2</v></c><c r="C2"/></row></sheetData></worksheet>';
    const s2 = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>call it a day</t></is></c><c r="B1" t="str"><f>A1</f><v>x &lt; y</v></c></row></sheetData></worksheet>';
    expect(xlsxText(shared, [s1, s2])).toBe('term\nput off — to delay\ncall it a day — x < y');
  });

  it('cleans PDF pages: page numbers and hyphenated line ends', () => {
    expect(pdfText(['We should post-\npone it and put off\nthe party.\n12', 'Page 2 of 3\nBreak the ice.'])).toBe('We should postpone it and put off\nthe party.\n\nBreak the ice.');
  });

  it('knows which formats are documents', () => {
    expect(importFormat('Lesson 3.DOCX')).toBe('docx');
    expect(isDocumentFormat('pdf')).toBe(true);
    expect(isDocumentFormat('srt')).toBe(false);
  });
});
