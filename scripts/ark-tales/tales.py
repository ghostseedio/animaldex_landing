#!/usr/bin/env python3
"""Ark tales (lane C34-TALES, owner 12-12: "jungle-book-like storytelling based on their personalities of made up scenarios
in the wild like a bear is mid-arguing with the leopard about something funny or realistic in their own voices").

A made-up but believable scene in the wild: two or three animals, each with a personality drawn from its real species,
mid-conversation from the first frame, a twist, and one animal's lesson landing at the end. End to end:

    premise and script (LLM: personality and comedy principles, never a template) → judge (and one rewrite) →
    voices (one ElevenLabs voice per species, kept across videos; comic timing from gaps, overlaps and pauses) →
    stage (scout a clear spot in the habitat) → shots (the camera grammar from the lines) → film (the face layer:
    jaw from each voice, lids, attention, gestures) → edit (grade, word-by-word captions, the disclosure, a <= 3 s
    lesson button) → QC (subject in frame, mouths move when speaking and rest when not, no banned words, length) →
    deliver (the for-approval folder; never a queue).

    python3 scripts/ark-tales/tales.py make <workdir> --cast brown-bear,leopard [--zone woodland] [--hours 16]
        [--month 10] [--hint "..."] [--from write|voice|stage|shots|film|edit|qc] [--until write|voice] [--hook] [--llm session|api]

Each step writes its own files in <workdir> and is skipped when they exist (unless --from names it or an earlier step).
Spend: LLM through the shared C.llm_parse (session by default for hand runs); ElevenLabs through C.el_speak on this
lane's own ledger (AC_HOME, default /Users/lennybeadle/AnimalDex-work/c34-tales) and its day cap.
"""
import json
import math
import os
import re
import shutil
import subprocess
import sys
from array import array
from typing import List, Optional, Literal

os.environ.setdefault("AC_HOME", "/Users/lennybeadle/AnimalDex-work/c34-tales")
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "ark-autocontent"))
import common as C  # noqa: E402

C.LANE = "c34-tales"
from pydantic import BaseModel, Field  # noqa: E402

REPO = C.REPO
LANE_HOME = os.environ["AC_HOME"]
PREMISE_LOG = f"{LANE_HOME}/premises.jsonl"
# One voice per species for every Ark film (lane MINISTORY4's file, read by the daily stories too): tales add their
# species there, never change an existing one.
SHARED_VOICES = os.environ.get("TALES_VOICES", "/Users/lennybeadle/AnimalDex-work/c34-autocontent/voices.json")
FPS = 30
DISCLOSURE = "A dramatised story from the AnimalDex Ark"
BANNED = re.compile(r"\b(power|powers|superpower)\b", re.I)
OTHER_TAGLINES = re.compile(r"(learn from nature|nature knows best|be like the|wild wisdom)", re.I)
ZONES = ["farm_garden", "seashore", "river_lake", "wetland", "rainforest", "woodland", "grassland", "desert", "mountains", "polar"]
ZONE_CENTRES = {"farm_garden": (6, 36), "wetland": (22, 12), "rainforest": (-48, 20), "woodland": (-42, -26), "grassland": (40, -12), "desert": (105, -4), "mountains": (-10, -50)}
EMOTIONS = ["neutral", "smug", "annoyed", "indignant", "surprised", "scared", "sly", "laughing", "sad", "proud", "deadpan", "excited", "sleepy", "whisper"]
# (what the sandbox acts (round 2): head moves by the face layer; rear_up, lean_in, sulk, bow and recoil by the body layer
# (lane C34-ANIM's acts and reactions); turn_away turns it on its mark. Tail swish and wing flap have no driver yet.)
GESTURES = ["nod", "shake", "toss", "lean_in", "recoil", "shrug", "sulk", "rear_up", "bow", "turn_away"]
MIN_GAP = 0.45  # (one speaker at a time: a beat between turns for the listener's reaction; never a cut-in)


def jload(p, default=None):
    try:
        return json.load(open(p))
    except (OSError, ValueError):
        return default


def jsave(p, d):
    tmp = p + ".tmp"
    json.dump(d, open(tmp, "w"), indent=1, ensure_ascii=False)
    os.replace(tmp, p)


# ---------------- species knowledge ----------------

def species_info(slug):
    cards = jload(f"{REPO}/src/data/ark-species-cards.json", {}).get("bySlug", {})
    mass = jload(f"{REPO}/src/ark-scene/real-mass.json", {}).get("kinds", {})
    card = cards.get(slug) or [None, None, None]
    m = mass.get(slug)
    return {"slug": slug, "name": slug.replace("-", " ").title(), "lesson_name": card[1], "lesson": card[2], "mass_kg": (m[0] if isinstance(m, list) else m)}


# ---------------- writing ----------------

class Character(BaseModel):
    slug: str
    name: str = Field(description="what the others call it: its kind's plain name (\"Bear\", \"Leopard\"), never a human name")
    personality: str = Field(description="two or three traits, each grounded in a named real fact of its species (diet, size, senses, habits, rivals)")
    voice: str = Field(description="how it talks: pace, register, verbal habits that come from what it is")


class Line(BaseModel):
    who: int = Field(description="index into characters")
    to: Optional[int] = Field(description="index of whom it is said to, or null for everyone")
    text: str = Field(description="the spoken words: one short, complete sentence or phrase, never cut off; at most one ElevenLabs v3 audio tag in square brackets where it helps the acting ([sighs], [scoffs], [laughs], [whispers], [gasps], [deadpan])")
    emotion: Literal["neutral", "smug", "annoyed", "indignant", "surprised", "scared", "sly", "laughing", "sad", "proud", "deadpan", "excited", "sleepy", "whisper"]
    gesture: Optional[Literal["nod", "shake", "toss", "lean_in", "recoil", "shrug", "sulk", "rear_up", "bow", "turn_away"]] = Field(default=None, description="the body move that shows what the line means, so it reads with the sound off")
    gap_before: float = Field(description="seconds of silence before this line, the listener's visible reaction: 0.45-1.2, a comic beat up to 1.6; never negative (nobody talks over anybody)")
    beat: Literal["hook", "rehook", "turn", "twist", "lesson", "button"]


class Panel(BaseModel):
    n: int
    see: str = Field(description="what the camera shows, only what this stage can show: who looks at whom, a head move, a body move from the gesture list, a turn away; plain words a child understands")
    speaks: Optional[int] = Field(description="index of the character speaking in this panel, or null for a silent reaction panel")
    line: Optional[int] = Field(description="index into lines of what is said here, or null")
    because: str = Field(description="why this panel follows from the one before (\"because of that…\"); the first panel says what is going on")


class Spine(BaseModel):
    hero: int = Field(description="index of the one hero: the lesson owner")
    want: str = Field(description="what the hero wants, in a child's words")
    obstacle: str = Field(description="what stands in its way")
    setup: str = Field(description="the clue planted early that the ending pays off (Chekhov's gun)")
    choice: str = Field(description="what the hero chooses to do about it: the turn")
    ending: str = Field(description="how it ends, as the result of that choice")
    lesson: str = Field(description="the lesson in a child's words: what the choice proves")


class Script(BaseModel):
    title: str = Field(description="2-5 words, the episode's name")
    sources: List[str] = Field(description="the real stories and story rules drawn on (an Aesop fable, a Kipling tale, the Pixar story spine, three-act want vs obstacle, setup and payoff) and what each gave this one")
    spine: Spine
    premise: str = Field(description="one sentence: who wants what, what stands in the way, the twist")
    believable_because: str = Field(description="the real behaviour or ecology that makes this scene possible in the wild")
    zone: Literal["farm_garden", "wetland", "rainforest", "woodland", "grassland", "desert", "mountains"]
    hours: int = Field(description="the Ark hour of day (6-18) whose light suits the scene; 15-17 for warm low light")
    month: int = Field(description="1-12, the month that suits the scene (fruiting, rut, dry season…)")
    characters: List[Character]
    lines: List[Line]
    storyboard: List[Panel] = Field(description="the story as 6-10 numbered panels, every line in one, plus silent reaction panels where a look or move carries the beat")
    lesson_owner: int = Field(description="index of the animal whose lesson lands at the end")
    hook_caption: str = Field(description="the first on-screen words, at most 6 words, a question or a provocation the scene answers")
    running_gag: str = Field(description="the scene's own gag in a few words (for the premise log, so it never repeats)")
    post_caption: str = Field(description="the social caption: one or two plain sentences that tease the argument, no hashtags")
    hashtags: List[str]


class Verdict(BaseModel):
    score: float = Field(description="0-10 overall")
    first_line_stops_thumb: float
    rehook_every_few_seconds: float
    sounds_like_each_species: float
    species_truth: float = Field(description="10 = every claim and behaviour true for the species")
    twist_lands: float
    lesson_lands_naturally: float
    timing_and_overlaps: float
    family_friendly: float
    problems: List[str]
    fixes: List[str] = Field(description="concrete changes to make, line by line")


