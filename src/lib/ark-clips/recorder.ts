import {spawn} from "node:child_process";
import {existsSync, readdirSync} from "node:fs";
import {mkdir, rm, writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import type {ArkDirectorFrame, ArkDirectorInfo} from "@/ark-scene/director";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {arkClipTimeline} from "@/lib/ark-clips/captions";
import {arkOverlays, overlayFilter, renderArkOverlay} from "@/lib/ark-clips/overlays";
import {readArkFieldGuide} from "@/lib/ark-clips/field-guide";
import {CLIP_FPS, CLIP_HEIGHT, CLIP_WIDTH, END_SECONDS, MAX_CLIP_SECONDS, MIN_CLIP_SECONDS, pickArkSubject, planArkShot, type ArkMarks, type ArkShotKind, type ArkShotPlan} from "@/lib/ark-clips/shots";
import {pickMusicTrack, musicTrackPath, type MusicMood} from "@/lib/content-video/music";
import {decodeArkEvents} from "@/lib/ark-life";
import {planArkBoutShot, planArkReplayShot} from "@/lib/ark-clips/replay-shots";
import type {ArkBout} from "@/ark-scene/replay/event-replay";
import type {ArkReplayShotReport} from "@/ark-scene/replay/shot";
import {planArkSoundtrack, soundtrackFfmpeg, type ArkClipVoice, type ArkSoundtrack} from "@/lib/ark-clips/soundtrack";
import type {ArkMomentFacts, ArkMomentType} from "@/lib/ark-clips/moment-picker";
import {ARK_COLD_OPEN, ARK_MOMENT_PACE, ARK_PAYOFF_OPEN, arkStillAndOpen, arkTrimCuts, cutsFilter, marksAfterColdOpen, marksAfterCuts, timeAfterCuts, type ArkCut} from "@/lib/ark-clips/trim";
import {parseSoundManifest, soundAudioUrl, soundManifestUrl} from "@/lib/ark-sound";
import {arkStoryOnScreen, arkStoryPlanTimes, encodeArkStory, type ArkStoryFiles, type ArkStoryRender} from "@/lib/ark-clips/story-render";

/**
 * The Ark clip recorder (Node, on a machine with a GPU): opens `/ark?record=1`
 * in headless Chromium, plans the shot from the Ark it was given, has the
 * director film it frame by frame, then burns in the captions, the logo and
 * a music bed with ffmpeg (1080×1920, H.264, 30 fps, AAC).
 *
 * The page's own data decides what the clip shows: the live Ark unless
 * `fixture` (then the clip is a sample, named `sample-*`, never uploaded).
 */

export type RecordOptions = {
    /** The scripted shot; null with `replay`. */
    shot: ArkShotKind | null;
    /**
     * A recorded event's id (`voyage_events.id`): the clip is that event at its own time (`replay-shots.ts`), the shot its
     * kind. Only an event already in the public log is replayed (nothing ahead of now).
     */
    replay?: string | null;
    /** GROWTH v4: a wild pair's play bout or contest (`scanArkBouts`), filmed at its time instead of a replay of the log. */
    bout?: ArkBout | null;
    /** A replayed mating's mount: the camera pulls away (default), or films it. */
    mount?: "cutaway" | "show";
    /** A replay's light pinned to this hour instead of the island's own at the event's time. */
    hour?: number | null;
    /** A replay at night: the scale of the camera's lift of the dark (default 1; 0: the night as the Ark shows it). */
    nightGain?: number | null;
    /** The site that serves `/ark?record=1` (a local `next dev`, or `next start` with ARK_RECORD_ENABLED=1). */
    baseUrl: string;
    fixture: boolean;
    species?: string | null;
    outDir: string;
    /** File name stem; default: the plan's slug. */
    name?: string | null;
    /** A Chromium/Chrome binary; default: ARK_CHROMIUM, then Playwright's cached Chromium, then Chrome. */
    chromium?: string | null;
    log?: (line: string) => void;
    /**
     * The clip's sound: "music" (default: a bed from content-video/music.ts) or "ark" (the Ark's own ambient beds and
     * the animals' own calls, credited: `soundtrack.ts`; GROWTH's automated posts never carry music).
     */
    sound?: "music" | "ark";
    /** GROWTH: a replay filmed as an Ark moment of this type (its story's words, `moment-copy.ts`). */
    moment?: ArkMomentType | null;
    /** GROWTH moments v2: what the record says about these animals (`arkMomentFacts`), for a hook of its own. */
    momentFacts?: ArkMomentFacts | null;
    /** Cut the filmed clip down to this length (`trim.ts`: the wait before the act, then the act's middle). */
    maxSeconds?: number | null;
    /** A replay's event log read from this many days back (the page's `&logDays=`; default 30). */
    logDays?: number | null;
    /** A slow push in over the whole clip (scale 1 → 1 + push; e.g. 0.06). */
    push?: number | null;
    /**
     * C34-MINISTORY: the moment told as a mini story (`story.ts`): its beats as subtitles, the animal's voice over the
     * ducked Ark sound, the lesson card; and a clean copy for Discover (`story-render.ts`). Replaces the captions.
     */
    story?: ArkStoryRender | null;
};

export type RecordedClip = {
    plan: ArkShotPlan;
    marks: ArkMarks;
    videoPath: string;
    posterPath: string;
    seconds: number;
    probe: ClipProbe;
    /** A replay's own account: who stood in, the cuts, whether the scene's layer acted it. */
    replay: ArkReplayShotReport | null;
    /** The jump cuts made to fit `maxSeconds` (filmed seconds). */
    cuts: ArkCut[];
    /** With `sound: "ark"`: the beds, calls and credits heard. */
    soundtrack: ArkSoundtrack | null;
    /** Wall seconds: loading the page, filming the frames, the final encode. */
    timings: {load: number; film: number; encode: number};
    /** With `story`: the Discover copy, the beats as stored, and the share of the clip the star is on screen. */
    story?: ArkStoryFiles & {onScreen: number | null};
};

/** Captions never over each other: an earlier one ends before the next begins, and goes when too short to read. */
function separateCaptions<T extends {kind: string; start: number; stop: number}>(overlays: T[]): T[] {
    const sorted = [...overlays].sort((a, b) => a.start - b.start);
    const out: T[] = [];
    for (let i = 0; i < sorted.length; i += 1) {
        const overlay = sorted[i];
        if (overlay.kind !== "caption") {
            out.push(overlay);
            continue;
        }
        const next = sorted.slice(i + 1).find((other) => other.kind === "caption");
        const stop = next ? Math.min(overlay.stop, next.start - 0.2) : overlay.stop;
        if (stop - overlay.start >= 1.4) out.push({...overlay, stop});
    }
    return out;
}

/** The cast's voices (their species' banks), for an Ark-sound clip. Missing banks are simply quiet. */
export async function loadVoices(plan: ArkShotPlan, log: (line: string) => void): Promise<ArkClipVoice[]> {
    const supabase = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
    const cast = plan.direction.replay?.cast ?? [];
    const subject = cast[0]?.record ?? null;
    const other = cast.find((member) => member.record.species_profile_id !== subject?.species_profile_id)?.record ?? null;
    const wanted: Array<{role: ArkClipVoice["role"]; id: string}> = [];
    if (subject) wanted.push({role: "subject", id: subject.species_profile_id});
    if (other) wanted.push({role: "other", id: other.species_profile_id});
    if (!supabase) {
        log("sound: no SUPABASE_URL, no calls (beds only)");
        return wanted.map((voice) => ({role: voice.role, speciesProfileId: voice.id, manifest: null, audioUrl: null}));
    }
    return Promise.all(wanted.map(async (voice) => {
        try {
            const response = await fetch(soundManifestUrl(supabase, voice.id));
            const manifest = response.ok ? parseSoundManifest(await response.json()) : null;
            return {role: voice.role, speciesProfileId: voice.id, manifest, audioUrl: manifest ? soundAudioUrl(supabase, voice.id, manifest) : null};
        } catch {
            return {role: voice.role, speciesProfileId: voice.id, manifest: null, audioUrl: null};
        }
    }));
}

export type ClipProbe = {width: number; height: number; fps: number; seconds: number; videoCodec: string; audioCodec: string | null; bytes: number};

/** Playwright's own Chromium, when one is cached (`npx playwright install chromium`). */
function cachedChromium(): string | null {
    const roots = [process.env.PLAYWRIGHT_BROWSERS_PATH, path.join(os.homedir(), "Library", "Caches", "ms-playwright"), path.join(os.homedir(), ".cache", "ms-playwright")].filter((root): root is string => Boolean(root));
    for (const root of roots) {
        if (!existsSync(root)) continue;
        const builds = readdirSync(root).filter((name) => /^chromium-\d+$/.test(name)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
        for (const build of builds) {
            const candidates = [
                path.join(root, build, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"),
                path.join(root, build, "chrome-mac", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"),
                path.join(root, build, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
                path.join(root, build, "chrome-linux64", "chrome"),
                path.join(root, build, "chrome-linux", "chrome")
            ];
            const found = candidates.find((candidate) => existsSync(candidate));
            if (found) return found;
        }
    }
    return null;
}

export function run(command: string, args: string[], input?: NodeJS.ReadableStream): Promise<string> {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {stdio: [input ? "pipe" : "ignore", "pipe", "pipe"]});
        let out = "";
        let err = "";
        child.stdout?.on("data", (chunk) => (out += chunk));
        child.stderr?.on("data", (chunk) => (err += chunk));
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${command} exited ${code}: ${err.trim().split("\n").slice(-4).join(" ")}`))));
    });
}

export const ffmpeg = () => process.env.FFMPEG_PATH?.trim() || "ffmpeg";
const ffprobe = () => process.env.FFPROBE_PATH?.trim() || "ffprobe";

export async function probeClip(file: string): Promise<ClipProbe> {
    const raw = await run(ffprobe(), ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate:format=duration,size", "-of", "json", file]);
    const parsed = JSON.parse(raw) as {streams: Array<{codec_type: string; codec_name: string; width?: number; height?: number; r_frame_rate?: string}>; format: {duration: string; size: string}};
    const video = parsed.streams.find((stream) => stream.codec_type === "video");
    const audio = parsed.streams.find((stream) => stream.codec_type === "audio");
    const [num, den] = (video?.r_frame_rate ?? "0/1").split("/").map(Number);
    return {
        width: video?.width ?? 0,
        height: video?.height ?? 0,
        fps: den ? num / den : 0,
        seconds: Number(parsed.format.duration),
        videoCodec: video?.codec_name ?? "",
        audioCodec: audio?.codec_name ?? null,
        bytes: Number(parsed.format.size)
    };
}

/** The finished clip meets the brief: 1080×1920, H.264, 30 fps, 15–45 s. */
/**
 * The model set a clip films (ANIMATIONS 12-05: a dev server's own store, `/api/dev/ark-models`, lags the bucket: the
 * peafowl's rig with no train_fan, no hen's coat): the published one, always (`?models=live`, development only; a
 * production page draws the bucket's anyway).
 */
export const ARK_RECORD_MODELS = "live";

export function clipProblems(probe: ClipProbe): string[] {
    const problems: string[] = [];
    if (probe.width !== CLIP_WIDTH || probe.height !== CLIP_HEIGHT) problems.push(`${probe.width}×${probe.height}, not ${CLIP_WIDTH}×${CLIP_HEIGHT}`);
    if (probe.videoCodec !== "h264") problems.push(`video is ${probe.videoCodec}, not h264`);
    if (Math.abs(probe.fps - CLIP_FPS) > 0.01) problems.push(`${probe.fps} fps, not ${CLIP_FPS}`);
    if (probe.seconds < MIN_CLIP_SECONDS - 0.05 || probe.seconds > MAX_CLIP_SECONDS + 0.05) problems.push(`${probe.seconds.toFixed(2)} s, outside ${MIN_CLIP_SECONDS}–${MAX_CLIP_SECONDS} s`);
    if (probe.audioCodec !== "aac") problems.push("no AAC audio track");
    return problems;
}

function moodOf(plan: ArkShotPlan): MusicMood {
    return plan.kind === "meal_chase" ? "intense" : plan.kind === "day_to_night" ? "mystery" : "wonder";
}

/** The little of Playwright the recorder uses (its own types need a newer TypeScript than the site's). */
type Page = {
    on: (event: "console", listener: (message: {type: () => string; text: () => string}) => void) => void;
    goto: (url: string, options: {waitUntil: "domcontentloaded"; timeout: number}) => Promise<unknown>;
    waitForFunction: (predicate: () => boolean, arg: undefined, options: {timeout: number; polling: number}) => Promise<unknown>;
    evaluate: <R, A = undefined>(fn: (arg: A) => R | Promise<R>, arg?: A) => Promise<R>;
};
type Playwright = {
    chromium: {
        launch: (options: {executablePath?: string; channel?: string; headless: boolean; args: string[]}) => Promise<{
            newPage: (options: {viewport: {width: number; height: number}; deviceScaleFactor: number}) => Promise<Page>;
            close: () => Promise<void>;
        }>;
    };
};

/** playwright-core, a dev dependency, loaded only when a clip is recorded. */
async function loadPlaywright(): Promise<Playwright> {
    const name = "playwright-core";
    const loaded = await import(name) as Playwright & {default?: Playwright};
    return loaded.chromium ? loaded : loaded.default!;
}

/**
 * GROWTH v4: the wild pairs' play bouts and contests the live scene's schedule draws between two times (epoch s),
 * read off a recording page (`/ark?record=1`, `__arkDirector.bouts`) once its animals are on their schedules (the
 * count of those settles). Nothing is filmed.
 */
export async function scanArkBouts(options: {baseUrl: string; from: number; to: number; chromium?: string | null; log?: (line: string) => void}): Promise<{bouts: ArkBout[]; wired: number; entries: number; town?: boolean}> {
    const log = options.log ?? (() => undefined);
    const {chromium} = await loadPlaywright();
    const executablePath = options.chromium || process.env.ARK_CHROMIUM?.trim() || cachedChromium();
    const browser = await chromium.launch({...(executablePath ? {executablePath} : {channel: "chrome"}), headless: true, args: ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])]});
    try {
        const page = await browser.newPage({viewport: {width: 540, height: 960}, deviceScaleFactor: 1});
        const url = new URL("/ark", options.baseUrl);
        url.searchParams.set("record", "1");
        url.searchParams.set("models", ARK_RECORD_MODELS);
        log(`scanning ${url.toString()}`);
        await page.goto(url.toString(), {waitUntil: "domcontentloaded", timeout: 240_000});
        await page.waitForFunction(() => Boolean((window as unknown as {__arkDirector?: unknown}).__arkDirector), undefined, {timeout: 240_000, polling: 250});
        type Scan = {bouts: ArkBout[]; wired: number; entries: number; town?: boolean} | null;
        const scan = (from: number, to: number) => page.evaluate(([a, b]) => (window as unknown as {__arkDirector: {bouts: (from: number, to: number) => Scan}}).__arkDirector.bouts(a, b), [from, to] as [number, number]);
        // (The roster goes onto its schedules a slice at a time: wait until the count stops growing.)
        let last = -1;
        let steady = 0;
        const until = Date.now() + 420_000;
        while (Date.now() < until) {
            const probe = await scan(options.to - 1, options.to);
            if (!probe) throw new Error("The page's scene has no pairBouts (an older build?)");
            // (The town joins after the wild island, a few hundred animals at a time: its animals are wanted too.)
            steady = probe.wired === last && probe.wired > 0 && probe.town !== false ? steady + 1 : 0;
            last = probe.wired;
            if (steady >= 3) break;
            await new Promise((resolve) => setTimeout(resolve, 2000));
        }
        const bouts: ArkBout[] = [];
        let wired = 0;
        let entries = 0;
        log(`  ${last} animals on their schedules${(await scan(options.to - 1, options.to))?.town ? ", the town's with them" : " (the town not in yet)"}`);
        // (A few hours at a time: one evaluate stays short.)
        for (let from = options.from; from < options.to; from += 4 * 3600) {
            const part = await scan(from, Math.min(from + 4 * 3600, options.to));
            if (!part) break;
            bouts.push(...part.bouts);
            wired = part.wired;
            entries = part.entries;
            log(`  ${new Date(from * 1000).toISOString().slice(5, 16)}: ${part.bouts.length} bouts (${part.wired} of ${part.entries} on their schedules)`);
        }
        return {bouts, wired, entries};
    } finally {
        await browser.close();
    }
}

export async function recordArkClip(options: RecordOptions): Promise<RecordedClip> {
    const log = options.log ?? (() => undefined);
    const {chromium} = await loadPlaywright();
    const executablePath = options.chromium || process.env.ARK_CHROMIUM?.trim() || cachedChromium();
    const browser = await chromium.launch({
        ...(executablePath ? {executablePath} : {channel: "chrome"}),
        headless: true,
        // WebGL on the machine's GPU (ANGLE on Metal on a Mac); SwiftShader is far too slow at 1080×1920.
        args: ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : []), "--autoplay-policy=no-user-gesture-required"]
    });
    if (!options.shot && !options.replay && !options.bout) throw new Error("A shot, a replay's event id or a bout is needed");
    const began = Date.now();
    const work = path.join(options.outDir, `.work-${options.bout ? `bout-${Math.round(options.bout.t0)}` : options.replay ? `replay-${options.replay}` : options.shot}-${Date.now().toString(36)}`);
    await mkdir(work, {recursive: true});
    try {
        const page = await browser.newPage({viewport: {width: CLIP_WIDTH, height: CLIP_HEIGHT}, deviceScaleFactor: 1});
        page.on("console", (message) => {
            if (message.type() === "error" || message.text().startsWith("[ark]")) log(`page: ${message.text().slice(0, 300)}`);
        });
        const url = new URL("/ark", options.baseUrl);
        url.searchParams.set("record", "1");
        url.searchParams.set("models", ARK_RECORD_MODELS);
        if (options.fixture) url.searchParams.set("fixture", "1");
        if (options.replay) url.searchParams.set("replay", options.replay);
        if (options.replay && options.logDays) url.searchParams.set("logDays", String(Math.round(options.logDays)));
        log(`opening ${url.toString()}`);
        await page.goto(url.toString(), {waitUntil: "domcontentloaded", timeout: 240_000});
        await page.waitForFunction(() => Boolean((window as unknown as {__arkDirector?: unknown}).__arkDirector), undefined, {timeout: 240_000, polling: 250});

        const info = await page.evaluate(() => (window as unknown as {__arkDirector: {info: () => ArkDirectorInfo}}).__arkDirector.info());
        if (info.fixture !== options.fixture) throw new Error(info.fixture ? "The page served the fixture Ark (a development server asked with ?fixture=) but a live clip was asked for" : "The page served the live Ark but --fixture was asked for");
        const snapshot = decodeArkSnapshot(info.snapshot);
        if (!snapshot) throw new Error("The page's Ark snapshot did not decode");
        const events = decodeArkEvents(info.events, snapshot);

        let fieldGuide = null;
        if (!options.replay && !options.bout && options.shot === "meet") {
            const subject = pickArkSubject(snapshot, "meet", options.species);
            if (subject) {
                fieldGuide = await readArkFieldGuide(subject.species_profile_id);
                log(`field guide for ${subject.name}: ${fieldGuide ? "found" : "none"}`);
            }
        }
        const plan = options.bout
            ? planArkBoutShot(options.bout, {snapshot, fixture: info.fixture, now: new Date(), hour: options.hour ?? null, nightGain: options.nightGain ?? null, moment: options.moment ?? null, momentFacts: options.momentFacts ?? null})
            : options.replay
            ? planArkReplayShot(options.replay, {snapshot, rawEvents: info.events, fixture: info.fixture, now: new Date(), mount: options.mount, hour: options.hour ?? null, nightGain: options.nightGain ?? null, moment: options.moment ?? null, momentFacts: options.momentFacts ?? null})
            : planArkShot(options.shot!, {snapshot, events, fieldGuide, fixture: info.fixture, now: new Date(), species: options.species});
        if (plan.direction.replay) {
            const replay = plan.direction.replay;
            log(`replay: event ${replay.eventId} (${replay.eventKind}) at ${replay.at}, cast ${replay.cast.map((member) => `${member.role} ${member.record.name}${member.aboard ? "" : " (stand-in)"}`).join(", ")}`);
            for (const note of replay.notes) log(`  note: ${note}`);
        }
        log(`plan: ${plan.slug} (${plan.dataSource}), ${plan.cues.length} captions`);

        const prepared = await page.evaluate((direction) => (window as unknown as {__arkDirector: {prepare: (d: unknown) => Promise<{models: number}>}}).__arkDirector.prepare(direction), plan.direction);
        log(`ready: ${prepared.models} models loaded`);

        // The frames, straight into an intermediate encode (near-lossless; the final pass adds the words and the sound).
        const rawFilmed = path.join(work, "raw.mp4");
        const encoder = spawn(ffmpeg(), ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(CLIP_FPS), "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", "-pix_fmt", "yuv420p", "-r", String(CLIP_FPS), rawFilmed], {stdio: ["pipe", "ignore", "pipe"]});
        let encoderError = "";
        encoder.stderr.on("data", (chunk) => (encoderError += chunk));
        const encoded = new Promise<void>((resolve, reject) => {
            encoder.on("error", reject);
            encoder.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg (frames) exited ${code}: ${encoderError.trim().slice(-400)}`))));
        });
        const started = Date.now();
        const loadSeconds = (started - began) / 1000;
        let frames = 0;
        for (;;) {
            const frame = await page.evaluate(() => (window as unknown as {__arkDirector: {frame: () => ArkDirectorFrame}}).__arkDirector.frame());
            const comma = frame.image.indexOf(",");
            if (comma < 0) throw new Error(`Frame ${frame.index} came back empty`);
            const bytes = Buffer.from(frame.image.slice(comma + 1), "base64");
            if (!encoder.stdin.write(bytes)) await new Promise((resolve) => encoder.stdin.once("drain", resolve));
            frames += 1;
            if (frames % 90 === 0) log(`  ${frames} frames (${(frames / CLIP_FPS).toFixed(1)} s of video, ${((Date.now() - started) / 1000).toFixed(0)} s so far)`);
            if (frame.done) break;
        }
        encoder.stdin.end();
        await encoded;
        const filmedMarks = await page.evaluate(() => (window as unknown as {__arkDirector: {marks: () => ArkMarks}}).__arkDirector.marks());
        // A short's length: the filmed clip cut (jump cuts in the wait and the chase), the marks moved up with it.
        // (An Ark moment: its pace too, the wait always cut so the act is on screen by about two seconds in.)
        const cuts: ArkCut[] = options.maxSeconds ? arkTrimCuts(filmedMarks, options.maxSeconds, options.moment ? ARK_MOMENT_PACE : null) : [];
        let marks = marksAfterCuts(filmedMarks, cuts);
        let rawPath = rawFilmed;
        if (cuts.length) {
            rawPath = path.join(work, "raw-cut.mp4");
            await run(ffmpeg(), ["-hide_banner", "-loglevel", "error", "-y", "-i", rawFilmed, "-vf", cutsFilter(cuts), "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", "-pix_fmt", "yuv420p", "-r", String(CLIP_FPS), rawPath]);
            log(`cut ${cuts.map((cut) => `${cut.from.toFixed(1)}–${cut.to.toFixed(1)} s`).join(", ")}: ${filmedMarks.total.toFixed(1)} s → ${marks.total.toFixed(1)} s`);
        }
        const replayReport = await page.evaluate(() => (window as unknown as {__arkDirector: {replayReport?: () => ArkReplayShotReport | null}}).__arkDirector.replayReport?.() ?? null);
        if (replayReport) log(`replay: ${replayReport.acted ? "acted by the scene" : `NOT acted: ${replayReport.reason}`}; stand-ins ${replayReport.standIns.length}, cuts ${replayReport.cuts.map((cut) => `${cut.why} (+${cut.skipped} s)`).join("; ") || "none"}`);
        // GROWTH (coordinator 70, 12-05: "make the poster and opening frame the moment the tiger is VISIBLE … and keep the
        // stealthy stalk inside the clip"): the still where the star is seen (the shot's `looks`), and where the clip's
        // first second does not show it, a cold open of that moment before the clip as filmed.
        const chosen = options.moment && replayReport?.acted ? arkStillAndOpen(replayReport.looks, cuts, marks, replayReport.keyAt === null ? null : timeAfterCuts(replayReport.keyAt, cuts), {payoff: options.momentFacts?.payoff}) : null;
        const openSeconds = options.momentFacts?.payoff ? ARK_PAYOFF_OPEN : ARK_COLD_OPEN;
        let stillAt = chosen?.stillAt ?? null;
        if (chosen?.coldFrom != null) {
            const opened = path.join(work, "raw-open.mp4");
            const from = chosen.coldFrom;
            await run(ffmpeg(), ["-hide_banner", "-loglevel", "error", "-y", "-i", rawPath, "-filter_complex", `[0:v]split[a][b];[a]trim=start=${from.toFixed(3)}:end=${(from + openSeconds).toFixed(3)},setpts=PTS-STARTPTS[open];[b]setpts=PTS-STARTPTS[rest];[open][rest]concat=n=2:v=1:a=0[v]`, "-map", "[v]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", "-pix_fmt", "yuv420p", "-r", String(CLIP_FPS), opened]);
            rawPath = opened;
            marks = marksAfterColdOpen(marks, openSeconds);
            stillAt = stillAt === null ? null : Math.min(Math.max(stillAt - from, 0), openSeconds - 0.1);
            log(`cold open: ${from.toFixed(1)}–${(from + openSeconds).toFixed(1)} s first (${options.momentFacts?.payoff ? "the payoff" : "the star seen"}), the clip as filmed after it`);
        }
        log(`filmed ${frames} frames in ${((Date.now() - started) / 1000).toFixed(0)} s; act ${marks.act.toFixed(2)}–${marks.actEnd.toFixed(2)} s, end card at ${marks.end.toFixed(2)} s`);

        if (options.story) {
            // C34-MINISTORY: the voice decides the length; the card replaces the end card; two files from one filming.
            const timeline = arkStoryPlanTimes(options.story, marks);
            const storyMarks: ArkMarks = {...marks, end: timeline.cardAt, total: timeline.total};
            const storyLogo = path.join(work, "logo.png");
            await sharp(path.join(process.cwd(), "public", "images", "brand", "lockup-watermark.webp")).resize({width: 300}).ensureAlpha(0.88).png().toFile(storyLogo);
            const encodeStarted = Date.now();
            const replay = plan.direction.replay;
            const storySound = options.sound === "ark" ? planArkSoundtrack({
                zone: replay?.cast[0]?.record.zone ?? null,
                atMs: replay ? replay.t0 * 1000 : Date.now(),
                voyageStartMs: snapshot.voyage.started_at ? Date.parse(snapshot.voyage.started_at) : null,
                marks: storyMarks,
                voices: await loadVoices(plan, log),
                publicDir: path.join(process.cwd(), "public"),
                seed: Number(replay?.eventId) || undefined
            }) : null;
            if (storySound) plan.soundCredits = storySound.credits;
            await mkdir(options.outDir, {recursive: true});
            const files = await encodeArkStory({
                story: options.story,
                timeline,
                rawPath,
                rawSeconds: marks.total,
                soundtrack: storySound,
                stillAt,
                push: options.push && options.push > 0 ? Math.min(options.push, 0.2) : 0,
                logo: storyLogo,
                work,
                outDir: options.outDir,
                stem: (options.name || plan.slug).replace(/[^a-z0-9-]+/gi, "-"),
                run,
                ffmpeg: ffmpeg(),
                log
            });
            const probe = await probeClip(files.videoPath);
            const problems = clipProblems(probe);
            if (problems.length) throw new Error(`The story clip is off-brief: ${problems.join("; ")}`);
            const onScreen = arkStoryOnScreen(replayReport?.looks, cuts);
            await writeFile(files.videoPath.replace(/\.mp4$/, ".json"), JSON.stringify({plan, marks: storyMarks, probe, soundtrack: storySound, story: {script: options.story.script, provider: options.story.spoken?.provider ?? null, timeline, beats: files.beats, onScreen}, replay: replayReport}, null, 2));
            await rm(work, {recursive: true, force: true});
            const timings = {load: Math.round(loadSeconds), film: Math.round((encodeStarted - started) / 1000), encode: Math.round((Date.now() - encodeStarted) / 1000)};
            return {plan, marks: storyMarks, cuts, videoPath: files.videoPath, posterPath: files.posterPath, seconds: timeline.total, probe, replay: replayReport, soundtrack: storySound, timings, story: {...files, onScreen}};
        }

        // The words (one transparent PNG per caption), the logo, the end card's dimming and the music bed.
        const overlays = options.moment ? separateCaptions(arkOverlays(plan, marks)) : arkOverlays(plan, marks);
        const overlayFiles: string[] = [];
        for (let index = 0; index < overlays.length; index += 1) {
            const file = path.join(work, `overlay-${index}.png`);
            await writeFile(file, await renderArkOverlay(overlays[index]));
            overlayFiles.push(file);
        }
        const logo = path.join(work, "logo.png");
        await sharp(path.join(process.cwd(), "public", "images", "brand", "lockup-watermark.webp")).resize({width: 300}).ensureAlpha(0.88).png().toFile(logo);
        const filmSeconds = (Date.now() - started) / 1000;
        const encodeStarted = Date.now();
        const arkSound = options.sound === "ark";
        const track = arkSound ? null : pickMusicTrack(moodOf(plan), plan.slug);
        const music = track ? musicTrackPath(process.cwd(), track) : null;
        let soundtrack: ArkSoundtrack | null = null;
        if (arkSound) {
            const replay = plan.direction.replay;
            soundtrack = planArkSoundtrack({
                zone: replay?.cast[0]?.record.zone ?? null,
                atMs: replay ? replay.t0 * 1000 : Date.now(),
                voyageStartMs: snapshot.voyage.started_at ? Date.parse(snapshot.voyage.started_at) : null,
                marks,
                voices: await loadVoices(plan, log),
                publicDir: path.join(process.cwd(), "public"),
                seed: Number(replay?.eventId) || undefined
            });
            plan.soundCredits = soundtrack.credits;
            log(`sound: beds ${soundtrack.beds.map((bed) => `${bed.id} ${bed.gain}`).join(", ") || "none"}; calls ${soundtrack.calls.length}; credits ${soundtrack.credits.length}`);
        }
        const total = marks.total;
        const stem = (options.name || plan.slug).replace(/[^a-z0-9-]+/gi, "-");
        await mkdir(options.outDir, {recursive: true});
        const videoPath = path.join(options.outDir, `${stem}.mp4`);
        const endAt = Math.max(total - END_SECONDS, 0);
        const push = options.push && options.push > 0 ? Math.min(options.push, 0.2) : 0;
        // (The Ark's sound: its inputs after the overlays', so the video's input numbers stay as they are.)
        const arkTrack = soundtrack ? soundtrackFfmpeg(soundtrack, total, 3 + overlayFiles.length) : null;
        const audioIn = !arkSound && music && existsSync(music) ? ["-stream_loop", "-1", "-i", music] : ["-f", "lavfi", "-t", total.toFixed(2), "-i", "anullsrc=r=48000:cl=stereo"];
        await run(ffmpeg(), [
            "-hide_banner", "-loglevel", "error", "-y",
            "-i", rawPath,
            ...audioIn,
            "-loop", "1", "-framerate", String(CLIP_FPS), "-t", total.toFixed(2), "-i", logo,
            ...overlayFiles.flatMap((file) => ["-loop", "1", "-framerate", String(CLIP_FPS), "-t", total.toFixed(2), "-i", file]),
            ...(arkTrack ? arkTrack.inputs : []),
            "-filter_complex", [
                `[2:v]format=rgba,colorchannelmixer=aa=0.85[logo]`,
                // The end card: the Ark keeps moving under a dark veil.
                ...(push ? [`[0:v]scale=w='trunc(${CLIP_WIDTH}*(1+${push.toFixed(3)}*t/${total.toFixed(2)})/2)*2':h='trunc(${CLIP_HEIGHT}*(1+${push.toFixed(3)}*t/${total.toFixed(2)})/2)*2':eval=frame:flags=lanczos,crop=${CLIP_WIDTH}:${CLIP_HEIGHT},setsar=1[pushed]`] : []),
                `[${push ? "pushed" : "0:v"}]drawbox=x=0:y=0:w=iw:h=ih:color=black@0.5:t=fill:enable='gte(t,${endAt.toFixed(2)})'[veiled]`,
                `[veiled][logo]overlay=x=(W-w)/2:y=110:enable='lt(t,${endAt.toFixed(2)})'[base]`,
                ...overlayFilter(overlays, 3, "base", "worded"),
                `[worded]format=yuv420p[v]`,
                ...(arkTrack ? arkTrack.filter : [`[1:a]atrim=0:${total.toFixed(2)},asetpts=N/SR/TB,afade=t=in:d=0.6,afade=t=out:st=${Math.max(total - 1.6, 0).toFixed(2)}:d=1.6,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[a]`])
            ].join(";"),
            "-map", "[v]", "-map", "[a]",
            "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-maxrate", "8M", "-bufsize", "16M", "-profile:v", "high",
            "-r", String(CLIP_FPS),
            "-c:a", "aac", "-b:a", "160k",
            "-t", total.toFixed(2),
            "-movflags", "+faststart",
            videoPath
        ]);
        // The poster: a frame from the hook, with its headline on screen. (GROWTH v3, an Ark moment: the act's telling moment
        // (the shot's `keyAt`: the catch, the display, the pair together) under the hook and the mark; at 1.2 s the
        // camera could still be on bare shore or a blurred stem.)
        const posterPath = path.join(options.outDir, `${stem}.jpg`);
        const hookFile = overlayFiles[overlays.findIndex((overlay) => overlay.kind === "hook")];
        const keyAt = stillAt !== null ? Math.min(Math.max(stillAt, 0.1), Math.max(endAt - 0.3, 0.3)) : null;
        if (keyAt !== null && hookFile) await run(ffmpeg(), ["-hide_banner", "-loglevel", "error", "-y", "-ss", keyAt.toFixed(2), "-i", rawPath, "-i", logo, "-i", hookFile, "-filter_complex", `[1:v]format=rgba,colorchannelmixer=aa=0.85[logo];[0:v][logo]overlay=x=(W-w)/2:y=110[marked];[marked][2:v]overlay=0:0`, "-frames:v", "1", "-q:v", "3", posterPath]);
        else await run(ffmpeg(), ["-hide_banner", "-loglevel", "error", "-y", "-ss", "1.2", "-i", videoPath, "-frames:v", "1", "-q:v", "3", posterPath]);
        const probe = await probeClip(videoPath);
        const problems = clipProblems(probe);
        if (problems.length) throw new Error(`The clip is off-brief: ${problems.join("; ")}`);
        await writeFile(path.join(options.outDir, `${stem}.json`), JSON.stringify({plan, marks, probe, music: track?.id ?? null, soundtrack, timeline: arkClipTimeline(plan, marks), replay: replayReport}, null, 2));
        await rm(work, {recursive: true, force: true});
        const timings = {load: Math.round(loadSeconds), film: Math.round(filmSeconds), encode: Math.round((Date.now() - encodeStarted) / 1000)};
        return {plan, marks, cuts, videoPath, posterPath, seconds: total, probe, replay: replayReport, soundtrack, timings};
    } finally {
        await browser.close().catch(() => undefined);
    }
}
