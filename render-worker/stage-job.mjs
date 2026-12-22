#!/usr/bin/env node
/**
 * CLOUD-RENDER: one task of a staged-film render on Cloud Run (job `ark-stage-render`, NVIDIA L4, asia-southeast1).
 *
 * `cloud-render.sh` (on the Mac, ~/AnimalDex-work/render-cloud/bin/) uploads the units to
 * gs://<bucket>/<STAGE_JOB>/units/<unit>/ and a plan to gs://<bucket>/<STAGE_JOB>/plan.json:
 *
 *   {args: ["--aspect", "16:9", ...], units: {<unit>: {parts: [[0,1,2],[3,4]] | null}}, tasks: [[{unit, part: <n>|null}], ...]}
 *
 * Task CLOUD_RUN_TASK_INDEX films its list in order with the repo's own `stage.mjs` (a part: `--part <shots>`), uploads
 * the result to <STAGE_JOB>/out/<unit>/ (a whole unit: film.mp4 + its json) or <STAGE_JOB>/parts/<unit>/<n>/ (a part:
 * frames + json), and the task that finishes a unit's last part stitches it (`stage-stitch.mjs`, the one encode) into
 * <STAGE_JOB>/out/<unit>/. Progress goes to <STAGE_JOB>/status/task-<i>.json every 20 s.
 */
