/**
 * Ark TV on the web (lane ARK-TV-APP; AnimalDex ~/AnimalDex-work/ark-tv/app/CONTRACT.md): "Watch Ark TV", a full-screen plain
 * video of the real Ark's stories at /ark/tv. WHERE the video comes from is the server's config row (`ark_tv_config_v1()`), never
 * code: this file only reads that answer, parses the captions (WebVTT) and the "Who's this?" sidecar the Ark TV builder writes,
 * and says which animals are on screen at a time. Pure: the player (`components/ark-tv/ark-tv-player.tsx`) and the entries
 * (Talk, the Ark's More panel) draw from it, and `ark-tv.test.ts` pins every rule.
 *
 * The answer: `{ok: true, enabled: false}` (off, or not for this account: only testers while `ark_tv_testers_only` is on) or
 * `{ok: true, enabled: true, kind: "mp4" | "hls" | "youtube_live", url, title, poster_url?, captions_url?, sidecar_url?, sidecar?,
 * updated_at}`. Anything else (an error, a missing function before the migration is applied, a body that is not JSON) reads as
 * "no Ark TV": no entry anywhere, never a crash.
 */

/** The page's path (without the locale prefix). Not in the sitemap, `noindex`. */
export const ARK_TV_PATH = "/ark/tv";

/** The words a reader may see change (the last answer is kept this long per tab). */
export const ARK_TV_MEMO_MS = 5 * 60 * 1000;

export type ArkTvKind = "mp4" | "hls" | "youtube_live";

export type ArkTvConfig = {
    kind: ArkTvKind;
    url: string;
    title: string;
    posterUrl: string | null;
    captionsUrl: string | null;
    sidecarUrl: string | null;
    /** The sidecar stored inline in the config row (checked by `decodeArkTvSidecar`), else null. */
    sidecar: unknown | null;
    updatedAt: string | null;
};

const KINDS: readonly ArkTvKind[] = ["mp4", "hls", "youtube_live"];

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function httpsUrl(value: unknown): string | null {
    if (typeof value !== "string") return null;
    const text = value.trim();
    return /^https:\/\/[^\s]+$/.test(text) && text.length <= 2000 ? text : null;
}

/** The server's answer as a config, or null for "no Ark TV" (off, not for this account, or anything unreadable). */
export function decodeArkTvConfig(raw: unknown): ArkTvConfig | null {
    if (!isRecord(raw) || raw.ok !== true || raw.enabled !== true) return null;
    const kind = KINDS.find((one) => one === raw.kind);
    const url = httpsUrl(raw.url);
    if (!kind || !url) return null;
    const title = typeof raw.title === "string" && raw.title.trim() ? raw.title.trim().slice(0, 80) : "Ark TV";
    return {
        kind,
        url,
        title,
        posterUrl: httpsUrl(raw.poster_url),
        captionsUrl: httpsUrl(raw.captions_url),
        sidecarUrl: httpsUrl(raw.sidecar_url),
        sidecar: isRecord(raw.sidecar) ? raw.sidecar : null,
        updatedAt: typeof raw.updated_at === "string" ? raw.updated_at : null
    };
}

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com", "youtu.be"]);
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_CHANNEL = /^[A-Za-z0-9_-]{1,64}$/;
const YOUTUBE_PARAMS = "autoplay=1&playsinline=1&rel=0&modestbranding=1&cc_load_policy=1";

/**
 * The YouTube embed address for a live (or any) video url: the id from `v=`, `youtu.be/`, `/live/` or `/embed/`; or
 * `embed/live_stream?channel=<id>` as it is. Always the no-cookie host, with autoplay, inline play and captions on.
 * Null when the url is not YouTube's or holds no id: the page then says Ark TV is not on.
 */
export function youtubeEmbedUrl(url: string): string | null {
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        return null;
    }
    if (parsed.protocol !== "https:" || !YOUTUBE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments[0] === "embed" && segments[1] === "live_stream") {
        const channel = parsed.searchParams.get("channel") ?? "";
        return YOUTUBE_CHANNEL.test(channel) ? `https://www.youtube-nocookie.com/embed/live_stream?channel=${channel}&${YOUTUBE_PARAMS}` : null;
    }
    let id: string | null = null;
    if (parsed.hostname.toLowerCase() === "youtu.be") id = segments[0] ?? null;
    else if (segments[0] === "live" || segments[0] === "embed") id = segments[1] ?? null;
    else id = parsed.searchParams.get("v");
    return id && YOUTUBE_ID.test(id) ? `https://www.youtube-nocookie.com/embed/${id}?${YOUTUBE_PARAMS}` : null;
}

// ----- Captions (WebVTT) ---------------------------------------------------------------------------------------------

export type ArkTvCue = {start: number; end: number; text: string};

const TIMING = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;

function seconds(hours: string | undefined, minutes: string, secs: string, millis: string): number {
    return Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(secs) + Number(millis.padEnd(3, "0")) / 1000;
}

