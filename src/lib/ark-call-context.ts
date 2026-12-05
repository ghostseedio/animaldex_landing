/**
 * Context calls (lane CALLS, owner 2026-12-03: "automatic cries when near other
 * animals: barking, roaring, bird calls, whatever is realistic and natural…
 * some animals do it as warnings"). Pure: which kinds of call an animal has
 * (its repertoire, from its species' own stored text and profile, never a
 * fixed species list), and which call it gives now, from what the reactive
 * layer already knows (a predator perceived, a display, a rival or a mate
 * near, its group or its young out of touch), at its real rate.
 *
 * The call types and the behaviour literature they follow:
 * - alarm: a predator perceived. Calls differ by the predator's kind and its
 *   urgency: a raptor in the air gets a short, high, single call (the
 *   "seet" of small birds, Marler 1955, Nature 176: 6–8); one on the ground a
 *   louder repeated call or a mobbing bout, more notes and faster the closer
 *   or more dangerous it is (vervets: Seyfarth, Cheney & Marler 1980, Science
 *   210: 801–803; meerkats: Manser 2001, Proc R Soc B 268: 2315–2324;
 *   chickadees: Templeton, Greene & Davis 2005, Science 308: 1934–1937). Deer
 *   bark at a disturbance (roe deer: Reby, Cargnelutti & Hewison 1999, Behav
 *   Processes 46: 173–179), marmots whistle (Blumstein & Armitage 1997, Anim
 *   Behav 53: 143–171);
 * - warning (threat): toward a too-close threat or rival, a growl, hiss,
 *   snarl or rattle; hostile calls are harsh and low (Morton 1977, Am Nat
 *   111: 855–869), given again and again while the display lasts;
 * - territorial: a grown one of its kind (a rival) within earshot: the
 *   roar, howl, song or duet that says the place is held (lions: McComb,
 *   Packer & Pusey 1994, Anim Behav 47: 379–387; wolves: Harrington & Mech
 *   1979, Behaviour 68: 207–249; song: Catchpole & Slater 2008, Bird Song,
 *   2nd ed.; gibbon duets: Geissmann 2002, Evol Anthropol 11: 28–31);
 * - contact: in a group, the one that has drifted out of touch calls (contact
 *   calls: Kondo & Watanabe 2009, Jpn Psychol Res 51: 197–208); a young one
 *   away from its mother gives its isolation call and she answers (fallow
 *   deer: Torriani, Vannoni & McElligott 2006, Am Nat 168: 412–420; fur
 *   seals: Charrier, Mathevon & Jouventin 2001, Nature 412: 873);
 * - courtship: in its breeding season, a grown one of the other sex near
 *   (red deer roaring: Clutton-Brock & Albon 1979, Behaviour 69: 145–170;
 *   Andersson 1994, Sexual Selection).
 *
 * Only real recordings are played (`ark-audio-plan.ts` `contextBout`): the
 * banks hold a species' own calls, untyped, so each type plays the nearest
 * of its own calls (see there), or nothing when it has none. Visual and audio
 * only: no call ever decides anything in the Ark.
 */

import {unit} from "@/lib/ark-clock";

export const ARK_CALL_TYPES = ["alarm", "warning", "territorial", "courtship", "contact"] as const;
export type ArkCallType = (typeof ARK_CALL_TYPES)[number];

/** Which calls a kind gives, and whether its calls are long ones (roars, howls, trumpets: given sparingly). */
export type ArkCallRepertoire = Record<ArkCallType, boolean> & {long: boolean};

/** The row letters (`call-repertoire.json`): a alarm, w warning, t territorial, m courtship (mating), c contact, L long calls. */
const LETTER: Record<ArkCallType, string> = {alarm: "a", warning: "w", territorial: "t", courtship: "m", contact: "c"};

export const EMPTY_REPERTOIRE: ArkCallRepertoire = Object.freeze({alarm: false, warning: false, territorial: false, courtship: false, contact: false, long: false}) as ArkCallRepertoire;

export function encodeRepertoire(rep: ArkCallRepertoire): string {
    return ARK_CALL_TYPES.filter((t) => rep[t]).map((t) => LETTER[t]).join("") + (rep.long ? "L" : "");
}

export function decodeRepertoire(row: string | null | undefined): ArkCallRepertoire {
    if (!row) return EMPTY_REPERTOIRE;
    return {alarm: row.includes("a"), warning: row.includes("w"), territorial: row.includes("t"), courtship: row.includes("m"), contact: row.includes("c"), long: row.includes("L")};
}

// ---------------------------------------------------------------------------
// The repertoire from the species' own text (the generator, `scripts/ark-call-repertoire.mts`)

