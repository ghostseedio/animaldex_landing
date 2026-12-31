import type {SeasonWords} from "@/lib/season-words";

/**
 * The weekly season: the pure part. Each week a copy of every captured animal goes in, and at the end one is left.
 * The server answers only what has happened so far (`season_v1`, `season_entry_v1`, `season_card_v1`, `season_hall_v1`), and `null` when
 * there is nothing to show this reader, not even its name. Here are the answers, the closing circle, the week, and which words and signs belong to what
 * happened: the same as in the apps (iOS `Season.swift`), number for number. Times are milliseconds.
 */

// The answers -----------------------------------------------------------------------------------------------------------------------

const STATES = ["before", "starting", "running", "final", "over"] as const;
const TITLES = ["cat", "bird", "water", "kind"] as const;
const WHATS = ["lost", "heart", "out", "away", "upset", "saved", "friends", "young", "title"] as const;
/** (The last two only of a heart: its first young brought one, or its person added one. Others never hear of the second.) */
const WHYS = ["caught", "fight", "hunger", "thirst", "accident", "birth", "bought"] as const;
const STEPS = ["away", "out", "two", "crown"] as const;
const CHOICES = ["share", "take"] as const;
const STANDINGS = ["in", "out", "crown"] as const;

/** before: none has run yet. starting: it has begun and is being worked out. final: the last ten. */
export type SeasonState = typeof STATES[number];
/** The titles beside the crown. */
export type SeasonTitle = typeof TITLES[number];
export type SeasonWhat = typeof WHATS[number];
export type SeasonWhy = typeof WHYS[number];
export type SeasonChoice = typeof CHOICES[number];

/** Where the photo it was caught with is opened: `small` in rows, `large` where it stands big. */
export type SeasonPhoto = {small: string; large: string};

/** One animal in a season, as anybody sees it. Its own name only on their own. */
export type SeasonAnimal = {
    /** Its number in this season. */
    n: number;
    kind: string;
    species: string;
    /** The name its drawing is filed under. */
    slug: string | null;
    /** Null where not everybody may see it: then its drawing stands there. */
    photo: SeasonPhoto | null;
    kg: number;
    mine: boolean;
    captureId: string | null;
    name: string | null;
    hearts: number | null;
    /** Where it came: only once it is out, and 1 for the last one standing. */
    place: number | null;
    /** It lost a heart and lies low until then. */
    backAt: number | null;
    titles: SeasonTitle[];
    level: number | null;
    /** Only in a story, and never on their own. */
    who: SeasonPerson | null;
    /** What its week has given it so far (XP as soon as it is out), and of the first three the Credits. */
    xp?: number;
    credits?: number;
};

/** Something that happened to one animal, or between two. */
export type SeasonEvent = {
    id: number;
    at: number;
    what: SeasonWhat;
    /** Only for a heart lost and the last one. */
    why: SeasonWhy | null;
    title: SeasonTitle | null;
    place: number | null;
    a: SeasonAnimal;
    b: SeasonAnimal | null;
};

/** One of theirs on its way into the next season, with how far its lesson is (0 to 5). */
export type SeasonReady = {
    captureId: string;
    kind: string;
    species: string;
    slug: string | null;
    photo: SeasonPhoto | null;
    level: number;
    name: string | null;
    lesson: number;
    /** The next part of its lesson counts from then on. */
    waitUntil: number | null;
};

export type SeasonNext = {season: number; startsAt: number; mineAll: number; mine: SeasonReady[]};
/** `left`: how many of them are still in, null once it is decided. */
export type SeasonPrize = {title: SeasonTitle; left: number | null; holder: SeasonAnimal | null};
export type SeasonCrown = {season: number; endsAt: number; animal: SeasonAnimal};
export type SeasonStep = {at: number; what: typeof STEPS[number]; a: number; b: number | null; place: number | null};
/** `friends`: the last two are friends, and their people were asked. */
export type SeasonFinal = {ten: SeasonAnimal[]; steps: SeasonStep[]; friends: boolean};
export type SeasonWinner = {animal: SeasonAnimal; away: number; friends: number};
/** Theirs is one of the last two, and the two are friends. */
export type SeasonAsks = {until: number; n: number; chosen: SeasonChoice | null};

export type Season = {
    /** The server's clock when it answered. */
    now: number;
    quiet: boolean;
    state: SeasonState;
    next: SeasonNext | null;
    id: number | null;
    startsAt: number | null;
    finalAt: number | null;
    endsAt: number | null;
    entered: number;
    left: number;
    mineIn: number;
    mineAll: number;
    /** Still in first, the most hearts first. */
    mine: SeasonAnimal[];
    choice: SeasonAsks | null;
    /** From here on only in the whole answer. */
    tale: SeasonEvent[];
    moments: SeasonEvent[];
    prizes: SeasonPrize[];
    hall: SeasonCrown[];
    final: SeasonFinal | null;
    winner: SeasonWinner | null;
    /** This week's prizes, or before one begins the next one's. (`prizes` above are the crowns with titles.) */
    gives?: SeasonGives;
    got?: SeasonGot;
    sale?: SeasonSale;
};

