/**
 * Ark mini stories (C34-MINISTORY, owner 12-09: "relate them to their lessons like mini stories"): the Ark's best
 * moments filmed as they happened and told by the animal in four beats (setup, tension, the moment, its Power's lesson),
 * 15–25 s, 1080×1920. Two files per moment: the social one (subtitles, the animal's voice over the ducked Ark sound, the
 * lesson card) and the Discover one (the same film, no words, no voice: the apps draw the beats in the viewer's language).
 *
 *   npx next dev -p 3644                    # a site serving /ark?record=1
 *   npx tsx --tsconfig scripts/tsconfig.scripts.json --env-file=.env scripts/ark-ministory.mts --base http://localhost:3644 --list
 *   … --only 54574,bout-1796403439 --hours 130 --bouts-file <scan.json> --out <dir>
 *
 *   --base         the site serving /ark?record=1 (default http://localhost:3644)
 *   --hours        how far back (default 48, at most 168)
 *   --count        stories to make (default 4)
 *   --only         these event ids (from the ranked list), in that order
 *   --skip         leave these out
 *   --list         rank and print the picks (and their scripts), film nothing
 *   --bouts-file   the wild bouts' scan, read whatever its age when it exists (else scanned and written there)
 *   --no-bouts     no bout scan
 *   --no-words     the templates' lines only (no wording pass)
 *   --voice        auto (default: ElevenLabs when its characters cover the clip, else Google) | google | none
 *   --max-seconds  the filmed cut's longest (default 22)
 *
 * The picker is `pickArkStories` (actions only, day, big enough to see, no insects) and, after filming, the star on
 * screen ≥ 70% (`ARK_STORY_MIN_ON_SCREEN`): a pick that fails is reported and the next backup is filmed. Nothing is
 * uploaded or posted by this script (`--list` and the files only); costs go to the lane's ledger (cap $5).
 */
import {mkdir, readdir, readFile, rename, writeFile} from "node:fs/promises";
import {existsSync} from "node:fs";
import path from "node:path";
import {parseArgs} from "node:util";
import {readArkEventLog} from "@/ark-scene/replay/event-log";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {planArkBoutReplay, planArkEventReplay, type ArkEventReplay} from "@/ark-scene/replay/event-replay";
import {arkReplayText} from "@/ark-scene/replay/text";
import {ARK_STORY_MIN_ON_SCREEN, arkStoryRefusal, pickArkStories, scoreArkBouts, scoreArkMoments, type ArkMomentCandidate} from "@/lib/ark-clips/moment-picker";
import {recordArkClip, scanArkBouts} from "@/lib/ark-clips/recorder";
import {arkStoryCaption, arkStoryScript, type ArkStoryInput, type ArkStoryPrinciple} from "@/lib/ark-clips/story";
import {smoothArkStoryWords} from "@/lib/ark-clips/story-words";
import {resolveArkStoryVoice, speakArkStory} from "@/lib/ark-clips/story-voice";
import {arkStorySpent} from "@/lib/ark-clips/story-costs";

const {values} = parseArgs({
    options: {
        base: {type: "string", default: "http://localhost:3644"},
        hours: {type: "string", default: "48"},
        count: {type: "string", default: "4"},
        out: {type: "string"},
        list: {type: "boolean", default: false},
        only: {type: "string"},
        skip: {type: "string"},
        "bouts-file": {type: "string"},
        "no-bouts": {type: "boolean", default: false},
        "no-words": {type: "boolean", default: false},
        voice: {type: "string", default: "auto"},
        "max-seconds": {type: "string", default: "22"}
    }
});

const now = Date.now();
const base = values.base!.replace(/\/$/, "");
const hours = Math.min(Math.max(Number(values.hours) || 48, 1), 168);
const count = Math.min(Math.max(Math.round(Number(values.count) || 4), 1), 12);
const maxSeconds = Math.min(Math.max(Number(values["max-seconds"]) || 22, 15), 30);
const outDir = path.resolve(values.out ?? path.join("/Users/lennybeadle/AnimalDex-work/c34-ministory/runs", new Date(now).toISOString().slice(0, 16).replace(/[:T]/g, "-")));
const anthropicKey = await readFile("/Users/lennybeadle/AnimalDex-work/.secrets/anthropic-key-owner-1206b", "utf8").then((text) => text.trim()).catch(() => process.env.ANTHROPIC_API_KEY ?? "");
const elevenFile = "/Users/lennybeadle/AnimalDex-work/.secrets/elevenlabs.env";
if (existsSync(elevenFile)) for (const line of (await readFile(elevenFile, "utf8")).split("\n")) {
    const m = line.match(/^\s*(?:export\s+)?ELEVENLABS_API_KEY\s*=\s*"?([^"\s]+)"?/);
    if (m) process.env.ELEVENLABS_API_KEY = m[1];
}