/** A phrase about a sound made with the voice (or, for insects and frogs, the body's own song). */
const VOCAL = /\b(call(s|ing|ed)?|song(s)?|sing(s|ing)?|sung|bark(s|ing|ed)?|growl(s|ing|ed)?|roar(s|ing|ed)?|howl(s|ing|ed)?|hiss(es|ing|ed)?|rattl(e|es|ing|ed)|whistl(e|es|ing|ed)|scream(s|ing)?|shriek(s|ing)?|chatter(s|ing)?|grunt(s|ing)?|snort(s|ing)?|bellow(s|ing)?|trumpet(s|ing)?|hoot(s|ing)?|croak(s|ing)?|chirp(s|ing)?|trill(s|ing)?|squeal(s|ing)?|screech(es|ing)?|honk(s|ing)?|bugl(ing|es|ed)|yelp(s|ing)?|whin(e|es|ing)|caw(s|ing)?|coo(s|ing)?|bleat(s|ing)?|snarl(s|ing)?|purr(s|ing)?|duet(s|ting)?|chorus(es)?|stridulat\w*|vocal\w*|voice)\b/i;
/** Names that only look like calls (a trumpetfish, a whooper swan's name, a plant). */
const NOT_VOCAL = /\b(trumpetfish|trumpeter|whooper|bugloss|howlers?|chatterbox|whistler|call(ed)? (it|them|a|the)\b|so[- ]called|is called|are called)\b/i;

const RULES: Record<ArkCallType, RegExp> = {
    alarm: /\b(alarm|alert(s|ing)? (the|others|its|their)|warn(s|ing)? (of|about|others|the (group|flock|herd|colony|troop|family))|sentinel|sentr(y|ies)|danger|predator|startled|disturbed|raptor|hawk|snake)\b/i,
    warning: /\b(growl\w*|snarl\w*|hiss\w*|rattl\w*|spit(s|ting)?|threat(ening)? (call|display|posture|sound)s?|threaten\w*|warn(s|ing)? (off|away)|intruder\w*|aggress\w*|bark(s|ing|ed)?|fend\w* off|confront\w*|scare\w*)\b/i,
    territorial: /\b(territor\w*|roar\w*|howl\w*|duet\w*|great call|advertis\w*|neighbou?r\w*|rival\w*|boundar\w*|claim\w*|hold (feeding|nesting|space|ground)|keep \w+ away|warn \w+ (packs|groups) away|chorus\w*)\b/i,
    courtship: /\b(court\w*|mat(e|es|ing)|attract\w*|rut\w*|breed\w*|lek\w*|serenad\w*|pair[- ]bond\w*|(to|for|toward|towards) (the )?females|females (to|toward|towards|nearby|in)|bugl(ing|es|ed)|spring (song|chorus)|in season)\b/i,
    contact: /\b(contact|touch|together|flock\w*|herd\w*|pack (members|mates)|group\w*|troop\w*|colon(y|ies)|famil(y|ies)|mother\w*|young|calf|calves|cub\w*|pups?|chick\w*|kids?|lambs?|bleat\w*|purr\w*|chatter\w*|keep track|recogni\w*|social)\b/i
};
/** Long calls: given whole and sparingly (`ark-sound.ts` gives long-call banks a slow pace too). */
const LONG = /\b(roar\w*|howl\w*|trumpet\w*|bugl(ing|es|ed)|bellow\w*|boom\w*|whoop\w*|great call|moan\w*|whale song|wail\w*)\b/i;

export type ArkCallPhrase = {field: string; phrase: string};
export type ArkCallEvidence = Partial<Record<ArkCallType | "long", ArkCallPhrase[]>>;

/**
 * Its repertoire from its stored phrases (every vocal phrase of its field guide, behaviour principles and
 * System Dynamics the recipes export kept) and its profile:
 * - a type is named by a vocal phrase that says what for (an alarm, a growl, territory, a mate, the group);
 * - its stored intelligence says it calls the alarm or keeps a sentinel: alarm (the reactive layer's rule);
 * - its stored defence is a threat display: warning (a display is voiced in vocal animals, Morton 1977);
 * - a group-living kind with any voice: contact (Kondo & Watanabe 2009);
 * - a bird whose song is named, with no purpose given: territorial and courtship (song's two functions,
 *   Catchpole & Slater 2008); an insect's or a frog's: courtship (its advertisement call).
 * A kind with no vocal phrase gets only what its flags give; it calls only if it also has recordings.
 */
