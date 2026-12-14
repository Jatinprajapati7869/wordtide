"""Build src/packs/en-de.json from openly licensed sources.

Sources (all CC BY-SA 4.0, see NOTICE):
  - English and German frequency: hermitdave/FrequencyWords, content/2018/{en,de}/*_50k.txt
  - English <-> German translations: WikDict en-de and de-en (Wiktionary via DBnary)

Same selection rules as scripts/build_pack.py, including the WikDict part of speech
on each entry. A German noun is stored with its capital
letter ("Haus", not "haus" and not "das Haus"): the page swaps one English word, which
often already has "the" or "a", and German nouns keep their capital in running text.
Adjectives stay lowercase ("klein"). Compounds are kept only as one unhyphenated word
("Handschuh"); phrases and hyphenated forms ("E-Mail") are left out, and compounds are
not split. Verbs are left out, including separable verbs ("aufstehen", "an|kommen"),
because a verb swapped on its own breaks the sentence. A noun or adjective that comes
from a verb ("Ankunft", "angenehm") can still pass the same checks as any other word.

Usage: python3 scripts/build_pack_de.py <en_50k.txt> <en-de.sqlite3> <de-en.sqlite3> <de_50k.txt>
Download the sqlite files from https://download.wikdict.com/dictionaries/sqlite/2/
"""
import json, os, re, sqlite3, sys
from collections import defaultdict

from build_pack import BANDS, KEEP_POS, MINOR_SENSE, PROFANITY, STOP, WORD

MIN_COVERAGE = 0.5  # share of the word's senses the chosen German word must fit
MAX_DE_RANK = 50000  # the German word must be common, or learners will not meet it again
SYNONYM_SHARE = 0.6  # a German word within this share of the best vote can win on frequency
OVERRIDES = os.path.join(os.path.dirname(__file__), "en-de-overrides.json")
# One orthographic word. Nouns start with a capital; adjectives are lowercase.
# Spaces, hyphens and articles never match, so "das Haus" and "E-Mail" are out.
TARGET = re.compile(r"^(?:[A-ZÄÖÜ][a-zäöüß]+|[a-zäöüß]{2,})$")


def round_trips(back, target, word):
    """The German word must translate back to the English word as a first sense."""
    rows = back.execute(
        "SELECT trans_list FROM translation WHERE written_rep = ? AND is_good = 1", (target,)
    ).fetchall()
    return any(r[0].split(" | ")[0].strip() == word for r in rows)


def best_translation(db, back, german_rank, word):
    if word in STOP or word in PROFANITY or word.endswith("ing"):
        return None
    rows = db.execute(
        "SELECT lexentry, sense, trans_list, score, importance FROM translation"
        " WHERE written_rep = ? AND is_good = 1",
        (word,),
    ).fetchall()
    if not rows:
        return None
    importance = defaultdict(float)
    for lex, _, _, _, imp in rows:
        importance[lex] = max(importance[lex], imp or 0)
    ranked = sorted(importance.items(), key=lambda kv: -kv[1])
    top_lex, top_imp = ranked[0]
    pos = top_lex.split("__")[1] if "__" in top_lex else ""
    if pos not in KEEP_POS or (word.endswith("ed") and pos != "Adjective"):
        return None
    # Skip words whose other parts of speech are nearly as common ("light", "left").
    if len(ranked) > 1 and ranked[1][1] * 2 > top_imp:
        return None
    senses = [
        (score or 0, [t.strip() for t in trans.split(" | ")])
        for lex, sense, trans, score, _ in rows
        if lex == top_lex and not MINOR_SENSE.match(sense or "")
    ]
    if not senses:
        return None
    votes = defaultdict(float)
    for score, translations in senses:
        for rank, t in enumerate(translations):
            votes[t] += score / (rank + 1)
    best = max(votes.values())
    # Among near-equal choices, take the German word people actually use most.
    # FrequencyWords lowercases German, including ß, so the rank key is lower() and not casefold() (ß would become ss).
    candidates = [
        t for t, v in votes.items()
        if v >= SYNONYM_SHARE * best
        and TARGET.match(t) and t != word
        and german_rank.get(t.lower(), MAX_DE_RANK) < MAX_DE_RANK
        and round_trips(back, t, word)
    ]
    if not candidates:
        return None
    target = min(candidates, key=lambda t: german_rank[t.lower()])
    total = sum(score for score, _ in senses)
    covered = sum(score for score, translations in senses if target in translations)
    return (target, pos.lower()) if covered >= MIN_COVERAGE * total else None


def apply_overrides(db, word, target, overrides):
    """Hand-reviewed fixes. A fix must be a translation WikDict already lists for the word."""
    if word in overrides["drop"]:
        return None
    fix = overrides["fix"].get(word)
    if fix is None:
        return target
    listed = {
        t.strip()
        for (trans,) in db.execute("SELECT trans_list FROM translation WHERE written_rep = ?", (word,))
        for t in trans.split(" | ")
    }
    if fix not in listed:
        sys.exit(f"override {word} -> {fix}: not a WikDict translation")
    return fix


def open_indexed(path):
    """WikDict ships without an index on the looked-up column, which makes every query scan the table."""
    db = sqlite3.connect(path)
    db.execute("CREATE INDEX IF NOT EXISTS translation_written_rep ON translation(written_rep)")
    db.commit()
    return db


def main(freq_path, db_path, back_path, german_path):
    db, back = open_indexed(db_path), open_indexed(back_path)
    overrides = json.load(open(OVERRIDES, encoding="utf-8"))
    german_rank = {}
    with open(german_path, encoding="utf-8") as f:
        for rank, line in enumerate(f):
            german_rank.setdefault(line.split(" ")[0], rank)
    entries, total = [], sum(BANDS)
    with open(freq_path, encoding="utf-8") as f:
        for line in f:
            word = line.split(" ")[0]
            if not WORD.match(word):
                continue
            match = best_translation(db, back, german_rank, word)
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
    json.dump(out, open("src/packs/en-de.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(f"wrote {len(out)} entries")
    counts = defaultdict(int)
    for entry in out:
        counts[entry["level"]] += 1
    print("levels", dict(sorted(counts.items())))


if __name__ == "__main__":
    main(*sys.argv[1:])