const voyage = await (await fetch(`${base}/api/ark/voyage`, {cache: "no-store"})).json() as {snapshot?: unknown};
const snapshot = decodeArkSnapshot(voyage.snapshot ?? voyage);
if (!snapshot) throw new Error(`${base}/api/ark/voyage gave no Ark`);
const log = await readArkEventLog(base, {sinceMs: now - (hours + 48) * 3_600_000, log: (line) => console.log(line)});
console.log(`Ark: ${snapshot.animals.length} animals; log ${log.events.length} rows${log.whole ? "" : " (not whole)"}; spent so far $${arkStorySpent().toFixed(4)}`);

const onlyIds = values.only ? new Set(values.only.split(",").map((id) => id.trim()).filter(Boolean)) : null;
let scored = scoreArkMoments({events: log.events}, snapshot, {sinceMs: now - hours * 3_600_000, now, only: onlyIds});
if (!values["no-bouts"]) {
    const file = values["bouts-file"] ? path.resolve(values["bouts-file"]) : null;
    type Scan = Awaited<ReturnType<typeof scanArkBouts>>;
    const cached = file && existsSync(file) ? JSON.parse(await readFile(file, "utf8")) as Scan : null;
    const scan = cached ?? await scanArkBouts({baseUrl: base, from: Math.floor((now - hours * 3_600_000) / 1000), to: Math.floor(now / 1000) - 600, log: (text) => console.log(text)});
    if (file && !cached) await writeFile(file, JSON.stringify({...scan, at: now}));
    scored = [...scored, ...scoreArkBouts(scan.bouts, snapshot, {sinceMs: now - hours * 3_600_000, now})].sort((a, b) => b.score - a.score);
}

const leftOut = new Set((values.skip ?? "").split(",").map((id) => id.trim()).filter(Boolean));
const only = values.only ? values.only.split(",").map((id) => id.trim()).filter(Boolean) : null;
const picks = only
    ? only.map((id) => scored.find((c) => c.eventId === id)).filter((c): c is ArkMomentCandidate => Boolean(c))
    : pickArkStories(scored.filter((c) => !leftOut.has(c.eventId)), count * 3, {perType: 2});
if (only && picks.length < only.length) console.log(`not in the ranked list: ${only.filter((id) => !picks.some((p) => p.eventId === id)).join(", ")}`);

/* ---- the species' data (read-only) ---- */
async function rest<T>(table: string, query: string): Promise<T[]> {
    const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
    const response = await fetch(`${url}/rest/v1/${table}?${query}`, {headers: {apikey: key, Authorization: `Bearer ${key}`}});
    if (!response.ok) throw new Error(`${table}: ${response.status} ${(await response.text()).slice(0, 200)}`);
    return await response.json() as T[];
}
type PrincipleRow = {principle_name: string | null; short_motto: string | null; core_lesson: string | null; application_example: string | null; biological_basis: string | null};
type GuideRow = {signature_traits: string[] | null; interesting_facts: string[] | null; diet_summary: string | null};
async function speciesData(id: string): Promise<{principle: ArkStoryPrinciple | null; behaviour: string[]}> {
    const q = `species_profile_id=eq.${encodeURIComponent(id)}&limit=1`;
    const [[p], [g]] = await Promise.all([
        rest<PrincipleRow>("species_behavior_principles", `${q}&select=principle_name,short_motto,core_lesson,application_example,biological_basis`),
        rest<GuideRow>("species_field_guide", `${q}&select=signature_traits,interesting_facts,diet_summary`)
    ]);
    const principle = p?.principle_name ? {name: p.principle_name, motto: p.short_motto, core: p.core_lesson, example: p.application_example, basis: p.biological_basis} : null;
    const behaviour = [p?.biological_basis, g?.diet_summary, ...(g?.signature_traits ?? []).slice(0, 3), ...(g?.interesting_facts ?? []).slice(0, 3)].filter((s): s is string => typeof s === "string" && s.trim().length > 0);
    return {principle, behaviour};
}

function replayOf(c: ArkMomentCandidate): ArkEventReplay {
    return c.bout ? planArkBoutReplay(c.bout, snapshot, {now}) : planArkEventReplay(c.eventId, {events: log.events}, snapshot, {now});
}