export type SeasonHurt = {at: number; why: SeasonWhy | null; by: SeasonAnimal | null};

/** One animal's own story. */
export type SeasonStory = {
    animal: SeasonAnimal;
    season: number;
    entered: number;
    startsAt: number;
    nextAt: number | null;
    left: number | null;
    hurts: SeasonHurt[];
    /** Who ate of it, and how far each has got since. */
    fed: SeasonAnimal[];
    tale: SeasonEvent[];
    away: number;
    friends: number;
    /** Only on their own. */
    heart?: SeasonOffer;
    got?: SeasonGot;
};

/** The one row on a card. `crowns`: the seasons it won. */
export type SeasonCard = {
    crowns: number[];
    standing: typeof STANDINGS[number] | null;
    season: number | null;
    n: number | null;
    left: number | null;
    entered: number | null;
    hearts: number | null;
    place: number | null;
    next: {season: number; startsAt: number; level: number; lesson: number} | null;
};

/** What a week gives: Credits for the three best people (empty where this reader can't win any), XP for the first three animals on top of `day` for each day. */
export type SeasonGives = {credits: number[]; xp: number[]; day: number};
/** What the reader's own animals were given. */
export type SeasonGot = {credits: number; xp: number};
/** Hearts are sold to the reader's group. `crownOnly`: whoever buys one plays for the crown and XP that week, not for Credits. */
export type SeasonSale = {price: number; most: number; crownOnly: boolean};
/** On the page of one's own animal, for an adult, while hearts can be bought. `reason`: why a sentence stands instead of the button. */
export type SeasonOffer = {price: number; most: number; reason: "full" | "enough" | "final" | null};
/** The answer to a purchase (`season_heart_v1`). A no never costs anything. */
export type SeasonHeartAnswer = {ok: boolean; reason: string | null; price: number | null; credits: number | null};

/** Whose it is. Only in the hall and in an animal's story, and only somebody the server knows to be 18 or over: everybody else's animal stands alone. */
export type SeasonPerson = {id: string; username: string; picture: string | null};
/** "@wild_ann" */
export const seasonHandle = ({username}: SeasonPerson): string => `@${username}`;
export type SeasonChampion = {season: number; endsAt: number; entered: number; animal: SeasonAnimal; who: SeasonPerson | null};
/** The Hall of Fame: whoever was the last one standing, the newest first. `more`: older ones stand behind the last one here. */
export type SeasonHall = {winners: SeasonChampion[]; more: boolean};

export const LESSON_PARTS = 5;

// Reading them ----------------------------------------------------------------------------------------------------------------------

type Raw = Record<string, unknown>;

const isRecord = (value: unknown): value is Raw => typeof value === "object" && value !== null && !Array.isArray(value);
const whole = (value: unknown): number | null => (typeof value === "number" && Number.isInteger(value) ? value : null);
const amount = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const text = (value: unknown): string | null => (typeof value === "string" ? value : null);
const uuid = (value: unknown): string | null => (typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? value.toLowerCase() : null);

function oneOf<Word extends string>(words: readonly Word[]) {
    return (value: unknown): Word | null => words.find((word) => word === value) ?? null;
}

const readState = oneOf(STATES);
const readTitle = oneOf(TITLES);
const readWhat = oneOf(WHATS);
const readWhy = oneOf(WHYS);
const readStepWhat = oneOf(STEPS);
export const readSeasonChoice = oneOf(CHOICES);
const readStanding = oneOf(STANDINGS);

/** One a newer server knows and this build does not is left out, never the whole page. */
function known<Item>(value: unknown, read: (raw: unknown) => Item | null): Item[] {
    const items: Item[] = [];
    if (Array.isArray(value)) {
        for (const raw of value) {
            const item = read(raw);
            if (item !== null) items.push(item);
        }
    }
    return items;
}

/** "2026-12-28T21:09:04.92+07:00": Postgres writes as many decimals as there are, and the zone of whoever asks. */
export function readSeasonTime(value: unknown): number | null {
    const parts = typeof value === "string" ? /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(\.\d+)?(?:Z|([+-])(\d\d):?(\d\d)?)$/.exec(value) : null;
    if (!parts) return null;
    const base = Date.parse(`${parts[1]}Z`);
    if (!Number.isFinite(base)) return null;
    const ahead = (parts[3] === "-" ? -1 : 1) * (Number(parts[4] ?? 0) * 60 + Number(parts[5] ?? 0));
    return base + Number(parts[2] ?? 0) * 1000 - ahead * 60_000;
}

