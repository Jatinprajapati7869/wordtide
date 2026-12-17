import { describe, expect, it } from 'vitest';
import { ankiTextFor } from '../src/lib/anki';
import { PACKS, type Entry, type LanguagePack } from '../src/lib/pack';

function parseAnki(text: string): { headers: Record<string, string>; notes: Record<string, string>[] } {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const headers: Record<string, string> = {};
  let index = 0;
  for (; index < lines.length; index++) {
    const line = lines[index]!;
    if (!line.startsWith('#')) break;
    const colon = line.indexOf(':');
    headers[line.slice(1, colon)] = line.slice(colon + 1);
  }
  const columns = (headers.columns ?? '').split('\t');
  const notes = lines.slice(index).map((line) => {
    const cells = line.split('\t');
    expect(cells).toHaveLength(columns.length);
    return Object.fromEntries(columns.map((name, column) => [name, cells[column] ?? '']));
  });
  return { headers, notes };
}

function decodeField(text: string): string {
  return text.replaceAll('<br>', '\n').replaceAll('&#9;', '\t').replaceAll('&#35;', '#')
    .replaceAll('&quot;', '"').replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&');
}

describe('Anki export', () => {
  it('sorts learning marks by English, skipping known and missing words', () => {
    const pack = PACKS['en-es'];
    const { headers, notes } = parseAnki(ankiTextFor(pack, {
      water: 'learning', absentmark: 'learning', book: 'known', apple: 'learning',
    })!);
    expect(headers).toMatchObject({
      separator: 'tab', html: 'true', 'guid column': '1', 'tags column': '4',
      columns: 'guid\tFront\tBack\ttags',
    });
    expect(notes.map((note) => note.Back)).toEqual(['apple', 'water']);
    expect(notes[0]).toMatchObject({
      guid: 'wordtide:en-es:apple',
      Front: pack.entries.get('apple')?.target,
      Back: 'apple',
      tags: 'wordtide en-es learning',
    });
    expect(notes[1]).toMatchObject({
      guid: 'wordtide:en-es:water',
      Front: pack.entries.get('water')?.target,
      Back: 'water',
      tags: 'wordtide en-es learning',
    });
  });

  it('uses the selected Spanish and Portuguese regional translations', () => {
    const spanish = parseAnki(ankiTextFor(PACKS['en-es'], { computer: 'learning' }, 'latam')!);
    expect(spanish.notes).toEqual([{
      guid: 'wordtide:en-es:computer',
      Front: 'computadora',
      Back: 'computer',
      tags: 'wordtide en-es learning',
    }]);
    const portuguese = parseAnki(ankiTextFor(PACKS['en-pt'], { bus: 'learning' }, 'pt')!);
    expect(portuguese.notes).toEqual([{
      guid: 'wordtide:en-pt:bus',
      Front: 'autocarro',
      Back: 'bus',
      tags: 'wordtide en-pt learning',
    }]);
  });

  it('keeps the same guid when the regional translation changes, so a later import updates the note', () => {
    const spain = parseAnki(ankiTextFor(PACKS['en-es'], { computer: 'learning' }, 'es')!);
    const latam = parseAnki(ankiTextFor(PACKS['en-es'], { computer: 'learning' }, 'latam')!);
    expect(spain.notes[0]?.guid).toBe(latam.notes[0]?.guid);
    expect(spain.notes[0]?.Front).not.toBe(latam.notes[0]?.Front);
  });

  it('gives each pack its own guid for the same English word', () => {
    const spanish = parseAnki(ankiTextFor(PACKS['en-es'], { water: 'learning' })!);
    const french = parseAnki(ankiTextFor(PACKS['en-fr'], { water: 'learning' })!);
    expect(spanish.notes[0]?.guid).toBe('wordtide:en-es:water');
    expect(french.notes[0]?.guid).toBe('wordtide:en-fr:water');
  });

  it('puts Japanese kana in its own field, empty when the word has none', () => {
    const pack = PACKS['en-ja'];
    const entry = [...pack.entries.values()].find((item) => item.reading)!;
    const without = [...pack.entries.values()].find((item) => !item.reading)!;
    const withReading = parseAnki(ankiTextFor(pack, { [entry.source]: 'learning' })!);
    expect(withReading.headers).toMatchObject({
      'guid column': '1', 'tags column': '5', columns: 'guid\tFront\tReading\tBack\ttags',
    });
    expect(withReading.notes[0]).toMatchObject({
      guid: `wordtide:en-ja:${entry.source}`,
      Front: entry.target,
      Reading: entry.reading,
      Back: entry.source,
      tags: 'wordtide en-ja learning',
    });
    expect(withReading.notes[0]?.Front).not.toContain('<br>');
    const noReading = parseAnki(ankiTextFor(pack, { [without.source]: 'learning' })!);
    expect(noReading.notes[0]).toMatchObject({
      guid: `wordtide:en-ja:${without.source}`,
      Front: without.target,
      Reading: '',
      Back: without.source,
      tags: 'wordtide en-ja learning',
    });
  });

  it('keeps special characters inside their own fields, with literal HTML escaped', () => {
    const entry: Entry = { source: 'a\tb\nc', target: '#<&>"\td\r\ne\rf', level: 1, partOfSpeech: 'noun' };
    const pack: LanguagePack = { ...PACKS['en-es'], entries: new Map([[entry.source, entry]]) };
    const { headers, notes } = parseAnki(ankiTextFor(pack, { [entry.source]: 'learning' })!);
    expect(headers['tags column']).toBe('4');
    expect(notes).toHaveLength(1);
    const note = notes[0]!;
    const front = note.Front ?? '';
    const back = note.Back ?? '';
    expect(note.guid).toBe(`wordtide:en-es:${encodeURIComponent(entry.source)}`);
    expect(note.guid).not.toMatch(/[\t\n"]/);
    expect(front).toBe('&#35;&lt;&amp;&gt;&quot;&#9;d<br>e<br>f');
    expect(back).toBe('a&#9;b<br>c');
    expect(decodeField(front)).toBe('#<&>"\td\ne\nf');
    expect(decodeField(back)).toBe('a\tb\nc');
    expect((note.tags ?? '').split(' ')).toEqual(['wordtide', 'en-es', 'learning']);
  });

  it('does not offer an empty export', () => {
    expect(ankiTextFor(PACKS['en-es'], { book: 'known', absentmark: 'learning' })).toBeNull();
    expect(ankiTextFor(PACKS['en-es'], {})).toBeNull();
  });
});
