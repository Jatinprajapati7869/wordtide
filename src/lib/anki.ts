import { hasReadings, type LanguagePack, type Variant } from './pack';
import { regionalForm, type Progress } from './swap';
import { localDayKey } from './activity';

function field(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replace(/^#/, '&#35;')
    .replaceAll('\t', '&#9;').replace(/\r\n|\r|\n/g, '<br>');
}

function guidFor(packId: string, source: string): string {
  return `wordtide:${packId}:${encodeURIComponent(source)}`;
}

function header(includeReading: boolean): string {
  const columns = includeReading ? 'guid\tFront\tReading\tBack\ttags' : 'guid\tFront\tBack\ttags';
  const tagsColumn = includeReading ? 5 : 4;
  return `#separator:tab\n#html:true\n#guid column:1\n#tags column:${tagsColumn}\n#columns:${columns}\n`;
}

/** Null when the current language has no exportable learning marks. */
export function ankiTextFor(pack: LanguagePack, progress: Progress, variant?: Variant): string | null {
  const includeReading = hasReadings(pack);
  const rows: string[] = [];
  for (const word of Object.keys(progress).sort()) {
    if (progress[word] !== 'learning') continue;
    const entry = pack.entries.get(word);
    if (!entry) continue;
    const { target } = regionalForm(pack, entry, variant);
    const guid = guidFor(pack.id, word);
    const tags = `wordtide ${pack.id} learning`;
    const cells = includeReading
      ? [guid, field(target), field(entry.reading ?? ''), field(word), tags]
      : [guid, field(target), field(word), tags];
    rows.push(cells.join('\t'));
  }
  return rows.length ? header(includeReading) + rows.join('\n') + '\n' : null;
}

export function ankiFileName(pack: string, now = new Date()): string {
  return `wordtide-anki-${pack}-${localDayKey(now)}.txt`;
}
