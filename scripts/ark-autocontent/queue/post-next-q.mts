// Posts the NEXT unposted item of one queue (social-queue/<queue>/) to YouTube Shorts, TikTok and Instagram Reels.
// Generalised copy of tools/post-next.mts (lane C34-AUTOCONTENT): --queue ark-story (default) | app-promo.
// Owner 12-10: one Ark mini story and one app promo a day, automatic. Same mechanism as the heron (12-10) post:
// upload to the content-videos bucket as an admin_uploaded_videos row, then the engine's own share job, once.
//
//   run-daily.sh calls it; by hand (from the runtime worktree, Node 22):
//   cd /Users/lennybeadle/AnimalDex-work/social-queue/runtime/landing
//   node_modules/.bin/tsx --tsconfig scripts/tsconfig.scripts.json --env-file=.env --env-file=.env.local \
//       /Users/lennybeadle/AnimalDex-work/social-queue/tools/post-next-q.mts --queue app-promo [--dry-run] [--force-today]
//
//   --dry-run      resolve the next item, check it was never posted (read-only), print captions; posts nothing
//   --force-today  allow a second post on the same WIB day (otherwise one post per day, whatever runs it)
//
// Never posts the same video twice: the item's uploaded.json marker, a share-log search for its file name, and the
// engine's own unique (video, platform) insert all refuse a repost. Once posts exist the item moves to
// <queue>-posted/ with posted.json (links, statuses, errors), even when a platform failed: a failed platform is
// redone by hand, never by this job.
//
// DAILY-STORY-SAFE (owner 2026-12-22): an item may carry a cut per platform (`videos`: the full film for TikTok, which pays from
// 60 s, a 30-45 s cut for YouTube Shorts and Instagram Reels): each distinct file is uploaded once and posted to its platforms.
// `syntheticMedia: true` (every Ark story) sets YouTube's altered-or-synthetic disclosure and TikTok's AI-generated label;
// YouTube uploads are never made for kids (publishers.ts selfDeclaredMadeForKids false).
//
// COVERS (12-23): `thumbnail` (an image file in the item folder) and/or `thumbnailAtSeconds`, with optional
// `covers.youtube|tiktok|instagram` (a file or a second) replacing both for that platform (src/lib/social/cover.ts).
// A cover that cannot be set never stops or repeats a post: it is logged "COVER FAILED", kept in posted.json
// (cover / cover_error) and the run exits 4.
import {existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync} from "node:fs";
import path from "node:path";

const ROOT = "/Users/lennybeadle/AnimalDex-work/social-queue";
const qi = process.argv.indexOf("--queue");
const Q = qi > 0 ? process.argv[qi + 1] : "ark-story";
if (!/^[a-z0-9-]+$/.test(Q)) throw new Error(`bad queue name ${Q}`);
const QUEUE = `${ROOT}/${Q}`;
const POSTED = `${ROOT}/${Q}-posted`;
// (ark-story keeps the original marker so the original poster and this one never both post on one day)
const LAST = Q === "ark-story" ? `${ROOT}/logs/last-posted.json` : `${ROOT}/logs/last-posted-${Q}.json`;
const NOTES: Record<string, string> = {
    "ark-story": "Daily Ark mini story (owner 12-10: one a day, automatic): TikTok, Instagram, YouTube Shorts.",
    "app-promo": "Daily AnimalDex app promo (owner 12-10: one a day, automatic): TikTok, Instagram, YouTube Shorts."
};
const dryRun = process.argv.includes("--dry-run");
const forceToday = process.argv.includes("--force-today");
const PLATFORMS = ["youtube", "tiktok", "instagram"] as const;
type Platform = typeof PLATFORMS[number];
type Cut = {video: string; uploadName: string; durationSeconds: number};
type Item = {
    slug: string; story: string; species: string; video: string; durationSeconds: number; uploadName: string; rowTitle: string;
    title: string; captions: Record<Platform, string>; aiGeneratedOpener?: boolean; syntheticMedia?: boolean;
    videos?: Partial<Record<Platform, Cut>>;
    thumbnail?: string; thumbnailAtSeconds?: number; covers?: Partial<Record<Platform, string | number>>;
    tiktok: {privacyLevel: string; madeWithAi: boolean; allowComment: boolean; allowDuet: boolean; allowStitch: boolean; brandContent: boolean; brandOrganic: boolean};
};
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);
const wibDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", {timeZone: "Asia/Jakarta"}).format(d);