/** Of theirs the file itself, which only they may open; of everybody else's a key that says nothing (`/api/season/photo`). */
function readPhoto(raw: Record<string, unknown>): SeasonPhoto | null {
    const own = isRecord(raw.own_photo) ? raw.own_photo : null, capture = uuid(raw.capture_id), key = uuid(raw.photo);
    if (own && capture) {
        const bucket = text(own.bucket), small = text(own.small), large = text(own.large);
        const file = (path: string) => `/api/capture-images/${capture}?${new URLSearchParams({bucket: bucket ?? "", path})}`;
        if (bucket && small && large) return {small: file(small), large: file(large)};
    }
    return key ? {small: `/api/season/photo/${key}/small`, large: `/api/season/photo/${key}/large`} : null;
}

function readAnimal(raw: unknown): SeasonAnimal | null {
    if (!isRecord(raw)) return null;
    const n = whole(raw.n), kind = text(raw.kind), species = uuid(raw.species);
    if (n === null || kind === null || species === null) return null;
    return {
        n, kind, species, slug: text(raw.slug), photo: readPhoto(raw), kg: amount(raw.kg) ?? 1, mine: raw.mine === true, captureId: uuid(raw.capture_id), name: text(raw.name),
        hearts: whole(raw.hearts), place: whole(raw.place), backAt: readSeasonTime(raw.back_at), titles: known(raw.titles, readTitle), level: whole(raw.level),
        who: readPerson(raw.who), ...given(raw)
    };
}

/** Only what is there: a week without prizes leaves an animal as it was. */
function given(raw: Raw): {xp?: number; credits?: number} {
    const xp = whole(raw.xp), credits = whole(raw.credits);
    return {...(xp ? {xp} : {}), ...(credits ? {credits} : {})};
}

const wholes = (value: unknown): number[] => (Array.isArray(value) ? value.filter((one): one is number => whole(one) !== null) : []);
const readGives = (raw: unknown): SeasonGives | null => (isRecord(raw) ? {credits: wholes(raw.credits), xp: wholes(raw.xp), day: whole(raw.day) ?? 0} : null);
const readGot = (raw: unknown): SeasonGot | null => {
    const got = isRecord(raw) ? {credits: whole(raw.credits) ?? 0, xp: whole(raw.xp) ?? 0} : null;
    return got && (got.credits > 0 || got.xp > 0) ? got : null;
};
function readSale(raw: unknown): SeasonSale | null {
    const price = isRecord(raw) ? whole(raw.price) : null, most = isRecord(raw) ? whole(raw.most) : null;
    return isRecord(raw) && price !== null && most !== null ? {price, most, crownOnly: raw.crown_only === true} : null;
}
function readOffer(raw: unknown): SeasonOffer | null {
    const price = isRecord(raw) ? whole(raw.price) : null, most = isRecord(raw) ? whole(raw.most) : null;
    return isRecord(raw) && price !== null && most !== null ? {price, most, reason: (["full", "enough", "final"] as const).find((one) => one === raw.reason) ?? null} : null;
}

export function readSeasonHeart(raw: unknown): SeasonHeartAnswer | null {
    return isRecord(raw) && typeof raw.ok === "boolean" ? {ok: raw.ok, reason: text(raw.reason), price: whole(raw.price), credits: whole(raw.credits)} : null;
}

function readEvent(raw: unknown): SeasonEvent | null {
    if (!isRecord(raw)) return null;
    const id = whole(raw.e), at = readSeasonTime(raw.at), what = readWhat(raw.what), a = readAnimal(raw.a), b = readAnimal(raw.b);
    if (id === null || at === null || what === null || a === null || (raw.b != null && b === null)) return null;
    return {id, at, what, why: readWhy(raw.why), title: readTitle(raw.title), place: whole(raw.place), a, b};
}

function readReady(raw: unknown): SeasonReady | null {
    if (!isRecord(raw)) return null;
    const captureId = uuid(raw.capture_id), kind = text(raw.kind), species = uuid(raw.species);
    if (captureId === null || kind === null || species === null) return null;
    return {
        captureId, kind, species, slug: text(raw.slug), photo: readPhoto(raw), level: whole(raw.level) ?? 1, name: text(raw.name),
        lesson: Math.min(Math.max(whole(raw.lesson) ?? 0, 0), LESSON_PARTS), waitUntil: readSeasonTime(raw.wait_until)
    };
}

function readNext(raw: unknown): SeasonNext | null {
    if (!isRecord(raw)) return null;
    const season = whole(raw.season), startsAt = readSeasonTime(raw.starts_at);
    if (season === null || startsAt === null) return null;
    const mine = known(raw.mine, readReady);
    return {season, startsAt, mineAll: whole(raw.mine_all) ?? mine.length, mine};
}

