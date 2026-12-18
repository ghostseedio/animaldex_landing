/**
 * Before/after proof of the content-video hook (src/lib/content-video/hook*.ts) on an EXISTING video, saving nothing
 * to the database:
 *
 *   npx tsx --tsconfig scripts/tsconfig.scripts.json --env-file=<landing>/.env \
 *     scripts/content-video-hook-proof.mts <videoId> <outDir> [--clip] [--render] [--judge]
 *
 * - plan (always, cached in <outDir>/hook-result.json): the new hook planning on the video's stored plan and its page.
 * - --clip: the opening shot's image-to-video clip when the winner opens on a photo, only under the shared opener cap
 *   (HOOK_PROOF_LEDGER, kind "opener", per WIB day) and this lane's own proof budget; one row is appended per paid call.
 * - --render: the full video with the new hook, reusing the stored plan, clips and footage for everything after it
 *   (the voice is re-synthesised with the same TTS voice; ElevenLabs alignment is off, captions use the pause timing).
 * - --judge: a blind A/B judge call on the rendered 0–5 s of the old and new video against the rubric.
 */
import {appendFile, copyFile, mkdir, readFile, writeFile} from "node:fs/promises";
import {existsSync} from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {anthropicApiKey, anthropicClient} from "@/lib/anthropic-keys";
import {HOOK_PRINCIPLES} from "@/lib/hooks/principles";
import {HOOK_RUBRIC, HOOK_UNIQUE_DAYS, hookLogDigest} from "@/lib/content-video/hook";
import {hookTextLayout} from "@/lib/content-video/hook-text";
import {planHook, type HookPlanResult} from "@/lib/content-video/hook-plan";
import {loadPageSource} from "@/lib/content-video/page-sources";
import {parseModelJson, type VideoPlan} from "@/lib/content-video/plan";
import {runFfmpeg} from "@/lib/content-video/render";
import {generateClips, produceVideo} from "@/lib/content-video/runner";
import {getContentVideo, publicStorageUrl, recentHooks, type ContentVideoClip, type ContentVideoRow} from "@/lib/content-video/store";

const [id, outDir, ...flags] = process.argv.slice(2);
if (!id || !outDir) throw new Error("usage: content-video-hook-proof.mts <videoId> <outDir> [--clip] [--render] [--judge]");
const LEDGER = process.env.HOOK_PROOF_LEDGER ?? "/Users/lennybeadle/AnimalDex-work/c34-autocontent/costs.jsonl";
const LANE = "C34-HOOKS-CV";
const DAY_CAP = 3.0;
const LANE_PROOF_CAP = Number(process.env.HOOK_PROOF_LANE_CAP ?? 1.2);
const PRO_USD_PER_SECOND = 0.0525;

await mkdir(outDir, {recursive: true});
const row = await getContentVideo(id);
if (!row?.plan) throw new Error(`video ${id} not found or has no plan`);
if (row.source_type === "ark") throw new Error("an Ark clip has no page");
const source = await loadPageSource(row.source_type, row.source_slug);
if (!source) throw new Error(`page ${row.source_type}/${row.source_slug} not found`);
const log = (...parts: unknown[]) => console.log(`[proof ${id.slice(0, 8)}]`, ...parts);

async function download(url: string, out: string) {
    if (existsSync(out)) return;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`download ${response.status} ${url.slice(0, 80)}`);
    await writeFile(out, Buffer.from(await response.arrayBuffer()));
}

const before = path.join(outDir, "before.mp4");
await download(publicStorageUrl(row.video_path!), before);

// ---------------------------------------------------------------- plan
const resultPath = path.join(outDir, "hook-result.json");
let result: HookPlanResult;
const cached = existsSync(resultPath) ? JSON.parse(await readFile(resultPath, "utf8")) as HookPlanResult : null;
if (cached?.status === "planned") {
    result = cached;
    log("plan: cached", result.status, result.note);
} else {
    result = await planHook(row.plan, source, {videoId: id, keepDir: path.join(outDir, "hook")});
    await writeFile(resultPath, JSON.stringify(result, null, 1));
    log("plan:", result.status, result.note, `LLM USD ${result.usd.toFixed(4)}`);
}
if (result.status !== "planned") process.exit(0);
const plan = result.plan;

// The stored clips move one scene down (the hook is the new scene 0); the hook's own clip is made below.
const clipsPath = path.join(outDir, "clips.json");
let clips: ContentVideoClip[] = existsSync(clipsPath)
    ? JSON.parse(await readFile(clipsPath, "utf8"))
    : row.clips.map((clip) => ({...clip, scene: clip.scene + 1}));

type LedgerRow = {kind?: string; usd?: number; day_wib?: string; lane?: string; what?: string};
function wibDay() {
    return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}