const names = existsSync(QUEUE) ? readdirSync(QUEUE).filter((n) => /^\d{3}-/.test(n) && existsSync(path.join(QUEUE, n, "caption.json"))).sort() : [];
if (!names.length) { log("queue empty"); process.exit(0); }
const name = names[0];
const dir = path.join(QUEUE, name);
const item = JSON.parse(readFileSync(path.join(dir, "caption.json"), "utf8")) as Item;
// (each platform's cut; one file and upload per distinct cut)
const cutFor = (p: Platform): Cut => item.videos?.[p] ?? {video: item.video, uploadName: item.uploadName, durationSeconds: item.durationSeconds};
const cuts = [...new Map(PLATFORMS.map((p) => [cutFor(p).uploadName, cutFor(p)])).values()];
const platformsOf = (c: Cut) => PLATFORMS.filter((p) => cutFor(p).uploadName === c.uploadName);
for (const c of cuts) if (!existsSync(path.join(dir, c.video))) throw new Error(`${name}: video file ${c.video} missing`);
const file = path.join(dir, item.video);
for (const p of PLATFORMS) if (!item.captions?.[p]) throw new Error(`${name}: no ${p} caption`);
log(`next: ${name} (${item.species}, ${item.durationSeconds} s), ${names.length} in queue`);

if (!dryRun && !forceToday && existsSync(LAST)) {
    const last = JSON.parse(readFileSync(LAST, "utf8")) as {day: string; item: string};
    if (last.day === wibDay()) { log(`already posted today (${last.item} on ${last.day} WIB); not posting again`); process.exit(0); }
}

const {signUpload, createUploadedVideo, shareableUploadedVideo} = await import("@/lib/social/uploaded-videos");
const {insertPost, listPosts} = await import("@/lib/social/store");
const {runShareJob} = await import("@/lib/social/runner");
const {withShareFormat} = await import("@/lib/social/post-format");
const {getTikTokAccount} = await import("@/lib/social/zernio");
const {EMPTY_TIKTOK_OPTIONS, tiktokOptionsProblem} = await import("@/lib/social/tiktok-options");
const {reconcileZernioRows} = await import("@/lib/social/zernio-sync");
const {coverSpecFor, coverProblem, prepareCover} = await import("@/lib/social/cover");
const {uploadToZernio} = await import("@/lib/social/zernio");
type SocialPostRow = Awaited<ReturnType<typeof listPosts>>[number];

// Any share-log row for this film (by its upload file names, e.g. ".../2f393c33-kestrel-the-steady-eye-9x16.mp4").
const stems = cuts.map((c) => c.uploadName.replace(/\.mp4$/, ""));
const postsFor = async (mediaPaths?: string[]) => (await listPosts(1000)).filter((p) => mediaPaths ? mediaPaths.includes(p.media_path) : stems.some((stem) => p.media_path.endsWith(`-${stem}.mp4`)));
// What became of each asked-for cover: from the share log, else from preparing it here.
const coverNotes: Partial<Record<string, string>> = {};
const coverOf = (p: SocialPostRow) => {
    if (!coverSpecFor(item, p.platform as Platform) || p.status === "failed") return {};
    const error = p.options?.coverError ?? coverNotes[p.platform] ?? (p.options?.coverSet ? null : "not confirmed (check the post)");
    return error ? {cover: "failed", cover_error: error} : {cover: "set"};
};
const summary = (rows: SocialPostRow[]) => rows.map((p) => ({platform: p.platform, status: p.status, url: p.external_url ?? null, external_id: p.external_id ?? null, error: p.error ?? null, post_id: p.id, created_at: p.created_at, ...coverOf(p)}));
const coverFailures = (rows: SocialPostRow[]) => summary(rows).filter((p) => "cover_error" in p).map((p) => p.platform);

