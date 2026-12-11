#!/usr/bin/env node
/**
 * A contact sheet of mini stories (C34-MINISTORY), for the owner's approval: one row per story, one frame per beat of the
 * social version (setup, tension, the moment, the lesson card) and the Discover version's frame at the moment, with the
 * story's words under the row.
 *
 *   node scripts/ark-ministory-sheet.mjs <dir with summary.json> [out.jpg]
 */
import {execFileSync} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

const dir = path.resolve(process.argv[2] ?? ".");
const out = path.resolve(process.argv[3] ?? path.join(dir, "contact-sheet.jpg"));
const summary = JSON.parse(readFileSync(path.join(dir, "summary.json"), "utf8"));
const W = 270;
const H = 480;
const GAP = 12;
const TEXT = 150;
const tmp = mkdtempSync(path.join(os.tmpdir(), "ministory-sheet-"));
const frame = (video, at, file) => {
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", at.toFixed(2), "-i", video, "-frames:v", "1", "-vf", `scale=${W}:${H}`, "-q:v", "3", file]);
    return file;
};
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const rows = [];
for (const [i, made] of summary.made.entries()) {
    const meta = JSON.parse(readFileSync(made.video.replace(/\.mp4$/, ".json"), "utf8"));
    const t = meta.story.timeline;
    const mid = (beat) => {
        const cue = t.cues.find((c) => c.beat === beat);
        // (Inside the beat's first subtitle, past its fade in: not on a change of subtitle.)
        return cue ? cue.start + Math.min(1.2, (cue.stop - cue.start) / 3) : 1;
    };
    const shots = [
        frame(made.video, mid("setup"), path.join(tmp, `${i}-a.jpg`)),
        frame(made.video, mid("tension"), path.join(tmp, `${i}-b.jpg`)),
        frame(made.video, mid("moment"), path.join(tmp, `${i}-c.jpg`)),
        frame(made.video, Math.min(t.cardAt + 1.6, t.total - 0.2), path.join(tmp, `${i}-d.jpg`)),
        frame(made.discover, mid("moment"), path.join(tmp, `${i}-e.jpg`))
    ];
    const width = shots.length * (W + GAP) + GAP;
    const words = [
        `${made.species} · ${made.type} · ${made.seconds.toFixed(1)} s · voice ${made.voice}${made.smoothed ? " · words smoothed" : ""} · on screen ${made.onScreen === null ? "?" : `${Math.round(made.onScreen * 100)}%`} · Discover ${made.discoverMB} MB (last frame)`,
        ...made.lines,
        made.lesson ?? "(no lesson)"
    ];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${TEXT}"><rect width="100%" height="100%" fill="#111"/>${words.map((w, n) => `<text x="${GAP}" y="${24 + n * 24}" font-family="Helvetica" font-size="${n === 0 ? 17 : 16}" fill="${n === 0 ? "#A7F432" : "#eee"}">${esc(w)}</text>`).join("")}</svg>`;
    const row = await sharp({create: {width, height: H + GAP * 2 + TEXT, channels: 3, background: "#111"}})
        .composite([...shots.map((file, n) => ({input: file, left: GAP + n * (W + GAP), top: GAP})), {input: Buffer.from(svg), left: 0, top: H + GAP * 2}])
        .png().toBuffer();
    rows.push(row);
}
const rowHeight = H + GAP * 2 + TEXT;
const width = 5 * (W + GAP) + GAP;
const header = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="44"><rect width="100%" height="100%" fill="#000"/><text x="${GAP}" y="30" font-family="Helvetica" font-size="20" fill="#fff">Ark mini stories · social: setup · tension · moment · lesson card │ Discover (no words)</text></svg>`);
await sharp({create: {width, height: 44 + rows.length * rowHeight, channels: 3, background: "#000"}})
    .composite([{input: header, left: 0, top: 0}, ...rows.map((input, n) => ({input, left: 0, top: 44 + n * rowHeight}))])
    .jpeg({quality: 86}).toFile(out);
rmSync(tmp, {recursive: true, force: true});
console.log(out);