function readPrize(raw: unknown): SeasonPrize | null {
    const title = isRecord(raw) ? readTitle(raw.title) : null;
    return title && isRecord(raw) ? {title, left: whole(raw.left), holder: readAnimal(raw.holder)} : null;
}

function readCrown(raw: unknown): SeasonCrown | null {
    if (!isRecord(raw)) return null;
    const season = whole(raw.season), endsAt = readSeasonTime(raw.ends_at), animal = readAnimal(raw.animal);
    return season !== null && endsAt !== null && animal ? {season, endsAt, animal} : null;
}

function readStep(raw: unknown): SeasonStep | null {
    if (!isRecord(raw)) return null;
    const at = readSeasonTime(raw.at), what = readStepWhat(raw.what), a = whole(raw.a);
    return at !== null && what && a !== null ? {at, what, a, b: whole(raw.b), place: whole(raw.place)} : null;
}

function readAsks(raw: unknown): SeasonAsks | null {
    if (!isRecord(raw)) return null;
    const until = readSeasonTime(raw.until), n = whole(raw.n);
    return until !== null && n !== null ? {until, n, chosen: readSeasonChoice(raw.chosen)} : null;
}

function readWinner(raw: unknown): SeasonWinner | null {
    const animal = readAnimal(raw);
    return animal && isRecord(raw) ? {animal, away: whole(raw.away) ?? 0, friends: whole(raw.friends) ?? 0} : null;
}

/** What the server left out is left out here too. */
const optional = <Parts extends Record<string, unknown>>(parts: Parts) =>
    Object.fromEntries(Object.entries(parts).filter(([, value]) => value !== null)) as {[Key in keyof Parts]?: NonNullable<Parts[Key]>};

/**
 * How long an answer stands, in milliseconds. While the week runs, theirs may lose or win a heart at any minute; before and after it hardly
 * anything moves, and where there is nothing for them that seldom changes. The same as in the apps.
 */
export function seasonStands(known: Pick<Season, "state"> | null, onPage = false): number {
    if (!known) return 3_600_000;
    if (known.state === "before" || known.state === "over") return 300_000;
    return onPage ? 30_000 : 60_000;
}

/** Null for the server's `null`, for a state this build does not know, and for anything that is not an answer. */
export function readSeason(raw: unknown): Season | null {
    if (!isRecord(raw)) return null;
    const now = readSeasonTime(raw.now), state = readState(raw.state);
    if (now === null || state === null) return null;
    const entered = whole(raw.entered) ?? 0;
    return {
        now, state, quiet: raw.quiet === true, next: readNext(raw.next), id: whole(raw.season), startsAt: readSeasonTime(raw.starts_at),
        finalAt: readSeasonTime(raw.final_at), endsAt: readSeasonTime(raw.ends_at), entered, left: whole(raw.left) ?? entered,
        mineIn: whole(raw.mine_in) ?? 0, mineAll: whole(raw.mine_all) ?? 0, mine: known(raw.mine, readAnimal), choice: readAsks(raw.choice),
        tale: known(raw.tale, readEvent), moments: known(raw.moments, readEvent), prizes: known(raw.titles, readPrize), hall: known(raw.hall, readCrown),
        final: isRecord(raw.final) ? {ten: known(raw.final.ten, readAnimal), steps: known(raw.final.steps, readStep), friends: raw.final.friends === true} : null,
        winner: readWinner(raw.winner), ...optional({gives: readGives(raw.prizes), got: readGot(raw.got), sale: readSale(raw.sale)})
    };
}

export function readSeasonStory(raw: unknown): SeasonStory | null {
    const animal = readAnimal(raw);
    if (!animal || !isRecord(raw)) return null;
    const season = whole(raw.season), entered = whole(raw.entered), startsAt = readSeasonTime(raw.starts_at);
    if (season === null || entered === null || startsAt === null) return null;
    const hurt = (item: unknown): SeasonHurt | null => {
        const at = isRecord(item) ? readSeasonTime(item.at) : null;
        return at !== null && isRecord(item) ? {at, why: readWhy(item.why), by: readAnimal(item.by)} : null;
    };
    return {
        animal, season, entered, startsAt, nextAt: readSeasonTime(raw.next_at), left: whole(raw.left), hurts: known(raw.hurts, hurt),
        fed: known(raw.fed, readAnimal), tale: known(raw.tale, readEvent), away: whole(raw.away) ?? 0, friends: whole(raw.friends) ?? 0, ...optional({heart: readOffer(raw.heart), got: readGot(raw.got)})
    };
}

