/**
 * Ark snaps (lane snap-srv, owner 2026-12-14): the words stored beside a still (`public.ark_snaps.state`), from what the
 * scene itself said of the animal when it was shot (`scripts/ark-moment-clips/clip-entry.ts` `about`). Nothing here is
 * guessed: an activity the scene did not report is "awake"; a place is the Ark's own zone, island and keeping; who is
 * near is the kinds drawn near it. The chat words them in the animal's voice (`ark-snap.ts`), never adding to them.
 */

/** What the clip page's `about(id)` answers. */
export type ArkSnapAbout = {
    awake: boolean;
    act: string | null;
    asleep: boolean;
    doing: string | null;
    airborne: boolean;
    rest: string | null;
    under: number;
    near: string[];
    zone: string | null;
    island: "wild" | "town";
    area: string | null;
    enclosure: string | null;
    hour: number;
    /** Its eyes' height above the ground under it (m). */
    height_m?: number;
    /** The animals drawn ahead of it, within its sight, nearest first. */
    ahead?: Array<{id: string; name: string; species: string; d: number}>;
    in_water?: boolean;
    /** What the scene draws it doing when the photo is taken (`snap`): its reactive layer's action wins over its day's. */
    drawn?: {reactive: {action: string; crouch?: number} | null; sleepClip?: {rigged: boolean; sleepClipped: boolean; rigWeight?: number | null} | null} | null;
};

export type ArkSnapActivity = "asleep" | "resting" | "standing" | "eating" | "drinking" | "hunting" | "moving" | "flying" | "swimming" | "playing" | "grooming" | "hiding" | "watching" | "alert" | "awake";

/** The reactive layer's drawn action (`reactive.ts` ReactiveAction) as the still's word; "off": its own day decides. */
const DRAWN: Record<string, ArkSnapActivity> = {
    asleep: "asleep",
    doze: "resting",
    feed: "eating",
    drink: "drinking",
    stalk: "hunting",
    watch_prey: "hunting",
    play: "playing",
    groom: "grooming",
    shelter: "hiding",
    hide_behind_parent: "hiding",
    scan: "watching",
    sentinel: "watching",
    look_kin: "watching",
    watch_camera: "watching",
    investigate_camera: "watching",
    alert: "alert",
    freeze: "alert",
    startle: "alert",
    flee: "alert",
    back_off_camera: "alert",
    withdraw: "alert",
    threat_display: "alert",
    approach_kin: "moving",
    follow_mixed: "moving",
    aloft: "flying"
};

/** `public.ark_snaps.state`: the keys `ark_snap_record_v1` accepts. */
export type ArkSnapState = {
    activity: ArkSnapActivity;
    place_words: string;
    near: string[];
    hour: number;
    with_young?: number;
    island: "wild" | "town";
    kept_in?: "a home" | "a farm" | "the zoo";
    dark?: boolean;
    height_m?: number;
    /** False when the still's drawn pose does not read as its state (asleep by its day, drawn on its feet). */
    pose_reads?: boolean;
    /** What was in its sight: the animals ahead (with how they are to it, from the Ark's own food links and family), water, light. */
    sight?: ArkSnapSight;
};

/** FRIENDS-TOGETHER: "your friend" (a friend tie of the Ark, `voyage_ties`), "your friend, in the photo" when it is framed with it. */
export type ArkSnapRelation = "your young" | "your kind" | "you hunt it" | "hunts you" | "your friend" | "your friend, in the photo";
/**
 * SNAP-ROBUST (owner 2026-12-19: a promised picture always arrives, and is honest): what the picture shows when it is not
 * a plain photo of the animal (absent: it is). Kept in `sight` (a key `ark_snap_record_v1` already takes):
 *   burrow    it, down in its burrow, through the scene's cutaway;
 *   den       the way into its burrow or den, where it is (it has gone in, out of sight);
 *   water     the water's surface over it (it is under);
 *   spot      its spot, from a little way back (it is there, hidden by the leaves or the rocks);
 *   portrait  a portrait of its kind (its own rig) at the Ark's landing: not where it is now.
 */
export type ArkSnapShown = "burrow" | "den" | "water" | "spot" | "portrait";
export type ArkSnapSight = {in_sight?: Array<{name: string; distance_m: number; relation?: ArkSnapRelation}>; water?: boolean; light: "day" | "dusk" | "night"; shown?: ArkSnapShown};

/**
 * What was in its sight, from the scene's `ahead` list and the Ark's own relations: its young (by id), its kind, and the
 * food links between its kind and theirs (`voyage_food_links`). The thing worth looking at (`lookAt`): its young, then a
 * hunter or prey, then any animal within 12 m; null: where it faces.
 */
