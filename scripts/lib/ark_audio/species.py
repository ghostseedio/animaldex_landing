"""Who sounds like what: body size, feet and voice per species slug (the Ark's slugs), and how each timeline sound kind
maps onto a bank's call types.

Cadence: stride frequency at the trot-gallop change is 4.48·M^-0.14 Hz (Heglund and Taylor 1988, M in kg); a walk is
about 0.55 of it, a trot or run 0.9, a gallop 1.1, a sprint 1.25. Footfalls a stride: a walk sets each foot down
apart (4 for quadrupeds, 2 for bipeds); a trot lands diagonal pairs (2); a gallop is a rotary four-beat in two
clusters.
"""
import re

# slug: (English name, class, mass kg, feet, fallback note).  feet: hoof | paw | claw | talon
SPECIES = {
    "red-deer": ("Red deer", "mammal", 160, "hoof"),
    "eurasian-wolf": ("Eurasian wolf", "mammal", 40, "paw"),
    "brown-bear": ("Brown bear", "mammal", 250, "paw"),
    "african-lion": ("African lion", "mammal", 180, "paw"),
    "plains-zebra": ("Plains zebra", "mammal", 300, "hoof"),
    "golden-eagle": ("Golden eagle", "bird", 4.5, "talon"),
    "red-fox": ("Red fox", "mammal", 6, "paw"),
    "domestic-horse": ("Domestic horse", "mammal", 500, "hoof"),
    "black-spiny-tailed-iguana": ("Black spiny-tailed iguana", "reptile", 1.5, "claw"),
    "cheetah": ("Cheetah", "mammal", 50, "paw"),
    "peregrine-falcon": ("Peregrine falcon", "bird", 0.9, "talon"),
    "impala": ("Impala", "mammal", 55, "hoof"),
    "domestic-pigeon": ("Domestic pigeon", "bird", 0.35, "claw"),
}

# Keyword guesses for a slug not in SPECIES (a voice still comes only from a bank or the synth).
_GUESS = [
    (r"bear", ("mammal", 200, "paw")), (r"lion|tiger|leopard|jaguar|puma|cougar|cheetah", ("mammal", 100, "paw")),
    (r"wolf|dog|jackal|coyote|dingo", ("mammal", 30, "paw")), (r"fox", ("mammal", 6, "paw")),
    (r"cat\b|cat$|lynx|serval|caracal", ("mammal", 8, "paw")),
    (r"deer|elk|moose|antelope|gazelle|impala|goat|sheep|ibex|bison|buffalo|cattle|cow|ox", ("mammal", 120, "hoof")),
    (r"horse|zebra|donkey|ass\b|pony", ("mammal", 350, "hoof")), (r"rhino|hippo|elephant", ("mammal", 2000, "hoof")),
    (r"eagle|hawk|falcon|kite|owl|vulture|buzzard", ("bird", 2, "talon")),
    (r"pigeon|dove", ("bird", 0.35, "claw")),
    (r"iguana|lizard|monitor|komodo|gecko|skink|crocodile|alligator|caiman|tortoise|turtle|snake|python|boa", ("reptile", 3, "claw")),
]

# Bank call types each sound kind may use, best first. A species uses the first type its bank has.
KIND_TYPES = {
    "roar": ["roar", "bellow", "howl", "whinny", "growl", "call"],
    "growl": ["growl", "snarl", "grunt", "snort", "roar", "hiss"],
    "snarl": ["snarl", "growl", "snort", "grunt", "hiss"],
    "grunt": ["grunt", "snort", "growl", "hiss"],
    "squeal": ["squeal", "distress", "alarm", "whinny", "call", "hiss"],
    "call": ["call", "alarm", "roar", "howl", "bellow", "whinny", "snort"],
}
# Bank types that are not voices (a pigeon's wing clatter): a voice falls back to one only for a bird (a panic flutter
# for its squeal), and the credits call them by their type, not "call".
NONVOCAL = {"wings"}
# Kinds for which any real call of the species beats a synthesised voice when none of the types above is banked.
ANY_CLIP_KINDS = {"roar", "call", "squeal"}
CALL_KINDS = set(KIND_TYPES)
# Kinds that a bank's alarm/call types should stand in for in birds (a raptor "growl" is its alarm call).
BIRD_TYPES = {k: ["alarm", "call", "squeal", "distress"] for k in KIND_TYPES}
REPTILE_TYPES = {k: ["hiss"] for k in KIND_TYPES}