PRINCIPLES = """You write short talking-animal scenes for social video, in the spirit of a classic jungle storybook: the animals talk, argue
and scheme like people, but every word and every move is true to what they really are.

PERSONALITY, from the species and never from a stock type:
- Each character's personality comes from named real facts of its species: what it eats and how it gets it, its size and
  strength, its senses (a bear's nose, an owl's hearing), its daily habits (sleeps by day, caches food, hunts alone),
  its real rivals and partners. Its lines prove these facts in passing; never a lecture.
- Each one sounds different: rhythm, vocabulary and attitude follow from the body and the life (slow and heavy,
  quick and twitchy, regal, nosy). A listener should know who speaks with their eyes shut.
- They are not humans in fur: no phones, money, jobs or brands. Their world is food, territory, weather, rivals,
  young, sleep, smells and the season.

A REAL STORY, built the way the old short stories are (principles, never a template):
- Aesop's fables: a small cast, one plain situation, and the moral comes from what a character CHOOSES, never from a
  narrator. Kipling's Jungle Book and Just So Stories: a real trait of the animal is what matters in the end (how the
  leopard got its spots: what it truly is decides the story).
- The story spine (Pixar's): once there was… / every day… / one day… / because of that… / because of that… / until
  finally… / and ever since…. Every beat is CAUSED by the one before ("because of that"), never "and then".
- Three acts in miniature: the want and the problem in the first lines; it gets worse because of what they do; a turn
  that comes from the hero's choice; the result.
- ONE hero (the lesson owner) with ONE clear want and ONE obstacle. The ending is the result of the hero's choice, and
  that choice IS its lesson.
- Setup and payoff (Chekhov's gun): the clue the twist turns on is planted in the first third, in plain sight, so the
  twist is surprising but fair. No random events, nothing out of nowhere.
- A five-year-old must be able to follow it: who the hero is, what it wants, what goes wrong, what it does, how it ends.

THE FIVE-YEAR-OLD TEST (the storyboard is read by a judge playing a five-year-old, who must retell it right):
- Plain words a five-year-old knows. No insider words (tom, ridge, cache, rut, scent-mark…) unless the line itself
  makes them plain ("a bigger leopard from over the hill").
- In the first two lines: who the hero is and what it wants, said plainly; and what is in the way.
- Every surprise is caused by something said or shown earlier, out loud and plain. A feeling comes AFTER its reason,
  never before it. A character doesn't change its mind without a visible reason.
- EVERYTHING THE STORY TURNS ON MUST BE SEEN. The camera shows only the animals: their bodies, their size, how they
  stand, the moves listed below, where they look, who stays and who leaves. A thing that is only talked about (a tree
  mark, a hawk, hidden food, a rival over the hill, last night) does not exist for a five-year-old reading pictures.
  So the want, the problem, the clue, the choice and the ending are all things we watch happen between these animals
  right now: who is bigger, who can rise up tall, who looks away first, who bows, who turns its back and leaves.
- The hero's choice is something it visibly DOES (it rears up, it bows, it turns away, it stays). The other one's
  reaction makes the result clear. The hero's last line says the lesson's idea in plain words, as its own thought.
- One idea per story. Simple beats clever: cut anything a child would ask "why?" about.

DIALOGUE, ONE SPEAKER AT A TIME:
- Clear turns: one speaks, the other visibly reacts (a look, a head move, a body move), then answers. Nobody talks over
  anybody, nobody cuts a line off, no cross-talk. Every line is short and complete.
- Fewer lines; let the looks and moves tell the story. 6-9 lines, 40-58 spoken words in all (the voices act slowly,
  about 2 words a second), so with the reaction beats the scene runs 24-34 s.
- Start in the middle: the first line is already the problem at its funniest or tensest. Each turn adds a new reveal
  or raises the stakes; a beat of silence before the punchline.
- The story reads with the sound off: each line's gesture shows what it means. The moves this stage can act: rear_up
  (rises on its hind legs: showing size, a big claim), lean_in (low and forward: pressing, curious, scheming), recoil
  (a flinch back: shock), sulk (sinks low: deflated, beaten), bow (chest down: giving way, or playful), turn_away (turns
  its back on the other: leaving the argument, the end of it), nod, shake, toss (head up), shrug. Nothing else moves.
- Running gags are welcome inside a scene, but never reuse a premise, gag or punchline from the log you are given.
- The lesson: the hero's last line (or its last choice) lets its lesson land naturally, in its own voice, as what the scene
  just proved; never as a moral announcement, never the word "lesson" and never the word "power". One more short
  reaction line from the other (a button) may follow.

KEEP IT KIND:
- Family-friendly: teasing and trash talk yes, cruelty no. No blood, no kills, no swearing, no innuendo.
- No real people, celebrities, politics, religion, nationalities or accents played for laughs, no slurs, no brands.
- Original words only: no song lyrics, film quotes or catchphrases; never mention a film, book or cartoon.

THE WORLD AND THE CAMERA:
- The scene happens in the AnimalDex Ark, a simulated island where animals live by their real behaviour; the
  habitat you pick must be one both species could really meet in.
- What the camera shows, and all it can show: the animals standing (or lying) a few body lengths apart on open
  ground in that habitat, facing each other and talking, with looks, head moves, blinks and small gestures. No props,
  food, carcasses, trees being climbed, other animals, chases or fights appear on screen. The words must match the
  picture: never describe an action happening in front of us that we would not see. The storyboard's panels show only
  this: who looks at whom, the moves above, the head turns, one turning away.
- So the conflict lives in words, looks and reactions. Off-screen things can be talked about (a smell on the wind, a
  sound in the trees, a stash somewhere, the weather turning), but the twist must play out between the animals we
  see: a reveal, a confession, a reversal of who knew what, something one of them truly is or does.
"""


def premise_log():
    out = []
    if os.path.exists(PREMISE_LOG):
        for line in open(PREMISE_LOG):
            try:
                out.append(json.loads(line))
            except ValueError:
                pass
    return out


def check_words(texts):
    """Banned words and tagline rule over every user-facing text."""
    probs = []
    for t in texts:
        if BANNED.search(t):
            probs.append(f"banned word in: {t!r}")
        if OTHER_TAGLINES.search(t):
            probs.append(f"other tagline in: {t!r}")
        if re.search(r"\blesson\b", t, re.I) and "Every animal has a lesson" not in t:
            probs.append(f"says 'lesson' in the dialogue: {t!r}")
    return probs


def spoken_words(text):
    return len(re.sub(r"\[[^\]]*\]", " ", text).split())


def write_script(wd, cast, hint, zone=None):
    infos = [species_info(s) for s in cast]
    log = premise_log()
    user = ("Write one scene.\n\nThe cast (in this order):\n" + "\n".join(
        f"- {i}: {x['name']} ({x['slug']}), about {x['mass_kg']} kg" + (f"; its lesson card: \"{x['lesson_name']}: {x['lesson']}\"" if x["lesson"] else "; no lesson card")
        for i, x in enumerate(infos))
        + "\n\nThe lesson owner must be one with a lesson card; its lesson's idea is what the twist proves."
        + (f"\nThe owner of AnimalDex asked for this pairing: {hint}" if hint else "")
        + (f"\nThe habitat: {zone}." if zone else "")
        + "\n\nPremises, gags and punchlines already used (never repeat or echo them):\n"
        + ("\n".join(f"- {p.get('premise')} | gag: {p.get('gag')} | twist: {p.get('twist', '')}" for p in log[-60:]) or "- none yet")
        + "\n\nFirst think of five different premises for this cast, each one sentence; pick the one with the strongest first "
          "line and the fairest, most surprising twist; then write it. Return the JSON.")
    s = C.llm_parse("tales:write", PRINCIPLES, user, Script, model="claude-sonnet-5-5", max_tokens=10000, effort="high")
    rounds = []
    for r in range(6):
        g = board_gate(s)
        v = judge(s, infos)
        probs = check_words([l.text for l in s.lines] + [s.title, s.hook_caption, s.post_caption]) + check_turns(s)
        rounds.append({"script": s.model_dump(), "verdict": v.model_dump(), "gate": g, "rules": probs})
        C.log(f"write round {r}: gate {'PASS' if g['passed'] else 'FAIL'} score {v.score} rules {len(probs)}")
        if g["passed"] and not probs and v.score >= 8 and v.family_friendly >= 9 and v.species_truth >= 8:
            break
        if r == 5:
            break
        notes = (["FIRST FIX THE STORYBOARD GATE (it decides whether anything is filmed). A five-year-old reading only the pictures "
                  f"retold it as: {json.dumps(g['retelling'])}"] + [f"GATE: {x}" for x in g["errors"] + g["gaps"]] if not g["passed"] else []) \
            + [f"RULE: {x}" for x in probs] + v.problems + v.fixes
        user2 = (user + "\n\nA draft and notes follow. Rewrite the story to fix every note while keeping what works (a new premise "
                 "is fine if the notes say the story itself doesn't hold). Return the full JSON.\n\nDRAFT:\n"
                 + s.model_dump_json(indent=1) + "\n\nNOTES:\n" + "\n".join(f"- {x}" for x in notes))
        s = C.llm_parse("tales:rewrite", PRINCIPLES, user2, Script, model="claude-sonnet-5-5", max_tokens=10000, effort="high")
    good = [x for x in rounds if x["gate"]["passed"] and not x["rules"]]
    jsave(f"{wd}/write-rounds.json", rounds)
    if not good:
        raise RuntimeError("no draft passed the storyboard gate and the rules; nothing is filmed (see write-rounds.json)")
    best = max(good, key=lambda x: x["verdict"]["score"])
    s = Script.model_validate(best["script"])
    jsave(f"{wd}/script.json", s.model_dump())
    jsave(f"{wd}/gate.json", best["gate"])
    return s


def check_turns(s):
    """One speaker at a time and a board that holds every line: the rules a draft must meet before filming."""
    probs = []
    for k, l in enumerate(s.lines):
        if l.gap_before < 0:
            probs.append(f"line {k} cuts in (gap {l.gap_before}): nobody talks over anybody")
        if l.text.rstrip().endswith(("\u2014", "--", "-")):
            probs.append(f"line {k} is cut off: every line is complete")
        if k and l.who == s.lines[k - 1].who:
            probs.append(f"lines {k - 1} and {k} are the same speaker twice in a row: make it one line or give the other a turn")
    on_board = {p.line for p in s.storyboard if p.line is not None}
    missing = [k for k in range(len(s.lines)) if k not in on_board]
    if missing:
        probs.append(f"lines {missing} are not in any storyboard panel")
    if s.spine.hero != s.lesson_owner:
        probs.append("the hero must be the lesson owner")
    words = sum(spoken_words(l.text) for l in s.lines)
    if words > 62:
        probs.append(f"{words} spoken words: at most 58")
    return probs


