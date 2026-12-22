"""Build src/packs/en-ko.json from Kengdic and FrequencyWords (ko_50k.txt).

Sources (see NOTICE):
  - Kengdic (MPL 2.0 / LGPL 2.0+): https://github.com/garfieldnate/kengdic
  - FrequencyWords ko_50k.txt (CC BY-SA 4.0): https://github.com/hermitdave/FrequencyWords
  - English words and their order: src/packs/en-es.json (see scripts/build_pack.py)

The English words are the ones in src/packs/en-es.json, so both packs teach the same
nouns and adjectives and share its sense review. They keep that file's order, level
sizes, and partOfSpeech. For each word, the Korean word is the highest-frequency
Hangul translation in Kengdic whose primary English gloss matches that word.

Usage: python3 scripts/build_pack_ko.py <kengdic.tsv> <ko_50k.txt>
"""
import csv
import json
import os
import re
import sys
from collections import defaultdict

from build_pack import BANDS

OVERRIDES = os.path.join(os.path.dirname(__file__), "en-ko-overrides.json")
HANGUL_RE = re.compile(r"^[\uac00-\ud7a3]{1,10}$")

# Revised Romanization of Korean tables.
INITIALS = ["g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h"]
MEDIALS = ["a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i"]
FINALS = ["", "k", "k", "k", "n", "n", "n", "t", "l", "k", "m", "p", "l", "l", "p", "l", "m", "p", "p", "t", "t", "ng", "t", "t", "k", "t", "p", "t"]


def romanize(hangul: str) -> str:
    """Convert a Hangul string to Revised Romanization."""
    out = []
    for ch in hangul:
        code = ord(ch)
        if 0xAC00 <= code <= 0xD7A3:
            offset = code - 0xAC00
            ini = offset // (21 * 28)
            med = (offset % (21 * 28)) // 28
            fin = offset % 28
            out.append(INITIALS[ini] + MEDIALS[med] + FINALS[fin])
        else:
            out.append(ch)
    return "".join(out)


def load_ko_freq(path: str) -> dict[str, int]:
    """Load ko_50k.txt as word -> 1-based frequency rank."""
    freq: dict[str, int] = {}
    with open(path, encoding="utf-8") as f:
        for rank, line in enumerate(f, start=1):
            parts = line.strip().split()
            if len(parts) >= 2 and HANGUL_RE.fullmatch(parts[0]):
                freq.setdefault(parts[0], rank)
    return freq


def load_candidates(kengdic_path: str, ko_freq: dict[str, int]) -> dict[str, list[tuple[tuple, str]]]:
    """Map English gloss -> [(sort_key, hangul)] from Kengdic."""
    found: dict[str, list[tuple[tuple, str]]] = defaultdict(list)
    with open(kengdic_path, encoding="utf-8") as f:
        reader = csv.DictReader(f, delimiter="\t")
        for row in reader:
            surface = (row.get("surface") or "").strip()
            gloss_raw = (row.get("gloss") or "").strip().lower()
            if not HANGUL_RE.fullmatch(surface) or not gloss_raw:
                continue
            parts = [p.strip() for p in re.split(r"[;,]", gloss_raw) if p.strip()]
            freq_rank = ko_freq.get(surface, 999999)
            if freq_rank == 999999:
                continue
            # Prefer non-infinitive (-다) forms for inline swaps, primary glosses, fewer senses, and higher frequency.
            is_da = 1 if surface.endswith("다") and len(surface) > 1 else 0
            for idx, part in enumerate(parts):
                cleaned = re.sub(r"\s*\(.*?\)", "", part).strip()
                cleaned = re.sub(r"^(the|a|an)\s+", "", cleaned)
                if re.fullmatch(r"[a-z]+", cleaned):
                    key = (is_da, idx, len(parts), freq_rank, len(surface))
                    found[cleaned].append((key, surface))
    return found


def main(kengdic_path: str, ko_freq_path: str) -> None:
    overrides = json.load(open(OVERRIDES, encoding="utf-8"))
    ko_freq = load_ko_freq(ko_freq_path)
    found = load_candidates(kengdic_path, ko_freq)
    spanish = json.load(open("src/packs/en-es.json", encoding="utf-8"))
    drops = set(overrides["drop"])
    fixes = overrides["fix"]

    # Also collect all valid Hangul surfaces per English word from Kengdic (even if not in ko_50k) for override validation.
    all_surfaces: dict[str, set[str]] = defaultdict(set)
    with open(kengdic_path, encoding="utf-8") as f:
        reader = csv.DictReader(f, delimiter="\t")
        for row in reader:
            surface = (row.get("surface") or "").strip()
            gloss_raw = (row.get("gloss") or "").strip().lower()
            if not HANGUL_RE.fullmatch(surface) or not gloss_raw:
                continue
            for part in re.split(r"[;,]", gloss_raw):
                cleaned = re.sub(r"\s*\(.*?\)", "", part).strip()
                cleaned = re.sub(r"^(the|a|an)\s+", "", cleaned)
                if re.fullmatch(r"[a-z]+", cleaned):
                    all_surfaces[cleaned].add(surface)

    entries = []
    for spanish_entry in spanish:
        word = spanish_entry["source"]
        if word in drops:
            continue
        wanted = fixes.get(word)
        if wanted:
            if wanted not in all_surfaces.get(word, set()) and wanted not in ko_freq:
                sys.exit(f"override {word} -> {wanted}: not found in source data")
            target = wanted
        else:
            options = sorted(found.get(word, []), key=lambda c: c[0])
            if not options:
                continue
            target = options[0][1]
        entry = {
            "source": word,
            "target": target,
            "reading": romanize(target),
            "level": spanish_entry["level"],
            "partOfSpeech": spanish_entry["partOfSpeech"],
        }
        entries.append(entry)

    with open("src/packs/en-ko.json", "w", encoding="utf-8") as f:
        json.dump(entries, f, ensure_ascii=False, indent=0)
    print(f"wrote {len(entries)} entries")


if __name__ == "__main__":
    main(*sys.argv[1:])