import {spawn} from "node:child_process";
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from "node:fs";
import {mkdir, writeFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUCKET = process.env.RENDER_BUCKET || "animaldex-android-render";
const JOB = (process.env.STAGE_JOB || "").replace(/^\/+|\/+$/g, "");
const TASK = Number(process.env.CLOUD_RUN_TASK_INDEX || 0);
const WORK = process.env.ARK_RENDER_HOME || "/work";
if (!/^stage\/[A-Za-z0-9._-]+$/.test(JOB)) throw new Error(`STAGE_JOB must be stage/<id>, got ${JOB || "(empty)"}`);
const say = (event, extra = {}) => console.log(JSON.stringify({event, task: TASK, job: JOB, ...extra}));

// ------------------------------------------------------------------ Cloud Storage (the job's own service account)
let token = null;
async function gToken() {
    if (token && token.until > Date.now() + 60_000) return token.value;
    const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", {headers: {"Metadata-Flavor": "Google"}});
    if (!r.ok) throw new Error(`metadata token ${r.status}`);
    const j = await r.json();
    token = {value: j.access_token, until: Date.now() + j.expires_in * 1000};
    return token.value;
}
async function retry(what, fn, tries = 5) {
    for (let i = 1; ; i++) {
        try {
            return await fn();
        } catch (e) {
            if (i >= tries) throw new Error(`${what}: ${e.message}`);
            await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
        }
    }
}
const O = (name) => `https://storage.googleapis.com/storage/v1/b/${BUCKET}/o/${encodeURIComponent(name)}`;
async function gList(prefix) {
    const names = [];
    let pageToken = "";
    do {
        const r = await retry(`list ${prefix}`, async () => {
            const x = await fetch(`https://storage.googleapis.com/storage/v1/b/${BUCKET}/o?prefix=${encodeURIComponent(prefix)}&fields=items(name),nextPageToken&maxResults=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`, {headers: {Authorization: `Bearer ${await gToken()}`}});
            if (!x.ok) throw new Error(`${x.status}`);
            return x.json();
        });
        for (const it of r.items ?? []) names.push(it.name);
        pageToken = r.nextPageToken ?? "";
    } while (pageToken);
    return names;
}
async function gGet(name, file) {
    await retry(`get ${name}`, async () => {
        const x = await fetch(`${O(name)}?alt=media`, {headers: {Authorization: `Bearer ${await gToken()}`}});
        if (!x.ok) throw new Error(`${x.status}`);
        await mkdir(path.dirname(file), {recursive: true});
        await writeFile(file, Buffer.from(await x.arrayBuffer()));
    });
}
async function gPut(name, body, type = "application/octet-stream", extra = "") {
    return retry(`put ${name}`, async () => {
        const x = await fetch(`https://storage.googleapis.com/upload/storage/v1/b/${BUCKET}/o?uploadType=media&name=${encodeURIComponent(name)}${extra}`, {method: "POST", headers: {Authorization: `Bearer ${await gToken()}`, "Content-Type": type}, body});
        if (x.status === 412) return false;
        if (!x.ok) throw new Error(`${x.status} ${(await x.text()).slice(0, 200)}`);
        return true;
    });
}
const putFile = (name, file) => gPut(name, readFileSync(file), file.endsWith(".mp4") ? "video/mp4" : file.endsWith(".json") ? "application/json" : file.endsWith(".jpg") ? "image/jpeg" : "application/octet-stream");
async function pool(items, n, fn) {
    let at = 0;
    await Promise.all(Array.from({length: Math.min(n, items.length)}, async () => {
        while (at < items.length) await fn(items[at++]);
    }));
}
async function getTree(prefix, dir) {
    const names = await gList(prefix);
    await pool(names, 24, (n) => gGet(n, path.join(dir, n.slice(prefix.length))));
    return names.length;
}
async function putTree(dir, prefix, filter = () => true) {
    const files = [];
    const walk = (d) => {
        for (const f of readdirSync(d)) {
            const p = path.join(d, f);
            if (statSync(p).isDirectory()) walk(p);
            else if (filter(path.relative(dir, p))) files.push(p);
        }
    };
    walk(dir);
    await pool(files, 24, (p) => putFile(`${prefix}${path.relative(dir, p)}`, p));
    return files.length;
}

// ------------------------------------------------------------------ progress
const status = {task: TASK, started: new Date().toISOString(), items: [], now: null, frame: null, of: null, pass: null, done: false, failed: []};
let statusDirty = true;
async function pushStatus(force = false) {
    if (!statusDirty && !force) return;
    statusDirty = false;
    await gPut(`${JOB}/status/task-${TASK}.json`, JSON.stringify({...status, at: new Date().toISOString()}), "application/json").catch(() => undefined);
}
const ticker = setInterval(() => void pushStatus(), 20_000);

function run(cmd, args, logFile) {
    return new Promise((resolve) => {
        const child = spawn(cmd, args, {cwd: root, stdio: ["ignore", "pipe", "pipe"], env: process.env});
        const lines = [];
        const onData = (buf) => {
            const text = buf.toString();
            process.stdout.write(text);
            lines.push(text);
            const m = [...text.matchAll(/frame (\d+)\/(\d+)/g)].pop();
            if (m) {
                status.frame = Number(m[1]);
                status.of = Number(m[2]);
                statusDirty = true;
            }
            const p = [...text.matchAll(/ pass (\d+)/g)].pop();
            if (p) {
                status.pass = Number(p[1]);
                statusDirty = true;
            }
        };
        child.stdout.on("data", onData);
        child.stderr.on("data", onData);
        child.on("close", (code) => {
            writeFileSync(logFile, lines.join(""));
            resolve(code);
        });
    });
}

// ------------------------------------------------------------------ the work
const plan = JSON.parse(await (async () => {
    const f = path.join(WORK, "plan.json");
    await gGet(`${JOB}/plan.json`, f);
    return readFileSync(f, "utf8");
})());
const mine = plan.tasks[TASK] ?? [];
say("task_start", {items: mine.length});
const have = new Set();
async function unitDir(unit) {
    const d = path.join(WORK, "units", unit);
    if (!have.has(unit)) {
        rmSync(d, {recursive: true, force: true});
        const n = await getTree(`${JOB}/units/${unit}/`, d);
        if (!n || !existsSync(path.join(d, "direction.json"))) throw new Error(`unit ${unit}: nothing uploaded (or no direction.json)`);
        have.add(unit);
    }
    return d;
}

let failures = 0;
for (const item of mine) {
    const {unit, part} = item;
    const shots = part === null || part === undefined ? null : plan.units[unit].parts[part];
    const label = shots ? `${unit} part ${part} (shots ${shots.join(",")})` : unit;
    status.now = label;
    status.frame = status.of = status.pass = null;
    statusDirty = true;
    await pushStatus(true);
    const t0 = Date.now();
    try {
        const d = await unitDir(unit);
        const out = path.join(WORK, "out", unit, shots ? `part-${part}` : "whole");
        rmSync(out, {recursive: true, force: true});
        mkdirSync(out, {recursive: true});
        const args = ["scripts/ark-story-director/stage.mjs", "--render", d, "--direction", path.join(d, "direction.json"), "--out", out, ...(plan.args ?? []), ...(shots ? ["--part", shots.join(",")] : [])];
        say("item_start", {unit, part, args: args.slice(1)});
        const code = await run("node", args, path.join(WORK, `log-${unit}-${part ?? "whole"}.txt`));
        await putFile(`${JOB}/logs/${unit}-${part ?? "whole"}.txt`, path.join(WORK, `log-${unit}-${part ?? "whole"}.txt`));
        if (code !== 0) throw new Error(`stage.mjs exited ${code}`);
        if (!shots) {
            const n = await putTree(out, `${JOB}/out/${unit}/`, (rel) => !rel.startsWith("frames/") || plan.frames === true);
            say("item_done", {unit, seconds: (Date.now() - t0) / 1000, files: n});
            rmSync(out, {recursive: true, force: true});
        } else {
            const n = await putTree(out, `${JOB}/parts/${unit}/${part}/`);
            await gPut(`${JOB}/parts/${unit}/done-${part}`, "1", "text/plain");
            rmSync(out, {recursive: true, force: true});
            say("part_done", {unit, part, seconds: (Date.now() - t0) / 1000, files: n});
            // (the task that uploads a unit's last part stitches it: a create-only lock decides between two that finish at once)
            const need = plan.units[unit].parts.length;
            const done = (await gList(`${JOB}/parts/${unit}/done-`)).length;
            if (done >= need && (await gPut(`${JOB}/parts/${unit}/stitch.lock`, String(TASK), "text/plain", "&ifGenerationMatch=0"))) {
                status.now = `${unit}: stitching ${need} parts`;
                await pushStatus(true);
                const pdir = path.join(WORK, "parts", unit);
                rmSync(pdir, {recursive: true, force: true});
                await getTree(`${JOB}/parts/${unit}/`, pdir);
                const sdir = path.join(WORK, "out", unit, "stitched");
                rmSync(sdir, {recursive: true, force: true});
                mkdirSync(sdir, {recursive: true});
                const sc = await run("node", ["scripts/ark-story-director/stage-stitch.mjs", "--out", sdir, "--direction", path.join(d, "direction.json"), ...plan.units[unit].parts.map((_, i) => path.join(pdir, String(i)))], path.join(WORK, `log-${unit}-stitch.txt`));
                await putFile(`${JOB}/logs/${unit}-stitch.txt`, path.join(WORK, `log-${unit}-stitch.txt`));
                if (sc !== 0) throw new Error(`stitch exited ${sc}`);
                const n2 = await putTree(sdir, `${JOB}/out/${unit}/`, (rel) => !rel.startsWith("frames/") || plan.frames === true);
                say("stitch_done", {unit, files: n2});
                rmSync(pdir, {recursive: true, force: true});
            }
        }
        status.items.push({label, ok: true, seconds: Math.round((Date.now() - t0) / 1000)});
    } catch (e) {
        failures++;
        say("item_failed", {unit, part, error: String(e?.message ?? e).slice(0, 500)});
        status.items.push({label, ok: false, seconds: Math.round((Date.now() - t0) / 1000), error: String(e?.message ?? e).slice(0, 300)});
        status.failed.push(label);
    }
    statusDirty = true;
    await pushStatus(true);
}
status.now = null;
status.done = true;
clearInterval(ticker);
await pushStatus(true);
say("task_done", {failures});
process.exit(failures ? 1 : 0);