class Retelling(BaseModel):
    hero: str = Field(description="who the story is about")
    wants: str = Field(description="what it wants")
    goes_wrong: str = Field(description="what goes wrong, what is in its way")
    hero_does: str = Field(description="what it does about it")
    ending: str = Field(description="how it ends")
    lesson: str = Field(description="what the story teaches")
    questions: List[str] = Field(description="every 'why did that happen?' or 'I don't get it' you have; empty only if you followed all of it")


class GateVerdict(BaseModel):
    errors: List[str] = Field(description="BLOCKING only: a core part the child got wrong or missed (whose story it is, the want, the problem, what the hero does, how it ends, the lesson)")
    gaps: List[str] = Field(description="BLOCKING only: a break in the story's chain of cause and effect: the hero's action doesn't explain the ending, the twist has no setup the child saw, a character changes with no visible reason")
    notes: List[str] = Field(description="non-blocking: curiosity questions and polish (what a word means, what happens after the end, a convenience every fable has)")
    passed: bool = Field(description="true when errors and gaps are both empty")


def board_text(s):
    names = [c.name for c in s.characters]
    out = []
    for p in sorted(s.storyboard, key=lambda x: x.n):
        said = s.lines[p.line].text if p.line is not None and 0 <= p.line < len(s.lines) else None
        said = re.sub(r"\[[^\]]*\]\s*", "", said).strip() if said else None
        who = names[p.speaks] if p.speaks is not None and 0 <= p.speaks < len(names) else None
        out.append(f"Picture {p.n}: {p.see}" + (f"\n  {who} says: \"{said}\"" if who and said else ""))
    return "\n".join(out)


def board_gate(s):
    """The storyboard's hard gate (owner's story rules, 12-12): a judge playing a five-year-old sees ONLY the panels and
    retells the story; a second reading checks the retelling against the intended spine. Any wrong part, any 'why did
    that happen?' or random beat fails the board."""
    board = board_text(s)
    kid = C.llm_parse(
        "tales:gate-retell",
        "You are a five-year-old child. A grown-up shows you a picture book one picture at a time and reads out what the "
        "animals say. Then you tell the story back in your own simple words. You only know what is in the pictures and "
        "the words: don't guess, don't fill holes with what a grown-up would know. If anything didn't make sense, or you "
        "don't know why something happened, ask it honestly in questions.",
        "The pictures:\n\n" + board + "\n\nTell the story back. Return the JSON.", Retelling, model="claude-sonnet-5-5", max_tokens=2000, effort="high")
    sp = s.spine
    names = [c.name for c in s.characters]
    intended = (f"hero: {names[sp.hero] if 0 <= sp.hero < len(names) else sp.hero}\nwants: {sp.want}\nobstacle: {sp.obstacle}\n"
                f"setup paid off: {sp.setup}\nhero's choice: {sp.choice}\nending: {sp.ending}\nlesson: {sp.lesson}")
    v = C.llm_parse(
        "tales:gate-check",
        "You check a storyboard for a children's-level story. You get the story the writers intended and a five-year-old's "
        "retelling made from the storyboard alone. BLOCKING: the child got a core part wrong or missed it (whose story it "
        "is, what the hero wants, what goes wrong, what the hero does, how it ends, the lesson), or the board has a break in "
        "its chain of cause and effect (the hero's choice doesn't lead to the ending, the twist rests on something the child "
        "never saw, a character turns with no visible reason). NOT blocking (notes): a child's curiosity questions (what a "
        "word means, what happens after the end, small conveniences every fable has), naming both animals when the retelling "
        "still centres the hero's choice, simple wording. Calibration: Aesop's The Lion and the Mouse told in six pictures "
        "passes even though a child asks 'what is a hunter?' and 'how did the mouse hear?'. Be strict about the chain, kind "
        "about curiosity.",
        "INTENDED:\n" + intended + "\n\nSTORYBOARD:\n" + board + "\n\nCHILD'S RETELLING:\n" + kid.model_dump_json(indent=1) + "\n\nReturn the JSON.",
        GateVerdict, model="claude-sonnet-5-5", max_tokens=2000, effort="high")
    return {"passed": not v.errors and not v.gaps, "retelling": kid.model_dump(), "errors": v.errors, "gaps": v.gaps, "notes": v.notes, "board": board, "intended": intended}


def judge(s, infos):
    sysj = PRINCIPLES + "\nYou are now the director reading a draft. Score it hard against every principle above (the story structure, one speaker at a time, sound-off readability, species truth); 10 is a scene you would post."
    user = ("Cast facts:\n" + "\n".join(f"- {x['name']}: {x['mass_kg']} kg; lesson card: {x['lesson_name']}: {x['lesson']}" for x in infos)
            + "\n\nDraft:\n" + s.model_dump_json(indent=1)
            + f"\n\nSpoken words: {sum(spoken_words(l.text) for l in s.lines)}. Return the verdict JSON.")
    return C.llm_parse("tales:judge", sysj, user, Verdict, model="claude-sonnet-5-5", max_tokens=4000, effort="high")


# ---------------- voices ----------------

def cast_voices(wd, s):
    """Each species' voice: the shared file's if it has one (kept across videos), else cast now from the account's voices
    (distinct from the others in this scene) and added to the shared file."""
    shared = jload(SHARED_VOICES, {})
    lane = jload(f"{LANE_HOME}/voices.json", {"about": "C34-TALES species voices (also added to the shared voices.json)."})
    taken = set()
    out = []
    pending = []
    for ch in s.characters:
        v = shared.get(ch.slug) or lane.get(ch.slug)
        if v and v["voice_id"] not in taken:
            out.append(v)
            taken.add(v["voice_id"])
        else:
            out.append(None)
            pending.append(ch)
    if pending:
        voices = [v for v in C.el_voices() if v["category"] in ("premade", "professional", "generated")]
        used_by_species = {v["voice_id"] for k, v in {**shared, **lane}.items() if k != "about" and isinstance(v, dict)}

        class Pick(BaseModel):
            slug: str
            voice_id: str
            why: str

        class Picks(BaseModel):
            picks: List[Pick]

        user = ("Cast one voice for each animal below from the account's voices. Each animal keeps this voice in every future video, so pick "
                "for its species' character (size, temperament, how it lives), not only this scene. The voices in one scene must be "
                "clearly different (gender, age, pitch, pace). Prefer a voice no other species uses yet.\n\nThe scene's animals:\n"
                + "\n".join(f"- {c.slug}: {c.personality}; talks: {c.voice}" for c in s.characters)
                + "\n\nAlready cast in this scene: " + ", ".join(f"{s.characters[i].slug} = {o['name']}" for i, o in enumerate(out) if o)
                + "\nAnimals to cast now: " + ", ".join(c.slug for c in pending)
                + "\nVoices already used by other species (avoid): " + ", ".join(sorted(used_by_species))
                + "\n\nThe account's voices:\n" + "\n".join(f"- {v['voice_id']}: {v['name']} {json.dumps(v['labels'])}" for v in voices))
        picks = C.llm_parse("tales:cast", "You are a casting director for animated nature comedy.", user, Picks, model="claude-sonnet-5-5", max_tokens=1500, effort="medium").picks
        by = {p.slug: p for p in picks}
        names = {v["voice_id"]: v["name"] for v in voices}
        for i, ch in enumerate(s.characters):
            if out[i] is None:
                p = by.get(ch.slug)
                if not p or p.voice_id not in names or p.voice_id in taken:
                    raise RuntimeError(f"no usable voice cast for {ch.slug}")
                v = {"voice_id": p.voice_id, "name": names[p.voice_id], "why": p.why, "seed": 7, "fallback_voice_id": None, "cast_by": "C34-TALES"}
                out[i] = v
                taken.add(p.voice_id)
                lane[ch.slug] = v
                shared = jload(SHARED_VOICES, {})
                if ch.slug not in shared:
                    shared[ch.slug] = v
                    jsave(SHARED_VOICES, shared)
        jsave(f"{LANE_HOME}/voices.json", lane)
    jsave(f"{wd}/casting.json", [{"slug": c.slug, "character": c.name, **out[i]} for i, c in enumerate(s.characters)])
    return out


def speech_span(align):
    """The first and last spoken character's times in a line's audio (s)."""
    st = [t for ch, t in zip(align["chars"], align["starts"]) if ch.strip()]
    en = [t for ch, t in zip(align["chars"], align["ends"]) if ch.strip()]
    return (st[0] if st else 0.0), (en[-1] if en else 0.0)


def pcm(path, rate=48000):
    raw = subprocess.run([C.FFMPEG, "-v", "error", "-i", path, "-ac", "1", "-ar", str(rate), "-f", "s16le", "-"], capture_output=True, check=True).stdout
    a = array("h")
    a.frombytes(raw)
    return a


def rms_frames(samples, rate=48000, fps=FPS, n=None):
    hop = rate // fps
    n = n or (len(samples) + hop - 1) // hop
    out = []
    for f in range(n):
        seg = samples[f * hop:(f + 1) * hop]
        out.append(round(math.sqrt(sum(x * x for x in seg) / len(seg)) / 32768, 5) if len(seg) else 0.0)
    return out


TEMPO = float(os.environ.get("TALES_TEMPO", "1.08"))  # (the voices speak ~1.8 words a second in v3's acted reads; a touch faster, pitch kept)
LONG_PAUSE = 0.30   # a silence inside a line longer than this is cut down to KEEP_PAUSE (the read's own drama, tightened)
KEEP_PAUSE = 0.16