export function readSeasonCard(raw: unknown): SeasonCard | null {
    if (!isRecord(raw)) return null;
    const next = isRecord(raw.next) ? raw.next : {};
    const season = whole(next.season), startsAt = readSeasonTime(next.starts_at), level = whole(next.level), lesson = whole(next.lesson);
    return {
        crowns: known(raw.crowns, whole), standing: readStanding(raw.state), season: whole(raw.season), n: whole(raw.n), left: whole(raw.left),
        entered: whole(raw.entered), hearts: whole(raw.hearts), place: whole(raw.place),
        next: season !== null && startsAt !== null && level !== null && lesson !== null ? {season, startsAt, level, lesson} : null
    };
}

function readPerson(raw: unknown): SeasonPerson | null {
    if (!isRecord(raw)) return null;
    const id = uuid(raw.id), username = text(raw.username)?.replace(/^@/, "") ?? "";
    return id && username ? {id, username, picture: text(raw.avatar_url)} : null;
}

export function readSeasonHall(raw: unknown): SeasonHall | null {
    if (!isRecord(raw) || !Array.isArray(raw.winners)) return null;
    const champion = (item: unknown): SeasonChampion | null => {
        const crown = readCrown(item);
        return crown && isRecord(item) ? {...crown, entered: whole(item.entered) ?? 0, who: readPerson(item.who)} : null;
    };
    return {winners: known(raw.winners, champion), more: raw.more === true};
}

/** A fresh answer. Whoever has scrolled on keeps the older ones, unless somebody new stands in front of them. */
export const renewedHall = (hall: SeasonHall | null, answer: SeasonHall): SeasonHall =>
    hall && answer.more && JSON.stringify(hall.winners.slice(0, answer.winners.length)) === JSON.stringify(answer.winners) ? hall : answer;

export const followedHall = ({winners}: SeasonHall, older: SeasonHall): SeasonHall =>
    ({winners: [...winners, ...older.winners.filter((one) => !winners.some(({season}) => season === one.season))], more: older.more});

// What follows from them ------------------------------------------------------------------------------------------------------------

export const isOut = (animal: SeasonAnimal): boolean => (animal.place ?? 1) > 1;
export const isLast = (animal: SeasonAnimal): boolean => animal.place === 1;
export const called = (animal: {name: string | null; kind: string}): string => animal.name ?? animal.kind;
/** While there is a number of animals left to show: the menu's, Discover's. */
export const isSeasonShowing = (season: Season | null): season is Season => season?.state === "running" || season?.state === "final";

/** The one to teach now: the least ready whose next part counts today. */
export const toTeach = (next: SeasonNext | null, now: number): SeasonReady | null =>
    next?.mine.find((ready) => ready.lesson < LESSON_PARTS && (ready.waitUntil ?? 0) <= now) ?? null;

/** None of theirs is in, now or next time: the one case where the page asks for a photo. */
export const hasNobody = (season: Season): boolean => season.mineAll === 0 && (season.next?.mineAll ?? 0) === 0;

/** The one of theirs that came furthest, once all of them are out. */
export function furthestOut(season: Season | null): SeasonAnimal | null {
    if (!season || season.id === null || season.state === "before" || season.mineAll === 0 || season.mineIn > 0) return null;
    return season.mine.filter(isOut).reduce<SeasonAnimal | null>((best, animal) => (best && (best.place ?? 0) <= (animal.place ?? 0) ? best : animal), null);
}

/** As one animal lived it: who the other one was. */
export const otherIn = (event: SeasonEvent, n: number): SeasonAnimal | null => (event.a.n === n ? event.b : event.a);

/** The words that came with an answer; the server has filled in what a language lacks. */
export const readSeasonWords = (raw: unknown): SeasonWords | null => (raw && typeof raw === "object" && typeof (raw as Partial<SeasonWords>).title === "string" ? raw as SeasonWords : null);

/**
 * The official rules as the apps say them for a week that is played live: who, what decides, the hearts, one instruction a day, what there is to
 * win. Hearts for Credits are named only where they are sold to this reader, Credits to win only where this reader can win them.
 */
export function seasonRules(words: SeasonWords, {gives, sale}: Pick<Season, "gives" | "sale">, locale: string): string[] {
    const filled = (sentence: string, numbers: number[]) => numbers.reduce((told, number, i) => told.replace(`{${i + 1}}`, seasonNumber(number, locale)), sentence);
    return [
        words.ruleWeekly, words.ruleWho, words.ruleFree, words.ruleHow, words.ruleHearts,
        ...(sale ? [words.ruleSale, ...(sale.crownOnly ? [words.crownOnly] : [])] : []),
        words.ruleTell,
        gives && gives.credits.length >= 3 ? filled(words.rulePrizeCredits, gives.credits.slice(0, 3)) : words.rulePrize,
        ...(gives && gives.day > 0 && gives.xp.length >= 3 ? [filled(words.ruleXp, [gives.day, ...gives.xp.slice(0, 3)])] : []),
        words.ruleHall
    ];
}

