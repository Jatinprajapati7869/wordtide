import type { LanguagePack, Variant } from './pack';
import { regionalForm, type Progress } from './swap';

const HEADER = '#separator:tab\n#html:true\n#tags column:3\n';

function field(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replace(/^#/, '&#35;')
    .replaceAll('\t', '&#9;').replace(/\r\n|\r|\n/g, '<br>');
}

/** Null when the current language has no exportable learning marks. */
export function ankiTextFor(pack: LanguagePack, progress: Progress, variant?: Variant): string | null {
  const rows: string[] = [];
  for (const word of Object.keys(progress).sort()) {
    if (progress[word] !== 'learning') continue;
    const entry = pack.entries.get(word);
    if (!entry) continue;
    const { target } = regionalForm(pack, entry, variant);
    const reading = pack.id === 'en-ja' && entry.reading ? '<br>' + field(entry.reading) : '';
    rows.push([field(target) + reading, field(word), `wordtide ${pack.id}`].join('\t'));
  }
  return rows.length ? HEADER + rows.join('\n') + '\n' : null;
}
