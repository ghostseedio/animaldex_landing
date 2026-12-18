import {mkdir, mkdtemp, rm, writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import {anthropicApiKey, anthropicClient} from "@/lib/anthropic-keys";
import {footageFor, FOOTAGE, type FootageClip} from "@/lib/content-video/footage";
import {
    applyHookWinner,
    captionAccent,
    captionWords,
    checkHookCandidate,
    HOOK_BRAINSTORM_PROMPT,
    HOOK_CANDIDATES_SCHEMA,
    HOOK_JUDGE_PROMPT,
    HOOK_JUDGE_SCHEMA,
    HOOK_MAX_SECONDS,
    HOOK_MIN_SECONDS,
    HOOK_UNIQUE_DAYS,
    hookFormat,
    hookLogDigest,
    hookSourceList,
    preferFootage,
    rankCandidates,
    scriptDigest,
    summariseScore,
    type HookCandidate,
    type HookScore,
    type HookSource,
    type JudgeScore,
    type RecentHook
} from "@/lib/content-video/hook";
import {parseModelJson, type VideoPlan, type VideoSource} from "@/lib/content-video/plan";
import {hookCrop, runFfmpeg} from "@/lib/content-video/render";
import {loadImageBytes} from "@/lib/content-video/source";
import {publicStorageUrl, recentHooks} from "@/lib/content-video/store";

// Plans a content video's hook (hook.ts) on the server, on the paid API path (an admin-triggered server job: the
// coordinator rule keeps those on the API): the page's real photos and our clips of the animal as contact images,
// a brainstorm call, the deterministic prefilter, a SEPARATE judge call over frame-1 mocks, and the winner applied
// to the plan. Any failure returns the plan unchanged: the video is made with its own opening, as before.

const MAX_PHOTOS = 8;
const MAX_FOOTAGE = 3;
const CANDIDATES = 14;
const STRIP_FRAMES = 4;
/** USD per token by model (list prices 12-12); an unknown model is priced as Opus. */
const PRICES: Record<string, [number, number]> = {"claude-opus-5-5": [4e-6, 20e-6], "claude-sonnet-5-5": [2e-6, 10e-6], "claude-haiku-5-5": [0.1e-6, 0.5e-6]};

export type HookPlanResult = {
    plan: VideoPlan;
    status: "planned" | "skipped" | "failed";
    note: string;
    usd: number;
    ranked?: Array<{candidate: HookCandidate; score: HookScore | null}>;
};

/** picture: the original bytes (cropped for mocks); preview: what the model sees (JPEG). */
type LoadedSource = HookSource & {picture: Buffer; preview: Buffer; clipPath?: string};

function hookModel(kind: "brainstorm" | "judge") {
    const env = kind === "judge" ? process.env.CONTENT_VIDEO_HOOK_JUDGE_MODEL : process.env.CONTENT_VIDEO_HOOK_MODEL;
    return env?.trim() || "claude-opus-5-5";
}

/** One structured Claude call with labelled images; returns the parsed JSON and what it cost. */
async function hookClaude(model: string, system: string, user: string, schema: Record<string, unknown>, images: Array<{label: string; jpeg: Buffer}>) {
    const apiKey = anthropicApiKey();
    if (!apiKey) throw new Error("CLAUDE_API_KEY is not set");
    const client = anthropicClient({apiKey, feature: "content-video/hook-plan"});
    const response = await client.beta.messages.create({
        model,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: {effort: "medium", format: {type: "json_schema", schema}},
        system,
        messages: [{
            role: "user",
            content: [
                ...images.flatMap((image) => [
                    {type: "text" as const, text: image.label},
                    {type: "image" as const, source: {type: "base64" as const, media_type: "image/jpeg" as const, data: image.jpeg.toString("base64")}}
                ]),
                {type: "text" as const, text: user}
            ]
        }]
    });
    const [inPrice, outPrice] = PRICES[model] ?? PRICES["claude-opus-5-5"];
    const usd = response.usage.input_tokens * inPrice + response.usage.output_tokens * outPrice;
    if (response.stop_reason === "refusal") throw Object.assign(new Error("claude_refused"), {usd});
    if (response.stop_reason === "max_tokens") throw Object.assign(new Error("claude_cut_off"), {usd});
    const value = parseModelJson(response.content.map((block) => (block.type === "text" ? block.text : "")).join(""));
    if (value === null) throw Object.assign(new Error("claude_not_json"), {usd});
    return {value, usd};
}

function svgEscape(value: string) {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** A label strip over an image (contact strips and mocks): SVG text, no font files needed. */
function labelSvg(width: number, height: number, items: Array<{x: number; y: number; text: string; size: number; colour?: string; anchor?: "start" | "middle"}>) {
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${items.map((item) =>
        `<text x="${item.x}" y="${item.y}" font-family="Helvetica, Arial, sans-serif" font-weight="800" font-size="${item.size}" fill="${item.colour ?? "#ffffff"}" stroke="#000" stroke-width="${Math.max(2, item.size / 10)}" paint-order="stroke" text-anchor="${item.anchor ?? "start"}">${svgEscape(item.text)}</text>`).join("")}</svg>`);
}

async function hasTransparency(bytes: Buffer) {
    const meta = await sharp(bytes).metadata();
    if (!meta.hasAlpha) return false;
    const {channels} = await sharp(bytes).resize(64, 64, {fit: "fill"}).stats();
    return (channels[3]?.min ?? 255) < 200;
}

/** The species a video is about, for our footage: its stat-card species, its format's animal(s), the clips it already plays. */
function videoSpecies(plan: VideoPlan, source: VideoSource) {
    const slugs = new Set<string>();
    const add = (slug: string | null | undefined) => slug && slugs.add(slug);
    for (const entry of source.species ?? []) add(entry.slug);
    [source.lesson?.animal, source.scan?.animal, source.youVs?.animal, source.pokemon?.animal, source.battle?.a, source.battle?.b, source.wouldYouRather?.a, source.wouldYouRather?.b].forEach((fighter) => add(fighter?.slug));
    for (const scene of plan.scenes) {
        if (scene.species) add(scene.species);
        const clip = scene.footage ? FOOTAGE.find((entry) => entry.id === scene.footage!.id) : undefined;
        add(clip?.species);
    }
    return Array.from(slugs);
}

async function download(url: string, out: string) {
    const response = await fetch(url, {cache: "no-store", signal: AbortSignal.timeout(3 * 60_000)});
    if (!response.ok) throw new Error(`download ${response.status}`);
    await writeFile(out, Buffer.from(await response.arrayBuffer()));
}

async function frameAt(clip: string, seconds: number, out: string, width = 540) {
    await runFfmpeg(["-ss", Math.max(0, seconds).toFixed(2), "-i", clip, "-frames:v", "1", "-vf", `scale=${width}:-2`, "-q:v", "3", out]);
    return sharp(out).jpeg({quality: 82}).toBuffer();
}

/** Four frames of a clip side by side, each labelled with its second: what the model picks frame 1 from. */
async function footageStrip(clip: FootageClip, file: string, dir: string) {
    const tiles = [];
    const width = 240;
    const height = 427;
    for (let index = 0; index < STRIP_FRAMES; index += 1) {
        const at = Math.min(clip.seconds - 0.2, (clip.seconds * index) / STRIP_FRAMES + 0.1);
        const frame = await frameAt(file, at, path.join(dir, `strip-${clip.id}-${index}.jpg`), width);
        const tile = await sharp(frame).resize(width, height, {fit: "cover"}).composite([{input: labelSvg(width, height, [{x: 8, y: 30, text: `${at.toFixed(1)}s`, size: 26, colour: "#a7f432"}])}]).jpeg().toBuffer();
        tiles.push({input: tile, left: index * width, top: 0});
    }
    return sharp({create: {width: width * STRIP_FRAMES, height, channels: 3, background: "#000"}}).composite(tiles).jpeg({quality: 80}).toBuffer();
}

/** The real pictures a hook may start from: page photos (no cut-out artwork) and our clips of the video's animals. */
export async function collectHookSources(plan: VideoPlan, source: VideoSource, dir: string): Promise<LoadedSource[]> {
    const sources: LoadedSource[] = [];
    const used = new Set(plan.scenes.map((scene) => scene.image));
    const photos = [...source.images].sort((a, b) => Number(used.has(b.index)) - Number(used.has(a.index))).slice(0, MAX_PHOTOS);
    for (const image of photos) {
        try {
            const bytes = await loadImageBytes(image.src);
            if (await hasTransparency(bytes)) continue;
            const meta = await sharp(bytes).metadata();
            // EXIF orientations 5–8 are turned a quarter: the photo as seen is the other way round.
            const turned = (meta.orientation ?? 1) >= 5;
            const width = (turned ? meta.height : meta.width) ?? 0;
            const height = (turned ? meta.width : meta.height) ?? 0;
            if (Math.min(width, height) < 400) continue;
            const preview = await sharp(bytes).rotate().flatten({background: "#000"}).resize(768, 768, {fit: "inside", withoutEnlargement: true}).jpeg({quality: 80}).toBuffer();
            sources.push({id: `photo-${image.index}`, kind: "photo", desc: [image.alt, image.caption].filter(Boolean).join(" — ").slice(0, 240), image: image.index, seconds: 0, width, height, picture: bytes, preview});
        } catch (error) {
            console.warn(`[content-video hook] photo ${image.index} skipped: ${error instanceof Error ? error.message : error}`);
        }
    }
    const clips = videoSpecies(plan, source).flatMap((slug) => footageFor(slug, ["animal"])).sort((a, b) => b.seconds - a.seconds).slice(0, MAX_FOOTAGE);
    for (const clip of clips) {
        try {
            const file = path.join(dir, `footage-${clip.id}.mp4`);
            await download(publicStorageUrl(clip.path), file);
            const strip = await footageStrip(clip, file, dir);
            sources.push({id: `footage-${clip.id}`, kind: "footage", desc: `${clip.label ?? clip.species ?? "animal"} (our own clip${clip.filmed ? `, filmed ${clip.filmed}` : ""})`, footage: {id: clip.id, path: clip.path, seconds: clip.seconds}, seconds: clip.seconds, width: 1080, height: 1920, picture: strip, preview: strip, clipPath: file});
        } catch (error) {
            console.warn(`[content-video hook] footage ${clip.id} skipped: ${error instanceof Error ? error.message : error}`);
        }
    }
    return sources;
}

/** A candidate's frame 1 as planned (the real picture, cropped and zoomed, the caption on it), for the judge. */
async function mockFrame(candidate: HookCandidate, source: LoadedSource, index: number, dir: string) {
    const width = 270;
    const height = 480;
    const picture = source.kind === "footage" && source.clipPath
        ? await frameAt(source.clipPath, candidate.start_s, path.join(dir, `mock-src-${index}.jpg`), 1080)
        : source.picture;
    const base = await (await hookCrop(picture, candidate.focus_x, candidate.focus_y, candidate.zoom, width, height)).jpeg().toBuffer();
    const accent = captionAccent(candidate.caption)?.toUpperCase();
    const words = captionWords(candidate.caption).map((word) => word.toUpperCase());
    const lines: string[] = [];
    for (const word of words) {
        if (lines.length && `${lines.at(-1)} ${word}`.length <= 11) lines[lines.length - 1] += ` ${word}`;
        else lines.push(word);
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${lines.map((line, row) =>
        `<text x="${width * 0.46}" y="${88 + row * 40}" font-family="Helvetica, Arial, sans-serif" font-weight="900" font-size="38" text-anchor="middle" stroke="#000" stroke-width="4" paint-order="stroke" xml:space="preserve">${line.split(" ").map((word) =>
            `<tspan fill="${accent && word.replace(/[^\p{L}\p{N}']/gu, "") === accent.replace(/[^\p{L}\p{N}']/gu, "") ? "#a7f432" : "#ffffff"}">${svgEscape(word)} </tspan>`).join("")}</text>`).join("")}
        <text x="8" y="${height - 12}" font-family="Helvetica" font-weight="800" font-size="26" fill="#a7f432" stroke="#000" stroke-width="3" paint-order="stroke">#${index}</text></svg>`;
    return sharp(base).composite([{input: Buffer.from(svg)}]).jpeg({quality: 80}).toBuffer();
}

async function mockGrid(mocks: Buffer[]) {
    const cols = Math.min(5, mocks.length);
    const rows = Math.ceil(mocks.length / cols);
    return sharp({create: {width: cols * 270, height: rows * 480, channels: 3, background: "#000"}})
        .composite(mocks.map((input, index) => ({input, left: (index % cols) * 270, top: Math.floor(index / cols) * 480})))
        .jpeg({quality: 80})
        .toBuffer();
}

function factsDigest(source: VideoSource) {
    const facts = {
        lesson: source.lesson ? {animal: source.lesson.animal.name, power: source.lesson.power, expression: source.lesson.expression, lesson: source.lesson.lesson, basis: source.lesson.basis} : undefined,
        scan: source.scan ? {animal: source.scan.animal.name, facts: source.scan.facts, lesson: source.scan.lesson} : undefined,
        battle: source.battle ? {a: source.battle.a.name, b: source.battle.b.name, stats: source.battle.stats, verdict: source.battle.verdict} : undefined,
        youVs: source.youVs ? {animal: source.youVs.animal.name, stats: source.youVs.stats, facts: source.youVs.facts} : undefined,
        wouldYouRather: source.wouldYouRather ? {a: source.wouldYouRather.a.name, b: source.wouldYouRather.b.name, facts: source.wouldYouRather.facts} : undefined,
        pokemon: source.pokemon ? {animal: source.pokemon.animal.name, facts: source.pokemon.facts} : undefined
    };
    const json = JSON.stringify(facts, (_key, value) => value ?? undefined);
    return json === "{}" ? "" : json;
}

function contextBlock(plan: VideoPlan, source: VideoSource) {
    return [
        `Page: ${source.title} (${source.url})`,
        `Format: ${plan.format ?? "editorial"}. Surface: social (documentary-level blood allowed: fast, no lingering wounds, no carcass feeding).`,
        factsDigest(source) ? `Facts: ${factsDigest(source)}` : null,
        `Page text (the facts you may stand on):\n${source.text.slice(0, 6000)}`,
        `\nThe planned script (the hook must pay off inside it):\n${scriptDigest(plan)}`
    ].filter((line) => line !== null).join("\n");
}

/** The format keeps these words for later (a quiz never names its answer in the hook). */
function forbiddenWords(source: VideoSource) {
    return source.pokemon ? [source.pokemon.pokemon] : [];
}

/**
 * Brainstorm, prefilter, judge, apply. `recent` defaults to the hooks stored on admin_content_videos in the last
 * 14 days; `keepDir` keeps the contact images, candidates and scores (proof runs).
 */
export async function planHook(plan: VideoPlan, source: VideoSource, options: {videoId?: string; recent?: RecentHook[]; candidates?: number; keepDir?: string} = {}): Promise<HookPlanResult> {
    if (process.env.CONTENT_VIDEO_HOOKS?.trim().toLowerCase() === "off") return {plan, status: "skipped", note: "CONTENT_VIDEO_HOOKS=off", usd: 0};
    if (!hookFormat(plan)) return {plan, status: "skipped", note: `the ${plan.format} format keeps its own opening`, usd: 0};
    if (!anthropicApiKey()) return {plan, status: "skipped", note: "CLAUDE_API_KEY is not set", usd: 0};
    const dir = options.keepDir ?? await mkdtemp(path.join(os.tmpdir(), "content-video-hook-"));
    await mkdir(dir, {recursive: true});
    let usd = 0;
    try {
        const sources = await collectHookSources(plan, source, dir);
        if (!sources.length) return {plan, status: "skipped", note: "no real photo or footage of the animal to open on", usd: 0};
        const rows = options.recent ?? await recentHooks(HOOK_UNIQUE_DAYS);
        const byId = new Map(sources.map((entry) => [entry.id, entry]));
        const images = sources.map((entry) => ({label: entry.kind === "photo" ? `Source ${entry.id} (page photo):` : `Source ${entry.id} (our clip; frames at the marked seconds):`, jpeg: entry.preview}));
        const n = options.candidates ?? CANDIDATES;
        const brainstormUser = [
            contextBlock(plan, source),
            `\nSources (images attached in this order):\n${hookSourceList(sources)}`,
            `\nHook log (last ${HOOK_UNIQUE_DAYS} days; never repeat its ideas, framings, devices or captions):\n${hookLogDigest(rows)}`,
            `\nOpening shot length: ${HOOK_MIN_SECONDS}–${HOOK_MAX_SECONDS} s. Give ${n} candidates.`
        ].join("\n");
        const brainstorm = await hookClaude(hookModel("brainstorm"), HOOK_BRAINSTORM_PROMPT, brainstormUser, HOOK_CANDIDATES_SCHEMA, images);
        usd += brainstorm.usd;
        const candidates = ((brainstorm.value as {candidates?: HookCandidate[]}).candidates ?? []).filter((entry) => entry && typeof entry.caption === "string");
        const checked = candidates.map((candidate) => ({candidate, problems: checkHookCandidate(candidate, {sources: byId, rows, videoId: options.videoId, forbidden: forbiddenWords(source)})}));
        const survivors = checked.filter((entry) => !entry.problems.length).map((entry) => entry.candidate);
        const dropped = checked.filter((entry) => entry.problems.length).map((entry) => ({caption: entry.candidate.caption, problems: entry.problems}));
        if (options.keepDir) await writeFile(path.join(dir, "candidates.json"), JSON.stringify({candidates, dropped}, null, 1));
        if (!survivors.length) return {plan, status: "failed", note: `no hook candidate survived the checks: ${dropped.slice(0, 3).map((entry) => entry.problems[0]).join("; ")}`, usd};

        const mocks = [];
        for (let index = 0; index < survivors.length; index += 1) mocks.push(await mockFrame(survivors[index], byId.get(survivors[index].source_id)!, index, dir));
        const grid = await mockGrid(mocks);
        if (options.keepDir) await writeFile(path.join(dir, "mocks.jpg"), grid);
        const judgeUser = [
            contextBlock(plan, source),
            `\nHook log (last ${HOOK_UNIQUE_DAYS} days):\n${hookLogDigest(rows)}`,
            "\nCandidates:",
            ...survivors.map((candidate, index) => `#${index}: ${JSON.stringify({idea: candidate.idea, subject: candidate.subject, source: candidate.source_id, source_kind: byId.get(candidate.source_id)?.kind ?? "?", framing: candidate.framing, motion: candidate.motion, caption: candidate.caption, caption_device: candidate.caption_device, spoken: candidate.spoken, sound: candidate.sound, claim: candidate.claim, payoff: candidate.payoff, opening_prompt: candidate.opening_prompt, next_line: candidate.bridge.trim() || plan.scenes[0]?.narration || ""})}`),
            "\nScore every candidate (idx = its #)."
        ].join("\n");
        const judged = await hookClaude(hookModel("judge"), HOOK_JUDGE_PROMPT, judgeUser, HOOK_JUDGE_SCHEMA, [{label: "Frame-1 mocks, labelled #index:", jpeg: grid}]);
        usd += judged.usd;
        const scores = new Map(((judged.value as {scores?: JudgeScore[]}).scores ?? []).map((score) => [score.idx, summariseScore(score)]));
        const ranked = preferFootage(rankCandidates(survivors.map((candidate, index) => ({candidate, score: scores.get(index) ?? null}))), (candidate) => byId.get(candidate.source_id)?.kind);
        if (options.keepDir) await writeFile(path.join(dir, "ranked.json"), JSON.stringify(ranked, null, 1));
        const winner = ranked.find((entry) => entry.score?.gates);
        if (!winner?.score) return {plan, status: "failed", note: "no candidate passed the judge's truth, payoff and surface gates", usd, ranked};
        const hooked = applyHookWinner(plan, winner.candidate, byId.get(winner.candidate.source_id)!, winner.score, {candidates: candidates.length, survivors: survivors.length, dropped, usd});
        return {plan: hooked, status: "planned", note: `"${winner.candidate.caption}" (${winner.score.avg}/10, ${survivors.length} of ${candidates.length} survived)`, usd, ranked};
    } catch (error) {
        usd += Number((error as {usd?: number}).usd ?? 0);
        return {plan, status: "failed", note: (error instanceof Error ? error.message : String(error)).slice(0, 300), usd};
    } finally {
        if (!options.keepDir) await rm(dir, {recursive: true, force: true}).catch(() => undefined);
    }
}
