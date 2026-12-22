// DAILY-STORY-SAFE (owner 2026-12-22): retitles already-posted YouTube Shorts whose title is a film's own name (the fake-trailer
// pattern) to the homage form "<Film>: But It's <the animals>", and sets the altered-or-synthetic disclosure on them. Title only:
// the description, tags, category and languages are read back and sent unchanged; nothing is deleted or re-uploaded.
// The YouTube token comes from the landing lib (getFreshConnection); tokens are never printed. videos.update needs the youtube
// (or youtube.force-ssl) scope: the stored connection (oauth.ts: youtube.upload + readonly) answers 403 insufficientPermissions
// until YouTube is reconnected with it; --list and the dry run work with today's scopes.
//
//   cd /Users/lennybeadle/AnimalDex-work/social-queue/runtime/landing
//   node_modules/.bin/tsx --tsconfig scripts/tsconfig.scripts.json --env-file=.env --env-file=.env.local \
//       <repo>/scripts/ark-autocontent/queue/retitle-shorts.mts --list
//   ... retitle-shorts.mts --plan <plan.json> [--apply] [--label]
//
//   --list    the channel's uploads: id, title, published, madeForKids, containsSyntheticMedia
//   --plan    [{"videoId": "...", "title": "new title"}]; without --apply it prints what would change
//   --label   also set status.containsSyntheticMedia true (the rest of the status read back and kept)
// Every change is appended to social-queue/logs/retitle-<day>.jsonl (before and after).
import {appendFileSync, readFileSync} from "node:fs";

const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const has = (n: string) => process.argv.includes(`--${n}`);
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);
const LOG = `/Users/lennybeadle/AnimalDex-work/social-queue/logs/retitle-${new Date().toISOString().slice(0, 10)}.jsonl`;

const {getFreshConnection} = await import("@/lib/social/oauth");
const token = async () => (await getFreshConnection("youtube")).accessToken;
async function api(url: string, init: RequestInit = {}) {
    const response = await fetch(url, {...init, headers: {Authorization: `Bearer ${await token()}`, "Content-Type": "application/json", ...(init.headers ?? {})}});
    const text = await response.text();
    let body: any = null; try { body = text ? JSON.parse(text) : null; } catch { body = null; }
    if (!response.ok) throw new Error(`${url.split("?")[0]} ${response.status}: ${text.slice(0, 300)}`);
    return body;
}
const API = "https://www.googleapis.com/youtube/v3";

if (has("list")) {
    const ch = await api(`${API}/channels?part=snippet,contentDetails&mine=true`);
    const uploads = ch.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
    log("channel", ch.items?.[0]?.snippet?.title);
    let page: string | undefined;
    const ids: string[] = [];
    do {
        const list = await api(`${API}/playlistItems?part=contentDetails&maxResults=50&playlistId=${uploads}${page ? `&pageToken=${page}` : ""}`);
        ids.push(...(list.items ?? []).map((i: any) => i.contentDetails.videoId));
        page = list.nextPageToken;
    } while (page);
    for (let i = 0; i < ids.length; i += 50) {
        const v = await api(`${API}/videos?part=snippet,status&id=${ids.slice(i, i + 50).join(",")}`);
        for (const x of v.items ?? []) console.log(JSON.stringify({id: x.id, title: x.snippet.title, published: x.snippet.publishedAt.slice(0, 10), madeForKids: x.status.madeForKids, synthetic: x.status.containsSyntheticMedia ?? null, privacy: x.status.privacyStatus}));
    }
    process.exit(0);
}

const planFile = arg("plan");
if (!planFile) throw new Error("usage: --list | --plan <plan.json> [--apply] [--label]");
const plan = JSON.parse(readFileSync(planFile, "utf8")) as {videoId: string; title: string}[];
const apply = has("apply");
for (const p of plan) {
    if (!p.videoId || !p.title || p.title.length > 100 || /[<>]/.test(p.title)) throw new Error(`bad plan row ${JSON.stringify(p)}`);
    const v = (await api(`${API}/videos?part=snippet,status&id=${p.videoId}`)).items?.[0];
    if (!v) { log("NOT FOUND", p.videoId); continue; }
    const before = {title: v.snippet.title, synthetic: v.status.containsSyntheticMedia ?? null, madeForKids: v.status.madeForKids};
    const needTitle = v.snippet.title !== p.title;
    const needLabel = has("label") && v.status.containsSyntheticMedia !== true;
    log(`${p.videoId}: "${before.title}" -> "${p.title}"${needTitle ? "" : " (already)"}${has("label") ? `; synthetic ${before.synthetic} -> true${needLabel ? "" : " (already)"}` : ""}${apply ? "" : " [dry run]"}`);
    if (!apply || (!needTitle && !needLabel)) continue;
    if (needTitle) {
        const s = v.snippet;
        const snippet = {title: p.title, description: s.description, categoryId: s.categoryId, ...(s.tags ? {tags: s.tags} : {}), ...(s.defaultLanguage ? {defaultLanguage: s.defaultLanguage} : {}), ...(s.defaultAudioLanguage ? {defaultAudioLanguage: s.defaultAudioLanguage} : {})};
        await api(`${API}/videos?part=snippet`, {method: "PUT", body: JSON.stringify({id: p.videoId, snippet})});
    }
    if (needLabel) {
        const st = v.status;
        const status = {privacyStatus: st.privacyStatus, embeddable: st.embeddable, license: st.license, publicStatsViewable: st.publicStatsViewable, selfDeclaredMadeForKids: st.madeForKids === true, containsSyntheticMedia: true};
        await api(`${API}/videos?part=status`, {method: "PUT", body: JSON.stringify({id: p.videoId, status})});
    }
    const w = (await api(`${API}/videos?part=snippet,status&id=${p.videoId}`)).items?.[0];
    const after = {title: w.snippet.title, synthetic: w.status.containsSyntheticMedia ?? null, madeForKids: w.status.madeForKids, description_unchanged: w.snippet.description === v.snippet.description};
    appendFileSync(LOG, JSON.stringify({at: new Date().toISOString(), videoId: p.videoId, before, after}) + "\n");
    log("  done:", JSON.stringify(after));
}
