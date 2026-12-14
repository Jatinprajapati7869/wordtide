import { describe, expect, it } from 'vitest';
import { ankiTextFor } from '../src/lib/anki';
import { PACKS, type Entry, type LanguagePack } from '../src/lib/pack';

const header = '#separator:tab\n#html:true\n#tags column:3\n';

describe('Anki export', () => {
  it('sorts learning marks by English, skipping known and missing words', () => {
    const pack = PACKS['en-es'];
    expect(ankiTextFor(pack, { water: 'learning', absentmark: 'learning', book: 'known', apple: 'learning' }))
      .toBe(header + `${pack.entries.get('apple')?.target}\tapple\twordtide en-es\n${pack.entries.get('water')?.target}\twater\twordtide en-es\n`);
  });

  it('uses the selected Spanish and Portuguese regional translations', () => {
    expect(ankiTextFor(PACKS['en-es'], { computer: 'learning' }, 'latam'))
      .toBe(header + 'computadora\tcomputer\twordtide en-es\n');
    expect(ankiTextFor(PACKS['en-pt'], { bus: 'learning' }, 'pt'))
      .toBe(header + 'autocarro\tbus\twordtide en-pt\n');
  });

  it('adds Japanese kana only when a reading exists', () => {
    const pack = PACKS['en-ja'];
    const entry = [...pack.entries.values()].find((item) => item.reading)!;
    const without = [...pack.entries.values()].find((item) => !item.reading)!;
    expect(ankiTextFor(pack, { [entry.source]: 'learning' }))
      .toBe(header + `${entry.target}<br>${entry.reading}\t${entry.source}\twordtide en-ja\n`);
    expect(ankiTextFor(pack, { [without.source]: 'learning' }))
      .toBe(header + `${without.target}\t${without.source}\twordtide en-ja\n`);
  });

  it('keeps special characters inside their own fields, with literal HTML escaped', () => {
    const entry: Entry = { source: 'a\tb\nc', target: '#<&>"\td\r\ne\rf', level: 1, partOfSpeech: 'noun' };
    const pack: LanguagePack = { ...PACKS['en-es'], entries: new Map([[entry.source, entry]]) };
    expect(ankiTextFor(pack, { [entry.source]: 'learning' }))
      .toBe(header + '&#35;&lt;&amp;&gt;&quot;&#9;d<br>e<br>f\ta&#9;b<br>c\twordtide en-es\n');
  });

  it('does not offer an empty export', () => {
    expect(ankiTextFor(PACKS['en-es'], { book: 'known', absentmark: 'learning' })).toBeNull();
    expect(ankiTextFor(PACKS['en-es'], {})).toBeNull();
  });
});