export function repertoireFromText(
    phrases: ArkCallPhrase[],
    profile: {plan: string; social: string; alarm: boolean; sentinel: boolean; threat: boolean}
): {rep: ArkCallRepertoire; evidence: ArkCallEvidence} {
    const rep: ArkCallRepertoire = {...EMPTY_REPERTOIRE};
    const evidence: ArkCallEvidence = {};
    const cite = (type: ArkCallType | "long", p: ArkCallPhrase) => {
        const list = (evidence[type] ??= []);
        if (list.length < 3 && !list.some((x) => x.phrase === p.phrase)) list.push(p);
    };
    const vocal = phrases.filter((p) => VOCAL.test(p.phrase.replace(NOT_VOCAL, " ")));
    for (const p of vocal) {
        const text = p.phrase.replace(NOT_VOCAL, " ");
        for (const type of ARK_CALL_TYPES) {
            if (RULES[type].test(text)) {
                rep[type] = true;
                cite(type, p);
            }
        }
        if (LONG.test(text)) {
            rep.long = true;
            cite("long", p);
        }
    }
    const bird = /bird/.test(profile.plan);
    const sung = vocal.filter((p) => /\b(song|songs|sing|sings|singing|sung)\b/i.test(p.phrase));
    if (bird && sung.length) {
        for (const type of ["territorial", "courtship"] as const) {
            if (!rep[type]) {
                rep[type] = true;
                cite(type, sung[0]);
            }
        }
    }
    // An insect's or a frog's song with no purpose given: its advertisement call, to mates (crickets: Alexander 1962,
    // Evolution 16: 443–467; frogs: Gerhardt & Huber 2002, Acoustic Communication in Insects and Anurans).
    if (!rep.courtship && /insect|frog|amphibian|anuran/.test(profile.plan) && vocal.length) {
        rep.courtship = true;
        cite("courtship", vocal[0]);
    }
    if (profile.alarm || profile.sentinel) {
        rep.alarm = true;
        cite("alarm", {field: "intelligence", phrase: profile.sentinel ? "keeps a sentinel (stored intelligence)" : "calls the alarm (stored intelligence)"});
    }
    if (profile.threat) {
        rep.warning = true;
        cite("warning", {field: "intelligence", phrase: "a threat display (stored defence)"});
    }
    if (vocal.length && GROUP_LIVING.has(profile.social)) {
        rep.contact = true;
        cite("contact", {field: "profile", phrase: `lives in a ${profile.social} (behaviour profile)`});
    }
    return {rep, evidence};
}

const GROUP_LIVING = new Set(["herd", "flock", "troop", "pack", "group", "colony", "pair"]);

// ---------------------------------------------------------------------------
// When it calls (the reactive layer asks every perception frame)

/** What it knows now, all from the reactive layer (distances in metres, the shared clock in seconds). */
export type ArkCallSituation = {
    now: number;
    /** The predator it reacts to: how far, inside how much of its flight distance, and whether it is in the air. Alarm calls themselves are the reactive layer's `called`. */
    threat?: {distance: number; flightDistance: number; aerial: boolean} | null;
    /** It is displaying at a threat or a rival now (`threat_display`, a parent at bay, a square-up). */
    displaying?: boolean;
    /** The nearest grown one of its kind and sex (a rival) and how far. */
    rival?: number | null;
    /** The nearest grown one of its kind and the other sex, in its breeding season. */
    mate?: number | null;
    /** How far its nearest group mate is (null: none of its group around). */
    kinGap?: number | null;
    /** A young one: how far its parent is. A parent: how far its furthest young one is. */
    youngGap?: number | null;
    /** It is the young one (its gap is from its parent). */
    young?: boolean;
    /** Its body length and how far it hears (m). */
    length: number;
    hearing: number;
    /** It is grown, and its sex where drawn. */
    adult?: boolean;
    sex?: "male" | "female" | null;
};

/** When each type last started, per animal (kept by the caller). */
export type ArkCallMemory = Partial<Record<ArkCallType, number>>;

export type ArkContextCall = {type: ArkCallType; /** 0–1: how pressing (closer threat, a wider gap: more calls, faster). */ urgency: number; aerial?: boolean; /** Seconds it must end within (a mating act's part: `mating-calls-live.ts`); absent: no limit. */ within?: number};

/**
 * Its fewest seconds between two calls of a type (and the seeded spread on top). Real rates, slowed only where a
 * real rate would carpet the scene:
 * - warning: a growl or hiss is repeated every few seconds while the display lasts (Morton 1977);
 * - territorial: songbirds sing 6–10 songs a minute in a bout (Catchpole & Slater 2008), one every 6–10 s at a
 *   rival; roars and howls come in bouts minutes apart (lions: McComb et al. 1994; wolves: Harrington & Mech 1979),
 *   here at most once a minute;
 * - courtship: a bout of calls every 10–20 s while a mate is near (red deer roar up to 2–4 a minute in the rut,
 *   Clutton-Brock & Albon 1979);
 * - contact: a separated one calls every 10–25 s until it is back (Kondo & Watanabe 2009); a lost young one more
 *   often, every 5–8 s (Torriani et al. 2006).
 * Alarm calls are the reactive layer's own (at most every 8 s per animal).
 */