function finish(rows: SocialPostRow[], note: string) {
    const uncovered = coverFailures(rows);
    if (uncovered.length) note += `; cover NOT set on ${uncovered.join(", ")} (set by hand, do not repost)`;
    const posted = {slug: item.slug, item: name, note, day_wib: wibDay(), finished_at: new Date().toISOString(), posts: summary(rows)};
    writeFileSync(path.join(dir, "posted.json"), JSON.stringify(posted, null, 2) + "\n");
    mkdirSync(POSTED, {recursive: true});
    renameSync(dir, path.join(POSTED, name));
    writeFileSync(LAST, JSON.stringify({day: wibDay(), item: name, at: new Date().toISOString()}) + "\n");
    for (const p of posted.posts) log("RESULT", p.platform, p.status, p.url ?? "", p.error ? `ERR ${p.error}` : "");
    for (const p of posted.posts) if ("cover_error" in p) log("COVER FAILED", p.platform, p.cover_error);
    log(`moved ${name} to ${Q}-posted/ (${note})`);
}

const earlier = await postsFor();
if (earlier.length) {
    log(`ALREADY HAS POSTS, not posting again: ${earlier.map((p) => `${p.platform} ${p.status}`).join(", ")}`);
    if (!dryRun) finish(earlier, "found already posted; nothing new posted");
    process.exit(0);
}

if (dryRun) {
    log("DRY RUN: never posted (share log checked); would post this:");
    for (const p of PLATFORMS) {
        const spec = coverSpecFor(item, p);
        if (spec) log("cover", p, JSON.stringify(spec), await coverProblem(spec, dir, cutFor(p).durationSeconds) ?? "ok");
    }
    console.log(JSON.stringify({file, cuts: cuts.map((c) => ({...c, platforms: platformsOf(c)})), title: item.title, captions: item.captions, tiktok: item.tiktok, aiGeneratedOpener: item.aiGeneratedOpener === true, syntheticMedia: item.syntheticMedia === true}, null, 2));
    process.exit(0);
}

const account = await getTikTokAccount();
if (!account.privacyLevels.some((l) => l.value === item.tiktok.privacyLevel)) throw new Error(`${item.tiktok.privacyLevel} not offered: ${account.privacyLevels.map((l) => l.value).join(",")}`);

const tiktokProblem = tiktokOptionsProblem({...EMPTY_TIKTOK_OPTIONS, ...item.tiktok, previewConfirmed: true} as never, account);
if (tiktokProblem) throw new Error(`TikTok options refused: ${tiktokProblem}`);

const MARK = path.join(dir, "uploaded.json");
// (uploaded.json: {id, path} for a one-file item (as before), or {cuts: {<uploadName>: {id, path}}})
type Mark = {id?: string; path?: string; cuts?: Record<string, {id: string; path: string}>};
const mark: Mark = existsSync(MARK) ? JSON.parse(readFileSync(MARK, "utf8")) : {};
const marked = (c: Cut) => mark.cuts?.[c.uploadName] ?? (mark.id && cuts.length === 1 ? {id: mark.id, path: mark.path ?? ""} : null);
const shareables: {cut: Cut; video: NonNullable<Awaited<ReturnType<typeof shareableUploadedVideo>>>}[] = [];
for (const c of cuts) {
    let uploadedId: string;
    const had = marked(c);
    if (had) {
        uploadedId = had.id;
        log("reusing uploaded row", uploadedId, c.uploadName);
    } else {
        const {path: storagePath, uploadUrl} = await signUpload(c.uploadName);
        const put = await fetch(uploadUrl, {method: "PUT", headers: {"Content-Type": "video/mp4", "x-upsert": "false"}, body: readFileSync(path.join(dir, c.video))});
        if (!put.ok) throw new Error(`upload failed ${put.status} ${(await put.text()).slice(0, 300)}`);
        const row = await createUploadedVideo({path: storagePath, title: item.rowTitle, notes: NOTES[Q] ?? `Daily ${Q} item`, durationSeconds: Math.round(c.durationSeconds)});
        uploadedId = row.id;
        mark.cuts = {...(mark.cuts ?? {}), [c.uploadName]: {id: row.id, path: storagePath}};
        writeFileSync(MARK, JSON.stringify(mark) + "\n");
        log("uploaded", row.id, storagePath, row.size_bytes, `for ${platformsOf(c).join(", ")}`);
    }
    const video = await shareableUploadedVideo(uploadedId);
    if (!video) throw new Error(`uploaded video ${c.uploadName} not shareable`);
    shareables.push({cut: c, video});
}
const mediaPaths = shareables.map((s) => s.video.mediaPath);
const again = await postsFor(mediaPaths);
if (again.length) { log("ALREADY HAS POSTS for the uploaded rows, not posting again"); finish(again, "found already posted; nothing new posted"); process.exit(0); }