def tighten(src, al, out):
    """A line's audio cut to its speech, its long inner pauses shortened, a little faster (pitch kept): written to `out`
    (wav). Returns its duration and a map from the source's time to the new one (for the word times)."""
    tokens = []  # every spoken run in the source (tags too: a [sighs] is a sound)
    cur_s = cur_e = None
    for ch, st, en in zip(al["chars"], al["starts"], al["ends"]):
        if ch.isspace():
            if cur_s is not None:
                tokens.append((cur_s, cur_e))
            cur_s = None
        else:
            cur_s = st if cur_s is None else cur_s
            cur_e = en
    if cur_s is not None:
        tokens.append((cur_s, cur_e))
    if not tokens:
        tokens = [(0.0, 0.3)]
    chunks = [[max(0.0, tokens[0][0] - 0.04), tokens[0][1]]]
    for a, b in tokens[1:]:
        if a - chunks[-1][1] > LONG_PAUSE:
            chunks[-1][1] += KEEP_PAUSE / 2
            chunks.append([a - KEEP_PAUSE / 2, b])
        else:
            chunks[-1][1] = b
    chunks[-1][1] += 0.12
    # the map: source time -> new time (before the tempo), piecewise
    seg, acc = [], 0.0
    for a, b in chunks:
        seg.append((a, b, acc))
        acc += b - a
    filt = "".join(f"[0:a]atrim={a:.3f}:{b:.3f},asetpts=PTS-STARTPTS[c{i}];" for i, (a, b) in enumerate(chunks))
    filt += "".join(f"[c{i}]" for i in range(len(chunks))) + f"concat=n={len(chunks)}:v=0:a=1,aresample=48000,atempo={TEMPO}[o]"
    subprocess.run([C.FFMPEG, "-y", "-v", "error", "-i", src, "-filter_complex", filt, "-map", "[o]", "-ac", "1", out], check=True)

    def remap(t):
        for a, b, o in seg:
            if t <= b:
                return (o + max(0.0, t - a)) / TEMPO
        return acc / TEMPO
    return acc / TEMPO, remap


def voice(wd, s, voices):
    """Every line voiced (cached per line), tightened to its speech, laid on the timeline by its gap (an overlap where it
    cuts in; long pauses a little shorter: the comic beat kept), one stem per character and the mix; each line's spoken
    words with their times (captions and faces)."""
    vd = f"{wd}/voice"
    os.makedirs(vd, exist_ok=True)
    t = 0.3  # (the first word within the first second: the cold open)
    lines = []
    prev_end = None
    for k, l in enumerate(s.lines):
        v = voices[l.who]
        import hashlib
        mp3 = f"{vd}/{hashlib.sha1((v['voice_id'] + '|' + l.text).encode()).hexdigest()[:12]}.mp3"
        old = f"{vd}/{k:02d}.mp3"
        if not os.path.exists(mp3 + ".align.json") and os.path.exists(old + ".align.json") and json.load(open(old + ".align.json")).get("text") == l.text:
            shutil.copy(old, mp3)
            shutil.copy(old + ".align.json", mp3 + ".align.json")
        if not os.path.exists(mp3 + ".align.json"):
            stab = 0.0 if l.emotion == "whisper" else 0.5
            C.el_speak(v["voice_id"], l.text, mp3, f"tales:{os.path.basename(wd)}:{k}", seed=v.get("seed", 7), stability=stab, fallback_voice_id=v.get("fallback_voice_id"))
        al = json.load(open(mp3 + ".align.json"))
        wav = mp3[:-4] + ".tight.wav"
        dur, remap = tighten(mp3, al, wav)
        if prev_end is not None:
            g = l.gap_before
            # (one speaker at a time: never under the reaction beat, never over it by much)
            gap = max(MIN_GAP, min(max(g, 0.0), 1.4) * 0.8)
            t = prev_end + gap
        # words with their times on the timeline (tags left out)
        words = []
        cur, cs, pe = "", None, 0.0
        for ch, st, en in zip(al["chars"], al["starts"], al["ends"]):
            if ch.isspace():
                if cur:
                    words.append((cur, cs, pe))
                cur, cs = "", None
            else:
                if cs is None:
                    cs = st
                cur += ch
                pe = en
        if cur:
            words.append((cur, cs, pe))
        clean, depth = [], 0
        for w, ws, we in words:
            if w.startswith("["):
                depth = 1
            if depth:
                if w.endswith("]"):
                    depth = 0
                continue
            clean.append({"w": w, "t0": round(t + remap(ws), 3), "t1": round(t + remap(we), 3)})
        a = 0.0
        if k == 0 and clean and clean[0]["t0"] > 0.9:
            # (a leading tag (a laugh, a sigh) pushes the first word late: start the line earlier, and past zero cut the
            # tag's head, so the first word still lands inside the first second)
            shift = clean[0]["t0"] - 0.9
            if t - shift < 0:
                a = shift - t
            t = max(0.0, t - shift)
            clean = [{**c, "t0": round(c["t0"] - shift, 3), "t1": round(c["t1"] - shift, 3)} for c in clean]
        lines.append({"k": k, "who": l.who, "to": l.to, "emotion": l.emotion, "gesture": l.gesture, "beat": l.beat, "text": l.text,
                      "src": wav, "a": round(a, 3), "b": round(dur, 3), "t0": round(t, 3), "t1": round(t + dur - a, 3), "words": clean})
        prev_end = t + dur - a
    duration = prev_end + 0.5
    # stems: each character's lines at their times; the mix
    n = len(s.characters)
    for i in range(n):
        mine = [x for x in lines if x["who"] == i]
        ins, filt = [], []
        for j, x in enumerate(mine):
            ins += ["-i", x["src"]]
            filt.append(f"[{j}:a]atrim={x['a']}:{x['b']},asetpts=PTS-STARTPTS,aresample=48000,adelay={int(x['t0'] * 1000)}:all=1[a{j}]")
        mixin = "".join(f"[a{j}]" for j in range(len(mine)))
        fc = ";".join(filt) + f";{mixin}amix=inputs={len(mine)}:normalize=0:duration=longest,apad=whole_dur={duration:.3f},atrim=0:{duration:.3f}[o]"
        subprocess.run([C.FFMPEG, "-y", "-v", "error", *ins, "-filter_complex", fc, "-map", "[o]", "-ac", "1", "-ar", "48000", f"{vd}/stem{i}.wav"], check=True)
    ins = sum([["-i", f"{vd}/stem{i}.wav"] for i in range(n)], [])
    subprocess.run([C.FFMPEG, "-y", "-v", "error", *ins, "-filter_complex", "".join(f"[{i}:a]" for i in range(n)) + f"amix=inputs={n}:normalize=0[o]", "-map", "[o]", f"{vd}/dialogue.wav"], check=True)
    nf = int(round(duration * FPS))
    rms = {str(i): rms_frames(pcm(f"{vd}/stem{i}.wav"), n=nf) for i in range(n)}
    perform = {"fps": FPS, "duration": round(duration, 3), "lines": [{"who": x["who"], "to": x["to"], "t0": x["t0"], "t1": x["t1"], "emotion": x["emotion"], "gesture": x["gesture"]} for x in lines], "rms": rms}
    jsave(f"{wd}/timeline.json", {"duration": duration, "lines": lines})
    jsave(f"{wd}/perform.json", perform)
    return lines, duration


class Cut(BaseModel):
    drop: List[int] = Field(description="indices of whole lines to cut")
    why: str


def trim_to_length(wd, s, lines, duration, limit=36.0):
    """A voiced scene over `limit` s: whole lines cut (never rewritten: their audio is kept), chosen by the model so the
    story, the twist and the lesson still land. Returns the trimmed script, or None when no cut is needed."""
    if duration <= limit:
        return None
    user = (f"This voiced scene runs {duration:.1f} s; it must run at most {limit - 2:.0f} s. Cut whole lines (you cannot rewrite any). "
            "Keep the first line, the twist, the lesson line and the button; cut what repeats a beat or is weakest; the remaining "
            "lines must still follow on from each other and every callback must still have its set-up.\n\nLines (index, seconds, who, text):\n"
            + "\n".join(f"{x['k']}: {x['t1'] - x['t0']:.1f} s, {s.characters[x['who']].name}: {x['text']}" for x in lines))
    c = C.llm_parse("tales:trim", PRINCIPLES, user, Cut, model="claude-sonnet-5-5", max_tokens=1500, effort="medium")
    keep = [l for k, l in enumerate(s.lines) if k not in set(c.drop)]
    if len(keep) < 6:
        raise RuntimeError(f"trim would leave {len(keep)} lines")
    d = s.model_dump()
    d["lines"] = [l.model_dump() for l in keep]
    s2 = Script.model_validate(d)
    jsave(f"{wd}/script.json", s2.model_dump())
    jsave(f"{wd}/trim.json", {"from_s": round(duration, 2), "dropped": [{"k": k, "text": s.lines[k].text} for k in c.drop], "why": c.why})
    return s2


# ---------------- staging and shots ----------------

def stage_json(wd, s, zone=None, hours=None, month=None):
    import calendar
    import datetime
    z = zone or s.zone
    h = hours or s.hours
    mo = month or s.month
    d = calendar.timegm(datetime.datetime(2026, mo, 10, h).timetuple())
    st = {"zone": z, "hours": h, "date": d, "cast": [{"slug": c.slug, "name": c.name} for c in s.characters]}
    if mo in (12, 1, 2) and z in ("woodland", "mountains", "grassland", "farm_garden"):
        st["snow"] = 0.55
    if z in ZONE_CENTRES:
        st["centre"] = {"x": ZONE_CENTRES[z][0], "z": ZONE_CENTRES[z][1]}
    jsave(f"{wd}/stage.json", st)
    return st