/** "30 Credits · +135 XP". */
export const seasonGotLine = (words: SeasonWords, got: {credits?: number; xp?: number}, locale: string): string =>
    [got.credits ? withNumber(words.creditsCount, got.credits, locale) : "", got.xp ? withNumber(words.xpGain, got.xp, locale) : ""].filter(Boolean).join(" · ");

/** The animals of the winner's page: in the order of their place, down to the last one with Credits, three at least. None in a week that gave nothing. */
export function seasonRewarded(ten: SeasonAnimal[]): SeasonAnimal[] {
    if (!ten.some((animal) => animal.credits || animal.xp)) return [];
    const order = ten.filter((animal) => animal.place !== null).sort((a, b) => (a.place ?? 0) - (b.place ?? 0));
    const last = order.reduce((found, animal, i) => (animal.credits ? i : found), 0);
    return order.slice(0, Math.max(last + 1, 3));
}

const TITLE_WORDS: Record<SeasonTitle, keyof SeasonWords> = {cat: "lastCat", bird: "lastBird", water: "lastSwimmer", kind: "lastOfItsKind"};
export const titleWord = (title: SeasonTitle | null): keyof SeasonWords => TITLE_WORDS[title ?? "kind"];

/** Three words at most. `n`: whose story it is; saved is told from either side. */
export function eventWord(event: SeasonEvent, n: number | null): keyof SeasonWords {
    switch (event.what) {
        case "lost": return "lostHeart";
        case "heart": return event.why === "bought" && event.a.mine ? "heartFromYou" : "gotHeart";
        case "out": return "out";
        case "away": return "gotAway";
        case "upset": return "whatAWin";
        case "saved": return event.b?.n === n ? "savedFriend" : "savedByFriend";
        case "friends": return "newFriends";
        case "young": return "hadYoung";
        case "title": return titleWord(event.title);
    }
}

export type SeasonSignName =
    | "crown" | "medal" | "friends" | "away" | "water" | "heart" | "broken" | "back" | "hunt" | "shield" | "mate" | "hunger" | "accident" | "hide" | "town" | "lesson" | "catch" | "credits" | "star";

const EVENT_SIGNS: Record<SeasonWhat, SeasonSignName> = {
    lost: "broken", out: "broken", heart: "heart", away: "away", upset: "hunt", saved: "shield", friends: "friends", young: "mate", title: "medal"
};
export const eventSign = (event: SeasonEvent): SeasonSignName => EVENT_SIGNS[event.what];

/** Nobody did it: what stands where the other animal would, and its word. */
const NOBODY: Partial<Record<SeasonWhy, {sign: SeasonSignName; word: keyof SeasonWords}>> = {
    hunger: {sign: "hunger", word: "hunger"}, thirst: {sign: "water", word: "thirst"}, accident: {sign: "accident", word: "accident"}
};
export const nobodyDidIt = (why: SeasonWhy | null): {sign: SeasonSignName; word: keyof SeasonWords} | null => (why && NOBODY[why]) || null;

// The closing circle ----------------------------------------------------------------------------------------------------------------

/** Under 0.5, so that the middle has room when few are left. */
const POWER = 0.44;
/** The light never gets smaller than this: the circle comes closer instead. */
const SMALLEST_LIGHT = 62;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export type SeasonDot = {x: number; y: number; radius: number};
export type SeasonMark = {animal: SeasonAnimal; x: number; y: number};

/**
 * A dot for every animal that went in. Dot 1 is the middle, where the last one stands, and the last dot is on the rim, where the first
 * one out was. As they fall the light draws in. The same sums run in the apps.
 */