// AI labels (coordinator 12-12, DAILY-STORY-SAFE 12-22): a generated opener or a staged AI story (syntheticMedia) carries every
// platform's label: TikTok madeWithAi, YouTube containsSyntheticMedia (publishers.ts); Instagram has no API flag, its caption
// carries the disclosure line.
// (every ark-story item is a staged clip with imagined voices: labelled even when its caption.json predates the field)
const ai = item.aiGeneratedOpener === true || item.syntheticMedia === true || Q === "ark-story";
const tiktokOptions = {
    tiktok: {...EMPTY_TIKTOK_OPTIONS, ...item.tiktok, ...(ai ? {madeWithAi: true} : {}), previewConfirmed: true},
    zernio: {postId: "", scheduledFor: null, timezone: null},
    ...(ai ? {syntheticMedia: true} : {})
};
const covers: Partial<Record<Platform, {cover?: object; coverError?: string}>> = {};
for (const platform of PLATFORMS) {
    const spec = coverSpecFor(item, platform);
    if (!spec) continue;
    const cut = cutFor(platform);
    const made = await prepareCover(platform, spec, dir, cut.video, cut.durationSeconds, {upload: async (jpeg, filename) => (await uploadToZernio(jpeg, `${item.slug}-${filename}`, "image/jpeg")).publicUrl});
    if (made.error) { coverNotes[platform] = made.error; log("cover problem", platform, made.error); }
    covers[platform] = {...(made.cover ? {cover: made.cover} : {}), ...(made.error ? {coverError: made.error} : {})};
}
const rows: SocialPostRow[] = [];
try {
    for (const {cut, video} of shareables) {
        for (const platform of platformsOf(cut)) {
            const row = await insertPost({
                platform, media_path: video.mediaPath, media_kind: video.kind, species_profile_id: null, species_name: video.speciesName,
                page_slug: null, capture_id: null, caption: item.captions[platform], title: item.title, mode: "post",
                options: withShareFormat(platform === "tiktok" ? {...tiktokOptions, ...covers[platform]} as never : ai || covers[platform] ? {...(ai ? {syntheticMedia: true} : {}), ...covers[platform]} : null, video.kind, null, null)
            });
            if (row) rows.push(row); else log("insert skipped (already live/posted on)", platform);
        }
    }
    log("queued", rows.map((r) => `${r.platform}:${r.id}`).join(" "));
    await runShareJob(rows);
} catch (error) {
    log("SHARE ERROR", (error as Error).message);
}
// TikTok goes through Zernio and finishes later: follow it for up to ~8 min, then record whatever it is.
let after = await postsFor(mediaPaths);
for (let i = 0; i < 16; i++) {
    after = (await reconcileZernioRows(await listPosts(300)).catch(() => after)).filter((p) => mediaPaths.includes(p.media_path));
    if (after.every((p) => p.status !== "processing" && p.status !== "queued")) break;
    log("waiting:", after.map((p) => `${p.platform}=${p.status}`).join(" "));
    await new Promise((r) => setTimeout(r, 30_000));
}
if (!after.length) { log("NO POST ROWS were created; item stays in the queue"); process.exit(1); }
const failed = after.filter((p) => p.status === "failed");
finish(after, failed.length ? `PARTIAL: ${failed.map((p) => p.platform).join(", ")} failed (redo by hand)` : "posted");
process.exit(failed.length ? 3 : coverFailures(after).length ? 4 : 0);
