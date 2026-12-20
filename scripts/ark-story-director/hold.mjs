#!/usr/bin/env node
/**
 * STORY-DIRECTOR: a finished story film HELD for the owner (owner rules: nothing posts without his OK; the first films of a
 * new format are shown before they enter any queue). Copies `story.mp4` / `story.jpg` of a render folder into
 * `~/AnimalDex-work/social-queue/ark-story-held/S-<slug>/` with its caption.json (the daily poster only takes `NNN-<slug>`
 * from `ark-story/`, so a held film never posts). With `--cut-id`, the film is also uploaded (bucket content-videos,
 * `ark-story/<day>/…`, a 720x1280 encode for the apps, never overwritten) and set on its ark_story_cuts row (state held), so the owner's approval can put it in
 * Discover (`ark_story_publish_v1`). The owner approves with `social-queue/tools/story-approve.mjs <slug>`.
 *
 *   node --env-file=<landing .env> scripts/ark-story-director/hold.mjs <render dir> [--cut-id <uuid>] [--force]
 */
import {spawnSync} from "node:child_process";
import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import path from "node:path";

const ROOT = "/Users/lennybeadle/AnimalDex-work/social-queue";
const WAITING_MAX = 3;
/** (content-videos: public, 200 MB; ark-moment-clips caps a file at 4 MB) */
const BUCKET = "content-videos";
const MOTTO = "Every animal has a lesson.";

const arg = (name) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 ? process.argv[at + 1] : null;
};
const dir = path.resolve(process.argv[2] ?? "");
const cut = JSON.parse(readFileSync(path.join(dir, "cut.json"), "utf8"));
const video = path.join(dir, "story.mp4");
const poster = path.join(dir, "story.jpg");
if (!existsSync(video)) throw new Error(`no story.mp4 in ${dir}`);
const names = (d) => (existsSync(d) ? readdirSync(d) : []);
const held = path.join(ROOT, "ark-story-held");
const waiting = names(held).filter((n) => n.startsWith("S-")).length;
if (waiting >= WAITING_MAX && !process.argv.includes("--force")) {
    console.log(`${waiting} story films already wait for the owner; not held`);
    process.exit(0);
}
const slugOf = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
const slug = `${slugOf(cut.title)}-${new Date().toISOString().slice(0, 10)}`;
const dest = path.join(held, `S-${slug}`);
mkdirSync(dest, {recursive: true});
copyFileSync(video, path.join(dest, `${slug}_9x16.mp4`));
if (existsSync(poster)) copyFileSync(poster, path.join(dest, `${slug}_9x16_poster.jpg`));
const probe = JSON.parse(readFileSync(path.join(dir, "shots.json"), "utf8"));
const seconds = Math.round((probe.total + 3.2) * 10) / 10;
const tagOf = (name) => "#" + name.replace(/[^A-Za-z0-9]/g, "");
const tags = [...cut.cast.map((c) => tagOf(c.name)), "#AnimalStory", "#AnimalDex"];
// (STORY-2 / AUTO-STORY 12-20: the honest line is the default. A story film is staged (the cast set on a set and directed,
// stage.mjs) and its voices imagined, so "the engine decided every one" is false for it. The old line only for a film
// cut entirely from the engine's own replays, asked for with --real-events and never when a staged film exists.)
const staged = existsSync(path.join(dir, "staged", "film.mp4")) || cut.mode === "film-first" || !process.argv.includes("--real-events");
const truth = staged
    ? `Inspired by real Ark behaviour${cut.captionNote ? `: in the AnimalDex Ark ${String(cut.captionNote).replace(/^in the animaldex ark\s*/i, "").replace(/\.$/, "")}.` : "."} Staged for the story; voices imagined.`
    : "Real events from the AnimalDex Ark's simulation: the engine decided every one. The voices are imagined.";
