#!/usr/bin/env node
/**
 * CLOUD-RENDER: one staged film from its parts (`stage.mjs --part <shots>`, each run on its own machine).
 *
 *   node scripts/ark-story-director/stage-stitch.mjs --out <dir> --direction <direction.json> <part dir> [<part dir> ...]
 *
 * Every part ran the same world from the top and captured only its own shots, so the frames do not overlap: they are put
 * together as they are (no frame is re-encoded before the film's one encode), and the film is encoded with the exact
 * command a whole `stage.mjs` run uses. Writes what a whole run writes: <out>/frames/, film.mp4, stage-qc.json,
 * screens.json, shots.json, plus qc-cache.jsonl and shot-cache.json, so a later `stage.mjs --reuse` on the Mac keeps
 * these shots and re-films only what changed.
 */
import {spawnSync} from "node:child_process";
import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import path from "node:path";

const FPS = 30;
const argv = process.argv.slice(2);
const opt = (name) => {
    const at = argv.indexOf(`--${name}`);
    if (at < 0) return null;
    const v = argv[at + 1];
    argv.splice(at, 2);
    return v;
};
const out = path.resolve(opt("out") ?? "");
const direction = JSON.parse(readFileSync(path.resolve(opt("direction") ?? ""), "utf8"));
const parts = argv.map((p) => path.resolve(p));
if (!parts.length) throw new Error("no part dirs");
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const metas = parts.map((p) => ({dir: p, ...JSON.parse(readFileSync(path.join(p, "part.json"), "utf8"))}));
const nFrames = metas[0].nFrames;
const code = metas[0].code;
for (const m of metas) {
    if (m.nFrames !== nFrames) throw new Error(`${m.dir}: ${m.nFrames} frames, the first part has ${nFrames}`);
    if (m.code !== code) throw new Error(`${m.dir}: stage code ${m.code}, the first part ran ${code} (parts of one film must run one code)`);
}
const shots = direction.shots.map((s, i) => ({...s, i}));
const want = shots.filter((s) => s.t0 < nFrames / FPS).map((s) => s.i);
const owner = {};
for (const m of metas) for (const i of m.part) {
    if (owner[i] !== undefined) throw new Error(`shot ${i} is in two parts`);
    owner[i] = m.dir;
}
const lost = want.filter((i) => owner[i] === undefined);
if (lost.length) throw new Error(`no part filmed shot(s) ${lost.join(", ")}`);

// ---- frames: each part's own, as they are
const frames = path.join(out, "frames");
rmSync(frames, {recursive: true, force: true});
mkdirSync(frames, {recursive: true});
let copied = 0;
for (const m of metas) {
    for (const f of readdirSync(path.join(m.dir, "frames"))) {
        if (!f.endsWith(".jpg")) continue;
        if (existsSync(path.join(frames, f))) throw new Error(`frame ${f} is in two parts`);
        copyFileSync(path.join(m.dir, "frames", f), path.join(frames, f));
        copied++;
    }
}
const gaps = [];
for (let f = 0; f < nFrames; f++) if (!existsSync(path.join(frames, `${String(f).padStart(5, "0")}.jpg`))) gaps.push(f);
if (gaps.length) throw new Error(`${gaps.length} frame(s) missing, first ${gaps.slice(0, 5).join(", ")}`);
log(`frames: ${copied} from ${metas.length} part(s)`);

// ---- per-frame rows (the last pass's row of a frame wins, as in a whole run)
const qcRows = [];
let passes = 0;
for (const m of metas) {
    passes = Math.max(passes, m.passes);
    for (let p = 1; p <= m.passes; p++) {
        const file = path.join(m.dir, `qc-pass${p}.jsonl`);
        if (!existsSync(file)) continue;
        for (const r of readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((x) => JSON.parse(x))) if (r.captured && m.part.includes(r.shot)) qcRows[r.f] = r;
    }
}
writeFileSync(path.join(out, "qc-cache.jsonl"), qcRows.filter(Boolean).map((r) => JSON.stringify(r)).join("\n") + "\n");

// ---- the checks and fixes
const report = [];
const fixes = Object.fromEntries(shots.map((s) => [s.i, {}]));
let pass = 0;
for (const m of metas) {
    const qc = JSON.parse(readFileSync(path.join(m.dir, "stage-qc.json"), "utf8"));
    pass = Math.max(pass, qc.pass ?? 0);
    for (const r of qc.shots ?? []) if (m.part.includes(r.i)) report.push(r);
    for (const i of m.part) fixes[i] = m.fixes?.[i] ?? qc.fixes?.[i] ?? {};
}
report.sort((a, b) => a.i - b.i);
writeFileSync(path.join(out, "stage-qc.json"), JSON.stringify({pass, fixes, shots: report}, null, 1));
writeFileSync(path.join(out, "shot-cache.json"), JSON.stringify({nFrames, code, hashes: metas[0].hashes}, null, 1));
writeFileSync(path.join(out, "screens.json"), JSON.stringify({fps: FPS, frames: Array.from({length: Math.max(qcRows.length, 0)}, (_, f) => qcRows[f]).map((r) => r ? Object.fromEntries(Object.entries(r.cast).map(([k, c]) => [k, c.head && Math.abs(c.head[0]) < 1 && Math.abs(c.head[1]) < 1 && c.head[2] < 1 ? [c.head[0], c.head[1]] : null])) : null)}));
writeFileSync(path.join(out, "shots.json"), JSON.stringify(shots.map((s) => ({...s, fix: fixes[s.i]})), null, 1));

// ---- the film: the whole run's own encode
const enc = spawnSync("ffmpeg", ["-y", "-v", "error", "-framerate", String(FPS), "-i", path.join(frames, "%05d.jpg"), "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", path.join(out, "film.mp4")], {stdio: "inherit"});
if (enc.status !== 0) throw new Error("encode failed");
const bad = report.filter((r) => !r.ok);
for (const r of report) log(`  shot ${r.i} ${r.kind} ${r.on} ${r.t0}-${r.t1}: ${r.ok ? "ok" : "FAIL " + (r.problems ?? []).join("; ")}`);
log(`film: ${path.join(out, "film.mp4")} (${nFrames} frames, ${report.length - bad.length}/${report.length} shots pass)`);
