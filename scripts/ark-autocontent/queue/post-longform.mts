// Repo copy of social-queue/tools/post-longform.mts (kept beside post-next-q.mts); no credentials in it: the YouTube token comes
// from the landing lib (getFreshConnection, the stored connection in src/lib/social/store.ts), the package dir comes from the command line.
// Uploads ONE long-form film to YouTube (not a Short): title, description with chapters, tags, category Film & Animation,
// madeForKids false, synthetic-content disclosure (status.containsSyntheticMedia), then a custom thumbnail (thumbnails.set).
// Lane POST-FLOODLINE 2026-12-21. Uses the connected YouTube account through the landing lib (tokens never printed).
//
//   cd /Users/lennybeadle/AnimalDex-work/social-queue/runtime/landing
//   node_modules/.bin/tsx --tsconfig scripts/tsconfig.scripts.json --env-file=.env --env-file=.env.local \
//       /Users/lennybeadle/AnimalDex-work/social-queue/tools/post-longform.mts <package dir> [--dry-run] [--thumbnail-only]
//
// <package dir> holds youtube.md (Title / Description fence / Tags), the film and the thumbnail named below.
// Never posts twice: a posted.json marker, the saved resumable session (a retry resumes it) and a title search of the
// channel's own uploads all refuse a second video.
import {closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, statSync, writeFileSync} from "node:fs";
import path from "node:path";

const pkg = process.argv[2];
if (!pkg) throw new Error("usage: post-longform.mts <package dir> [--dry-run] [--thumbnail-only]");
const dryRun = process.argv.includes("--dry-run");
const thumbOnly = process.argv.includes("--thumbnail-only");
const FILM = path.join(pkg, "longform-1-v3.mp4");
const THUMB = path.join(pkg, "thumb-A-final.jpg");
const STATE_DIR = "/Users/lennybeadle/AnimalDex-work/social-queue/longform/floodline";
const STATE = path.join(STATE_DIR, "state.json");
const POSTED = path.join(STATE_DIR, "posted.json");
const CHUNK = 32 * 1024 * 1024; // multiple of 256 KiB
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

const md = readFileSync(path.join(pkg, "youtube.md"), "utf8");
const title = md.match(/^\*\*Title:\*\*\s*(.+)$/m)?.[1].trim();
const description = md.match(/\*\*Description:\*\*\s*```\n([\s\S]*?)\n```/)?.[1].trim();
const tags = md.match(/^\*\*Tags:\*\*\s*(.+)$/m)?.[1].split(",").map((t) => t.trim()).filter(Boolean);
if (!title || !description || !tags?.length) throw new Error("youtube.md: title, description or tags not found");
if (title.length > 100) throw new Error(`title is ${title.length} chars (max 100)`);
if (Buffer.byteLength(description) > 5000) throw new Error("description over 5000 bytes");
if (/[<>]/.test(title + description)) throw new Error("title/description may not contain < or >");
if (tags.join(",").length + tags.filter((t) => t.includes(" ")).length * 2 > 500) throw new Error("tags over 500 characters");
for (const f of [FILM, THUMB]) if (!existsSync(f)) throw new Error(`missing ${f}`);
const size = statSync(FILM).size;
if (statSync(THUMB).size > 2 * 1024 * 1024) throw new Error("thumbnail over 2 MB");

const {getFreshConnection} = await import("@/lib/social/oauth");
const token = async () => (await getFreshConnection("youtube")).accessToken;
const api = async (url: string, init: RequestInit = {}) => {
    const response = await fetch(url, {...init, headers: {Authorization: `Bearer ${await token()}`, ...(init.headers ?? {})}});
    const text = await response.text();
    let body: any = null; try { body = text ? JSON.parse(text) : null; } catch { body = null; }
    return {response, body, text};
};

