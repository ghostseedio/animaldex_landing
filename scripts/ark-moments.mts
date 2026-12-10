/**
 * Ark moments (GROWTH lane, item 1): the last day's best moments of the live Ark's record, each filmed at its own time
 * as a vertical short (1080×1920, 15–20 s; v2: a low, close camera from the front quarter with a shallow depth of
 * field, the act on screen by about two seconds in, a hook from the record's own facts), with the Ark's own sound (ambient beds and the animals' own calls, credited;
 * never music), the story in plain words, the AnimalDex mark and the animaldex.app/ark end card.
 *
 *   npm run dev -- -p 3620       # a site serving /ark?record=1 (dev, or `next start` with ARK_RECORD_ENABLED=1)
 *   npx tsx --tsconfig scripts/tsconfig.scripts.json --env-file=.env scripts/ark-moments.mts --base http://localhost:3620 --list
 *   … --count 6 --out ~/ark-moments/2026-12-04             # render (a dry run: nothing uploaded)
 *   … --count 3 --upload                                   # render and add each as an UNPUBLISHED ark row (a draft)
 *
 *   --base         the site serving /ark?record=1 (default http://localhost:3000)
 *   --hours        how far back the day reaches (default 24)
 *   --count        clips to make (default 6)
 *   --out          where the MP4s, posters, plans and summary.json go (default ./ark-moments/<date>)
 *   --list         print the ranked moments and the picks, render nothing
 *   --only         these event ids only (comma-separated, from the ranked list), in that order
 *   --lean         lean the ranking toward the moment types the hook lab finds watched (reads the lab: service role)
 *   --max-seconds  the longest clip (default 20; the recorder's floor is 15)
 *   --payoff       batch 2: the payoff (strike, fan, catch) as the first two seconds, a hook of five words or fewer
 *   --no-bouts     leave out the wild pairs' play bouts and contests (v4: read off a recording page's scene, the
 *                  schedule's own, ranked above everything else; on by default)
 *   --bouts-file   keep the bouts' scan in this file and use it again while it is under an hour old
 *   --per-type     the most of one moment type in the mix (default 2)
 *   --skip         leave out these event ids (comma-separated: moments already filmed)
 *   --upload       upload each finished clip to the content-videos bucket as an unpublished `ark` row (the admin's
 *                  Publish in /admin/story-videos is the approval; an unpublished row is never auto-shared)
 *
 * Nothing is posted anywhere by this script. It needs a GPU (WebGL at 1080×1920: a Mac; the production VM has none),
 * ffmpeg and a Chromium (`recorder.ts`).
 */
import {mkdir, readFile, writeFile} from "node:fs/promises";
import path from "node:path";
import {parseArgs} from "node:util";
import {readArkEventLog} from "@/ark-scene/replay/event-log";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {pickArkMoments, scoreArkBouts, scoreArkMoments, type ArkMomentCandidate, type ArkMomentType} from "@/lib/ark-clips/moment-picker";
import {arkMomentHook} from "@/lib/ark-clips/moment-copy";
import {planArkBoutReplay, planArkEventReplay} from "@/ark-scene/replay/event-replay";
import {recordArkClip, scanArkBouts} from "@/lib/ark-clips/recorder";

const {values} = parseArgs({
    options: {
        base: {type: "string", default: "http://localhost:3000"},
        hours: {type: "string", default: "24"},
        count: {type: "string", default: "6"},
        out: {type: "string"},
        list: {type: "boolean", default: false},
        only: {type: "string"},
        lean: {type: "boolean", default: false},
        upload: {type: "boolean", default: false},
        "no-bouts": {type: "boolean", default: false},
        "bouts-file": {type: "string"},
        "per-type": {type: "string"},
        skip: {type: "string"},
        "max-seconds": {type: "string", default: "20"},
        payoff: {type: "boolean", default: false}
    }
});

const now = Date.now();
const base = values.base!.replace(/\/$/, "");
const hours = Math.min(Math.max(Number(values.hours) || 24, 1), 72);
const count = Math.min(Math.max(Math.round(Number(values.count) || 6), 1), 12);
const maxSeconds = Math.min(Math.max(Number(values["max-seconds"]) || 20, 15), 45);
const outDir = path.resolve(values.out ?? path.join("ark-moments", new Date(now).toISOString().slice(0, 10)));

