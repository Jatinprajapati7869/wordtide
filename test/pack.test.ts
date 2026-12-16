import { describe, expect, it } from 'vitest';
import enDe from '../src/packs/en-de.json';
import enEs from '../src/packs/en-es.json';
import enFr from '../src/packs/en-fr.json';
import enIt from '../src/packs/en-it.json';
import enJa from '../src/packs/en-ja.json';
import enPt from '../src/packs/en-pt.json';
import { LEVELS, loadEntries, PACKS, type PackId } from '../src/lib/pack';
// @ts-expect-error scripts are plain JS; vitest loads them in Node
import { packKeyFiles, packKeyList } from '../scripts/write-pack-keys.mjs';
import { createPlanner } from '../src/lib/swap';
import variantFile from '../scripts/en-es-variants.json';

/** Runs the pack script. Node builtins stay unimported: the project has no Node type package. */
function python(code: string): string {
  const node = globalThis as {
    process?: {
      getBuiltinModule?: (id: string) => {
        execFileSync: (file: string, args: readonly string[], options: { encoding: 'utf-8' }) => string;
      };
    };
  };
  const execFileSync = node.process?.getBuiltinModule?.('child_process')?.execFileSync;
  if (!execFileSync) throw new Error('The variant build check runs under Node.');
  return execFileSync('python3', ['-c', code], { encoding: 'utf-8' });
}

const pack = PACKS['en-es'];
const swap = (text: string) =>
  createPlanner(pack, { level: 1, progress: { staff: 'learning', feel: 'learning', nut: 'learning' }, density: 'high' })(text).map((s) => s.shown);

const BUNDLED_POS = ['noun', 'adjective'] as const;

const row = (over: Record<string, unknown> = {}) => ({
  source: 'house',
  target: 'casa',
  level: 1,
  partOfSpeech: 'noun',
  ...over,
});

describe('loadEntries', () => {
  it('skips a malformed or incomplete row instead of throwing', () => {
    const rows = [null, { source: 'dog' }, row({ source: 'House' }), row({ partOfSpeech: 'adverb' }), row()];
    expect(() => loadEntries(rows)).not.toThrow();
    expect([...loadEntries(rows).keys()]).toEqual(['house']);
  });

  it('keeps the first row when the same English word appears twice', () => {
    const entries = loadEntries([row(), row({ target: 'hogar', level: 2 })]);
    expect(entries.size).toBe(1);
    expect(entries.get('house')).toMatchObject({ target: 'casa', level: 1 });
  });

  it('skips a row whose target is empty', () => {
    const entries = loadEntries([row({ target: '' }), row({ source: 'dog', target: 'perro' })]);
    expect(entries.has('house')).toBe(false);
    expect(entries.get('dog')?.target).toBe('perro');
  });

  it('skips a row whose level is not a whole number from 1 to 6', () => {
    const rows = [
      row({ source: 'zero', level: 0 }),
      row({ source: 'seven', level: 7 }),
      row({ source: 'half', level: 1.5 }),
      row({ source: 'text', level: '1' }),
      row(),
    ];
    expect([...loadEntries(rows).keys()]).toEqual(['house']);
  });

  it('drops a reading unless the pack asked to keep them', () => {
    const withReading = row({ target: '家', reading: 'いえ' });
    expect(loadEntries([withReading]).get('house')?.reading).toBeUndefined();
    expect(loadEntries([withReading], { readings: true }).get('house')?.reading).toBe('いえ');
  });

  it('rejects a regional variety the pack does not offer', () => {
    const spanish = ['es', 'latam'] as const;
    expect(loadEntries([row({ variants: { br: 'casa' } })], { variants: spanish }).has('house')).toBe(false);
    expect(
      loadEntries([row({ variants: { es: 'casa', latam: 'casa' } })], { variants: spanish }).get('house')?.variants,
    ).toEqual({ es: 'casa', latam: 'casa' });
  });
});

const RAW: Record<PackId, unknown> = {
  'en-de': enDe,
  'en-es': enEs,
  'en-fr': enFr,
  'en-it': enIt,
  'en-ja': enJa,
  'en-pt': enPt,
};

describe('bundled word lists', () => {
  it('keeps one entry per JSON row, so a skipped row cannot vanish unnoticed', () => {
    for (const id of Object.keys(PACKS) as PackId[]) {
      const raw = RAW[id];
      expect(Array.isArray(raw), id).toBe(true);
      expect(PACKS[id].entries.size, id).toBe((raw as unknown[]).length);
    }
  });

  it('gives every entry a noun or adjective tag', () => {
    for (const language of Object.values(PACKS)) {
      for (const entry of language.entries.values()) {
        expect(BUNDLED_POS, `${language.id} ${entry.source}`).toContain(entry.partOfSpeech);
      }
    }
  });

  it('lists the same sources the toolbar badge fetches, so a skipped row cannot count as due', () => {
    const files = Object.fromEntries(packKeyFiles().map((file: { relativeDest: string; contents: string }) => [file.relativeDest, file.contents]));
    for (const id of Object.keys(PACKS) as PackId[]) {
      expect(packKeyList(RAW[id]), id).toEqual([...PACKS[id].entries.keys()]);
      const contents = files[`k/${id}.js`] ?? '';
      const json = contents.match(/^export default new Set\((.*)\)\s*$/s)?.[1];
      expect(JSON.parse(json ?? 'null'), id).toEqual([...PACKS[id].entries.keys()]);
    }
  });
});