async function ledgerRows(): Promise<LedgerRow[]> {
    if (!existsSync(LEDGER)) return [];
    return (await readFile(LEDGER, "utf8")).split("\n").flatMap((line) => {
        try {
            return line.trim() ? [JSON.parse(line) as LedgerRow] : [];
        } catch {
            return [];
        }
    });
}

// ---------------------------------------------------------------- the opening shot's clip
if (flags.includes("--clip") && plan.scenes[0].visual === "ai_clip" && !clips.some((clip) => clip.scene === 0 && clip.status === "completed")) {
    const usd = 5 * PRO_USD_PER_SECOND;
    const rows = (await ledgerRows()).filter((entry) => entry.kind === "opener" && entry.day_wib === wibDay());
    const today = rows.reduce((sum, entry) => sum + (entry.usd ?? 0), 0);
    const mine = rows.filter((entry) => entry.lane === LANE).reduce((sum, entry) => sum + (entry.usd ?? 0), 0);
    if (today + usd > DAY_CAP || mine + usd > LANE_PROOF_CAP) {
        log(`opener cap: today $${today.toFixed(2)} of $${DAY_CAP}, this lane $${mine.toFixed(2)} of $${LANE_PROOF_CAP}; no clip (the render uses the photo)`);
    } else {
        // Only the hook is generated here: every other scene keeps what the stored video had.
        const genPlan: VideoPlan = {...plan, scenes: plan.scenes.map((scene, index) => (index === 0 ? scene : {...scene, visual: "image" as const}))};
        const genRow = {...row, plan: genPlan, clips: clips.filter((clip) => clip.scene !== 0), estimated_usd: 0} as ContentVideoRow;
        let saved = genRow.clips;
        process.env.CONTENT_VIDEO_MAX_USD = "0.5";
        await generateClips(genRow, source, async (patch) => {
            if (patch.clips) saved = patch.clips as ContentVideoClip[];
            if (patch.progress) log(patch.progress);
        }, async () => 0);
        const hookClip = saved.find((clip) => clip.scene === 0);
        const charged = hookClip?.requestId ? Math.max(hookClip.usd, usd) : 0;
        await appendFile(LEDGER, JSON.stringify({at: new Date().toISOString(), day_wib: wibDay(), lane: LANE, kind: "opener", what: `content-video hook proof ${id.slice(0, 8)} ${row.source_slug} i2v pro 5s`, usd: Number(charged.toFixed(4)), ok: hookClip?.status === "completed", provider: "higgsfield"}) + "\n");
        clips = [...clips.filter((clip) => clip.scene !== 0), ...(hookClip ? [hookClip] : [])];
        await writeFile(clipsPath, JSON.stringify(clips, null, 1));
        log("opener:", hookClip?.status, hookClip?.error ?? "", `$${charged.toFixed(4)}`);
    }
}