const voyage = await (await fetch(`${base}/api/ark/voyage`, {cache: "no-store"})).json() as {snapshot?: unknown};
const snapshot = decodeArkSnapshot(voyage.snapshot ?? voyage);
if (!snapshot) throw new Error(`${base}/api/ark/voyage gave no Ark`);
// Three days of the log: a moment's records (a hunter's last arrival, a parent's) can be older than the day.
const log = await readArkEventLog(base, {sinceMs: now - (hours + 48) * 3_600_000, log: (line) => console.log(line)});
console.log(`Ark: ${snapshot.animals.length} animals; log ${log.events.length} rows${log.whole ? "" : " (not whole)"}`);

let scored = scoreArkMoments({events: log.events}, snapshot, {sinceMs: now - hours * 3_600_000, now});
if (!values["no-bouts"]) {
    // v4: the wild pairs' play bouts and contests (the scene's schedule; past ones only, the last minutes left out so
    // a bout is over before it is filmed).
    // (`--bouts-file`: the scan kept, and read again while it is under an hour old: a scan is minutes of the page's work.)
    const file = values["bouts-file"] ? path.resolve(values["bouts-file"]) : null;
    const cached = file ? await readFile(file, "utf8").then((text) => JSON.parse(text) as Awaited<ReturnType<typeof scanArkBouts>> & {at: number}).catch(() => null) : null;
    const scan = cached && now - cached.at < 3_600_000 ? cached : await scanArkBouts({baseUrl: base, from: Math.floor((now - hours * 3_600_000) / 1000), to: Math.floor(now / 1000) - 600, log: (text) => console.log(text)});
    if (file && scan !== cached) await writeFile(file, JSON.stringify({...scan, at: now}));
    const bouts = scoreArkBouts(scan.bouts, snapshot, {sinceMs: now - hours * 3_600_000, now});
    console.log(`bouts: ${scan.bouts.length} drawn (${scan.wired} of ${scan.entries} animals on their schedules), ${bouts.length} pairs`);
    for (const c of bouts) console.log(`  ${c.score.toFixed(1).padStart(5)} ${c.eventId} ${c.species} ${c.bout!.recipe} ${c.at.slice(5, 16)} (${scan.bouts.filter((b) => [b.id, b.other].sort().join() === [c.bout!.id, c.bout!.other].sort().join()).length} bouts)`);
    scored = [...scored, ...bouts].sort((a, b) => b.score - a.score || Date.parse(b.at) - Date.parse(a.at));
}

if (values.lean) {
    // What the hook lab has learnt about moment types: a type watched more than most gains up to 10 points.
    const {loadScoredShares} = await import("@/lib/social-lab/experiments");
    const {armStats, itemScores, scoreShares} = await import("@/lib/social-lab/bandit");
    const stats = armStats(itemScores(scoreShares(await loadScoredShares())), "arkMoment", ["ark"]);
    const lean = new Map(stats.filter((entry) => entry.items >= 3 && entry.mean !== null).map((entry) => [entry.arm, Math.round((entry.mean! - 0.5) * 20 * 10) / 10]));
    console.log(`lean: ${Array.from(lean).map(([arm, points]) => `${arm} ${points >= 0 ? "+" : ""}${points}`).join(", ") || "nothing learnt yet"}`);
    scored = scored.map((candidate) => {
        const points = lean.get(candidate.type) ?? 0;
        return points ? {...candidate, score: candidate.score + points, why: [...candidate.why, `lab ${points >= 0 ? "+" : ""}${points}`]} : candidate;
    }).sort((a, b) => b.score - a.score);
}

const types = new Map<ArkMomentType, number>();
for (const candidate of scored) types.set(candidate.type, (types.get(candidate.type) ?? 0) + 1);
console.log(`${scored.length} filmable moments in the last ${hours} h: ${Array.from(types).map(([type, n]) => `${type} ${n}`).join(", ")}`);
// Twice as many as wanted: a moment the scene does not act (a pair in a tank, a mother on the wing) gives way to the next.
// (`--skip`: moments already filmed, by event id; `--per-type`: how many of a type the mix may hold, default 2.)
const leftOut = values.skip ? new Set(values.skip.split(",").map((id) => id.trim())) : null;
const only = values.only ? values.only.split(",").map((id) => id.trim()).filter(Boolean) : null;
const picks = only ? only.map((id) => scored.find((candidate) => candidate.eventId === id)).filter((candidate): candidate is ArkMomentCandidate => Boolean(candidate)) : pickArkMoments(leftOut ? scored.filter((candidate) => !leftOut.has(candidate.eventId)) : scored, count * 2, {perType: Math.max(Number(values["per-type"]) || 2, 1)});
// `--payoff` (batch 2): the payoff's two seconds first, a punch hook of five words or fewer over them.
const factsOf = (c: ArkMomentCandidate) => (values.payoff ? {...c.facts, payoff: true} : c.facts);
const hookOf = (c: ArkMomentCandidate) => {
    try {
        return arkMomentHook(c.type, c.bout ? planArkBoutReplay(c.bout, snapshot, {now}) : planArkEventReplay(c.eventId, {events: log.events}, snapshot, {now}), factsOf(c)).hook;
    } catch {
        return "?";
    }
};
const line = (c: ArkMomentCandidate) => `${c.score.toFixed(1).padStart(5)}  ${c.eventId.padEnd(16)} ${c.type.padEnd(10)} ${c.at.slice(5, 16).replace("T", " ")}  ${c.species}${c.other ? ` / ${c.other}` : ""}  (${c.why.join("; ")})\n         “${hookOf(c)}”`;
console.log("\nPicks (best first; the rest are backups):");
for (const pick of picks) console.log(line(pick));
if (values.list) process.exit(0);

