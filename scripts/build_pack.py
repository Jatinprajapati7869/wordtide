"""Build src/packs/en-es.json from openly licensed sources.

Sources (all CC BY-SA 4.0, see NOTICE):
  - English and Spanish frequency: hermitdave/FrequencyWords, content/2018/{en,es}/*_50k.txt
  - English <-> Spanish translations: WikDict en-es and es-en (Wiktionary via DBnary)

Usage: python3 scripts/build_pack.py <en_50k.txt> <en-es.sqlite3> <es-en.sqlite3> <es_50k.txt>
Download the sqlite files from https://download.wikdict.com/dictionaries/sqlite/2/
Regional words come from scripts/en-es-variants.json and must already be WikDict translations.
"""
import json, os, re, sqlite3, sys
from collections import defaultdict

BANDS = [300, 300, 500, 700, 900, 1300]  # words per level, most frequent first
KEEP_POS = {"Noun", "Adjective"}
# Keep the WikDict part of speech with each entry so the planner can safely limit plural fallback to nouns.
MIN_COVERAGE = 0.5  # share of the word's senses the chosen Spanish word must fit
MAX_ES_RANK = 50000  # the Spanish word must be common, or learners will not meet it again
SYNONYM_SHARE = 0.6  # a Spanish word within this share of the best vote can win on frequency
OVERRIDES = os.path.join(os.path.dirname(__file__), "en-es-overrides.json")
VARIANTS = os.path.join(os.path.dirname(__file__), "en-es-variants.json")
VARIANT_KEYS = ("es", "latam")
# Senses WikDict marks as slang, vulgar and so on never decide a word's meaning.
MINOR_SENSE = re.compile(
    r"^\(?(slang|vulgar|obsolete|archaic|dated|rare|derogatory|offensive|euphemistic|colloquial|informal|pejorative|figurative)\b",
    re.I,
)  # verbs and function words break sentences when swapped alone
WORD = re.compile(r"^[a-z]{3,}$")
TARGET = re.compile(r"^[a-záéíóúüñ]{2,}$")
# Function and modal words that Wiktionary also lists as nouns ("will", "even").
STOP = {"will", "even", "well", "may", "might", "can", "must", "shall", "like", "just", "still", "mean", "kind", "sort", "pretty", "fine", "sure", "lot", "bit", "okay", "yes", "hey", "too", "own"}


# The frequency list comes from film subtitles; keep swaps safe for any page.
PROFANITY = {"fucked", "fuck", "shit", "bitch", "damn", "bloody", "ass", "bastard", "dick", "cock", "pussy", "whore", "slut", "crap", "hell", "piss", "screwed"}


def round_trips(back, target, word, unlisted_ok=False):
    """The Spanish word must translate back to the English word as a first sense.
    `unlisted_ok` accepts a word the reverse dictionary has no entry of its own for."""
    rows = back.execute(
        "SELECT trans_list FROM translation WHERE written_rep = ? AND is_good = 1", (target,)
    ).fetchall()
    if unlisted_ok and not rows:
        return True
    return any(r[0].split(" | ")[0].strip() == word for r in rows)


def best_translation(db, back, spanish_rank, word, target_re=TARGET, max_rank=MAX_ES_RANK, banned=(), unlisted_ok=False):
    """`target_re`, `max_rank` and `banned` let another language reuse this selection (see build_pack_it.py)."""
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
    # Among near-equal choices, take the Spanish word people actually use most.
    candidates = [
        t for t, v in votes.items()
        if v >= SYNONYM_SHARE * best
        and target_re.match(t) and t != word and t not in banned
        and spanish_rank.get(t, max_rank) < max_rank
        and round_trips(back, t, word, unlisted_ok)
    ]
    if not candidates:
        return None
    target = min(candidates, key=lambda t: spanish_rank[t])
    total = sum(score for score, _ in senses)
    covered = sum(score for score, translations in senses if target in translations)
    return (target, pos.lower()) if covered >= MIN_COVERAGE * total else None


def listed_translations(db, word):
    """Every Spanish word WikDict lists for an English word, before any frequency filter."""
    return {
        t.strip()
        for (trans,) in db.execute("SELECT trans_list FROM translation WHERE written_rep = ?", (word,))
        for t in trans.split(" | ")
    }


def apply_overrides(db, word, target, overrides):
    """Hand-reviewed fixes. A fix must be a translation WikDict already lists for the word."""
    if word in overrides["drop"]:
        return None
    fix = overrides["fix"].get(word)
    if fix is None:
        return target
    if fix not in listed_translations(db, word):
        sys.exit(f"override {word} -> {fix}: not a WikDict translation")
    return fix


def load_variants(path):
    """Spain (`es`) and Latin America (`latam`) for words that differ. Keys starting with _ are notes."""
    raw = json.load(open(path, encoding="utf-8"))
    variants = {}
    for word, spec in raw.items():
        if word.startswith("_"):
            continue
        if not isinstance(spec, dict) or set(spec) != set(VARIANT_KEYS):
            sys.exit(f"variant {word}: need both es and latam")
        chosen = {}
        for region in VARIANT_KEYS:
            text = spec[region]
            if not isinstance(text, str) or not TARGET.match(text):
                sys.exit(f"variant {word} {region} -> {text!r}: not a single Spanish word")
            chosen[region] = text
        variants[word] = chosen
    return variants


def attach_variants(db, entries, variants):
    """Add reviewed regional words. Fails when one is not in the pack, or not a WikDict translation."""
    by_source = {entry["source"] for entry in entries}
    missing = sorted(set(variants) - by_source)
    if missing:
        sys.exit("variants not in the pack: " + ", ".join(missing))
    for word, spec in variants.items():
        listed = listed_translations(db, word)
        for region, text in spec.items():
            if text not in listed:
                sys.exit(f"variant {word} {region} -> {text}: not a WikDict translation")
    out = []
    for entry in entries:
        spec = variants.get(entry["source"])
        out.append({**entry, "variants": spec} if spec else entry)
    return out


def open_indexed(path):
    """WikDict ships without an index on the looked-up column, which makes every query scan the table."""
    db = sqlite3.connect(path)
    db.execute("CREATE INDEX IF NOT EXISTS translation_written_rep ON translation(written_rep)")
    db.commit()
    return db


def main(freq_path, db_path, back_path, spanish_path, out_path="src/packs/en-es.json"):
    db, back = open_indexed(db_path), open_indexed(back_path)
    overrides = json.load(open(OVERRIDES, encoding="utf-8"))
    spanish_rank = {}
    with open(spanish_path, encoding="utf-8") as f:
        for rank, line in enumerate(f):
            spanish_rank.setdefault(line.split(" ")[0], rank)
    entries, total = [], sum(BANDS)
    with open(freq_path, encoding="utf-8") as f:
        for line in f:
            word = line.split(" ")[0]
            if not WORD.match(word):
                continue
            match = best_translation(db, back, spanish_rank, word)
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
            entry = {"source": source, "target": target, "level": band}
            entry["partOfSpeech"] = part_of_speech
            out.append(entry)
        i += size
    out = attach_variants(db, out, load_variants(VARIANTS))
    json.dump(out, open(out_path, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(f"wrote {len(out)} entries, {sum('variants' in entry for entry in out)} with a regional variant")


if __name__ == "__main__":
    main(*sys.argv[1:])
