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
};

export type ArkSnapActivity = "asleep" | "resting" | "eating" | "drinking" | "hunting" | "moving" | "flying" | "swimming" | "playing" | "grooming" | "hiding" | "awake";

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
};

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
export function arkSnapActivity(about: Pick<ArkSnapAbout, "asleep" | "doing" | "act" | "airborne" | "rest" | "under">): ArkSnapActivity {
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
export function arkSnapPlaceWords(about: Pick<ArkSnapAbout, "rest" | "zone" | "island" | "area">): string {
    const spot = about.rest ? REST_SPOTS[about.rest] ?? null : null;
    const kept = about.area ? KEPT[about.area] ?? null : null;
    const zone = about.zone ? ZONES[about.zone] ?? null : null;
    const where = kept ? (about.island === "town" ? `${kept} in the town` : kept) : zone ? `${zone} on the ${about.island === "town" ? "town island" : "wild island"}` : about.island === "town" ? "the town" : "the wild island";
    return spot ? `${spot}, ${where}` : where;
}

/** The state stored with a still. `young`: how many of its young are in the picture with it. */
export function arkSnapState(about: ArkSnapAbout, options: {young: number; dark: number}): ArkSnapState {
    const kept = about.area ? KEPT[about.area] : undefined;
    return {
        activity: arkSnapActivity(about),
        place_words: arkSnapPlaceWords(about),
        near: about.near.filter((name) => typeof name === "string" && name.trim()).map((name) => name.trim().slice(0, 60)).slice(0, 3),
        hour: Math.round(about.hour * 10) / 10,
        ...(options.young > 0 ? {with_young: Math.min(options.young, 12)} : {}),
        island: about.island,
        ...(kept ? {kept_in: kept} : {}),
        ...(options.dark > 0.5 ? {dark: true} : {})
    };
}