/** The story's input: the speaker (the prey for an escape), the other as recorded, the record's sentence, the court's answer. */
async function storyInputOf(c: ArkMomentCandidate, replay: ArkEventReplay): Promise<{input: ArkStoryInput; speakerSpecies: string}> {
    const role = (r: string) => replay.cast.find((m) => m.role === r)?.record ?? null;
    const shows = c.type === "power" ? c.facts.power?.shows ?? null : null;
    const kindType = c.type === "power" ? shows ?? "hunt" : c.type;
    const speaker = kindType === "escape" ? role("prey") ?? replay.cast[0].record : kindType === "hunt" ? role("predator") ?? replay.cast[0].record : replay.cast[0].record;
    const other = kindType === "hunt" ? role("prey") : kindType === "escape" ? role("predator") : replay.cast.find((m) => m.record.id !== speaker.id && m.record.species_profile_id === speaker.species_profile_id)?.record ?? null;
    const court = replay.feed.courts?.[0] ?? null;
    const text = arkReplayText(replay, null, "en");
    const data = await speciesData(speaker.species_profile_id);
    const sexOf = (r: typeof speaker | null) => (r && "sex" in r ? (r as {sex?: "m" | "f" | null}).sex ?? null : null);
    return {
        speakerSpecies: speaker.species_profile_id,
        input: {
            type: c.type,
            shows,
            speaker: {name: speaker.name, sex: court ? (court.male === speaker.id ? "m" : court.female === speaker.id ? "f" : sexOf(speaker)) : sexOf(speaker)},
            other: other ? {name: other.name, sex: court ? (court.female === other.id ? "f" : court.male === other.id ? "m" : sexOf(other)) : sexOf(other)} : null,
            facts: c.facts,
            record: text.headline,
            accepted: court ? court.accepted : null,
            rivals: replay.feed.contests?.[0]?.rivals.length ?? null,
            principle: data.principle,
            // (A Power moment's act, as the catalog says it shows: "a male struts and displays to a female, raising his train into a fan".)
            behaviour: [...(c.facts.power?.how ? [`On the Ark: ${c.facts.power.how}.`] : []), ...data.behaviour]
        }
    };
}

console.log(`\nPicks (best first; the rest are backups):`);
for (const c of picks) console.log(`${c.score.toFixed(1).padStart(6)}  ${c.eventId.padEnd(16)} ${c.type.padEnd(10)} ${c.at.slice(5, 16)}  ${c.species}${c.other ? ` / ${c.other}` : ""}${arkStoryRefusal(c) ? `  [gate: ${arkStoryRefusal(c)}]` : ""}`);