export const seasonCircle = {
    /** How far the light reaches. */
    light(left: number, entered: number, radius: number): number {
        return entered > 0 && left > 0 ? radius * Math.pow(Math.min(left / entered, 1), POWER) : 0;
    },

    /** How much closer the circle comes when few are left. */
    nearness(left: number, entered: number, radius: number): number {
        const light = seasonCircle.light(left, entered, radius);
        return light > 0 ? Math.max(1, (SMALLEST_LIGHT * (radius / 148)) / light) : 1;
    },

    dot(place: number, entered: number, radius: number): SeasonDot {
        const half = place - 0.5;
        const r = radius * Math.pow(half / Math.max(entered, 1), POWER);
        const angle = place * GOLDEN;
        return {x: Math.cos(angle) * r, y: Math.sin(angle) * r, radius: Math.max(0.7, r * Math.sqrt((2 * Math.PI * POWER) / half) * 0.32)};
    },

    /** 0 to 1, the same for the same animal everywhere. */
    chance(n: number): number {
        let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
        x ^= x >>> 13;
        x = Math.imul(x, 0xc2b2ae35);
        x ^= x >>> 16;
        return (x >>> 0) / 4294967296;
    },

    /**
     * Theirs that are still in stand somewhere in the light: where says nothing about how they will do. The ones that are out lie at
     * their place. As many as there is room for.
     */
    marks(mine: SeasonAnimal[], left: number, entered: number, radius: number, size: number, crown: number): SeasonMark[] {
        const near = seasonCircle.nearness(left, entered, radius);
        const light = seasonCircle.light(left, entered, radius) * near;
        const still = mine.filter((animal) => !isOut(animal));
        const far = Math.max(size * 0.95, light * 0.66), close = light * 0.42;
        const turns = still.length > 3 && close >= size * 1.25;
        const room = turns ? 8 : Math.max(1, Math.min(8, Math.trunc((2 * Math.PI * far) / (size + 6))));
        const shown = still.slice(0, room);
        const start = seasonCircle.chance(shown[0]?.n ?? 1) * 6;
        const step = (2 * Math.PI) / Math.max(shown.length, 1);
        const play = Math.min(0.5, Math.max(0, step - (size + 6) / (turns ? close : far)) * 0.8);
        const marks = shown.map((animal, index) => {
            const angle = index * step + start + (seasonCircle.chance(animal.n) - 0.5) * play;
            const r = turns && index % 2 === 1 ? close : far;
            return {animal, x: Math.cos(angle) * r, y: Math.sin(angle) * r};
        });
        for (const animal of mine) {
            if (!isOut(animal) || animal.place === null || marks.length >= 14) continue;
            const dot = seasonCircle.dot(animal.place, entered, radius * near);
            const away = Math.hypot(dot.x, dot.y);
            const isClear = marks.every((mark) => Math.hypot(mark.x - dot.x, mark.y - dot.y) >= size + 4);
            if (isClear && away <= radius - 4 && away >= crown + size / 2) marks.push({animal, x: dot.x, y: dot.y});
        }
        return marks;
    }
};

/** Before the start they have no number yet: each stands where its own id puts it, so that it does not move between two visits. */
export function onTheCircle(ready: SeasonReady): SeasonAnimal {
    return {
        n: parseInt(ready.captureId.slice(0, 6), 16), kind: ready.kind, species: ready.species, slug: ready.slug, photo: ready.photo, kg: 1, mine: true, captureId: ready.captureId,
        name: ready.name, hearts: null, place: null, backAt: null, titles: [], level: ready.level, who: null
    };
}

// The final -------------------------------------------------------------------------------------------------------------------------

/** How the last ten stand: at a time, or after the first `upTo` steps when it is played again (then `step` is the one just shown). */
export type SeasonStand = {left: number; places: Map<number, number>; step: SeasonStep | null};

export function finalStand(final: SeasonFinal, now: number, upTo: number | null = null): SeasonStand {
    const steps = upTo === null ? final.steps.filter((step) => step.at <= now) : final.steps.slice(0, upTo);
    const places = new Map<number, number>();
    for (const step of steps) {
        if (step.what === "out" && step.place !== null) places.set(step.a, step.place);
        if (step.what === "crown") {
            for (const animal of final.ten) if (!places.has(animal.n)) places.set(animal.n, 2);
            places.set(step.a, 1);
        }
    }
    const out = Array.from(places.values()).filter((place) => place > 1).length;
    return {left: Math.max(1, final.ten.length - out), places, step: upTo === null ? null : steps[steps.length - 1] ?? null};
}

/** The room around the water, and what one of them takes there at most: its picture, and under it its number, the crown or "Your animal". */
export const FINAL_ROOM = {height: 424, widest: 88, mark: 58, under: 30} as const;

/**
 * Where ten of them stand, on the right side from above to below: two above, two below and three on each side. (Evenly around a ring, a
 * tall one's ears cover the number of the one above it.)
 */
const TEN = [[0.29, -1], [0.86, -0.7], [1, 0], [0.86, 0.7], [0.29, 1]];

/** How far from the middle of the water one of them stands. The first is above, right of the middle; the others follow clockwise. */
export function finalSpot(index: number, count: number, width: number): {x: number; y: number} {
    const angle = -Math.PI / 2 + (2 * Math.PI * (index + 0.5)) / Math.max(count, 1);
    const isTen = count === TEN.length * 2, isLeft = isTen && index >= TEN.length;
    const [x, y] = isTen ? TEN[isLeft ? count - 1 - index : index] : [Math.cos(angle), Math.sin(angle)];
    // (Only on the narrowest phones is it less: nobody leaves the page.)
    const reach = Math.min(width * 0.375, (width - FINAL_ROOM.widest) / 2);
    return {x: (isLeft ? -x : x) * reach, y: y * FINAL_ROOM.height * 0.345};
}