function decodeEntities(text: string): string {
    return text.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

/** One cue's payload as plain text: `<v Name>` becomes "Name: " (a new line for a second speaker), other tags are dropped. */
function cueText(payload: string): string {
    const marked = payload.replace(/<v(?:\.[^\s>]*)?\s+([^>]*)>/g, (_whole, name: string) => `\u0001${name.trim()}\u0002`);
    const plain = marked.replace(/<[^>]*>/g, "");
    let seen = 0;
    const named = plain.replace(/\u0001([^\u0002]*)\u0002/g, (_whole, name: string) => {
        const prefix = seen > 0 ? "\n" : "";
        seen += 1;
        return name ? `${prefix}${name}: ` : prefix;
    });
    return decodeEntities(named).split("\n").map((line) => line.trim()).filter(Boolean).join("\n");
}

/** A WebVTT file as cues sorted by start. Headers, NOTE/STYLE/REGION blocks, cue ids and settings are skipped; a bad block is skipped. */
export function parseVtt(text: string): ArkTvCue[] {
    const cues: ArkTvCue[] = [];
    const blocks = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/);
    for (const block of blocks) {
        const lines = block.split("\n");
        const at = lines.findIndex((line) => line.includes("-->"));
        if (at < 0 || /^(NOTE|STYLE|REGION)\b/.test(lines[0] ?? "")) continue;
        const timing = TIMING.exec(lines[at]);
        if (!timing) continue;
        const start = seconds(timing[1], timing[2], timing[3], timing[4]);
        const end = seconds(timing[5], timing[6], timing[7], timing[8]);
        const body = cueText(lines.slice(at + 1).join("\n"));
        if (!body || !(end > start)) continue;
        cues.push({start, end, text: body});
    }
    return cues.sort((a, b) => a.start - b.start);
}

/** The cue holding the time (the one that started last if two overlap), or null between cues. */
export function cueAt(cues: readonly ArkTvCue[], time: number): ArkTvCue | null {
    let low = 0;
    let high = cues.length - 1;
    let found = -1;
    while (low <= high) {
        const mid = (low + high) >> 1;
        if (cues[mid].start <= time) {
            found = mid;
            low = mid + 1;
        } else high = mid - 1;
    }
    for (let at = found; at >= 0 && at > found - 4; at--) {
        if (time < cues[at].end) return cues[at];
    }
    return null;
}

// ----- "Who's this?" sidecar -----------------------------------------------------------------------------------------

export type ArkTvAnimal = {
    animalId: string | null;
    speciesId: string | null;
    slug: string | null;
    name: string;
    role: string | null;
};

export type ArkTvChapter = {start: number; end: number; title: string | null; animals: ArkTvAnimal[]};

export type ArkTvSidecar = {chapters: ArkTvChapter[]};

function textOf(value: unknown): string | null {
    return typeof value === "string" && value.trim() ? value.trim() : null;
}