export function arkSnapSight(about: ArkSnapAbout & {species?: string}, options: {young: string[]; hunts: string[]; huntedBy: string[]; dark: number; /** FRIENDS-TOGETHER: its friends drawn near it now, and which of them are framed with it. */ friends?: Array<{id: string; name: string; d: number; framed?: boolean}>}): {sight: ArkSnapSight; lookAt: string | null} {
    const friends = options.friends ?? [];
    const friendOf = (id: string) => friends.find((f) => f.id === id);
    const relationOf = (thing: {id: string; species: string}): ArkSnapRelation | undefined =>
        options.young.includes(thing.id) ? "your young" : friendOf(thing.id) ? (friendOf(thing.id)!.framed ? "your friend, in the photo" : "your friend") : options.huntedBy.includes(thing.species) ? "hunts you" : options.hunts.includes(thing.species) ? "you hunt it" : about.species && thing.species === about.species ? "your kind" : undefined;
    const ahead = (about.ahead ?? []).slice(0, 5);
    // (A friend near it that is not ahead of it is still in its world: listed after what it sees, at most two.)
    const extra = friends.filter((f) => !ahead.some((thing) => thing.id === f.id)).slice(0, 2).map((f) => ({id: f.id, name: f.name, species: "", d: f.d}));
    const things = [...ahead, ...extra].map((thing) => ({thing, relation: relationOf(thing)}));
    const rank = (r: ArkSnapRelation | undefined) => (r === "your young" ? 0 : r === "your friend, in the photo" || r === "your friend" ? 0.5 : r === "hunts you" || r === "you hunt it" ? 1 : r === "your kind" ? 2 : 3);
    const worth = [...things].filter(({thing, relation}) => relation || thing.d <= 12).sort((a, b) => rank(a.relation) - rank(b.relation) || a.thing.d - b.thing.d)[0];
    return {
        sight: {
            ...(things.length ? {in_sight: things.map(({thing, relation}) => ({name: thing.name.slice(0, 60), distance_m: Math.round(thing.d), ...(relation ? {relation} : {})}))} : {}),
            ...(about.in_water ? {water: true} : {}),
            light: options.dark > 0.66 ? "night" : options.dark > 0.25 ? "dusk" : "day"
        },
        lookAt: worth?.thing.id ?? null
    };
}

const ZONES: Record<string, string> = {
    coral_reef: "the coral reef",
    open_ocean: "the open ocean",
    seashore: "the seashore",
    river_lake: "the rivers and lakes",
    wetland: "the wetlands",
    rainforest: "the rainforest",
    woodland: "the woodland",
    grassland: "the grassland",
    desert: "the desert",
    mountains: "the mountains",
    polar: "the polar ice",
    farm_garden: "the farm and garden"
};

const KEPT: Record<string, ArkSnapState["kept_in"]> = {house: "a home", farm: "a farm", zoo: "the zoo"};

/** How it rests, as a spot words can name (the tap card's rest status). */
const REST_SPOTS: Record<string, string> = {
    asleep_den: "in its den",
    resting_den: "in its den",
    asleep_burrow: "in its burrow",
    asleep_buried: "buried in the ground",
    asleep_perch: "up on a perch",
    asleep_hanging: "hanging upside down",
    asleep_water: "in the water",
    asleep_huddle: "huddled with others",
    dozing_sun: "in the sun",
    basking: "in the sun"
};

const EATING = new Set(["forage", "graze", "browse", "visit_flowers"]);
const MOVING = new Set(["wander", "crawl", "climb", "to_roost", "burrow"]);
const RESTING = new Set(["rest", "watch", "perch", "bask", "idle", "breathe"]);

/** The one word for what it was doing, by the scene's own state; "awake" when it said nothing more. */
export function arkSnapActivity(about: Pick<ArkSnapAbout, "asleep" | "doing" | "act" | "airborne" | "rest" | "under" | "drawn">): ArkSnapActivity {
    const word = dayActivity(about);
    // "Asleep" only when a sleep or lying clip is what is drawn (and drawn with weight). A body the scene calls asleep but draws standing (a rig in
    // its standing clip, or a model with no rig, posed as it was made) looks like it is standing in the picture.
    const clip = about.drawn?.sleepClip;
    // (The rig's weight is how much of the drawn body its clip poses: at 0 the model stands as it was made.)
    const sleepDrawn = Boolean(clip?.sleepClipped) && (clip?.rigWeight ?? 1) >= 0.5;
    return word === "asleep" && clip && !sleepDrawn ? "standing" : word;
}

