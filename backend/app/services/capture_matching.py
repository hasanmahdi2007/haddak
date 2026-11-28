"""Is this shop already on Haddak? (street capture, docs/API.md "Street capture")

The founder photographs a sign and types the name. OpenStreetMap may already
have the shop a few metres away, spelled a bit differently, or in the other
alphabet ("Abou Ali" on the sign, "أبو علي" in OpenStreetMap). Adding a
second listing would be a duplicate, so we compare the typed name with every
listing within MATCH_RADIUS_M of the pin and take the best match.

Plain Python on purpose (no extra service, no AI): there are only a handful
of listings within 100 m, and difflib is in the standard library.
"""

import difflib
import uuid
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import PUBLIC_STATUSES, Provider
from app.services.assist.normalize import arabizi_word, is_arabic_letter, normalize_text
from app.services.geo import point_for_query

# GPS on a phone in a street is off by 10 to 30 m, and OpenStreetMap points
# are often placed by eye; 100 m covers both without reaching the next block.
MATCH_RADIUS_M = 100
# At most this many nearby listings are compared (a busy street has fewer).
MAX_CANDIDATES = 60
# difflib's ratio: 1.0 = identical, 0.85 = one or two letters different.
SIMILAR_RATIO = 0.85
# "Contains" only counts when the shorter name has at least this many letters
# ("Ali" is inside too many names) and is at least this share of the longer
# one: "Hamra" inside "Hamra Pharmacy" may be another shop, and putting a
# phone on the wrong shop is worse than a duplicate the founder can remove.
MIN_CONTAINED_LENGTH = 4
MIN_CONTAINED_SHARE = 0.6
# A consonant skeleton this short ("ml") matches too many names.
MIN_SKELETON_LENGTH = 3

# Words that say "a business" and not which one. Dropped before comparing,
# so "Pharmacie Hamra SAL" = "Pharmacie Hamra".
FILLER_WORDS = {
    "shop", "store", "co", "company", "sarl", "sal", "s a l", "ets", "est", "llc",
    "محل", "محلات", "مؤسسه", "موسسه", "شركه",
}  # fmt: skip

# A rough reading of Arabic letters in Latin consonants, the way Lebanese
# write Arabizi. Vowel letters (ا و ي ى ء ع) give nothing: Latin vowels are
# dropped from the skeleton too. ة is a final vowel ("-a" / "-eh"), dropped.
ARABIC_TO_LATIN = {
    "ب": "b", "ت": "t", "ث": "t", "ج": "j", "ح": "h", "خ": "kh", "د": "d",
    "ذ": "z", "ر": "r", "ز": "z", "س": "s", "ش": "sh", "ص": "s", "ض": "d",
    "ط": "t", "ظ": "z", "غ": "gh", "ف": "f", "ق": "k", "ك": "k", "ل": "l",
    "م": "m", "ن": "n", "ه": "h", "پ": "b", "ڤ": "v", "گ": "g",
}  # fmt: skip
LATIN_VOWELS = set("aeiouyw")


def name_key(name: str) -> str:
    """The name without case, accents, punctuation, filler words or spaces."""
    words = normalize_text(name).split()
    kept = [word for word in words if word not in FILLER_WORDS]
    # A name made only of filler words ("Shop") keeps them.
    return "".join(kept or words)


def arabic_word_skeleton(word: str) -> str:
    # The article "ال" sounds like "l" ("al", "el" in Latin letters).
    if word.startswith("ال") and len(word) > 2:
        word = "l" + word[2:]
    letters = [ARABIC_TO_LATIN.get(ch, ch if ch == "l" else "") for ch in word]
    # A final ه after a vowel is not pronounced, as arabizi_word() drops "-eh".
    if len(word) > 2 and word.endswith("ه"):
        letters[-1] = ""
    return "".join(letters)


def latin_word_skeleton(word: str) -> str:
    canonical = arabizi_word(word)  # "Abou" -> "abu", "7assan" -> "hasan"
    canonical = canonical.replace("ch", "sh").replace("c", "k").replace("x", "ks")
    return "".join(ch for ch in canonical if ch.isalpha() and ch not in LATIN_VOWELS)


def skeleton(name: str) -> str:
    """The name's consonants in Latin letters, whatever alphabet it was written in.

    "Abou Ali" -> "bl", "أبو علي" -> "bl", "Al Hamra" -> "lhmr", "الحمرا" -> "lhmr".
    Doubled consonants count once ("Hassan" = "حسن").
    """
    parts = []
    for word in normalize_text(name).split():
        if word in FILLER_WORDS:
            continue
        if any(is_arabic_letter(ch) for ch in word):
            parts.append(arabic_word_skeleton(word))
        else:
            parts.append(latin_word_skeleton(word))
    joined = "".join(parts)
    # Collapse doubles: "ss" -> "s" (but keep "sh"/"kh"/"gh" as they are).
    collapsed = []
    for ch in joined:
        if not collapsed or collapsed[-1] != ch:
            collapsed.append(ch)
    return "".join(collapsed)


def is_arabic(name: str) -> bool:
    return any(is_arabic_letter(ch) for ch in name)


def similarity(a: str, b: str) -> float:
    return difflib.SequenceMatcher(None, a, b).ratio()


def name_score(typed: str, listed: str) -> float:
    """0 when the names are different shops, else how sure we are (up to 1)."""
    a, b = name_key(typed), name_key(listed)
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    if is_arabic(typed) == is_arabic(listed):
        # Same alphabet: compare the letters themselves.
        shorter, longer = sorted((a, b), key=len)
        if (
            len(shorter) >= MIN_CONTAINED_LENGTH
            and len(shorter) >= MIN_CONTAINED_SHARE * len(longer)
            and shorter in longer
        ):
            return 0.9
        ratio = similarity(a, b)
        return ratio if ratio >= SIMILAR_RATIO else 0.0
    # Arabic against Latin letters: compare how the names sound.
    sa, sb = skeleton(typed), skeleton(listed)
    if len(sa) < MIN_SKELETON_LENGTH or len(sb) < MIN_SKELETON_LENGTH:
        # Too short to tell ("Abou Ali" is only "bl"): only an exact match counts.
        return 0.85 if sa and sa == sb else 0.0
    ratio = similarity(sa, sb)
    return ratio * 0.95 if ratio >= SIMILAR_RATIO else 0.0


@dataclass
class Match:
    provider_id: uuid.UUID
    score: float
    distance_m: float


def find_existing_listing(db: Session, name: str, lat: float, lng: float) -> uuid.UUID | None:
    """The id of the listing this shop already is, or None.

    Candidates: public listings (not rejected) within MATCH_RADIUS_M. The best
    name score wins; on a tie, the nearest.
    """
    point = point_for_query(lat, lng)
    distance = func.ST_Distance(Provider.location, point)
    rows = db.execute(
        select(Provider.id, Provider.name, distance.label("distance_m"))
        .where(
            func.ST_DWithin(Provider.location, point, MATCH_RADIUS_M),
            Provider.status.in_(PUBLIC_STATUSES),
        )
        .order_by(distance, Provider.id)
        .limit(MAX_CANDIDATES)
    ).all()

    best: Match | None = None
    for provider_id, listed_name, distance_m in rows:
        score = name_score(name, listed_name)
        if score <= 0:
            continue
        # Rows come nearest first, so a later row only wins with a higher score.
        if best is None or score > best.score:
            best = Match(provider_id, score, distance_m)
    return best.provider_id if best else None