async function setThumbnail(videoId: string) {
    const {response, text} = await api(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`, {
        method: "POST", headers: {"Content-Type": "image/jpeg"}, body: readFileSync(THUMB)
    });
    if (!response.ok) { log("THUMBNAIL FAILED", response.status, text.slice(0, 400)); return false; }
    log("thumbnail set from", path.basename(THUMB), `(${statSync(THUMB).size} bytes, mtime ${statSync(THUMB).mtime.toISOString()})`);
    return true;
}
async function describeVideo(videoId: string) {
    const {response, body, text} = await api(`https://www.googleapis.com/youtube/v3/videos?part=status,processingDetails,snippet&id=${videoId}`);
    if (!response.ok) { log("videos.list failed", response.status, text.slice(0, 300)); return null; }
    const v = body?.items?.[0];
    return v ? {privacy: v.status?.privacyStatus, upload: v.status?.uploadStatus, madeForKids: v.status?.madeForKids, synthetic: v.status?.containsSyntheticMedia, category: v.snippet?.categoryId, processing: v.processingDetails?.processingStatus, rejection: v.status?.rejectionReason ?? null} : null;
}

if (existsSync(POSTED)) {
    const posted = JSON.parse(readFileSync(POSTED, "utf8"));
    log("ALREADY POSTED:", posted.url);
    if (thumbOnly) { await setThumbnail(posted.videoId); log("state", JSON.stringify(await describeVideo(posted.videoId))); }
    process.exit(0);
}

// Channel check: long uploads allowed, and no video with this title yet.
const channel = await api("https://www.googleapis.com/youtube/v3/channels?part=snippet,status,contentDetails&mine=true");
if (!channel.response.ok) throw new Error(`channels.list failed ${channel.response.status}: ${channel.text.slice(0, 300)}`);
const ch = channel.body?.items?.[0];
log("channel", ch?.snippet?.title, "| longUploadsStatus", ch?.status?.longUploadsStatus, "| privacy", ch?.status?.privacyStatus);
const uploads = ch?.contentDetails?.relatedPlaylists?.uploads;
if (uploads) {
    const list = await api(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=${uploads}`);
    const dup = list.body?.items?.find((i: any) => i.snippet?.title === title);
    if (dup) {
        log("A VIDEO WITH THIS TITLE IS ALREADY ON THE CHANNEL, not uploading again:", dup.snippet.resourceId.videoId);
        mkdirSync(STATE_DIR, {recursive: true});
        writeFileSync(POSTED, JSON.stringify({videoId: dup.snippet.resourceId.videoId, url: `https://www.youtube.com/watch?v=${dup.snippet.resourceId.videoId}`, note: "found already on the channel", at: new Date().toISOString()}, null, 2) + "\n");
        process.exit(0);
    }
}

const metadata = {
    snippet: {title, description, tags, categoryId: "1", defaultLanguage: "en", defaultAudioLanguage: "en"},
    status: {privacyStatus: "public", selfDeclaredMadeForKids: false, containsSyntheticMedia: true, embeddable: true, license: "youtube"}
};
if (dryRun) {
    log("DRY RUN: would upload", FILM, `${(size / 1048576).toFixed(0)} MB`);
    console.log(JSON.stringify({metadata: {...metadata, snippet: {...metadata.snippet, description: description.slice(0, 160) + "..."}}, thumbnail: THUMB}, null, 2));
    process.exit(0);
}

mkdirSync(STATE_DIR, {recursive: true});
let session: string;
if (existsSync(STATE)) {
    session = JSON.parse(readFileSync(STATE, "utf8")).session;
    log("resuming the saved upload session");
} else {
    const start = await api("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
        method: "POST",
        headers: {"Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": String(size)},
        body: JSON.stringify(metadata)
    });
    if (!start.response.ok) throw new Error(`upload start failed ${start.response.status}: ${start.text.slice(0, 500)}`);
    session = start.response.headers.get("location") ?? "";
    if (!session) throw new Error("YouTube returned no upload URL");
    writeFileSync(STATE, JSON.stringify({session, size, startedAt: new Date().toISOString()}) + "\n", {mode: 0o600});
    log("upload session opened");
}

const askOffset = async () => {
    const r = await fetch(session, {method: "PUT", headers: {"Content-Length": "0", "Content-Range": `bytes */${size}`}});
    if (r.status === 200 || r.status === 201) return {done: true as const, body: await r.json()};
    if (r.status !== 308) throw new Error(`session status ${r.status}`);
    const range = r.headers.get("range"); // bytes=0-N
    return {done: false as const, offset: range ? Number(range.split("-")[1]) + 1 : 0};
};

let offset = 0;
let failures = 0;
let result: any = null;
const first = await askOffset();
if (first.done) result = first.body; else offset = first.offset;
if (offset) log("session already has", offset, "bytes");
const fd = openSync(FILM, "r");
try {
    while (!result) {
        const len = Math.min(CHUNK, size - offset);
        const buf = Buffer.alloc(len);
        readSync(fd, buf, 0, len, offset);
        let ok = false;
        for (let attempt = 1; attempt <= 6 && !ok; attempt++) {
            try {
                const r = await fetch(session, {method: "PUT", headers: {"Content-Length": String(len), "Content-Range": `bytes ${offset}-${offset + len - 1}/${size}`, "Content-Type": "video/mp4"}, body: buf});
                if (r.status === 200 || r.status === 201) { result = await r.json(); ok = true; }
                else if (r.status === 308) { const range = r.headers.get("range"); offset = range ? Number(range.split("-")[1]) + 1 : 0; ok = true; }
                else throw new Error(`chunk status ${r.status} ${(await r.text()).slice(0, 200)}`);
            } catch (error) {
                log(`chunk attempt ${attempt} failed:`, (error as Error).message);
                if (++failures > 15) throw new Error("too many failed chunks; rerun to resume the saved session");
                await new Promise((res) => setTimeout(res, 5000 * attempt));
                const where = await askOffset().catch(() => null);
                if (where?.done) { result = where.body; ok = true; } else if (where) { offset = where.offset; break; }
            }
        }
        if (!ok && !result) { if (offset >= size) throw new Error("upload did not finish"); continue; }
        log(`uploaded ${Math.min(offset, size)} / ${size} bytes (${Math.round(100 * Math.min(offset, size) / size)}%)`);
    }
} finally { closeSync(fd); }

const videoId: string = result.id;
if (!videoId) throw new Error("upload finished but returned no video id");
const posted = {videoId, url: `https://www.youtube.com/watch?v=${videoId}`, title, at: new Date().toISOString()};
writeFileSync(POSTED, JSON.stringify(posted, null, 2) + "\n");
log("UPLOADED", posted.url);
const thumbOk = await setThumbnail(videoId);
log("state", JSON.stringify(await describeVideo(videoId)), `thumbnail=${thumbOk}`);
