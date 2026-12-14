"""Build src/packs/en-it.json from openly licensed sources.

Sources (all CC BY-SA 4.0, see NOTICE):
  - English and Italian frequency: hermitdave/FrequencyWords, content/2018/{en,it}/*_50k.txt
  - English <-> Italian translations: WikDict en-it and it-en (Wiktionary via DBnary)

Usage: python3 scripts/build_pack_it.py <en_50k.txt> <en-it.sqlite3> <it-en.sqlite3> <it_50k.txt>
Download the sqlite files from https://download.wikdict.com/dictionaries/sqlite/2/

The selection is the one in scripts/build_pack.py. The swap is the dictionary headword only,
with no article and no gender or number agreement: "casa", not "la casa". An adjective is its
masculine singular form ("piccolo"). Phrases, hyphenated words and elided forms never match.
"""
import json, os, re, sys
from collections import defaultdict

from build_pack import BANDS, WORD, apply_overrides, best_translation, open_indexed

MAX_IT_RANK = 50000  # the Italian word must be common, or learners will not meet it again
OVERRIDES = os.path.join(os.path.dirname(__file__), "en-it-overrides.json")
# One Italian word. Accents stay; spaces, hyphens and apostrophes do not,
# so phrases ("patata dolce") and elided articles ("l'acqua") never become the swap.
TARGET = re.compile(r"^[a-zàèéìíîòóùú]{2,}$")
# A mild English word can still vote for a vulgar Italian headword. Never show these.
VULGAR_IT = {
    "cazzo", "culo", "figa", "fica", "merda", "puttana", "troia", "stronzo", "stronza", "minchia",
    "coglione", "porco", "bastardo", "negro", "frocio", "finocchio", "ricchione", "zoccola", "vaffanculo",
}


def main(freq_path, db_path, back_path, italian_path):
    db, back = open_indexed(db_path), open_indexed(back_path)
    overrides = json.load(open(OVERRIDES, encoding="utf-8"))
    italian_rank = {}
    with open(italian_path, encoding="utf-8") as f:
        for rank, line in enumerate(f):
            italian_rank.setdefault(line.split(" ")[0], rank)
    entries, total = [], sum(BANDS)
    with open(freq_path, encoding="utf-8") as f:
        for line in f:
            word = line.split(" ")[0]
            if not WORD.match(word):
                continue
            match = best_translation(db, back, italian_rank, word, TARGET, MAX_IT_RANK, VULGAR_IT, unlisted_ok=True)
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
    json.dump(out, open("src/packs/en-it.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    counts = defaultdict(int)
    for entry in out:
        counts[entry["level"]] += 1
    print(f"wrote {len(out)} entries; levels {dict(sorted(counts.items()))}")


if __name__ == "__main__":
    main(*sys.argv[1:])