await mkdir(outDir, {recursive: true});
type Made = {voiceKey: string; voiceProblem: string | null; eventId: string; type: string; species: string; video: string; poster: string; discover: string; discoverPoster: string; seconds: number; discoverMB: number; onScreen: number | null; voice: string; smoothed: boolean; wordProblems: string[]; lines: string[]; lesson: string | null; caption: string; beats: unknown};
// A clip that is not used goes to skipped/ beside the others: the folder holds only clips that may be shown.
async function setAside(videoPath: string): Promise<void> {
    const dir = path.dirname(videoPath);
    const stem = path.basename(videoPath, ".mp4");
    await mkdir(path.join(dir, "skipped"), {recursive: true});
    for (const name of await readdir(dir)) if (name.startsWith(`${stem}.`)) await rename(path.join(dir, name), path.join(dir, "skipped", name));
}
const made: Made[] = [];
const skipped: Array<{eventId: string; species: string; why: string}> = [];
for (const pick of picks) {
    if (made.length >= count) break;
    console.log(`\n— ${pick.type} ${pick.eventId}: ${pick.species}${pick.other ? ` / ${pick.other}` : ""}`);
    try {
        const replay = replayOf(pick);
        const {input, speakerSpecies} = await storyInputOf(pick, replay);
        const template = arkStoryScript(input);
        if (!template) throw new Error(`no story for ${pick.type}`);
        console.log(`  record   ${input.record}${input.accepted === null || input.accepted === undefined ? "" : ` (accepted: ${input.accepted})`}; speaker ${input.speaker.sex ?? "?"}, other ${input.other ? `${input.other.name} ${input.other.sex ?? "?"}` : "none"}; facts ${JSON.stringify(pick.facts)}`);
        for (const l of template.lines) console.log(`  draft    ${l.text}`);
        const words = values["no-words"] ? {script: template, smoothed: false, problems: ["--no-words"]} : await smoothArkStoryWords(pick.eventId, template, input, {apiKey: anthropicKey, log: (t) => console.log(`  ${t}`)});
        const script = words.script;
        for (const l of script.lines) console.log(`  ${l.beat.padEnd(8)} ${l.text}`);
        console.log(`  card     ${script.power ? `ITS LESSON · ${script.power.name} — ${script.power.line}` : "(no lesson stored)"}${script.lessonSpoken ? `\n  says     ${script.lessonSpoken}` : ""}`);
        if (values.list) continue;
        const voiceLines = [...script.lines.map((l) => ({id: l.beat, text: l.text})), ...(script.lessonSpoken ? [{id: "lesson", text: script.lessonSpoken}] : [])];
        // (No provider can speak (ElevenLabs out of characters, the Google key refused): the story is made without a voice,
        // its subtitles timed to reading, and marked to be voiced again later; never another provider.)
        let voiceProblem: string | null = null;
        const voice = await resolveArkStoryVoice(speakerSpecies, input.speaker.name);
        const spoken = values.voice === "none" ? null : await speakArkStory(pick.eventId, voiceLines, voice, path.join(outDir, ".voice", pick.eventId), {force: values.voice === "google" ? "google" : undefined, log: (t) => console.log(`  ${t}`)}).catch((error: unknown) => {
            voiceProblem = error instanceof Error ? error.message.split("\n")[0].slice(0, 160) : String(error);
            console.log(`  voice: none (${voiceProblem}); to be voiced again`);
            return null;
        });
        const clip = await recordArkClip({
            shot: null,
            replay: pick.bout ? null : pick.eventId,
            bout: pick.bout ?? null,
            moment: pick.type,
            momentFacts: {...pick.facts, payoff: true},
            sound: "ark",
            maxSeconds,
            push: 0.05,
            logDays: Math.ceil(hours / 24) + 2,
            baseUrl: base,
            fixture: false,
            outDir,
            name: `story-${pick.type}-${input.speaker.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${pick.eventId}`,
            log: (text) => console.log(`  ${text}`),
            story: {script, spoken: spoken ? {provider: spoken.provider, lines: spoken.lines} : null}
        });
        if (clip.replay && !clip.replay.acted) {
            skipped.push({eventId: pick.eventId, species: pick.species, why: `not acted: ${clip.replay.reason}`});
            console.log(`  skipped: the scene did not act it`);
            await setAside(clip.videoPath);
            continue;
        }
        const onScreen = clip.story?.onScreen ?? null;
        if (onScreen !== null && onScreen < ARK_STORY_MIN_ON_SCREEN) {
            skipped.push({eventId: pick.eventId, species: pick.species, why: `star on screen ${Math.round(onScreen * 100)}% (< ${ARK_STORY_MIN_ON_SCREEN * 100}%)`});
            console.log(`  skipped: the star is on screen ${Math.round(onScreen * 100)}% of the clip`);
            await setAside(clip.videoPath);
            continue;
        }
        const caption = arkStoryCaption(script);
        await writeFile(clip.videoPath.replace(/\.mp4$/, ".caption.txt"), `${caption}\n`);
        made.push({voiceKey: voice.voiceKey, voiceProblem, eventId: pick.eventId, type: pick.type, species: pick.species, video: clip.videoPath, poster: clip.posterPath, discover: clip.story!.cleanVideoPath, discoverPoster: clip.story!.cleanPosterPath, seconds: clip.seconds, discoverMB: Math.round((clip.story!.cleanBytes / 1048576) * 10) / 10, onScreen, voice: spoken?.provider ?? "none", smoothed: words.smoothed, wordProblems: words.problems, lines: script.lines.map((l) => l.text), lesson: script.lessonSpoken, caption, beats: clip.story!.beats});
        console.log(`  done: ${clip.videoPath} (${clip.seconds.toFixed(1)} s, on screen ${onScreen === null ? "?" : `${Math.round(onScreen * 100)}%`})`);
    } catch (error) {
        skipped.push({eventId: pick.eventId, species: pick.species, why: error instanceof Error ? error.message.slice(0, 300) : String(error)});
        console.log(`  failed: ${error instanceof Error ? error.message.slice(0, 300) : error}`);
    }
}
// A second run into the same folder adds to its summary (the contact sheet reads every clip in it).
const summaryFile = path.join(outDir, "summary.json");
const before = existsSync(summaryFile) ? (JSON.parse(await readFile(summaryFile, "utf8")) as {made?: Made[]}).made ?? [] : [];
const allMade = [...before.filter((old) => !made.some((m) => m.eventId === old.eventId) && existsSync(old.video)), ...made];
await writeFile(summaryFile, JSON.stringify({at: new Date(now).toISOString(), hours, made: allMade, skipped, spentUsd: Math.round(arkStorySpent() * 10000) / 10000, ranked: scored.slice(0, 30).map((c) => ({eventId: c.eventId, type: c.type, species: c.species, other: c.other, score: c.score, gate: arkStoryRefusal(c)}))}, null, 2));
console.log(`\n${made.length} stories, ${skipped.length} skipped; spent so far $${arkStorySpent().toFixed(4)}. ${summaryFile}`);
process.exit(made.length || values.list ? 0 : 1);