def plan_shots(lines, duration, n_cast, lesson_owner, sleepers=None):
    """The camera grammar from the lines: the cold open close on the first speaker; a single on each speaker, cut to
    the listener's reaction close-up inside long lines and at a reaction beat; a low angle for the twist; the two-shot
    for the punchline (round 2: the wide held them too small to read a bow); a slow push on the lesson owner's last
    line; shots <= 3 s. No over-the-shoulder: with its listener lying low it held the speaker small and far. A sleeper
    (`sleepers`: who -> the time it gets up) is held in singles, not close-ups, till then: close on a lowered head the
    lens saw only its back."""
    shots = []
    sleepers = sleepers or {}

    def awake(kind, t):
        if kind.startswith("close:") and t < sleepers.get(int(kind.split(":")[1]), -1):
            return "single:" + kind.split(":")[1]
        return kind

    def asleep(kind, t):
        # (a sleeper's shot before it gets up: the lens at its lowered head's level, not above it (from above, the
        # owner saw the back of the bear's head))
        return kind.startswith("single:") and t < sleepers.get(int(kind.split(":")[1]), -1)

    def add(t0, t1, kind, **kw):
        t0 = max(0.0, t0)
        if shots and t0 < shots[-1]["t1"]:
            t0 = shots[-1]["t1"]
        kind = awake(kind, t0)
        if kw.get("rear"):
            pass
        elif asleep(kind, t0):
            kw = {**kw, "eye": True}
        elif (kind.startswith("single:") or kind.startswith("close:")) and int(kind.split(":")[1]) in sleepers:
            # (round 3: up again, a big sleeper still carries its head low: the lens stays at its eye height, looking
            # up at its face, not down on its crown)
            kw = {**kw, "eye": "awake"}
        if t1 - t0 < 0.5:
            if shots:
                shots[-1]["t1"] = max(shots[-1]["t1"], t1)
            return
        while t1 - t0 > 3.0:
            mid = t0 + min(2.6, (t1 - t0) / 2)
            shots.append({"t0": round(t0, 3), "t1": round(mid, 3), "kind": kind, **kw})
            t0 = mid
            kind = kind.replace("single", "close") if kind.startswith("single") else ("single:" + kind.split(":")[1] if kind.startswith("close") else kind)
        shots.append({"t0": round(t0, 3), "t1": round(t1, 3), "kind": kind, **kw})

    side = 1
    for k, x in enumerate(lines):
        nxt = lines[k + 1] if k + 1 < len(lines) else None
        # (one speaker at a time: a speaker's shot ends just after its line, so the beat before the next line is on the
        # next speaker, reacting, before it answers)
        end = min(x["t1"] + 0.15, nxt["t0"]) if nxt else duration
        start = shots[-1]["t1"] if shots else 0.0
        listener = x["to"] if x["to"] is not None else ((1 - x["who"] if x["who"] < 2 else 0) if n_cast > 1 else x["who"])
        prev = lines[k - 1] if k else None
        if k == 0:
            kind = f"close:{x['who']}"
        elif prev and prev["gesture"] in ("rear_up", "paw_lift") and prev["who"] != x["who"]:
            # (the answer to a rear-up: the two of them, side on, so the height is seen against the other)
            kind = "two"
        elif x["beat"] == "twist":
            kind = f"low:{x['who']}"
        elif x["beat"] == "button" or (nxt is None and x["who"] != lesson_owner):
            kind = "two"
        elif x["beat"] == "lesson":
            kind = f"single:{x['who']}"
        else:
            kind = f"single:{x['who']}" if k % 5 != 4 else "two"
        if x["gesture"] == "bow" and k > 0:
            # (a bow is a whole-body move, often the turn of the story: never on a close crop)
            kind = "two"
        if kind == "two" and x["who"] >= 2:
            # (the two-shot holds the pair (cast 0 and 1); a third one speaking is held in its own single)
            kind = f"single:{x['who']}"
        dur = x["t1"] - x["t0"]
        if x["gesture"] in ("rear_up", "paw_lift") and kind.startswith("single:"):
            # (round 3: the rear-up whole, from the front side, back far enough for its face and raised paws: never
            # the low lens under its belly, and no reaction cut that would miss it)
            add(start, end, kind, side=side, rear=True)
        elif dur > 2.6 and kind != "two":
            # (a long line: the speaker, a cut to the listener taking it in, back to the speaker close)
            a = x["t0"] + dur * 0.5
            b = min(a + 1.1, x["t1"] - 0.6)
            add(start, a, kind, side=side)
            add(a, b, f"close:{listener}")
            add(b, end, f"close:{x['who']}")
        else:
            add(start, end, kind, side=side)
    # the two of them together in the last seconds before the card at least once
    if not any(s_["kind"] in ("two", "wide") for s_ in shots[-2:]) and shots:
        last = shots[-1]
        if last["t1"] - last["t0"] > 1.6:
            last["t1"] = round(last["t1"] - 1.2, 3)
            shots.append({"t0": last["t1"], "t1": round(duration, 3), "kind": "two", "side": 1})
    shots[-1]["t1"] = round(duration, 3)
    return shots


# ---------------- edit ----------------

FONT = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "public/video-fonts/Anton-Regular.ttf")  # owner 12-22: font pair C
FONT2 = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "public/video-fonts/Montserrat-ExtraBold.ttf")
SPEAKER_COLOURS = [(255, 214, 102), (140, 220, 255), (190, 255, 160)]


def font(size, bold=True):
    from PIL import ImageFont
    for f in (FONT, FONT2, "/System/Library/Fonts/Helvetica.ttc"):
        if os.path.exists(f):
            return ImageFont.truetype(f, size)
    return ImageFont.load_default()


def draw_text_block(img, text_rows, centre_y, size, colours, stroke=7, max_w=920):
    """Rows of (word, colour) runs, centred, with a dark stroke."""
    from PIL import ImageDraw
    d = ImageDraw.Draw(img)
    f = font(size)
    y = centre_y - len(text_rows) * size * 0.6
    for row in text_rows:
        widths = [d.textlength(w + " ", font=f) for w, _ in row]
        x = (img.width - sum(widths)) / 2
        for (w, c), ww in zip(row, widths):
            d.text((x, y), w, font=f, fill=c, stroke_width=stroke, stroke_fill=(10, 10, 14))
            x += ww
        y += size * 1.18


def caption_rows(words, now, size, colour, max_w=900):
    """The current caption chunk (up to ~5 words), the word being said bright, the rest dimmer; wrapped to rows."""
    from PIL import Image, ImageDraw
    d = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    f = font(size)
    rows, row, w = [], [], 0
    for x in words:
        said = now >= x["t0"] - 0.02
        c = colour if said else tuple(int(v * 0.55) for v in colour)
        ww = d.textlength(x["w"] + " ", font=f)
        if row and w + ww > max_w:
            rows.append(row)
            row, w = [], 0
        row.append((x["w"], c))
        w += ww
    if row:
        rows.append(row)
    return rows


def chunks_of(lines, max_words=5):
    """Each line's words in caption chunks of up to `max_words`, breaking after punctuation where it can."""
    out = []
    for x in lines:
        cur = []
        for wd in x["words"]:
            cur.append(wd)
            if len(cur) >= max_words or (len(cur) >= 3 and re.search(r"[.,!?;:—-]$", wd["w"])):
                out.append({"who": x["who"], "words": cur})
                cur = []
        if cur:
            out.append({"who": x["who"], "words": cur})
    for c in out:
        c["t0"] = c["words"][0]["t0"]
        c["t1"] = c["words"][-1]["t1"] + 0.25
    return out


# (a lifted shot's shoulder: from 0.6 up, rolled off to at most 0.9, so a bright rim stays a rim, not a glow)
LIFT_KNEE, LIFT_ROOM = 0.6, 0.3


def lifted(y, gamma):
    """A value through a lifted shot's curve (as `expose_for_subjects` draws it)."""
    y = max(0.0, y) ** (1 / gamma)
    return y if y <= LIFT_KNEE else LIFT_KNEE + LIFT_ROOM * math.tanh((y - LIFT_KNEE) / LIFT_ROOM)