function dayActivity(about: Pick<ArkSnapAbout, "asleep" | "doing" | "act" | "airborne" | "rest" | "under" | "drawn">): ArkSnapActivity {
    // What is drawn wins: an animal its day calls asleep but that the scene draws looking up or crouched is not "asleep".
    const action = about.drawn?.reactive?.action ?? "off";
    if (action !== "off" && DRAWN[action]) return DRAWN[action];
    if (action !== "off") return "awake";
    const act = (about.act ?? "").toLowerCase();
    if (/hunt|stalk|chase|pounce|ambush/.test(act) || about.doing === "stalk") return "hunting";
    if (/eat|feed|meal|graze|browse|forage|kill/.test(act)) return "eating";
    if (about.asleep || (about.rest ?? "").startsWith("asleep") || about.doing === "sleep") return "asleep";
    if (about.doing && EATING.has(about.doing)) return "eating";
    if (about.doing === "drink") return "drinking";
    if (about.airborne || about.doing === "fly" || about.doing === "soar" || about.doing === "circle_light") return "flying";
    if (about.doing === "swim" || about.doing === "dive" || about.under > 0.2) return "swimming";
    if (about.doing === "play") return "playing";
    if (about.doing === "groom") return "grooming";
    if (about.doing === "hide") return "hiding";
    if (about.rest || (about.doing && RESTING.has(about.doing))) return "resting";
    if (about.doing && MOVING.has(about.doing)) return "moving";
    return "awake";
}

/** Where it was, in the Ark's words: its spot when the rest says one, its zone, and the island. */
export function arkSnapPlaceWords(about: Pick<ArkSnapAbout, "rest" | "zone" | "island" | "area" | "drawn">): string {
    // A rest spot only while it is drawn resting there (not when the reactive layer has it up).
    const up = about.drawn?.reactive?.action && !["off", "asleep", "doze"].includes(about.drawn.reactive.action);
    const spot = about.rest && !up ? REST_SPOTS[about.rest] ?? null : null;
    const kept = about.area ? KEPT[about.area] ?? null : null;
    const zone = about.zone ? ZONES[about.zone] ?? null : null;
    const where = kept ? (about.island === "town" ? `${kept} in the town` : kept) : zone ? `${zone} on the ${about.island === "town" ? "town island" : "wild island"}` : about.island === "town" ? "the town" : "the wild island";
    return spot ? `${spot}, ${where}` : where;
}

/** The state stored with a still. `young`: how many of its young are in the picture with it. */
export function arkSnapState(about: ArkSnapAbout, options: {young: number; dark: number; sight?: ArkSnapSight}): ArkSnapState {
    const kept = about.area ? KEPT[about.area] : undefined;
    return {
        activity: arkSnapActivity(about),
        place_words: arkSnapPlaceWords(about),
        near: about.near.filter((name) => typeof name === "string" && name.trim()).map((name) => name.trim().slice(0, 60)).slice(0, 3),
        hour: Math.round(about.hour * 10) / 10,
        ...(options.young > 0 ? {with_young: Math.min(options.young, 12)} : {}),
        island: about.island,
        ...(kept ? {kept_in: kept} : {}),
        ...(options.dark > 0.5 ? {dark: true} : {}),
        ...(typeof about.height_m === "number" ? {height_m: about.height_m} : {}),
        // Asleep by its day but drawn on its feet (no lying set for its rig: the scene's sleepsOnFeet): the picture does
        // not read as asleep, so the chat does not send it as a photo of it sleeping.
        ...(arkSnapActivity(about) === "standing" ? {pose_reads: false} : {}),
        ...(options.sight ? {sight: options.sight} : {})
    };
}

/** What the town draws a person as (`person`, `clip-entry.ts`): where its figure is now. */
const PERSON_PLACES: Record<string, string> = {home: "at home in the town", sleep: "at home in the town", bench: "on a bench in the town", walk: "out for a walk", sun: "on the beach by the town", paddle: "on the beach by the town", pavement: "out walking in the town", dogwalk: "out with the dog in the town", car: "in a car in the town", boat: "out on a boat off the town"};

/** The state stored with a person's still: only what their figure was drawn doing, and where. */
export function arkSnapPersonState(person: {what?: string | null; pose?: string | null}, at: {hour: number; dark: number}): ArkSnapState {
    const what = person.what ?? "";
    const activity: ArkSnapActivity = what === "sleep" || person.pose === "lie" ? "asleep" : person.pose === "walk" ? "moving" : what === "bench" ? "resting" : "awake";
    const indoors = what === "home" || what === "sleep";
    return {
        activity,
        place_words: PERSON_PLACES[what] ?? "the town",
        near: [],
        hour: Math.round(at.hour * 10) / 10,
        island: "town",
        ...(indoors ? {kept_in: "a home"} : {}),
        ...(at.dark > 0.5 ? {dark: true} : {}),
        sight: {light: at.dark > 0.66 ? "night" : at.dark > 0.25 ? "dusk" : "day"}
    };
}