await mkdir(outDir, {recursive: true});
type Made = {eventId: string; type: ArkMomentType; species: string; video: string; poster: string; seconds: number; title: string; hook: string; timings: {load: number; film: number; encode: number}; cuts: Array<{from: number; to: number}>; sound: {beds: string[]; calls: number; credits: number}; uploaded: string | null};
const made: Made[] = [];
const skipped: Array<{eventId: string; why: string}> = [];
const started = Date.now();
for (const pick of picks) {
    if (made.length >= count) break;
    console.log(`\n— ${pick.type} ${pick.eventId}: ${pick.species}${pick.other ? ` / ${pick.other}` : ""}`);
    try {
        const clip = await recordArkClip({
            shot: null,
            replay: pick.bout ? null : pick.eventId,
            bout: pick.bout ?? null,
            moment: pick.type,
            momentFacts: factsOf(pick),
            sound: "ark",
            maxSeconds,
            push: 0.05,
            // (The page reads the log from here: the moment and its animals' recent records, not 30 days of it.)
            logDays: Math.ceil(hours / 24) + 2,
            baseUrl: base,
            fixture: false,
            outDir,
            name: null,
            log: (text) => console.log(`  ${text}`)
        });
        if (clip.replay && !clip.replay.acted) {
            skipped.push({eventId: pick.eventId, why: `not acted: ${clip.replay.reason}`});
            console.log(`  skipped: the scene did not act it (${clip.replay.reason})`);
            continue;
        }
        let uploaded: string | null = null;
        if (values.upload) {
            const {uploadArkClip} = await import("@/lib/ark-clips/publish");
            const row = await uploadArkClip({plan: clip.plan, marks: clip.marks, videoPath: clip.videoPath, posterPath: clip.posterPath, seconds: clip.seconds});
            uploaded = row.id;
            console.log(`  uploaded: admin_content_videos ${row.id}, unpublished (a draft)`);
        }
        made.push({eventId: pick.eventId, type: pick.type, species: pick.species, video: clip.videoPath, poster: clip.posterPath, seconds: Math.round(clip.seconds * 10) / 10, title: clip.plan.title, hook: clip.plan.hookText, timings: clip.timings, cuts: clip.cuts, sound: {beds: clip.soundtrack?.beds.map((bed) => bed.id) ?? [], calls: clip.soundtrack?.calls.length ?? 0, credits: clip.soundtrack?.credits.length ?? 0}, uploaded});
        console.log(`  ${clip.videoPath} (${clip.seconds.toFixed(1)} s; load ${clip.timings.load} s, film ${clip.timings.film} s, encode ${clip.timings.encode} s)`);
    } catch (error) {
        skipped.push({eventId: pick.eventId, why: error instanceof Error ? error.message.slice(0, 300) : String(error)});
        console.log(`  failed: ${error instanceof Error ? error.message.slice(0, 300) : error}`);
    }
}
const wall = Math.round((Date.now() - started) / 1000);
await writeFile(path.join(outDir, "summary.json"), JSON.stringify({at: new Date(now).toISOString(), hours, count, maxSeconds, wallSeconds: wall, made, skipped, ranked: scored.slice(0, 40)}, null, 2));
console.log(`\n${made.length} clip(s) in ${wall} s (${made.length ? Math.round(wall / made.length) : 0} s each), ${skipped.length} skipped. ${path.join(outDir, "summary.json")}`);
process.exit(made.length ? 0 : 1);