const lesson = cut.end.lessonName ? `${cut.end.species}: ${cut.end.lessonName}. ${cut.end.lessonLine}` : cut.end.lessonLine;
const captions = {
    tiktok: [cut.logline, lesson, `${truth}\n${MOTTO}`, tags.join(" ")].join("\n\n"),
    instagram: [`${cut.title} 🐾`, cut.logline, lesson, `${truth}\n${MOTTO}`, "Talk to these animals in AnimalDex. Link in bio.", [...tags, "#animals", "#nature"].join(" ")].join("\n\n"),
    youtube: [cut.logline, lesson, `${truth}\n${MOTTO}`, "https://animaldex.app", [...tags, "#shorts"].join(" ")].join("\n\n"),
};
let uploaded = null;
const cutId = arg("cut-id");
if (cutId) {
    const url = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
    if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed for --cut-id");
    const headers = {apikey: key, Authorization: `Bearer ${key}`};
    const stem = `ark-story/${new Date().toISOString().slice(0, 10)}/${cutId}-${createHash("sha1").update(`${cutId}|${Date.now()}`).digest("hex").slice(0, 8)}`;
    const put = async (local, name, type) => {
        const r = await fetch(`${url}/storage/v1/object/${BUCKET}/${name}`, {method: "POST", headers: {...headers, "Content-Type": type, "Cache-Control": "max-age=31536000", "x-upsert": "false"}, body: readFileSync(local)});
        if (!r.ok) throw new Error(`upload ${name} ${r.status}: ${(await r.text()).slice(0, 200)}`);
        return `${url}/storage/v1/object/public/${BUCKET}/${name}`;
    };
    // (the apps' copy: 720x1280, ~2.5 Mb/s; the social film keeps its full quality in the held folder)
    const app = path.join(dir, "story-app.mp4");
    const r0 = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", video, "-vf", "scale=720:1280", "-c:v", "libx264", "-preset", "slow", "-crf", "25", "-maxrate", "2500k", "-bufsize", "5000k", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", app], {stdio: "inherit"});
    if (r0.status !== 0) throw new Error("the apps' encode failed");
    const videoUrl = await put(app, `${stem}.mp4`, "video/mp4");
    const posterUrl = existsSync(poster) ? await put(poster, `${stem}.jpg`, "image/jpeg") : null;
    const r = await fetch(`${url}/rest/v1/ark_story_cuts?id=eq.${cutId}`, {method: "PATCH", headers: {...headers, "Content-Type": "application/json", Prefer: "return=minimal"}, body: JSON.stringify({video_url: videoUrl, poster_url: posterUrl, video_seconds: seconds, state: "held", updated_at: new Date().toISOString()})});
    if (!r.ok) throw new Error(`cut row ${r.status}: ${(await r.text()).slice(0, 200)}`);
    uploaded = {videoUrl, posterUrl};
}
writeFileSync(path.join(dest, "caption.json"), JSON.stringify({
    slug, kind: "ark-story-director", format: `a story from real Ark events (${cut.shape.family})`, story: cut.title, logline: cut.logline,
    species: cut.end.species, video: `${slug}_9x16.mp4`, poster: `${slug}_9x16_poster.jpg`, durationSeconds: seconds, uploadName: `${slug}-9x16.mp4`,
    rowTitle: `${cut.title} (Ark story)`, title: `${cut.title} #shorts`.slice(0, 100), captions,
    tiktok: {privacyLevel: "PUBLIC_TO_EVERYONE", madeWithAi: true, allowComment: true, allowDuet: true, allowStitch: true, brandContent: false, brandOrganic: false},
    cutId: cutId ?? null, uploaded, end: cut.end, eventIds: cut.eventIds.slice(0, 50),
    approved: null,
    heldFor: `owner approval: story films are candidates, never posted automatically (STORY-DIRECTOR, 2026-12-19). Approve: node ${ROOT}/tools/story-approve.mjs ${slug}`,
    enqueuedAt: new Date().toISOString(),
}, null, 2) + "\n");
console.log(`HELD ${dest}`);