GAIT_RATE = {"walk": 0.55, "stalk": 0.42, "trot": 0.9, "run": 0.9, "canter": 1.0, "gallop": 1.1, "sprint": 1.25}
# Footfall phases within a stride, quadruped / biped.
GAIT_PHASES = {
    "walk": ([0.0, 0.25, 0.5, 0.75], [0.0, 0.5]),
    "stalk": ([0.0, 0.25, 0.5, 0.75], [0.0, 0.5]),
    "trot": ([0.0, 0.5], [0.0, 0.5]),
    "run": ([0.0, 0.5], [0.0, 0.5]),
    "canter": ([0.0, 0.3, 0.42], [0.0, 0.5]),
    "gallop": ([0.0, 0.1, 0.42, 0.52], [0.0, 0.5]),
    "sprint": ([0.0, 0.08, 0.4, 0.48], [0.0, 0.5]),
}
MOVING = set(GAIT_RATE)
FLIGHT = {"fly", "glide", "soar", "stoop"}  # a bird's flight clips (the harness trace); only `fly` flaps
FLAPPING = {"fly"}
AIRBORNE = FLIGHT | {"strike", "dive", "carry", "hover"}  # a `fly` after one of these is not a take-off
FAST = {"run", "trot", "canter", "gallop", "sprint"}


def info(slug):
    """{'slug','name','class','mass','feet'} for any slug (guessed from its words when not listed)."""
    if slug in SPECIES:
        n, c, m, f = SPECIES[slug]
        return {"slug": slug, "name": n, "class": c, "mass": float(m), "feet": f}
    for pat, (c, m, f) in _GUESS:
        if re.search(pat, slug or ""):
            return {"slug": slug, "name": (slug or "animal").replace("-", " ").capitalize(), "class": c, "mass": float(m), "feet": f}
    return {"slug": slug, "name": (slug or "animal").replace("-", " ").capitalize(), "class": "mammal", "mass": 30.0, "feet": "paw"}


def stride_hz(slug, gait):
    return 4.48 * info(slug)["mass"] ** -0.14 * GAIT_RATE.get(gait, 0.55)


def wingbeat_hz(slug):
    """Flapping-flight wing beats a second: 4.6·M^-1/3 Hz (Pennycuick's scaling; about 6.5 for a 0.35 kg pigeon, 4.8 for
    a peregrine, 2.8 for a golden eagle)."""
    return 4.6 * info(slug)["mass"] ** (-1 / 3)


def footfall_phases(slug, gait):
    quad, bi = GAIT_PHASES.get(gait, GAIT_PHASES["walk"])
    return bi if info(slug)["class"] == "bird" else quad


def footfalls_per_second(slug, gait):
    return stride_hz(slug, gait) * len(footfall_phases(slug, gait))


def call_types(slug, kind):
    c = info(slug)["class"]
    if c == "bird":
        return BIRD_TYPES.get(kind, ["call"])
    if c == "reptile":
        return REPTILE_TYPES.get(kind, ["hiss"])
    return KIND_TYPES.get(kind, [kind])


def size01(slug):
    """0 (a 0.5 kg bird) … 1 (a 500 kg horse), log scale: drives pitch, weight and loudness of the synthesised body sounds."""
    import math
    m = info(slug)["mass"]
    return min(max((math.log10(m) + 0.3) / 3.0, 0.0), 1.0)
