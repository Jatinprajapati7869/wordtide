"""Build src/packs/en-pt.json from openly licensed sources.

Sources (all CC BY-SA 4.0, see NOTICE):
  - English frequency: hermitdave/FrequencyWords, content/2018/en/en_50k.txt
  - Portuguese frequency, Brazil and Portugal: content/2018/pt_br/pt_br_50k.txt and content/2018/pt/pt_50k.txt
  - English <-> Portuguese translations: WikDict en-pt and pt-en (Wiktionary via DBnary)

Usage: python3 scripts/build_pack_pt.py <en_50k.txt> <en-pt.sqlite3> <pt-en.sqlite3> <pt_br_50k.txt> <pt_50k.txt>
Download the sqlite files from https://download.wikdict.com/dictionaries/sqlite/2/

The selection is the one in scripts/build_pack.py, ranked by Brazilian frequency, so `target` is the
Brazilian word. The swap is the dictionary headword only, with no article and no gender or number
agreement: "casa", not "a casa". An adjective is its masculine singular form ("pequeno").
Words that differ between Brazil and Portugal come from scripts/en-pt-variants.json. Each one must
be a WikDict translation, and the two Portuguese frequency lists must agree on which country uses it.
"""
import json, os, re, sys
from collections import defaultdict

from build_pack import BANDS, WORD, apply_overrides, attach_variants, best_translation, listed_translations, open_indexed

MAX_PT_RANK = 50000  # the Portuguese word must be common, or learners will not meet it again
OVERRIDES = os.path.join(os.path.dirname(__file__), "en-pt-overrides.json")
VARIANTS = os.path.join(os.path.dirname(__file__), "en-pt-variants.json")
VARIANT_KEYS = ("br", "pt")
REGION_SHARE = 2  # a regional word must be this many times more frequent at home than in the other country
# One Portuguese word. Accents and the cedilla stay; spaces, hyphens and apostrophes do not,
# so phrases ("casa de banho") and hyphenated words ("pequeno-almoço") never become the swap.
TARGET = re.compile(r"^[a-zàáâãçéêíóôõúü]{2,}$")
# A mild English word can still vote for a vulgar Portuguese headword. Never show these.
VULGAR_PT = {
    "caralho", "porra", "puta", "puto", "foda", "foder", "cu", "buceta", "boceta", "pila", "piça", "merda",
    "cagar", "viado", "veado", "bicha", "paneleiro", "maricas", "bastardo", "preto", "crioulo", "macaco",
    "cuzão", "babaca", "idiota", "retardado", "vadia", "piranha", "rameira", "cabra",
}


def frequency(path):
    """Word -> (rank, share of all counted words)."""
    rows = [line.split(" ") for line in open(path, encoding="utf-8")]
    total = sum(int(count) for _, count in rows)
    rank = {}
    for i, (word, count) in enumerate(rows):
        rank.setdefault(word, (i, int(count) / total))
    return rank


def load_variants(path, br_freq, pt_freq):
    """Brazil (`br`) and Portugal (`pt`) words for English words that differ. Keys starting with _ are notes."""
    raw = json.load(open(path, encoding="utf-8"))
    variants = {}
    for word, spec in raw.items():
        if word.startswith("_"):
            continue
        if not isinstance(spec, dict) or set(spec) != set(VARIANT_KEYS):
            sys.exit(f"variant {word}: need both br and pt")
        for region, text in spec.items():
            if not isinstance(text, str) or not TARGET.match(text):
                sys.exit(f"variant {word} {region} -> {text!r}: not a single Portuguese word")
        if spec["br"] == spec["pt"]:
            sys.exit(f"variant {word}: Brazil and Portugal use the same word")
        for region, home, away in (("br", br_freq, pt_freq), ("pt", pt_freq, br_freq)):
            text = spec[region]
            at_home, elsewhere = home.get(text, (0, 0))[1], away.get(text, (0, 0))[1]
            if at_home < REGION_SHARE * elsewhere or text not in home:
                sys.exit(f"variant {word} {region} -> {text}: the frequency lists do not show it as {region} usage")
        variants[word] = dict(spec)
    return variants


def add_override(db, word, target):
    """A reviewed word the shared selection skips. It must still be a single WikDict translation."""
    if not TARGET.match(target) or target not in listed_translations(db, word):
        sys.exit(f"override add {word} -> {target}: not a single WikDict translation")
    return target


def main(freq_path, db_path, back_path, br_path, pt_path):
    db, back = open_indexed(db_path), open_indexed(back_path)
    overrides = json.load(open(OVERRIDES, encoding="utf-8"))
    br_freq, pt_freq = frequency(br_path), frequency(pt_path)
    br_rank = {word: rank for word, (rank, _) in br_freq.items()}
    entries, total = [], sum(BANDS)
    with open(freq_path, encoding="utf-8") as f:
        for line in f:
            word = line.split(" ")[0]
            if not WORD.match(word):
                continue
            match = best_translation(db, back, br_rank, word, TARGET, MAX_PT_RANK, VULGAR_PT, unlisted_ok=True)
            if match is None and word in overrides.get("add", {}):
                match = (add_override(db, word, overrides["add"][word]), "noun")
            if match:
                target, part_of_speech = match
                target = apply_overrides(db, word, target, overrides)
                if target:
                    entries.append((word, target, part_of_speech))
            if len(entries) == total:
                break
    out, i = [], 0
    for band, size in enumerate(BANDS, start=1):
        for source, target, part_of_speech in entries[i : i + size]:
            out.append({"source": source, "target": target, "level": band, "partOfSpeech": part_of_speech})
        i += size
    out = attach_variants(db, out, load_variants(VARIANTS, br_freq, pt_freq))
    for entry in out:
        if "variants" in entry and entry["variants"]["br"] != entry["target"]:
            sys.exit(f"variant {entry['source']}: Brazil word {entry['variants']['br']} is not the list word {entry['target']}")
    json.dump(out, open("src/packs/en-pt.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    counts = defaultdict(int)
    for entry in out:
        counts[entry["level"]] += 1
    print(f"wrote {len(out)} entries; levels {dict(sorted(counts.items()))}; {sum('variants' in e for e in out)} with a regional variant")


if __name__ == "__main__":
    main(*sys.argv[1:])