describe('en-es word list', () => {
  it('has a unique, lowercase source word and a distinct target for every entry', () => {
    const seen = new Set<string>();
    for (const entry of pack.entries.values()) {
      expect(entry.source).toBe(entry.source.toLowerCase());
      expect(entry.target).not.toBe(entry.source);
      expect(LEVELS).toContain(entry.level);
      expect(seen.has(entry.source)).toBe(false);
      seen.add(entry.source);
    }
  });

  it('leaves out words whose meaning depends on the sentence, even for a learner who asked for them', () => {
    // "staff" (employees, stick, music), "feel" (verb or noun) and "nut" (food, bolt) have no single right answer.
    expect(swap('The staff will feel it. A nut fell.')).toEqual([]);
  });

  it('leaves out names and adult words that subtitle frequency lists contain', () => {
    for (const word of ['martin', 'dean', 'porn', 'cocaine', 'cunt']) expect(pack.entries.has(word)).toBe(false);
  });

  it.each([
    ['leg', 'pierna'],
    ['people', 'gente'],
    ['card', 'tarjeta'],
    ['bishop', 'obispo'],
    ['house', 'casa'],
    ['weather', 'tiempo'],
  ])('gives the common sense of "%s": %s', (word, target) => {
    expect(pack.entries.get(word)?.target).toBe(target);
  });

  it('tags house as a noun and big as an adjective', () => {
    expect(pack.entries.get('house')?.partOfSpeech).toBe('noun');
    expect(pack.entries.get('big')?.partOfSpeech).toBe('adjective');
  });

  it('keeps a usable size at every level', () => {
    for (const level of LEVELS) {
      const size = [...pack.entries.values()].filter((e) => e.level === level).length;
      expect(size).toBeGreaterThanOrEqual(300);
    }
  });

  it('carries the reviewed Spain and Latin America words, and no others', () => {
    const reviewed = Object.fromEntries(Object.entries(variantFile).filter(([key]) => !key.startsWith('_')));
    const attached = Object.fromEntries(
      [...pack.entries.values()].filter((entry) => entry.variants).map((entry) => [entry.source, entry.variants]),
    );
    expect(attached).toEqual(reviewed);
    for (const entry of pack.entries.values()) {
      if (entry.variants) continue;
      for (const variant of ['es', 'latam'] as const) {
        const [swap] = createPlanner(pack, { level: entry.level, progress: {}, density: 'high', variant })(entry.source);
        expect(swap?.shown).toBe(entry.target);
        expect(swap?.entry.source).toBe(entry.source);
      }
    }
  });

  it('keeps the previous Spanish word until a variety is chosen, except toilet', () => {
    const previous: Record<string, string> = {
      car: 'coche',
      computer: 'computadora',
      potato: 'patata',
      peach: 'melocotón',
      angry: 'enojado',
      competition: 'competición',
      bean: 'frijol',
      refrigerator: 'nevera',
      peanut: 'cacahuete',
      wallet: 'cartera',
      stove: 'estufa',
      shrimp: 'camarón',
      pea: 'guisante',
    };
    for (const [source, target] of Object.entries(previous)) expect(pack.entries.get(source)?.target).toBe(target);
    // retrete is old-fashioned in both regions; this is a correction of target, not a variant.
    expect(pack.entries.get('toilet')?.target).toBe('inodoro');
    expect(pack.entries.get('toilet')?.variants).toBeUndefined();
  });
});

describe('Spanish variant build check', () => {
  const script = `
import json, sqlite3, sys, tempfile
sys.path.insert(0, "scripts")
from build_pack import attach_variants, load_variants

db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE translation (written_rep TEXT, trans_list TEXT)")
db.executemany(
    "INSERT INTO translation VALUES (?, ?)",
    [("computer", "ordenador | computadora"), ("house", "casa")],
)
db.commit()
entries = [
    {"source": "computer", "target": "computadora", "level": 1},
    {"source": "house", "target": "casa", "level": 1},
]
out = attach_variants(db, entries, {"computer": {"es": "ordenador", "latam": "computadora"}})
assert out[0]["variants"] == {"es": "ordenador", "latam": "computadora"}
assert "variants" not in out[1]
reviewed = load_variants("scripts/en-es-variants.json")
assert reviewed["stove"] == {"es": "cocina", "latam": "estufa"}
assert all(set(spec) == {"es", "latam"} for spec in reviewed.values())

def fails(call, text):
    try:
        call()
    except SystemExit as error:
        message = error.code if isinstance(error.code, str) else ""
        assert text in message, message
        return
    raise SystemExit("expected a failure")

fails(lambda: attach_variants(db, entries, {"computer": {"es": "ordenador", "latam": "inventada"}}), "not a WikDict translation")
fails(lambda: attach_variants(db, entries, {"pea": {"es": "guisante", "latam": "arveja"}}), "not in the pack")
path = tempfile.mktemp(suffix=".json")
json.dump({"computer": {"es": "ordenador"}}, open(path, "w", encoding="utf-8"))
fails(lambda: load_variants(path), "need both es and latam")
print("ok")
`;

  it('rejects a regional word WikDict does not list, and one whose English word is not in the pack', () => {
    expect(python(script).replace(/\r\n/g, '\n')).toBe('ok\n');
  }, 30_000);
});
