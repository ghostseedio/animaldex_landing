#!/usr/bin/env node
// Adds finished videos to a daily queue (social-queue/<queue>/NNN-<slug>/). Generalised copy of tools/enqueue.mjs
// (lane C34-AUTOCONTENT): --queue ark-story (default) | app-promo.
//
//   node enqueue-q.mjs [--queue app-promo] <dir> <slug> [<slug> ...]
//
// For each slug it copies <slug>_9x16.mp4 + its poster, and writes caption.json with the TikTok / Instagram /
// YouTube Shorts captions taken from <slug>/captions.md. The film's credit line ("Music: ...") must be in every
// platform's caption (CREDITS.md says each captions.md carries it); if a caption lacks it, it is appended.
// The number prefix is one past the highest used in ark-story/ and ark-story-posted/, so new items post last.
// Refuses a slug that is already queued or posted.
import {copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import path from "node:path";

const ROOT = "/Users/lennybeadle/AnimalDex-work/social-queue";
const args = process.argv.slice(2);
let Q = "ark-story";
if (args[0] === "--queue") { Q = args[1]; args.splice(0, 2); }
if (!/^[a-z0-9-]+$/.test(Q)) throw new Error(`bad queue name ${Q}`);
const QUEUE = `${ROOT}/${Q}`;
const POSTED = `${ROOT}/${Q}-posted`;
const KIND = {"ark-story": ["ark-mini-story", "Ark mini story", "owner 12-10: Ark mini stories post automatically, one a day"],
              "app-promo": ["app-promo", "app promo", "owner 12-10: one app promo a day, automatic (lane C34-AUTOCONTENT; first batch shown to the owner before switching on)"]}[Q]
    ?? [Q, Q, `queue ${Q}`];
const [src, ...slugs] = args;
if (!src || !slugs.length) { console.error("usage: node enqueue-q.mjs [--queue NAME] <dir> <slug> [<slug> ...]"); process.exit(2); }

const items = (dir) => existsSync(dir) ? readdirSync(dir).filter((n) => /^\d{3}-/.test(n)) : [];
const block = (md, heading, label) => {
    const start = md.indexOf(heading);
    if (start < 0) throw new Error(`no "${heading}" section`);
    let from = start;
    if (label) { from = md.indexOf(label, start); if (from < 0) throw new Error(`no "${label}" under ${heading}`); }
    const open = md.indexOf("```", from);
    const close = md.indexOf("```", open + 3);
    if (open < 0 || close < 0) throw new Error(`no code block under ${heading} ${label ?? ""}`);
    return md.slice(md.indexOf("\n", open) + 1, close).trim();
};

for (const slug of slugs) {
    const all = [...items(QUEUE), ...items(POSTED)];
    if (all.some((n) => n.slice(4) === slug)) { console.error(`SKIP ${slug}: already queued or posted`); continue; }
    const dir = path.join(src, slug);
    const video = path.join(dir, `${slug}_9x16.mp4`);
    const poster = path.join(dir, `${slug}_9x16_poster.jpg`);
    for (const f of [video, poster, path.join(dir, "captions.md")]) if (!existsSync(f)) throw new Error(`missing ${f}`);
    const md = readFileSync(path.join(dir, "captions.md"), "utf8");
    const head = md.match(/^# Post captions: "(.+?)" \((.+?)\)/m);
    if (!head) throw new Error(`${slug}: captions.md has no '# Post captions: "Title" (Species)' line`);
    const [, story, species] = head;
    const captions = {
        tiktok: block(md, "## TikTok"),
        instagram: block(md, "## Instagram"),
        youtube: block(md, "## YouTube Shorts", "Description:")
    };
    const title = block(md, "## YouTube Shorts", "Title");
    if (title.length > 100) throw new Error(`${slug}: YouTube title over 100 chars`);
    const credit = captions.tiktok.split("\n").find((l) => l.startsWith("Music:"));
    if (!credit) throw new Error(`${slug}: no "Music: ..." credit line in the TikTok caption`);
    for (const p of Object.keys(captions)) if (!captions[p].includes(credit)) captions[p] += `\n\n${credit}`;
    if (!/ElevenLabs/.test(credit)) console.warn(`WARN ${slug}: credit line does not name ElevenLabs`);
    // A realistic AI-generated opener (promo.py qc.json ai_generated_opener) carries every platform's AI label
    // (coordinator 12-12): TikTok madeWithAi, YouTube containsSyntheticMedia, and the disclosure line in the captions.
    const qcFile = path.join(dir, "qc.json");
    const aiGeneratedOpener = existsSync(qcFile) && JSON.parse(readFileSync(qcFile, "utf8")).ai_generated_opener === true;
    const DISCLOSE = "Opening shot AI-generated from our own footage.";
    if (aiGeneratedOpener) for (const p of Object.keys(captions)) if (!captions[p].includes(DISCLOSE)) captions[p] += `\n\n${DISCLOSE}`;
    const duration = Number(execFileSync("/opt/homebrew/bin/ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video]).toString().trim());

    const n = all.reduce((m, name) => Math.max(m, Number(name.slice(0, 3))), 0) + 1;
    const out = path.join(QUEUE, `${String(n).padStart(3, "0")}-${slug}`);
    mkdirSync(out, {recursive: true});
    copyFileSync(video, path.join(out, `${slug}_9x16.mp4`));
    copyFileSync(poster, path.join(out, `${slug}_9x16_poster.jpg`));
    writeFileSync(path.join(out, "caption.json"), JSON.stringify({
        slug,
        kind: KIND[0],
        story,
        species,
        video: `${slug}_9x16.mp4`,
        poster: `${slug}_9x16_poster.jpg`,
        durationSeconds: Math.round(duration * 10) / 10,
        uploadName: `${slug}-9x16.mp4`,
        rowTitle: `${story} (${species}, ${KIND[1]})`,
        title,
        captions,
        credit,
        aiGeneratedOpener,
        // (an app promo is our own brand: TikTok's "Your brand" disclosure is on for it)
        tiktok: {privacyLevel: "PUBLIC_TO_EVERYONE", madeWithAi: true, allowComment: true, allowDuet: true, allowStitch: true, brandContent: false, brandOrganic: Q === "app-promo"},
        source: dir,
        approved: KIND[2],
        enqueuedAt: new Date().toISOString()
    }, null, 2) + "\n");
    console.log(`queued ${path.basename(out)} (${duration.toFixed(1)} s)`);
}
