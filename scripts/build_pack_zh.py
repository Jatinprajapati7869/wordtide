"""Build src/packs/en-zh.json from CC-CEDICT and FrequencyWords (zh_cn).

Sources, all CC BY-SA 4.0 (see NOTICE):
  - CC-CEDICT (Simplified Chinese and pinyin): https://www.mdbg.net/chinese/dictionary?page=cc-cedict
  - Chinese frequency: hermitdave/FrequencyWords, content/2018/zh_cn/zh_cn_50k.txt
  - English words and their order: src/packs/en-es.json (see scripts/build_pack.py)

Usage: python3 scripts/build_pack_zh.py <cedict_1_0_ts_utf-8_mdbg.txt[.gz]> <zh_cn_50k.txt>
"""
import gzip
import json
import os
import re
import sys
from collections import defaultdict

from build_pack import BANDS

TONE_MARKS = {
    "a": "āáǎàa",
    "e": "ēéěèe",
    "i": "īíǐìi",
    "o": "ōóǒòo",
    "u": "ūúǔùu",
    "ü": "ǖǘǚǜü",
}

BAD_GLOSS = re.compile(
    r"\b(?:surname|variant of|old variant|archaic|slang|abbr\.|abbreviation|erhua variant|see also|CL:)\b",
    re.I,
)
HANZI = re.compile(r"^[\u4e00-\u9fff]+$")
CEDICT_LINE = re.compile(r"^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+/(.+)/$")


def syllable_to_tone_mark(syllable):
    """Convert numbered pinyin like 'zhong1' or 'lv4'/'lü4' to 'zhōng' / 'lǜ'."""
    m = re.fullmatch(r"([a-zA-ZüÜ:]+)([1-5])", syllable)
    if not m:
        return syllable
    base = m.group(1).lower().replace("u:", "ü").replace("v", "ü")
    tone = int(m.group(2))
    if tone == 5:
        return base
    idx = tone - 1
    for vowel in ("a", "e"):
        if vowel in base:
            return base.replace(vowel, TONE_MARKS[vowel][idx], 1)
    if "ou" in base:
        return base.replace("o", TONE_MARKS["o"][idx], 1)
    for pos in range(len(base) - 1, -1, -1):
        ch = base[pos]
        if ch in TONE_MARKS:
            return base[:pos] + TONE_MARKS[ch][idx] + base[pos + 1 :]
    return base


def format_pinyin(raw_pinyin):
    return " ".join(syllable_to_tone_mark(part) for part in raw_pinyin.split())


def clean_gloss(gloss):
    """'dog (Canis lupus)' -> 'dog'."""
    gloss = re.sub(r"\([^)]*\)", "", gloss).strip().lower()
    return re.sub(r"^(?:the|a|an)\s+", "", gloss).strip()


def load_freq(path):
    rank = {}
    with open(path, encoding="utf-8") as f:
        for i, line in enumerate(f):
            parts = line.strip().split()
            if parts:
                rank.setdefault(parts[0], i)
    return rank


def load_cedict(path):
    opener = gzip.open if path.endswith(".gz") else open
    by_english = defaultdict(list)
    with opener(path, "rt", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            m = CEDICT_LINE.match(line)
            if not m:
                continue
            _, simp, raw_pinyin, defs = m.groups()
            if not HANZI.match(simp) or len(simp) > 4:
                continue
            # Skip proper-noun-only entries (capitalized pinyin)
            if any(part and part[0].isupper() for part in raw_pinyin.split()):
                continue
            glosses = [g.strip() for g in defs.split("/") if g.strip()]
            if not glosses or any(BAD_GLOSS.search(g) for g in glosses[:2]):
                continue
            pinyin = format_pinyin(raw_pinyin)
            for idx, g in enumerate(glosses[:3]):
                key = clean_gloss(g)
                if key and " " not in key and key.isalpha():
                    by_english[key].append((idx, simp, pinyin))
    return by_english


def main(cedict_path, freq_path):
    freq = load_freq(freq_path)
    by_english = load_cedict(cedict_path)
    here = os.path.dirname(os.path.abspath(__file__))
    es_path = os.path.join(here, "..", "src", "packs", "en-es.json")
    out_path = os.path.join(here, "..", "src", "packs", "en-zh.json")

    with open(es_path, encoding="utf-8") as f:
        es_entries = json.load(f)

    picked = []
    for entry in es_entries:
        word = entry["source"]
        candidates = by_english.get(word)
        if not candidates:
            continue
        # Prefer entries where the word is the first gloss, then highest frequency in zh_cn_50k.
        best = min(
            candidates,
            key=lambda c: (0 if c[0] == 0 else 1, freq.get(c[1], 100000), len(c[1])),
        )
        if freq.get(best[1], 100000) >= 100000 and best[0] > 0:
            continue
        picked.append((word, best[1], best[2], entry["partOfSpeech"]))

    total = len(picked)
    es_total = len(es_entries)
    entries = []
    cursor = 0
    for level, count in enumerate(BANDS, start=1):
        # Scale band sizes proportionally to match en-es.json
        n = round(count * total / es_total) if level < len(BANDS) else total - cursor
        for word, target, reading, pos in picked[cursor : cursor + n]:
            entries.append(
                {
                    "source": word,
                    "target": target,
                    "level": level,
                    "partOfSpeech": pos,
                    "reading": reading,
                }
            )
        cursor += n

    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(entries, f, ensure_ascii=False, indent=0)
        f.write("\n")

    print(f"Wrote {len(entries)} entries to {out_path}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(f"Usage: python3 {sys.argv[0]} <cedict.txt[.gz]> <zh_cn_50k.txt>")
    main(sys.argv[1], sys.argv[2])
