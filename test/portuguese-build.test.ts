import { describe, expect, it } from 'vitest';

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

describe('Portuguese variant build check', () => {
  const script = `
import json, sqlite3, sys, tempfile
sys.path.insert(0, "scripts")
from build_pack_pt import add_override, load_variants

def fails(call, text):
    try:
        call()
    except SystemExit as error:
        message = error.code if isinstance(error.code, str) else ""
        assert text in message, message
        return
    raise SystemExit("expected a failure")

def write(spec):
    path = tempfile.mktemp(suffix=".json")
    json.dump(spec, open(path, "w", encoding="utf-8"))
    return path

# word -> (rank, share of all counted words)
br = {"ônibus": (10, 0.0010), "autocarro": (900, 0.00002), "carro": (5, 0.002)}
pt = {"ônibus": (800, 0.00003), "autocarro": (20, 0.0006), "carro": (4, 0.002)}

ok = load_variants(write({"_note": "x", "bus": {"br": "ônibus", "pt": "autocarro"}}), br, pt)
assert ok == {"bus": {"br": "ônibus", "pt": "autocarro"}}, ok

fails(lambda: load_variants(write({"bus": {"br": "ônibus"}}), br, pt), "need both br and pt")
fails(lambda: load_variants(write({"car": {"br": "carro", "pt": "carro"}}), br, pt), "use the same word")
fails(lambda: load_variants(write({"breakfast": {"br": "café da manhã", "pt": "pequeno-almoço"}}), br, pt), "not a single Portuguese word")
# both countries use "carro" about as often, so it is not a regional word
fails(lambda: load_variants(write({"car": {"br": "carro", "pt": "autocarro"}}), br, pt), "do not show it as br usage")
# swapped: the Portuguese list does not show "ônibus" as Portuguese usage
fails(lambda: load_variants(write({"bus": {"br": "autocarro", "pt": "ônibus"}}), br, pt), "do not show it as br usage")

db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE translation (written_rep TEXT, trans_list TEXT)")
db.execute("INSERT INTO translation VALUES ('water', 'água | águas')")
assert add_override(db, "water", "água") == "água"
fails(lambda: add_override(db, "water", "bebida"), "not a single WikDict translation")
fails(lambda: add_override(db, "water", "a água"), "not a single WikDict translation")
print("ok")
`;

  it('refuses a regional word the frequency lists do not back, a phrase, and an added word WikDict does not list', () => {
    expect(python(script)).toBe('ok\n');
  });
});