function finite(value: unknown): number | null {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function titleOfSlug(slug: string): string {
    return slug.split("-").filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
}

function decodeAnimal(raw: unknown): ArkTvAnimal | null {
    if (!isRecord(raw)) return null;
    const speciesId = textOf(raw.speciesId) ?? textOf(raw.species_id);
    const slug = textOf(raw.slug);
    if (!speciesId && !slug) return null;
    return {
        animalId: textOf(raw.animalId) ?? textOf(raw.animal_id),
        speciesId,
        slug,
        name: textOf(raw.name) ?? (slug ? titleOfSlug(slug) : ""),
        role: textOf(raw.role)
    };
}

/**
 * The sidecar as chapters, or null when it holds none. Permissive: unknown keys are ignored, an animal with neither a species id
 * nor a slug is skipped, a chapter without numeric start and end (end after start) is skipped, snake_case ids are accepted.
 * Accepts the object or its JSON text.
 */
export function decodeArkTvSidecar(raw: unknown): ArkTvSidecar | null {
    let value = raw;
    if (typeof value === "string") {
        try {
            value = JSON.parse(value);
        } catch {
            return null;
        }
    }
    if (!isRecord(value) || !Array.isArray(value.chapters)) return null;
    const chapters: ArkTvChapter[] = [];
    for (const one of value.chapters) {
        if (!isRecord(one)) continue;
        const start = finite(one.start);
        const end = finite(one.end);
        if (start === null || end === null || !(end > start) || start < 0) continue;
        const animals = (Array.isArray(one.animals) ? one.animals : []).flatMap((animal) => decodeAnimal(animal) ?? []);
        chapters.push({start, end, title: textOf(one.title), animals});
    }
    chapters.sort((a, b) => a.start - b.start);
    return chapters.length ? {chapters} : null;
}

/** The chapter holding the time (the one that started last if two overlap), or null. */
export function chapterAt(sidecar: ArkTvSidecar | null, time: number): ArkTvChapter | null {
    if (!sidecar) return null;
    let found: ArkTvChapter | null = null;
    for (const chapter of sidecar.chapters) {
        if (chapter.start <= time && time < chapter.end) found = chapter;
    }
    return found;
}

function animalKey(animal: ArkTvAnimal): string {
    return (animal.speciesId ?? animal.slug ?? animal.name).toLowerCase();
}

/** The animals of the chapter holding the time, once each (by species). Empty between chapters. */
export function animalsAt(sidecar: ArkTvSidecar | null, time: number): ArkTvAnimal[] {
    const chapter = chapterAt(sidecar, time);
    if (!chapter) return [];
    const seen = new Set<string>();
    return chapter.animals.filter((animal) => {
        const key = animalKey(animal);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

/** Whether the sidecar names anyone at all (the "Who's this?" button shows only then). */
export function sidecarHasAnimals(sidecar: ArkTvSidecar | null): boolean {
    return !!sidecar && sidecar.chapters.some((chapter) => chapter.animals.length > 0);
}

/** An animal's species slug for its card and chat paths: the sidecar's own, else made from the name. Null when neither exists. */
export function arkTvAnimalSlug(animal: ArkTvAnimal): string | null {
    if (animal.slug && /^[a-z0-9][a-z0-9-]*$/.test(animal.slug)) return animal.slug;
    const made = animal.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return made || null;
}

// ----- Words ---------------------------------------------------------------------------------------------------------

/** The Ark TV words (`ark.tv` in the locale files; English here is the source and the fallback, key by key). */
export type ArkTvWords = {
    watch: string;
    subtitle: string;
    whoIsThis: string;
    openCard: string;
    captureOne: string;
    captions: string;
    off: string;
    failed: string;
    scene: string;
    nobody: string;
};

export const ARK_TV_WORDS_EN: ArkTvWords = {
    watch: "Watch Ark TV",
    subtitle: "Real Ark stories, as a film.",
    whoIsThis: "Who's this?",
    openCard: "Open card",
    captureOne: "Capture one",
    captions: "Captions",
    off: "Ark TV isn't on right now.",
    failed: "Couldn't load Ark TV. Check your connection and try again.",
    scene: "Animals in this scene",
    nobody: "Nobody is named in this part yet."
};

/** The words from a locale file's `ark.tv` (or an Ark bundle's), English where one is missing or empty. */
export function arkTvWordsOf(raw: unknown): ArkTvWords {
    const local = isRecord(raw) ? raw : {};
    const words = {...ARK_TV_WORDS_EN};
    for (const key of Object.keys(words) as Array<keyof ArkTvWords>) {
        const value = local[key];
        if (typeof value === "string" && value.trim()) words[key] = value;
    }
    return words;
}

/** Everything the player draws: Ark TV's words plus the words the Ark already has in every language (`ark.*`), so no new key beyond `ark.tv`. */
export type ArkTvPlayerWords = {
    tv: ArkTvWords;
    talk: string;
    retry: string;
    close: string;
    live: string;
    play: string;
    pause: string;
    mute: string;
    unmute: string;
    fullscreen: string;
    exitFullscreen: string;
};

function pick(source: unknown, path: string[], fallback: string): string {
    let at: unknown = source;
    for (const key of path) at = isRecord(at) ? at[key] : undefined;
    return typeof at === "string" && at.trim() ? at : fallback;
}

/** The player's words from a language's `ark` namespace (English where one is missing). */
export function arkTvPlayerWordsOf(ark: unknown): ArkTvPlayerWords {
    return {
        tv: arkTvWordsOf(isRecord(ark) ? ark.tv : undefined),
        talk: pick(ark, ["simple", "talk"], "Talk"),
        retry: pick(ark, ["endangered", "retry"], "Try again"),
        close: pick(ark, ["close"], "Close"),
        live: pick(ark, ["live", "title"], "Live"),
        play: pick(ark, ["orderReplay", "play"], "Play"),
        pause: pick(ark, ["orderReplay", "pause"], "Pause"),
        mute: pick(ark, ["bubbles", "call", "mute"], "Mute"),
        unmute: pick(ark, ["bubbles", "call", "unmute"], "Unmute"),
        fullscreen: pick(ark, ["fullscreen", "label"], "Full screen"),
        exitFullscreen: pick(ark, ["fullscreen", "exit"], "Exit full screen")
    };
}

/** Whether a duration (seconds) says the stream is live: the browser reports Infinity (or nothing) for a live HLS stream. */
export function isLiveDuration(kind: ArkTvKind, duration: number): boolean {
    if (kind === "youtube_live") return true;
    return kind === "hls" && !Number.isFinite(duration);
}

/** m:ss, or h:mm:ss from an hour on. */
export function formatArkTvTime(totalSeconds: number): string {
    const whole = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    const two = (n: number) => String(n).padStart(2, "0");
    return hours > 0 ? `${hours}:${two(minutes)}:${two(secs)}` : `${minutes}:${two(secs)}`;
}
