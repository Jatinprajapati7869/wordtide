"""Build src/packs/en-ja.json from JMdict (English glosses to Japanese words).

Sources, both CC BY-SA 4.0 (see NOTICE):
  - JMdict_e by the Electronic Dictionary Research and Development Group (EDRDG)
  - English words and their order: src/packs/en-es.json (see scripts/build_pack.py)

The English words are the ones in src/packs/en-es.json, so both packs teach the same
nouns and adjectives and share its sense review. They keep that file's order, level
sizes, and partOfSpeech. For each word, the Japanese word is the common JMdict noun
or adjective whose first meaning starts with that English word.

Usage: python3 scripts/build_pack_ja.py <JMdict_e (unzipped)>
Download JMdict_e.gz from https://www.edrdg.org/pub/Nihongo/JMdict_e.gz
"""
import json, os, re, sys
import xml.etree.ElementTree as ET
from collections import defaultdict

from build_pack import BANDS

OVERRIDES = os.path.join(os.path.dirname(__file__), "en-ja-overrides.json")
GOOD_POS = {"n", "adj-i", "adj-na"}
# Senses tagged like this are slang, rude, dated or specialist; they never decide a word.
BAD_MISC = {"vulg", "sl", "obsc", "derog", "X", "col", "arch", "obs", "rare", "dated", "joc", "hon", "hum", "pol", "fam", "net-sl", "male", "abbr", "sens"}
COMMON = {"ichi1", "news1", "spec1", "gai1"}
BAD_KANJI_INFO = {"rK", "oK", "sK", "iK", "io", "ateji"}


def load(path):
    text = open(path, encoding="utf-8").read()
    text = re.sub(r"<!DOCTYPE.*?\]>", "", text, flags=re.S)
    # JMdict writes tags as entities (&n;); keep the tag name as plain text.
    text = re.sub(r"&(?!(?:amp|lt|gt|quot|apos);)([A-Za-z0-9-]+);", r"\1", text)
    return ET.fromstring(text).iter("entry")


def primary_gloss(gloss):
    """'dog (Canis (lupus) familiaris)' -> 'dog'."""
    gloss = re.sub(r"\s*\(.*", "", gloss).strip().lower()
    return re.sub(r"^(the|a|an) ", "", gloss)


def rank(entry):
    """Lower is more common. nf01 to nf48 are JMdict's frequency bands."""
    priorities = {p.text for tag in ("ke_pri", "re_pri") for p in entry.iter(tag)}
    bands = [int(p[2:]) for p in priorities if re.fullmatch(r"nf\d\d", p)]
    if bands:
        return min(bands)
    return 12 if "ichi1" in priorities else 99


def is_common(entry):
    return bool({p.text for tag in ("ke_pri", "re_pri") for p in entry.iter(tag)} & COMMON)


def display(entry):
    """The written form and its kana reading, or no reading when the word is written in kana."""
    first_sense = entry.find("sense")
    kana_first = any(m.text == "uk" for m in first_sense.findall("misc"))
    kanji = [
        k.findtext("keb")
        for k in entry.findall("k_ele")
        if not BAD_KANJI_INFO & {i.text for i in k.findall("ke_inf")}
    ]
    readings = [r.findtext("reb") for r in entry.findall("r_ele") if not r.findall("re_restr")] or [
        entry.find("r_ele").findtext("reb")
    ]
    if kana_first or not kanji:
        return readings[0], None
    return kanji[0], readings[0]


def is_katakana(text):
    return re.fullmatch(r"[\u30a0-\u30ffー・]+", text) is not None


def candidates(path):
    """English primary gloss -> [(rank, entry)] for common nouns and adjectives."""
    found = defaultdict(list)
    for entry in load(path):
        sense = entry.find("sense")
        pos = {p.text for p in sense.findall("pos")}
        misc = {m.text for m in sense.findall("misc")}
        glosses = [g.text for g in sense.findall("gloss") if g.get("g_type") in (None, "lit")]
        if not (pos & GOOD_POS) or misc & BAD_MISC or not glosses or not is_common(entry):
            continue
        # A word that says only "time" beats one that says "time, season"; a qualified gloss ("esp. ...") is narrower still.
        narrow = 4 * (len(glosses) - 1) + (10 if "(" in glosses[0] else 0)
        found[primary_gloss(glosses[0])].append((rank(entry) + narrow, entry))
    return found


def main(jmdict_path):
    overrides = json.load(open(OVERRIDES, encoding="utf-8"))
    found = candidates(jmdict_path)
    spanish = json.load(open("src/packs/en-es.json", encoding="utf-8"))
    entries = []
    for spanish_entry in spanish:
        word = spanish_entry["source"]
        if word in overrides["drop"]:
            continue
        # Prefer a Japanese word over a loanword that only repeats the English, then the more frequent one.
        options = sorted(found.get(word, []), key=lambda c: (is_katakana(display(c[1])[0]), c[0]))
        wanted = overrides["fix"].get(word)
        if wanted:
            options = [c for c in options if wanted in display(c[1])] or sys.exit(f"override {word} -> {wanted}: no such candidate")
        if not options:
            continue
        written, reading = display(options[0][1])
        entry = {"source": word, "target": written}
        if reading:
            entry["reading"] = reading
        entries.append((entry, spanish_entry["partOfSpeech"]))
    # Same six levels in the same proportions as the Spanish list, whatever the final size.
    scale = len(entries) / sum(BANDS)
    out, start = [], 0
    for level, size in enumerate(BANDS, start=1):
        end = len(entries) if level == len(BANDS) else start + round(size * scale)
        out += [{**e, "level": level, "partOfSpeech": pos} for e, pos in entries[start:end]]
        start = end
    json.dump(out, open("src/packs/en-ja.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(f"wrote {len(out)} entries")


if __name__ == "__main__":
    main(*sys.argv[1:])
