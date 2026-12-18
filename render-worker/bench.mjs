#!/usr/bin/env node
/**
 * The cloud render bench (lane RENDER-CLOUD, the ~$5 GPU test): the same few animals and moments filmed by the repo's own
 * scripts on this machine, with the world read and the Ark's clock PINNED (so the Mac and the cloud draw the same scene),
 * nothing uploaded to the Ark's buckets (--dry). Prints one JSON line per step and writes results.json; with BENCH_GCS the
 * inputs are read from, and the pictures and films written to, gs://$BENCH_GCS/test/ (metadata-server token, plain REST).
 *
 *   node render-worker/bench.mjs                      all steps
 *   BENCH_STEPS=selftest,stills node render-worker/bench.mjs
 * Env: BENCH_GCS (bucket), BENCH_NAME (label of this variant, e.g. l4-egl), BENCH_SET (default test/bench/bench-set.json),
 *      BENCH_STILLS (default 4), BENCH_CLIPS (default 2), BENCH_MOMENTS (default 2), ARK_GL, plus the script's own env.
 */
import {spawn} from "node:child_process";
import {existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const name = process.env.BENCH_NAME || "local";
const bucket = process.env.BENCH_GCS || "";
const work = process.env.BENCH_DIR || path.join("/work", "bench", name);
const steps = (process.env.BENCH_STEPS || "selftest,stills,clips,moments").split(",");
mkdirSync(work, {recursive: true});
const results = {name, gl: process.env.ARK_GL || "default", sha: process.env.GIT_SHA || null, steps: []};
const emit = (o) => console.log(JSON.stringify({bench: name, ...o}));

async function token() {
    const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", {headers: {"Metadata-Flavor": "Google"}});
    return (await r.json()).access_token;
}
async function gcsGet(objectName, file) {
    const r = await fetch(`https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(objectName)}?alt=media`, {headers: {Authorization: `Bearer ${await token()}`}});
    if (!r.ok) throw new Error(`gcs get ${objectName} ${r.status}`);
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}
async function gcsPut(file, objectName, type) {
    const r = await fetch(`https://storage.googleapis.com/upload/storage/v1/b/${bucket}/o?uploadType=media&name=${encodeURIComponent(objectName)}`, {method: "POST", headers: {Authorization: `Bearer ${await token()}`, "Content-Type": type}, body: readFileSync(file)});
    if (!r.ok) throw new Error(`gcs put ${objectName} ${r.status}`);
}
function run(args, extraEnv = {}) {
    return new Promise((resolve) => {
        const t0 = Date.now();
        const child = spawn(process.execPath, args, {cwd: root, env: {...process.env, ...extraEnv}, stdio: ["ignore", "pipe", "pipe"]});
        let out = "";
        let err = "";
        child.stdout.on("data", (c) => { out += c; });
        child.stderr.on("data", (c) => { err += c; });
        child.on("close", (code) => resolve({code, out, err, s: (Date.now() - t0) / 1000}));
    });
}
const mem = () => process.memoryUsage().rss;

try {
    let set = null;
    if (bucket) {
        await gcsGet(process.env.BENCH_SET || "test/bench/bench-set.json", path.join(work, "bench-set.json"));
        await gcsGet("test/bench/voyage.json", path.join(work, "voyage.json"));
    } else {
        for (const f of ["bench-set.json", "voyage.json"]) if (!existsSync(path.join(work, f))) throw new Error(`no ${f} in ${work}`);
    }
    set = JSON.parse(readFileSync(path.join(work, "bench-set.json"), "utf8"));
    const voyage = path.join(work, "voyage.json");
    const common = ["--dry", "--voyage", voyage, "--at", String(set.at)];
    emit({step: "start", animals: set.animals.length, moments: set.moments.length, at: set.at, gl: results.gl});

    if (steps.includes("selftest")) {
        const r = await run(["render-worker/selftest.mjs"]);
        let parsed = null;
        try { parsed = JSON.parse(r.out.trim().split("\n").pop()); } catch { /* keep raw */ }
        results.steps.push({step: "selftest", seconds: r.s, code: r.code, info: parsed, err: r.err.slice(-300)});
        emit({step: "selftest", code: r.code, seconds: r.s, info: parsed, err: r.code ? r.err.slice(-400) : undefined});
    }

    if (steps.includes("stills")) {
        const n = Number(process.env.BENCH_STILLS || 4);
        const picks = set.animals.slice(0, n).map((a) => `${a.voyage_animal_id}:${a.capture_id}:self`).join(",");
        const out = path.join(work, "stills");
        mkdirSync(out, {recursive: true});
        const r = await run(["scripts/ark-snaps/shoot.mjs", "--only", picks, "--out", out, ...common, "--keep-tries"]);
        let summary = null;
        try { summary = JSON.parse(readFileSync(path.join(out, "summary.json"), "utf8")); } catch { /* none */ }
        const stills = (summary?.made ?? []).map((m) => ({animal: m.voyage_animal_id.slice(0, 8), bytes: m.bytes, shoot_ms: m.shoot_ms, hidden: m.hidden, angle: m.angle}));
        results.steps.push({step: "stills", wallSeconds: r.s, code: r.code, mountMs: summary?.mountMs ?? null, made: stills, skipped: summary?.skipped ?? null});
        emit({step: "stills", code: r.code, wallSeconds: r.s, mountMs: summary?.mountMs ?? null, made: stills, skipped: summary?.skipped ?? null, err: r.code ? r.err.slice(-400) : undefined});
        for (const f of readdirSync(out).filter((x) => x.endsWith(".jpg") && !x.endsWith("-raw.jpg"))) if (bucket) await gcsPut(path.join(out, f), `test/out/${name}/stills/${f}`, "image/jpeg");
    }

    if (steps.includes("clips")) {
        const n = Number(process.env.BENCH_CLIPS || 2);
        const picks = set.animals.slice(0, n).map((a) => `${a.voyage_animal_id}:${a.capture_id}:clip`).join(",");
        const out = path.join(work, "clips");
        mkdirSync(out, {recursive: true});
        const r = await run(["scripts/ark-snaps/shoot.mjs", "--only", picks, "--out", out, ...common]);
        let summary = null;
        try { summary = JSON.parse(readFileSync(path.join(out, "summary.json"), "utf8")); } catch { /* none */ }
        const clips = (summary?.made ?? []).map((m) => ({animal: m.voyage_animal_id.slice(0, 8), bytes: m.bytes, seconds: m.seconds, seen: m.seen, shoot_ms: m.shoot_ms}));
        results.steps.push({step: "clips", wallSeconds: r.s, code: r.code, mountMs: summary?.mountMs ?? null, made: clips, skipped: summary?.skipped ?? null});
        emit({step: "clips", code: r.code, wallSeconds: r.s, mountMs: summary?.mountMs ?? null, made: clips, skipped: summary?.skipped ?? null, err: r.code ? r.err.slice(-400) : undefined});
        for (const f of readdirSync(out).filter((x) => x.endsWith(".mp4") || (x.endsWith(".jpg") && !x.endsWith("-raw.jpg")))) if (bucket) await gcsPut(path.join(out, f), `test/out/${name}/clips/${f}`, f.endsWith(".mp4") ? "video/mp4" : "image/jpeg");
    }

    if (steps.includes("moments") && set.moments.length) {
        const n = Number(process.env.BENCH_MOMENTS || 2);
        const ids = set.moments.slice(0, n).map((m) => m.id).join(",");
        const out = path.join(work, "moments");
        mkdirSync(out, {recursive: true});
        const r = await run(["scripts/ark-moment-clips/record.mjs", "--only", ids, "--out", out, ...common, "--shadow"], {ARK_RENDER_HOME: path.join(work, "home")});
        let summary = null;
        try { summary = JSON.parse(readFileSync(path.join(out, "summary.json"), "utf8")); } catch { /* none */ }
        const made = (summary?.made ?? []).map((m) => ({name: m.name, bytes: m.bytes, seconds: m.seconds, seen: m.seen, visible: m.visible, ms: m.ms}));
        results.steps.push({step: "moments", wallSeconds: r.s, code: r.code, mountMs: summary?.mountMs ?? null, made, skipped: summary?.skipped ?? null});
        emit({step: "moments", code: r.code, wallSeconds: r.s, mountMs: summary?.mountMs ?? null, made, skipped: summary?.skipped ?? null, err: r.code ? r.err.slice(-400) : undefined});
        for (const f of readdirSync(out).filter((x) => x.endsWith(".mp4") || x.endsWith(".jpg"))) if (bucket) await gcsPut(path.join(out, f), `test/out/${name}/moments/${f}`, f.endsWith(".mp4") ? "video/mp4" : "image/jpeg");
    }
    results.peakRssMb = Math.round(mem() / 1048576);
} catch (error) {
    results.error = String(error).slice(0, 500);
    emit({step: "error", error: results.error});
}
writeFileSync(path.join(work, "results.json"), JSON.stringify(results, null, 2));
if (bucket) await gcsPut(path.join(work, "results.json"), `test/out/${name}/results.json`, "application/json").catch((e) => emit({step: "upload_failed", error: String(e)}));
emit({step: "done", ok: !results.error});
process.exit(results.error ? 1 : 0);