def expose_for_subjects(wd, fr, out, target=0.70, knee=0.55):
    """Per shot, the exposure its subject wants: the 97th-percentile brightness inside the subject's box on screen (its
    head and middle, from the film's QC log) brought down to `target`, a dim one lifted toward 0.6 (at most x1.4), and a
    soft shoulder above `knee` so nothing clips. Applied as a per-shot curve (PIL), before the look."""
    import math
    from PIL import Image
    try:
        os.nice(10)
    except OSError:
        pass
    shutil.rmtree(out, ignore_errors=True)
    os.makedirs(out, exist_ok=True)
    rows = [json.loads(l) for l in open(f"{wd}/film/qc.jsonl")]
    shots = jload(f"{wd}/shots.json", [])
    files = sorted(os.listdir(fr))
    W, H = Image.open(f"{fr}/{files[0]}").size

    def box(r, ids_):
        xs, ys = [], []
        for i in ids_:
            o = r["on"].get(str(i))
            if not o:
                continue
            for p in (o["head"], o["middle"]):
                if p[2] < 1:
                    xs.append((p[0] + 1) / 2 * W)
                    ys.append((1 - p[1]) / 2 * H)
        if not xs:
            return None
        span = max(max(xs) - min(xs), max(ys) - min(ys), W * 0.12)
        pad = span * 0.45
        x0, x1 = max(0, min(xs) - pad), min(W, max(xs) + pad)
        y0, y1 = max(0, min(ys) - pad), min(H, max(ys) + pad)
        return (int(x0), int(y0), int(x1), int(y1)) if x1 - x0 > 8 and y1 - y0 > 8 else None

    def pct(img, b, q):
        h = img.crop(b).convert("L").histogram()
        n = sum(h)
        acc = 0
        for v in range(255, -1, -1):
            acc += h[v]
            if acc >= n * (1 - q):
                return v / 255
        return 0.0

    def p97(img, b):
        return pct(img, b, 0.97)

    gains = []
    for sh in shots:
        f0, f1 = int(round(sh["t0"] * FPS)), int(round(sh["t1"] * FPS))
        who = sh["kind"].split(":")[1] if ":" in sh["kind"] else None
        ids_ = [who] if who is not None else (["0", "1"] if sh["kind"] == "two" else sorted({k for r in rows[:1] for k in r["on"]}))
        vals, mids = [], []
        for f in [f0 + (f1 - f0) * k // 4 for k in (1, 2, 3)]:
            if 0 <= f < min(len(rows), len(files)):
                b = box(rows[f], ids_)
                if b:
                    im = Image.open(f"{fr}/{files[f]}")
                    vals.append(p97(im, b))
                    mids.append(pct(im, b, 0.5))
        p = sorted(vals)[len(vals) // 2] if vals else target
        m = sorted(mids)[len(mids) // 2] if mids else 0.3
        # (down to `target` when its highlights are bright; a subject in low-key light (canopy shade, a low sun: its rim
        # bright, its body dark) lifted by its middle tone toward 0.30, at most x1.6; the shoulder keeps the rim from clipping)
        gamma = None
        if p >= 0.6 and m >= 0.22:
            g = min(1.0, max(0.72, target / max(p, 1e-3)))
        else:
            g = min(1.6, max(0.6 / max(p, 1e-3), 0.30 / max(m, 1e-3), 1.0))
            # (round 3: a lift is a curve, not a gain: its middle tone brought up as far as the gain would, its highlights
            # barely (a backlit leopard's rim, x1.6, had glowed as a bright outline), then a firmer shoulder)
            if g > 1.001 and 0 < m * g < 0.98:
                gamma = round(math.log(max(m, 1e-3)) / math.log(m * g), 3)
        row = {"t0": sh["t0"], "t1": sh["t1"], "kind": sh["kind"], "subject_p97": round(p, 3), "subject_p50": round(m, 3), "gain": round(g, 3)}
        if gamma:
            row["gamma"] = gamma
        gains.append(row)

    def lut(g, gamma=None):
        out_ = []
        for v in range(256):
            if gamma:
                y = (v / 255) ** (1 / gamma)
                if y > LIFT_KNEE:
                    y = LIFT_KNEE + LIFT_ROOM * math.tanh((y - LIFT_KNEE) / LIFT_ROOM)
            else:
                y = g * v / 255
                if y > knee:
                    y = knee + (1 - knee) * math.tanh((y - knee) / (1 - knee))
            out_.append(int(round(min(1.0, y) * 255)))
        return out_ * 3

    luts = {}
    for i, f in enumerate(files):
        t = i / FPS
        row = next((x for x in gains if x["t0"] <= t < x["t1"]), gains[-1] if gains else {"gain": 1.0})
        key = (round(row["gain"], 3), row.get("gamma"))
        if key not in luts:
            luts[key] = lut(*key)
        Image.open(f"{fr}/{f}").convert("RGB").point(luts[key]).save(f"{out}/{f}", quality=95)
    return gains


def edit(wd, s, lines, duration, voices_):
    """Grade the frames (ffmpeg: contrast, a warm-teal split, a vignette, fine grain), then caption them (PIL), then the
    lesson button over the last frames (<= 3 s, the picture keeps moving under it), with the dialogue and a quiet
    habitat bed."""
    from PIL import Image, ImageDraw
    fr = f"{wd}/film/frames"
    gd = f"{wd}/edit/graded"
    od = f"{wd}/edit/final"
    for d_ in (gd, od):
        shutil.rmtree(d_, ignore_errors=True)
        os.makedirs(d_, exist_ok=True)
    # (round 2: each shot exposed for its subject first (a pale bear's back read near-white), then the look: a gentle
    # contrast, a cool shadow and only a touch of warmth up top, highlights rolled off under white)
    xd = f"{wd}/edit/exposed"
    exposures = expose_for_subjects(wd, fr, xd)
    jsave(f"{wd}/edit/exposures.json", exposures)
    grade = ("eq=contrast=1.06:saturation=1.1:gamma=0.98,"
             "colorbalance=rs=-0.03:gs=-0.01:bs=0.04:rh=0.015:gh=0.005:bh=-0.015,"
             "curves=all='0/0.02 0.25/0.23 0.5/0.5 0.75/0.76 1/0.95',"
             "vignette=angle=PI/4.6,noise=alls=4:allf=t")
    C.run(["nice", "-n", "10", C.FFMPEG, "-y", "-v", "error", "-threads", "4", "-framerate", str(FPS), "-i", f"{xd}/%05d.jpg", "-vf", grade, "-q:v", "2", f"{gd}/%05d.jpg"], heavy=True)
    frames = sorted(os.listdir(gd))
    chunks = chunks_of(lines)
    owner = s.characters[s.lesson_owner]
    info = species_info(owner.slug)
    card_t0 = max(duration - 2.6, lines[-1]["t1"] - 0.4 if lines else duration - 2.6)
    card_t0 = max(card_t0, duration - 3.0)
    big = font(64)
    small = font(30)
    for i, fname in enumerate(frames):
        t = i / FPS
        img = Image.open(f"{gd}/{fname}").convert("RGB")
        W, H = img.size
        # the disclosure: small, top, the first 3 s and under the card
        if t < 3.2 or t >= card_t0:
            d = ImageDraw.Draw(img)
            tw = d.textlength(DISCLOSURE, font=small)
            d.text(((W - tw) / 2, 150), DISCLOSURE, font=small, fill=(240, 240, 240), stroke_width=3, stroke_fill=(0, 0, 0))
        # the hook caption: huge, the first 1.8 s, upper third
        if t < 1.8:
            rows = caption_rows([{"w": w, "t0": 0} for w in s.hook_caption.split()], 1, 92, (255, 255, 255), max_w=940)
            draw_text_block(img, rows, int(H * 0.27), 92, None, stroke=9)
        # dialogue captions: the chunk being said, the speaker's colour, word by word, lower middle (above the UI)
        if t < card_t0:
            cur = [c for c in chunks if c["t0"] - 0.05 <= t < c["t1"]]
            for j, c in enumerate(cur[-2:]):
                rows = caption_rows(c["words"], t, 72, SPEAKER_COLOURS[c["who"] % 3])
                draw_text_block(img, rows, int(H * 0.66) + j * 130, 72, None)
        else:
            # the lesson button: the picture dimmed under it, the owner's lesson, the tagline
            u = min(1.0, (t - card_t0) / 0.3)
            ov = Image.new("RGBA", img.size, (8, 10, 16, int(150 * u)))
            img = Image.alpha_composite(img.convert("RGBA"), ov).convert("RGB")
            d = ImageDraw.Draw(img)
            head = f"{owner.name.upper()}'S LESSON"
            hw = d.textlength(head, font=small)
            d.text(((W - hw) / 2, H * 0.40), head, font=small, fill=(255, 214, 102), stroke_width=3, stroke_fill=(0, 0, 0))
            rows = caption_rows([{"w": w, "t0": 0} for w in (info["lesson_name"] or "").split()], 1, 84, (255, 255, 255), max_w=940)
            draw_text_block(img, rows, int(H * 0.47), 84, None, stroke=8)
            rows = caption_rows([{"w": w, "t0": 0} for w in (info["lesson"] or "").split()], 1, 46, (235, 235, 235), max_w=900)
            draw_text_block(img, rows, int(H * 0.57), 46, None, stroke=5)
            tag = C.MOTTO
            tw = d.textlength(tag, font=font(40))
            d.text(((W - tw) / 2, H * 0.70), tag, font=font(40), fill=(255, 255, 255), stroke_width=4, stroke_fill=(0, 0, 0))
        img.save(f"{od}/{fname}", quality=93)
    # the audio: the dialogue, and a quiet bed of wind in leaves under it (no music: the voices carry it)
    out = f"{wd}/tale.mp4"
    C.run(["nice", "-n", "10", C.FFMPEG, "-y", "-v", "error", "-threads", "4", "-framerate", str(FPS), "-i", f"{od}/%05d.jpg", "-i", f"{wd}/voice/dialogue.wav",
           "-f", "lavfi", "-t", f"{duration:.3f}", "-i", "anoisesrc=color=pink:amplitude=0.05:seed=4",
           "-filter_complex", "[2:a]lowpass=f=900,highpass=f=120,volume=0.35[bed];[1:a]loudnorm=I=-15:TP=-1.5:LRA=9,aresample=48000[dl];[dl][bed]amix=inputs=2:normalize=0:duration=first[a]",
           "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", out], heavy=True)
    return out


# ---------------- the shared hook (lane C34-HOOKS) ----------------

def hook_step(wd, s, lines, duration):
    """The shared hook module's 0-5 s opener cut onto the tale (`tale-hooked.mp4`), from the tale's own frames only (no
    generated opener: the scene is staged, its hook must be too). Any failure falls back to the tale's own cold open."""
    try:
        sys.path.insert(0, os.path.join(REPO, "scripts"))
        import hooks as H
        import hooks.facts as HF
        facts, ids = [], []
        for c in s.characters:
            f = HF.species_facts(name=species_info(c.slug)["name"])
            facts += [f"{c.name}: {x}" for x in f.get("facts", [])[:6]]
            ids.append(f.get("id"))
        owner = species_info(s.characters[s.lesson_owner].slug)
        story = (f"A dramatised talking-animal scene: {s.premise} Lines: " + " / ".join(f"{s.characters[x['who']].name}: {re.sub(r'[[][^]]*[]]', '', x['text']).strip()}" for x in lines))
        ctx = H.HookContext(flow="tales", video_id=os.path.basename(wd), species=", ".join(c.name for c in s.characters), facts=facts, story=story, surface="social",
                            lesson=f"{owner['lesson_name']}: {owner['lesson']}", species_profile_id=ids[s.lesson_owner],
                            note="dialogue cold-open: two animals mid-argument from frame 1; open on the sharpest line or reaction of the scene, mid-action; the scene is staged, so no generated opener")
        src = H.Source(id=os.path.basename(wd), path=f"{wd}/tale.mp4", desc=f"talking scene, {', '.join(c.name for c in s.characters)} face to face in the {s.zone}", kind="ark", t0=0, t1=duration, generate_ok=False)
        res = H.make_hook(ctx, [src], f"{wd}/hook")
        if not res.get("ok"):
            C.log("hook: no candidate passed its QC; the tale keeps its own cold open")
            return None
        out = H.prepend(res, f"{wd}/tale.mp4", f"{wd}/tale-hooked.mp4")
        jsave(f"{wd}/hook-used.json", {"caption": res["cand"].get("caption"), "dur": res["dur"], "score": res["score"], "out": out})
        return out
    except Exception as e:  # (the hook is a bonus: the tale stands on its own)
        C.log("hook failed, the tale keeps its own cold open:", repr(e)[:300])
        return None


# ---------------- QC ----------------

def qc(wd, s, lines, duration):
    rows = [json.loads(l) for l in open(f"{wd}/film/qc.jsonl")]
    probs, stats = [], {}
    # subject in frame: the shot's subject's head (both heads for a two-shot or a wide) inside the 9:16 frame
    bad = 0
    # (round 3: an eye-level shot of a low head (`eye`) is judged by the animal, its head or its body in frame: the
    # head point the page measures sits up at its crown (the crouch and the head dip are drawn on the GPU), above a
    # frame that holds its face)
    eye_spans = [(x["t0"], x["t1"]) for x in jload(f"{wd}/shots.json", []) if x.get("eye")]
    inside = lambda p: abs(p[0]) <= 0.95 and abs(p[1]) <= 0.95 and p[2] < 1  # noqa: E731
    for r in rows:
        # (a two-shot frames the pair, the first two; a wide every one)
        who = [r["subject"]] if r["subject"] is not None else ["0", "1"] if r["shot"] == "two" and len(r["on"]) > 2 else list(r["on"].keys())
        eye = any(a <= r["t"] < b for a, b in eye_spans)
        ok = True
        for w in who:
            o = r["on"][str(w)]
            if not (inside(o["head"]) or (eye and inside(o["middle"]))):
                ok = False
        bad += 0 if ok and not r["blocked"] else 1
    stats["subject_out_or_blocked_share"] = round(bad / max(1, len(rows)), 3)
    if bad / max(1, len(rows)) > 0.10:
        probs.append(f"subject out of frame or blocked in {bad} of {len(rows)} frames")
    # mouths: each line's speaker's jaw opens while it speaks; a silent animal's jaw rests
    for x in lines:
        fs = [r for r in rows if x["t0"] + 0.05 <= r["t"] <= x["t1"] - 0.05]
        if not fs:
            continue
        j = [r["jaw"][str(x["who"])] for r in fs]
        # (a whisper is mouthed small: half the bar)
        k_ = 0.5 if x.get("emotion") == "whisper" else 1.0
        if max(j) < 0.3 * k_ or sum(j) / len(j) < 0.08 * k_:
            probs.append(f"line {x['k']}: the speaker's jaw barely moves (max {max(j):.2f}, mean {sum(j) / len(j):.2f})")
    talking = [(x["t0"], x["t1"], x["who"]) for x in lines]
    silent_open = 0
    total = 0
    for r in rows:
        for w, v in r["jaw"].items():
            if not any(a <= r["t"] <= b + 0.15 and int(w) == who for a, b, who in talking):
                total += 1
                silent_open += v > 0.12
    stats["jaw_open_while_silent_share"] = round(silent_open / max(1, total), 3)
    if silent_open / max(1, total) > 0.03:
        probs.append(f"jaws open while silent in {silent_open} of {total} animal-frames")
    probs += check_words([x["text"] for x in lines] + [s.title, s.hook_caption, s.post_caption])
    # the subject never blown out: each shot's subject highlights after its exposure (before the shoulder rolls them off)
    ex = jload(f"{wd}/edit/exposures.json", [])
    if ex:
        # (as encoded: the gain, then the soft shoulder above 0.55; past 0.92 a face reads blown)
        sh_ = lambda y: y if y <= 0.55 else 0.55 + 0.45 * math.tanh((y - 0.55) / 0.45)  # noqa: E731
        stats["subject_highlight_max"] = round(max(lifted(x["subject_p97"], x["gamma"]) if x.get("gamma") else sh_(x["subject_p97"] * x["gain"]) for x in ex), 3)
        if stats["subject_highlight_max"] > 0.92:
            probs.append(f"a subject's highlights reach {stats['subject_highlight_max']} after exposure")
    # one speaker at a time: each line starts after the last one ended, with a beat for the reaction
    for a, b in zip(lines, lines[1:]):
        if b["t0"] < a["t1"] + MIN_GAP - 0.02:
            probs.append(f"line {b['k']} starts {round(a['t1'] - b['t0'], 2)} s before line {a['k']} ends (+{MIN_GAP} beat): overlapping")
    if not (20 <= duration <= 40):
        probs.append(f"duration {duration:.1f} s is outside 20-40 s")
    shots = jload(f"{wd}/shots.json", [])
    stats["shots"] = len(shots)
    stats["longest_shot_s"] = round(max((x["t1"] - x["t0"] for x in shots), default=0), 2)
    if stats["longest_shot_s"] > 3.05:
        probs.append(f"a shot runs {stats['longest_shot_s']} s")
    # the first word lands in the first second
    stats["first_word_s"] = lines[0]["words"][0]["t0"] if lines and lines[0]["words"] else None
    if stats["first_word_s"] is None or stats["first_word_s"] > 1.0:
        probs.append(f"first word at {stats['first_word_s']} s")
    # frame brightness (no black frames): mean of a few frames
    from PIL import Image, ImageStat
    fr = sorted(os.listdir(f"{wd}/film/frames"))
    dark = [f for f in fr[:: max(1, len(fr) // 20)] if sum(ImageStat.Stat(Image.open(f"{wd}/film/frames/{f}").convert("L").resize((54, 96))).mean) < 18]
    if dark:
        probs.append(f"dark frames: {dark[:5]}")
    res = {"ok": not probs, "problems": probs, "stats": stats}
    jsave(f"{wd}/qc.json", res)
    return res


# ---------------- deliver ----------------

def contact_sheet(wd, out, cols=6, rows=4):
    from PIL import Image, ImageDraw
    fr = sorted(os.listdir(f"{wd}/edit/final"))
    n = cols * rows
    pick = [fr[min(len(fr) - 1, int(i * len(fr) / n))] for i in range(n)]
    tw, th = 216, 384
    sheet = Image.new("RGB", (cols * tw, rows * (th + 26)), (12, 12, 16))
    d = ImageDraw.Draw(sheet)
    for i, f in enumerate(pick):
        im = Image.open(f"{wd}/edit/final/{f}").resize((tw, th))
        x, y = (i % cols) * tw, (i // cols) * (th + 26)
        sheet.paste(im, (x, y))
        d.text((x + 6, y + th + 4), f"{int(f[:5]) / FPS:5.1f} s", fill=(220, 220, 220), font=font(18))
    sheet.save(out, quality=88)


def script_md(wd, s, lines, casting, verdicts, qcres):
    L = [f"# {s.title}", "", f"**Premise:** {s.premise}", "", f"**Why it could happen:** {s.believable_because}", "",
         f"**Habitat:** {s.zone}, Ark hour {s.hours}, month {s.month}. **Lesson owner:** {s.characters[s.lesson_owner].name}", "", "## Cast", ""]
    for c, v in zip(s.characters, casting):
        L.append(f"- **{c.name}** ({c.slug}): {c.personality} Voice: *{v['name']}* ({v.get('why', '')}).")
    sp = s.spine
    hero = s.characters[sp.hero].name if 0 <= sp.hero < len(s.characters) else "?"
    L += ["", "## Story structure", "", "Drawn on:"] + [f"- {x}" for x in s.sources] + [
        "", f"- **Hero:** {hero}", f"- **Wants:** {sp.want}", f"- **Obstacle:** {sp.obstacle}", f"- **Setup (paid off):** {sp.setup}",
        f"- **Choice:** {sp.choice}", f"- **Ending:** {sp.ending}", f"- **Lesson:** {sp.lesson}"]
    g = jload(f"{wd}/gate.json")
    if g:
        r = g["retelling"]
        L += ["", "## Storyboard (passed the five-year-old retelling gate before filming)", "", "```", g["board"], "```", "",
              "**The five-year-old's retelling (judge saw only the storyboard):**", "",
              f"- Hero: {r['hero']}", f"- Wants: {r['wants']}", f"- Goes wrong: {r['goes_wrong']}", f"- Does: {r['hero_does']}",
              f"- Ending: {r['ending']}", f"- Lesson: {r['lesson']}", f"- Questions: {'; '.join(r['questions']) or 'none'}",
              f"- Gate: {'PASS' if g['passed'] else 'FAIL'}" + ("; " + "; ".join(g["errors"] + g["gaps"]) if g["errors"] or g["gaps"] else "")]
    L += ["", "## Script (with timing; one speaker at a time)", ""]
    for x in lines:
        g = f" _{x['gesture']}_" if x.get("gesture") else ""
        L.append(f"- `{x['t0']:5.2f}–{x['t1']:5.2f}` **{s.characters[x['who']].name}** ({x['emotion']}, {x['beat']}){g}: {x['text']}")
    L += ["", f"**Hook caption:** {s.hook_caption}", f"**Running gag:** {s.running_gag}", "", f"**Post:** {s.post_caption} {DISCLOSURE}. {C.MOTTO} " + " ".join("#" + h.lstrip("#") for h in s.hashtags), ""]
    L += ["## Writing rounds", ""] + [f"- round {i + 1}: gate {('PASS' if v.get('gate', {}).get('passed') else 'FAIL') if v.get('gate') else 'n/a'}, director {v['verdict']['score']}/10. Problems: " + "; ".join((v.get("gate", {}) or {}).get("errors", [])[:2] + v["verdict"]["problems"][:3]) for i, v in enumerate(verdicts)]
    L += ["", "## QC", "", f"- ok: {qcres['ok']}", f"- stats: {json.dumps(qcres['stats'])}"] + [f"- problem: {p}" for p in qcres["problems"]]
    open(f"{wd}/SCRIPT.md", "w").write("\n".join(L) + "\n")


def deliver(wd, dest_root=os.environ.get("TALES_FOR_APPROVAL", "/Users/lennybeadle/AnimalDex-work/c34-tales/for-approval")):
    """The tale for the owner's approval (never a queue): the film (and the hooked cut when there is one), its script,
    casting, contact sheet and the performance layer's still/talking stills."""
    d = os.path.join(dest_root, os.path.basename(wd))
    os.makedirs(d, exist_ok=True)
    for f in ("tale.mp4", "tale-hooked.mp4", "SCRIPT.md", "casting.json", "contact.jpg", "qc.json", "script.json", "shots.json", "trim.json"):
        if os.path.exists(f"{wd}/{f}"):
            shutil.copy(f"{wd}/{f}", f"{d}/{f}")
    for f in sorted(os.listdir(f"{wd}/probe")) if os.path.isdir(f"{wd}/probe") else []:
        if f.startswith("perf-") or f.startswith("face-"):
            shutil.copy(f"{wd}/probe/{f}", f"{d}/{f}")
    face_pairs(wd, f"{d}/before-after.jpg")
    hook_sources(wd, d)
    return d


def hook_sources(wd, d):
    """For the shared hook module (lane C34-HOOKS): the film, its clean graded frames (no captions) and every line with
    its speaker, times and beat; the sharpest line marked (the twist, else the opening hook)."""
    s = jload(f"{wd}/script.json", {})
    tl = jload(f"{wd}/timeline.json", {})
    chars = s.get("characters", [])
    lines = [{"k": x["k"], "text": x["text"], "t0": x["t0"], "t1": x["t1"], "who": x["who"], "species": chars[x["who"]]["slug"] if x["who"] < len(chars) else None,
              "name": chars[x["who"]]["name"] if x["who"] < len(chars) else None, "emotion": x.get("emotion"), "beat": x.get("beat"),
              "words": x.get("words", [])} for x in tl.get("lines", [])]
    pick = next((x for x in lines if x["beat"] == "twist"), None) or next((x for x in lines if x["beat"] == "hook"), lines[0] if lines else None)
    shots = jload(f"{wd}/shots.json", [])
    jsave(f"{d}/hook-sources.json", {"id": f"tale:{os.path.basename(wd)}", "mp4": f"{d}/tale.mp4", "clean_frames": f"{wd}/edit/graded/%05d.jpg", "fps": FPS,
                                     "duration": tl.get("duration"), "title": s.get("title"), "premise": s.get("premise"), "lines": lines,
                                     "sharpest": pick["k"] if pick else None, "shots": shots,
                                     "note": "close:N / single:N shots frame speaker N's face big; captions are burned into tale.mp4, clean_frames have none"})


def face_pairs(wd, out):
    """The performance layer at a glance: a row per character, its close-up with the face still (jaw shut), talking (jaw
    open) and squinting (lids), side by side and labelled."""
    from PIL import Image, ImageDraw
    names = [c["name"] for c in jload(f"{wd}/stage.json", {}).get("cast", [])]
    cols = [("shut", "still"), ("open", "talking"), ("squint", "squint (lids)")]
    rows = [i for i in range(len(names)) if all(os.path.exists(f"{wd}/probe/face-{i}-{k}.jpg") for k, _ in cols)]
    if not rows:
        return None
    w, h, top = 360, 640, 44
    sheet = Image.new("RGB", (w * len(cols), (h + top) * len(rows)), (16, 16, 20))
    dr = ImageDraw.Draw(sheet)
    fnt = font(26)
    for r, i in enumerate(rows):
        for c, (k, label) in enumerate(cols):
            sheet.paste(Image.open(f"{wd}/probe/face-{i}-{k}.jpg").convert("RGB").resize((w, h)), (c * w, r * (h + top) + top))
            dr.text((c * w + 12, r * (h + top) + 8), f"{names[i]}: {label}", fill=(240, 240, 240), font=fnt)
    sheet.save(out, quality=88)
    return out


# ---------------- main ----------------

STEPS = ["write", "voice", "stage", "shots", "film", "edit", "qc"]


def main():
    C.set_backend_from_argv()
    a = sys.argv[1:]
    if not a or a[0] != "make":
        print(__doc__)
        sys.exit(2)
    wd = os.path.abspath(a[1])
    os.makedirs(wd, exist_ok=True)

    def opt(name, default=None):
        return a[a.index(f"--{name}") + 1] if f"--{name}" in a else default

    cast = (opt("cast") or "").split(",")
    start = STEPS.index(opt("from")) if opt("from") else 0
    redo = lambda step: STEPS.index(step) >= start and opt("from") is not None  # noqa: E731

    if not os.path.exists(f"{wd}/script.json") or redo("write"):
        s = write_script(wd, cast, opt("hint"), opt("zone"))
    else:
        s = Script.model_validate(jload(f"{wd}/script.json"))
    C.log("script:", s.title, "|", s.premise)
    until = opt("until")
    if until == "write":
        return
    voices_ = cast_voices(wd, s)
    if not os.path.exists(f"{wd}/timeline.json") or redo("voice"):
        lines, duration = voice(wd, s, voices_)
        s2 = trim_to_length(wd, s, lines, duration)
        if s2:
            s = s2
            lines, duration = voice(wd, s, voices_)
    else:
        tl = jload(f"{wd}/timeline.json")
        lines, duration = tl["lines"], tl["duration"]
    C.log(f"voiced: {len(lines)} lines, {duration:.1f} s")
    if until == "voice":
        return
    film = f"{REPO}/scripts/ark-tales/film.mjs"
    if not os.path.exists(f"{wd}/probe/probe.json") or redo("stage"):
        stage_json(wd, s, opt("zone"), int(opt("hours")) if opt("hours") else None, int(opt("month")) if opt("month") else None)
        C.run(["node", film, "probe", "--stage", f"{wd}/stage.json", "--out", f"{wd}/probe", "--candidates", opt("candidates", "8")], heavy=True)
    if not os.path.exists(f"{wd}/shots.json") or redo("shots"):
        st_ = jload(f"{wd}/stage.json", {}) if os.path.exists(f"{wd}/stage.json") else {}
        sleepers = {i: next((x["t0"] for x in lines if x["who"] == i and x["gesture"] in ("rear_up", "paw_lift")), duration)
                    for i, c in enumerate(st_.get("cast", [])) if c.get("doing") == "sleep"}
        jsave(f"{wd}/shots.json", plan_shots(lines, duration, len(s.characters), s.lesson_owner, sleepers))
    if not os.path.exists(f"{wd}/film/qc.jsonl") or redo("film"):
        C.run(["node", film, "film", "--stage", f"{wd}/stage.json", "--probe", f"{wd}/probe/probe.json", "--perform", f"{wd}/perform.json", "--shots", f"{wd}/shots.json", "--out", f"{wd}/film"], heavy=True)
    # the performance layer's before and after for the report: each one's close-up, still face vs talking face
    if not os.path.exists(f"{wd}/probe/face-0-open.jpg") or redo("film"):
        for i in range(len(s.characters)):
            C.run(["node", film, "face", "--stage", f"{wd}/stage.json", "--probe", f"{wd}/probe/probe.json", "--who", str(i), "--out", f"{wd}/probe",
                   "--tests", json.dumps([["shut", 0, 0.05, 0, 0], ["open", 1, 0.05, 0, 0], ["squint", 0.35, 0.45, 0, 0.08]])], heavy=True)
    if not os.path.exists(f"{wd}/tale.mp4") or redo("edit"):
        edit(wd, s, lines, duration, voices_)
    if "--hook" in a and (not os.path.exists(f"{wd}/hook-used.json") or redo("edit")):
        hook_step(wd, s, lines, duration)
    res = qc(wd, s, lines, duration)
    contact_sheet(wd, f"{wd}/contact.jpg")
    script_md(wd, s, lines, jload(f"{wd}/casting.json"), jload(f"{wd}/write-rounds.json", []), res)
    if res["ok"] and not any(p.get("dir") == os.path.basename(wd) for p in premise_log()):
        with open(PREMISE_LOG, "a") as f:
            f.write(json.dumps({"dir": os.path.basename(wd), "cast": cast, "premise": s.premise, "gag": s.running_gag, "twist": s.lines[-2].text if len(s.lines) > 1 else "", "title": s.title}) + "\n")
    C.log("qc:", json.dumps(res))
    C.log("delivered:", deliver(wd))


if __name__ == "__main__":
    main()