export const CALL_GAP_S: Record<Exclude<ArkCallType, "alarm">, {short: number; long: number; spread: number}> = {
    warning: {short: 3.5, long: 6, spread: 2.5},
    territorial: {short: 7, long: 60, spread: 0.5},
    courtship: {short: 10, long: 25, spread: 10},
    contact: {short: 12, long: 12, spread: 13}
};
/** A lost young one's isolation call. */
export const YOUNG_GAP_S = {base: 5, spread: 3};

/**
 * How far a rival's presence carries a call (m): as far as it listens (its hearing and a half, 20–45 m: a song or a
 * roar is given to a rival well beyond sight, Catchpole & Slater 2008); a mate's, within its hearing, at most 15 m.
 */
const TERRITORIAL_REACH = {min: 20, max: 45, hearing: 1.5};
const COURTSHIP_REACH = 15;

function due(id: string, type: string, last: number | undefined, now: number, base: number, spread: number): boolean {
    if (last === undefined) return true;
    // The spread is seeded per call (by the last one's start), so each wait differs and is the same in a replay.
    return now - last >= base + spread * unit(id, `${type}-gap`, Math.floor(last * 10));
}

/**
 * The call it starts now, if any: the most pressing type its repertoire holds whose situation is on and whose
 * gap has run. Order: warning, territorial, courtship, contact (alarms come first, from the reactive layer's own
 * `called`, and a warning is given only to what is already too close). Asleep or busy animals are never asked.
 */
export function contextCall(id: string, rep: ArkCallRepertoire, s: ArkCallSituation, memory: ArkCallMemory): ArkContextCall | null {
    const gap = (type: Exclude<ArkCallType, "alarm">) => {
        const g = CALL_GAP_S[type];
        return due(id, type, memory[type], s.now, rep.long ? g.long : g.short, g.spread);
    };
    if (rep.warning && s.displaying && gap("warning")) {
        const urgency = s.threat ? clamp01(1 - s.threat.distance / Math.max(s.threat.flightDistance, 0.5)) : 0.6;
        return {type: "warning", urgency};
    }
    // A grown one with a rival of its kind in earshot, and no threat on it: it says the place is held.
    const reach = (r: number) => Math.min(s.hearing, r);
    const earshot = Math.min(Math.max(s.hearing * TERRITORIAL_REACH.hearing, TERRITORIAL_REACH.min), TERRITORIAL_REACH.max);
    if (rep.territorial && s.adult !== false && !s.threat && s.rival != null && s.rival < earshot && gap("territorial")) {
        return {type: "territorial", urgency: clamp01(1 - s.rival / earshot)};
    }
    // In season, a grown one of the other sex near: the calling sex is the male where the sexes are drawn (Andersson 1994).
    if (rep.courtship && s.adult !== false && s.sex !== "female" && !s.threat && s.mate != null && s.mate < reach(COURTSHIP_REACH) && gap("courtship")) {
        return {type: "courtship", urgency: clamp01(1 - s.mate / reach(COURTSHIP_REACH))};
    }
    if (rep.contact && !s.threat) {
        // A young one away from its parent (or the parent of one): the isolation call, and the answer.
        const youngApart = Math.max(3, 4 * s.length);
        if (s.youngGap != null && s.youngGap > youngApart && s.youngGap < s.hearing * 1.5 && due(id, "young", memory.contact, s.now, s.young ? YOUNG_GAP_S.base : CALL_GAP_S.contact.short, s.young ? YOUNG_GAP_S.spread : CALL_GAP_S.contact.spread)) {
            return {type: "contact", urgency: clamp01((s.youngGap - youngApart) / youngApart)};
        }
        // One drifted from its group, still within earshot of it.
        const apart = Math.max(6, 8 * s.length);
        if (s.kinGap != null && s.kinGap > apart && s.kinGap < s.hearing * 1.5 && gap("contact")) {
            return {type: "contact", urgency: clamp01((s.kinGap - apart) / apart)};
        }
    }
    return null;
}

function clamp01(v: number): number {
    return Math.min(Math.max(v, 0), 1);
}

/** Which plays first when the voices are full: alarms, then warnings, territory, courtship, contact. */
export const CALL_PRIORITY: Record<ArkCallType, number> = {alarm: 5, warning: 4.5, territorial: 3.5, courtship: 3.2, contact: 1.5};