// The week --------------------------------------------------------------------------------------------------------------------------

const DAY = 86_400_000;

/** `letter`: "M", in the language and time zone of whoever looks. `gone`: how much of it is over, 0 to 1. */
export type SeasonDay = {letter: string; gone: number; isNow: boolean; isFinal: boolean};

/** Seven bars: six days, and the final's own under a crown. */
export function seasonWeek(times: {startsAt: number; finalAt: number; endsAt: number}, now: number, locale: string, timeZone?: string): SeasonDay[] {
    const {startsAt, finalAt, endsAt} = times;
    const count = Math.max(1, Math.round((finalAt - startsAt) / DAY));
    const letters = new Intl.DateTimeFormat(locale, {weekday: "narrow", timeZone});
    const bar = (start: number, end: number) => ({
        gone: Math.min(Math.max((now - start) / Math.max(end - start, 1000), 0), 1),
        isNow: now >= start && now < end
    });
    const days = Array.from({length: count}, (_, index): SeasonDay => {
        const start = startsAt + index * DAY;
        return {letter: letters.format(start), isFinal: false, ...bar(start, index === count - 1 ? finalAt : start + DAY)};
    });
    return [...days, {letter: "", isFinal: true, ...bar(finalAt, endsAt)}];
}

// Words with a number in them -------------------------------------------------------------------------------------------------------

/** The page's language as this reader's browser writes it ("en-GB": 19:00 and 3 Jan), or the site's own form of it. */
export function seasonLocale(locale: string, languages: readonly string[] = []): string {
    const same = languages.find((language) => language.toLowerCase().split("-")[0] === locale);
    return same ?? (locale === "id" ? "id-ID" : "en-US");
}

/** "{n} left" where the number stands large: what comes before it and what comes after it, in the order of the language. */
export function around(template: string): {before: string; after: string} {
    const parts = template.split("{n}");
    return parts.length === 2 ? {before: parts[0].trim(), after: parts[1].trim()} : {before: "", after: template};
}

export const seasonNumber = (n: number, locale: string): string => new Intl.NumberFormat(locale).format(n);
/** "#14", in that order inside a right-to-left line as well. */
export const seasonPlace = (n: number, locale: string): string => `\u2066#${seasonNumber(n, locale)}\u2069`;
export const withNumber = (template: string, n: number, locale: string): string => template.replace("{n}", seasonNumber(n, locale));

/** "lundi" stands alone here, so it starts large: "Lundi". */
const startsLarge = (word: string, locale: string): string => word.charAt(0).toLocaleUpperCase(locale) + word.slice(1);
const written = (at: number, locale: string, parts: Intl.DateTimeFormatOptions, timeZone?: string) => new Intl.DateTimeFormat(locale, {...parts, timeZone}).format(at);

export const seasonWeekday = (at: number, locale: string, timeZone?: string): string => startsLarge(written(at, locale, {weekday: "long"}, timeZone), locale);
export const seasonShortWeekday = (at: number, locale: string, timeZone?: string): string => startsLarge(written(at, locale, {weekday: "short"}, timeZone), locale);
/** "19:00", "7:00 PM", "19.00" */
export const seasonTime = (at: number, locale: string, timeZone?: string): string => written(at, locale, {timeStyle: "short"}, timeZone);
/** "3 Jan" */
export const seasonDate = (at: number, locale: string, timeZone?: string): string => written(at, locale, {day: "numeric", month: "short"}, timeZone);

/** What a card's one row says, or null where there is nothing to say. */
export type SeasonCardRow = {title: string; detail: string | null; hearts: number | null; lesson: number | null; isOut: boolean};

export function seasonCardRow(card: SeasonCard | null, words: SeasonWords, locale: string, timeZone?: string): SeasonCardRow | null {
    if (!card) return null;
    const day = card.next ? seasonWeekday(card.next.startsAt, locale, timeZone) : null;
    const lesson = card.next?.lesson ?? null;
    switch (card.standing) {
        case "in":
            return card.left === null ? null : {title: withNumber(words.left, card.left, locale), detail: null, hearts: card.hearts ?? 1, lesson: null, isOut: false};
        case "out":
            if (card.place === null || card.entered === null) return null;
            return {
                title: words.placeOf.replace("{place}", seasonPlace(card.place, locale)).replace("{n}", seasonNumber(card.entered, locale)),
                detail: day ? `${words.nextSeason} · ${day}` : null, hearts: null, lesson, isOut: true
            };
        case "crown":
            return {title: words.title, detail: null, hearts: null, lesson: null, isOut: false};
        case null:
            return day === null ? null : {title: words.nextSeason, detail: day, hearts: null, lesson, isOut: false};
    }
}
