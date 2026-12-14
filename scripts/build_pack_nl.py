"""Generate a draft English → Dutch pack from FrequencyWords and WikDict, CC BY-SA 4.0.

Usage: python3 scripts/build_pack_nl.py en_50k.txt en-nl.sqlite3 nl-en.sqlite3 nl_50k.txt
This is a candidate dataset, not a linguistic review.
"""
import json, os, re, sys
from collections import defaultdict

from build_pack import BANDS, WORD, apply_overrides, best_translation, open_indexed

MAX_NL_RANK = 50000  # the Dutch word must be common, or learners will not meet it again
OVERRIDES = os.path.join(os.path.dirname(__file__), "en-nl-overrides.json")
# One dictionary headword, retaining accents. Exclude articles, punctuation and compounds written as phrases.
TARGET = re.compile(r"^[a-záàäâçéèëêíìïîóòöôúùüûÿ]{2,}$")
VULGAR_NL = {
    "klootzak", "klootviool", "eikel", "kut", "lul", "neuken", "hoer", "tering",
    "kankerwijf", "pleuris", "flikker", "mietje", "slet", "porno", "pijpen", "piemel",
}


def main(freq_path, db_path, back_path, dutch_path):
    db, back = open_indexed(db_path), open_indexed(back_path)
    overrides = json.load(open(OVERRIDES, encoding="utf-8"))
    dutch_rank = {}
    with open(dutch_path, encoding="utf-8") as f:
        for rank, line in enumerate(f):
            dutch_rank.setdefault(line.split(" ")[0], rank)
    entries, total = [], sum(BANDS)
    with open(freq_path, encoding="utf-8") as f:
        for line in f:
            word = line.split(" ")[0]
            if not WORD.match(word):
                continue
            match = best_translation(db, back, dutch_rank, word, TARGET, MAX_NL_RANK, VULGAR_NL, unlisted_ok=False)
            if match:
                target, part_of_speech = match
                target = apply_overrides(db, word, target, overrides)
                if target and TARGET.fullmatch(target) and target not in VULGAR_NL and target != word:
                    entries.append((word, target, part_of_speech))
            if len(entries) == total:
                break
    out, i = [], 0
    for band, size in enumerate(BANDS, start=1):
        for source, target, part_of_speech in entries[i : i + size]:
            out.append({"source": source, "target": target, "level": band, "partOfSpeech": part_of_speech})
        i += size
    json.dump(out, open("src/packs/en-nl.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    counts = defaultdict(int)
    for entry in out:
        counts[entry["level"]] += 1
    print(f"wrote {len(out)} entries; levels {dict(sorted(counts.items()))}")


if __name__ == "__main__":
    main(*sys.argv[1:])