// ---------------------------------------------------------------- render
const after = path.join(outDir, "after.mp4");
if (flags.includes("--render") && !existsSync(after)) {
    delete process.env.ELEVENLABS_API_KEY;
    const dir = path.join(outDir, "render");
    await mkdir(dir, {recursive: true});
    const rendered = await produceVideo(plan, source, clips, dir, async (step) => log(step), row.id);
    await copyFile(rendered.videoPath, after);
    await writeFile(path.join(outDir, "after-timeline.json"), JSON.stringify(rendered.timeline, null, 1));
    log("rendered", rendered.seconds.toFixed(2), "s", rendered.ttsProvider);
}
for (const [file, cut] of [[before, "before-0-5s.mp4"], [after, "after-0-5s.mp4"]] as const) {
    if (existsSync(file) && !existsSync(path.join(outDir, cut))) await runFfmpeg(["-i", file, "-t", "5", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-c:a", "aac", path.join(outDir, cut)]);
}

// ---------------------------------------------------------------- blind judge of the two rendered openings
const judgePath = path.join(outDir, "judge.json");
if (flags.includes("--judge") && existsSync(after) && !existsSync(judgePath)) {
    const strip = async (file: string, tag: string) => {
        const tiles = [];
        for (const [index, at] of [0, 0.5, 1, 2, 3, 4.5].entries()) {
            const out = path.join(outDir, `judge-${tag}-${index}.jpg`);
            await runFfmpeg(["-ss", at.toFixed(2), "-i", file, "-frames:v", "1", "-vf", "scale=270:480", "-q:v", "3", out]);
            tiles.push({input: await readFile(out), left: index * 270, top: 0});
        }
        return sharp({create: {width: 6 * 270, height: 480, channels: 3, background: "#000"}}).composite(tiles).jpeg({quality: 82}).toBuffer();
    };
    const opening = (timeline: ContentVideoRow["timeline"]) => (timeline ?? []).filter((entry) => entry.start < 5).map((entry) => `${entry.start.toFixed(1)}s ${entry.kind}: on screen "${entry.overlay}"; spoken "${entry.narration}"`).join("\n");
    const afterTimeline = JSON.parse(await readFile(path.join(outDir, "after-timeline.json"), "utf8")) as ContentVideoRow["timeline"];
    const newFirst = Number.parseInt(id.replace(/[^0-9]/g, "").slice(-1) || "0", 10) % 2 === 0;
    const sides = newFirst ? [{tag: "new", file: after, timeline: afterTimeline}, {tag: "old", file: before, timeline: row.timeline}] : [{tag: "old", file: before, timeline: row.timeline}, {tag: "new", file: after, timeline: afterTimeline}];
    const strips = [await strip(sides[0].file, "A"), await strip(sides[1].file, "B")];
    const rows = await recentHooks(HOOK_UNIQUE_DAYS);
    const system = `${HOOK_PRINCIPLES}\n\nYou are a strict, independent hook judge. Two openings (seconds 0–5) of short vertical animal videos, A and B, each shown as frames at t = 0, 0.5, 1, 2, 3 and 4.5 s, with what is on screen and spoken in their first 5 seconds. The edit of both lands an impact sound at t = 0. Score each on the rubric. A calm animal standing around is never above 4 on S3. A label or title is never above 3 on S5.\n\n${HOOK_RUBRIC}`;
    const user = [
        `Page: ${source.title}. What the rest of the video shows: ${plan.scenes.slice(1).map((scene) => scene.narration).join(" ")}`,
        `Hook log (last ${HOOK_UNIQUE_DAYS} days, for S8):\n${hookLogDigest(rows.filter((entry) => entry.videoId !== id))}`,
        `A, first 5 seconds:\n${opening(sides[0].timeline)}`,
        `B, first 5 seconds:\n${opening(sides[1].timeline)}`
    ].join("\n\n");
    const schema = {
        type: "object", additionalProperties: false, required: ["a", "b"],
        properties: Object.fromEntries(["a", "b"].map((key) => [key, {
            type: "object", additionalProperties: false,
            required: ["s1_frame1", "s2_motion", "s3_extreme", "s4_hyperreal", "s5_provocation", "s6_sound", "s7_text", "s8_unique", "g3_true", "g4_payoff", "note"],
            properties: {
                s1_frame1: {type: "integer"}, s2_motion: {type: "integer"}, s3_extreme: {type: "integer"}, s4_hyperreal: {type: "integer"}, s5_provocation: {type: "integer"},
                s6_sound: {type: "integer"}, s7_text: {type: "integer"}, s8_unique: {type: "integer"}, g3_true: {type: "boolean"}, g4_payoff: {type: "boolean"}, note: {type: "string"}
            }
        }]))
    };
    const client = anthropicClient({apiKey: anthropicApiKey()!, feature: "scripts/content-video-hook-proof"});
    const response = await client.beta.messages.create({
        model: "claude-opus-5-5",
        max_tokens: 8000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: {effort: "medium", format: {type: "json_schema", schema}},
        system,
        messages: [{role: "user", content: [
            {type: "text", text: "Opening A:"}, {type: "image", source: {type: "base64", media_type: "image/jpeg", data: strips[0].toString("base64")}},
            {type: "text", text: "Opening B:"}, {type: "image", source: {type: "base64", media_type: "image/jpeg", data: strips[1].toString("base64")}},
            {type: "text", text: user}
        ]}]
    });
    const value = parseModelJson(response.content.map((block) => (block.type === "text" ? block.text : "")).join("")) as Record<"a" | "b", Record<string, number | boolean | string>>;
    const usd = response.usage.input_tokens * 4e-6 + response.usage.output_tokens * 20e-6;
    const scored = (entry: Record<string, number | boolean | string>) => {
        const items = ["s1_frame1", "s2_motion", "s3_extreme", "s4_hyperreal", "s5_provocation", "s6_sound", "s7_text", "s8_unique"].map((key) => Number(entry[key]));
        return {items, avg: Math.round((items.reduce((sum, item) => sum + item, 0) / items.length) * 100) / 100, g3: entry.g3_true, g4: entry.g4_payoff, note: entry.note};
    };
    const byTag = {[sides[0].tag]: scored(value.a), [sides[1].tag]: scored(value.b)};
    await writeFile(judgePath, JSON.stringify({order: sides.map((side) => side.tag), before: byTag.old, after: byTag.new, usd: Number(usd.toFixed(4))}, null, 1));
    log("judge: before", byTag.old.avg, "after", byTag.new.avg, `$${usd.toFixed(4)}`);
}

const layout = hookTextLayout(plan.hookText);
await writeFile(path.join(outDir, "proof.json"), JSON.stringify({
    id, source: `${row.source_type}/${row.source_slug}`, format: plan.format ?? "editorial",
    before: {hookText: row.plan.hookText, firstLine: row.plan.scenes[0]?.narration, video: row.video_path},
    after: {hook: plan.hook, firstScene: plan.scenes[0], bridge: plan.scenes[1]?.narration, layout},
    hookLlmUsd: result.usd, note: result.note
}, null, 1));
log("done");
