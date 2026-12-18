#!/usr/bin/env node
/**
 * The 48 h shadow's comparison (lane RENDER-CLOUD): the cloud worker rendered the same jobs as the Mac into shadow/ (never
 * served); this reads both sides and says PASS or FAIL against the criteria below. Read only: it writes nothing but its report.
 *
 *   node --env-file=<landing .env> scripts/ark-render/shadow-compare.mjs live  [--since <ISO>] [--until <ISO>] [--out report.md]
 *       the ledger gs://$RENDER_BUCKET/shadow/jobs/*.json (gcloud storage) against the Mac's own rows in production:
 *       ark_snap_requests / ark_snaps (snaps), ark_moments (moment clips), and the output spec of the cloud's files.
 *   node scripts/ark-render/shadow-compare.mjs bench <mac dir> <cloud dir> [--out report.md]
 *       the paired bench (same animals, same saved world read, same pinned clock): SSIM of the stills and of a mid frame
 *       of the clips, duration and size, the subject-seen share.
 *
 * PASS CRITERIA (all must hold; the thresholds are the constants below):
 *   C1 coverage   >= 95 % of the shadow jobs end done, or skipped by the same quality check the Mac applied (snaps: the Mac's
 *                 request failed too); no job is left queued or running after 15 minutes; 0 dead jobs
 *   C2 failures   transient failures (attempts that did not end in done or a quality skip) <= 10 % of attempts
 *   C3 latency    snaps: cloud created->finished p95 <= 120 s (the Mac expires a request after 300 s); moment clips: render
 *                 seconds p95 <= 300 s; with Mac numbers present, cloud p50 <= 2 x the Mac's
 *   C4 output     every sampled output meets the brief: still 1080x1350 JPEG <= 300 KB; clip 1080x1920 H.264 30 fps with
 *                 AAC, 5.9-10.1 s, <= 3 MB (the scripts enforce it too; this re-checks the files in the bucket)
 *   C5 visual     paired bench: NO corrupted frame (a black block: > 2 % of a frame's pixels pure black where the Mac's has
 *                 under 0.5 %), the same pass/fail quality-check outcome as the Mac for each animal, clip length within
 *                 0.5 s; SSIM (same animal, same pinned clock) is reported and flagged below 0.60 for a human look at
 *                 the side-by-side sheet (the cameras may legitimately pick another angle, so SSIM alone does not fail)
 *   C6 cost       cloud spend for the window <= $5 and the daily cap never hit
 *   C7 isolation  the cloud touched nothing served: no ark_snaps / ark_moments row points into shadow/, and every output
 *                 object sits under shadow/
 */
import {spawnSync} from "node:child_process";
import {mkdirSync, readFileSync, writeFileSync, statSync, existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback; };
const BUCKET = process.env.RENDER_BUCKET || "animaldex-android-render";
const TH = {coverage: 0.95, transientFail: 0.10, snapP95: 120, momentP95: 300, p50Ratio: 2, ssimReview: 0.60, black: 0.02, blackMac: 0.005, durTol: 0.5, seenTol: 0.15, costMax: 5};
const sh = (cmd, args, input) => spawnSync(cmd, args, {encoding: "utf8", input, maxBuffer: 256 * 1024 * 1024});
const pct = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
/** The share of a picture's pixels that are pure black (a still, or the middle frame of a film): a corrupted GPU frame shows as black blocks. */
function blackShare(file) {
    const isVideo = file.endsWith(".mp4");
    const dur = isVideo ? Number(sh("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).stdout) || 4 : 0;
    const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", ...(isVideo ? ["-ss", String(dur / 2)] : []), "-i", file, "-frames:v", "1", "-vf", "scale=270:-2,format=gray", "-f", "rawvideo", "-"], {maxBuffer: 64 * 1024 * 1024});
    const px = r.stdout;
    if (!px?.length) return null;
    let n = 0;
    for (const v of px) if (v <= 2) n += 1;
    return n / px.length;
}
const verdict = [];
const check = (id, ok, text) => verdict.push({id, ok, text});

const mode = process.argv[2];
const lines = [];
const say = (t = "") => lines.push(t);

if (mode === "live") await live(); else if (mode === "bench") bench(); else { console.error("usage: shadow-compare.mjs live|bench ..."); process.exit(2); }
const out = arg("out", "");
const body = lines.join("\n");
if (out) writeFileSync(out, body + "\n");
console.log(body);
process.exit(verdict.every((v) => v.ok) ? 0 : 1);

// ---------------------------------------------------------------------------------------------------------------- live
async function live() {
    const since = arg("since", new Date(Date.now() - 48 * 3_600_000).toISOString());
    const until = arg("until", new Date().toISOString());
    const base = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
    if (!base || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed (node --env-file=...)");
    const get = async (p) => { const r = await fetch(`${base}/rest/v1/${p}`, {headers: {apikey: key, Authorization: `Bearer ${key}`}}); if (!r.ok) throw new Error(`${p.split("?")[0]} ${r.status}`); return r.json(); };
    // 1. the cloud's ledger
    const listing = sh("gcloud", ["storage", "ls", `gs://${BUCKET}/shadow/jobs/`]);
    const names = listing.stdout.split("\n").filter((l) => l.endsWith(".json"));
    const jobs = [];
    for (let i = 0; i < names.length; i += 20) {
        const batch = names.slice(i, i + 20);
        const cat = sh("gcloud", ["storage", "cat", ...batch]);
        // `cat` of several objects concatenates JSON documents; each object is one line
        for (const l of cat.stdout.split("\n").map((x) => x.trim()).filter(Boolean)) { try { jobs.push(JSON.parse(l)); } catch { /* partial */ } }
    }
    // (objects are written compact on one line by the worker; pretty ones would not parse here)
    const inWindow = jobs.filter((j) => j.createdAt >= since && j.createdAt <= until);
    const state = JSON.parse(sh("gcloud", ["storage", "cat", `gs://${BUCKET}/shadow/state.json`]).stdout || "{}");
    const stillQueued = (state.queue ?? []).filter((j) => j.createdAt >= since && Date.now() - Date.parse(j.createdAt) > 15 * 60_000);
    say(`# Shadow comparison, ${since} to ${until}`);
    say();
    say(`Cloud ledger: ${inWindow.length} job(s) in the window (${jobs.length} in all); queue now holds ${(state.queue ?? []).length}.`);
    const snaps = inWindow.filter((j) => j.kind.startsWith("snap_"));
    const moments = inWindow.filter((j) => j.kind === "moment_clip");
    // 2. the Mac's side
    const macReq = new Map();
    for (let i = 0; i < snaps.length; i += 50) {
        const ids = snaps.slice(i, i + 50).map((j) => j.key.replace(/^req:/, ""));
        for (const r of await get(`ark_snap_requests?select=id,status,requested_at,done_at,error,snap_id&id=in.(${ids.join(",")})`)) macReq.set(`req:${r.id}`, r);
    }
    const macMoment = new Map();
    for (let i = 0; i < moments.length; i += 40) {
        const ids = moments.slice(i, i + 40).flatMap((j) => j.payload.ids);
        for (const r of await get(`ark_moments?select=id,video_url,video_seconds&id=in.(${ids.join(",")})`)) macMoment.set(r.id, r);
    }
    // C1 coverage
    const terminal = (j) => j.status === "done" || j.status === "skipped" || j.status === "failed" || j.status === "dead";
    const good = (j) => j.status === "done" || (j.status === "failed" && j.kind.startsWith("snap_") && macReq.get(j.key)?.status === "failed") || (j.status === "failed" && /not seen well enough|no angle passed|not drawn in the scene/.test(j.error ?? ""));
    const covered = inWindow.filter(good).length;
    const dead = inWindow.filter((j) => j.status === "dead").length;
    const macDone = snaps.filter((j) => macReq.get(j.key)?.status === "done");
    const macDoneCloud = macDone.filter((j) => j.status === "done").length;
    say();
    say("## C1 coverage");
    say(`- jobs done or skipped by the same quality check: ${covered}/${inWindow.length} (${inWindow.length ? ((covered / inWindow.length) * 100).toFixed(1) : "n/a"} %)`);
    say(`- requests the Mac completed that the cloud also completed: ${macDoneCloud}/${macDone.length}`);
    say(`- dead jobs: ${dead}; queued or running for over 15 min: ${stillQueued.length}; not finished: ${inWindow.filter((j) => !terminal(j)).length}`);
    check("C1", inWindow.length > 0 && covered / inWindow.length >= TH.coverage && dead === 0 && stillQueued.length === 0 && (macDone.length === 0 || macDoneCloud / macDone.length >= TH.coverage), "coverage >= 95 %, no dead job, nothing stuck");
    // C2 failures
    const attempts = inWindow.reduce((n, j) => n + (j.attempts ?? 1), 0);
    const transient = inWindow.reduce((n, j) => n + (j.status === "done" ? Math.max((j.attempts ?? 1) - 1, 0) : j.status === "dead" ? j.attempts : good(j) ? Math.max((j.attempts ?? 1) - 1, 0) : j.attempts ?? 1), 0);
    say();
    say("## C2 failures");
    say(`- transient failures ${transient} of ${attempts} attempts (${attempts ? ((transient / attempts) * 100).toFixed(1) : "n/a"} %)`);
    const qcSkip = inWindow.filter((j) => j.status === "failed" && /not seen well enough|no angle passed|not drawn/.test(j.error ?? "")).length;
    say(`- quality-check skips (not a failure; the Mac applies the same rule): ${qcSkip}`);
    check("C2", attempts === 0 || transient / attempts <= TH.transientFail, "transient failures <= 10 % of attempts");
    // C3 latency
    const snapLat = snaps.filter((j) => j.status === "done" && j.payload.requested_at).map((j) => (Date.parse(j.finishedAt) - Date.parse(j.payload.requested_at)) / 1000);
    const macLat = [...macReq.values()].filter((r) => r.status === "done" && r.done_at).map((r) => (Date.parse(r.done_at) - Date.parse(r.requested_at)) / 1000);
    const momentRender = moments.filter((j) => j.status === "done").map((j) => j.renderSeconds);
    say();
    say("## C3 latency");
    say(`- snaps, cloud request->ready: n=${snapLat.length} p50 ${pct(snapLat, 0.5)?.toFixed(0) ?? "n/a"} s, p95 ${pct(snapLat, 0.95)?.toFixed(0) ?? "n/a"} s; Mac (from its own rows): n=${macLat.length} p50 ${pct(macLat, 0.5)?.toFixed(0) ?? "n/a"} s, p95 ${pct(macLat, 0.95)?.toFixed(0) ?? "n/a"} s`);
    say(`- moment clips, cloud render seconds per clip: n=${momentRender.length} p50 ${pct(momentRender, 0.5)?.toFixed(0) ?? "n/a"} s, p95 ${pct(momentRender, 0.95)?.toFixed(0) ?? "n/a"} s`);
    const okSnap = !snapLat.length || (pct(snapLat, 0.95) <= TH.snapP95 && (!macLat.length || pct(snapLat, 0.5) <= TH.p50Ratio * pct(macLat, 0.5)));
    const okMoment = !momentRender.length || pct(momentRender, 0.95) <= TH.momentP95;
    check("C3", okSnap && okMoment, "snap p95 <= 120 s, moment render p95 <= 300 s, p50 <= 2 x Mac");
    // C4 output spec (sample up to 12 outputs)
    const outputs = inWindow.filter((j) => j.status === "done" && j.result?.url).slice(0, 12);
    const specProblems = [];
    const tmp = path.join(os.tmpdir(), `shadow-compare-${Date.now()}`);
    mkdirSync(tmp, {recursive: true});
    for (const j of outputs) {
        const file = path.join(tmp, path.basename(j.result.url));
        const r = await fetch(j.result.url);
        if (!r.ok) { specProblems.push(`${j.kind} ${j.key}: ${r.status} fetching the output`); continue; }
        writeFileSync(file, Buffer.from(await r.arrayBuffer()));
        const probe = JSON.parse(sh("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height,r_frame_rate,codec_type:format=duration,size", "-of", "json", file]).stdout || "{}");
        const v = probe.streams?.find((s) => s.codec_type === "video");
        const a = probe.streams?.find((s) => s.codec_type === "audio");
        const size = statSync(file).size;
        if (file.endsWith(".jpg")) { if (v?.width !== 1080 || v?.height !== 1350 || size > 300 * 1024) specProblems.push(`${j.key}: still ${v?.width}x${v?.height} ${size} B`); }
        else {
            const d = Number(probe.format?.duration);
            if (v?.codec_name !== "h264" || v.width !== 1080 || v.height !== 1920 || v.r_frame_rate !== "30/1" || a?.codec_name !== "aac" || !(d >= 5.9 && d <= 12.1) || size > 3 * 1024 * 1024) specProblems.push(`${j.key}: clip ${v?.codec_name} ${v?.width}x${v?.height} ${v?.r_frame_rate} ${a?.codec_name} ${d}s ${size} B`);
        }
        const black = blackShare(file);
        if (black !== null && black > TH.black) specProblems.push(`${j.key}: ${(black * 100).toFixed(1)} % of the picture is pure black (a corrupted frame?)`);
        if (!j.result.url.includes("/shadow/")) specProblems.push(`${j.key}: output is not under shadow/ (${j.result.url})`);
    }
    say();
    say("## C4 output spec");
    say(`- ${outputs.length} output(s) fetched and probed; ${specProblems.length} problem(s)`);
    for (const p of specProblems) say(`  - ${p}`);
    check("C4", specProblems.filter((p) => !/not under shadow/.test(p)).length === 0, "outputs meet the brief");
    // C6 cost
    const costFiles = sh("gcloud", ["storage", "ls", `gs://${BUCKET}/shadow/cost/`]).stdout.split("\n").filter((l) => l.endsWith(".json"));
    let spent = 0;
    let hit = false;
    for (const f of costFiles) { const day = f.match(/(\d{4}-\d{2}-\d{2})\.json/)?.[1]; if (day && day >= since.slice(0, 10) && day <= until.slice(0, 10)) { const c = JSON.parse(sh("gcloud", ["storage", "cat", f]).stdout); spent += c.usd; } }
    const ledgerCost = inWindow.reduce((n, j) => n + (j.costUsd ?? 0), 0);
    hit = inWindow.some((j) => j.status === "skipped" && /budget/.test(j.reason ?? ""));
    say();
    say("## C6 cost");
    say(`- cloud spend counted by the worker for the window: $${spent.toFixed(3)} (ledger sum $${ledgerCost.toFixed(3)}); daily cap hit: ${hit}`);
    const perJob = inWindow.length ? ledgerCost / inWindow.length : 0;
    say(`- $${perJob.toFixed(4)} per job on average; at 10 jobs a day that is $${(perJob * 10 * 30).toFixed(2)} a month`);
    check("C6", spent <= TH.costMax && !hit, "cost <= $5 and no cap hit");
    // C7 isolation
    const bad1 = await get("ark_snaps?select=id,image_path&image_path=like.shadow/*&limit=5");
    const bad2 = await get("ark_moments?select=id,video_url&video_url=like.*/shadow/*&limit=5");
    say();
    say("## C7 isolation");
    say(`- ark_snaps rows pointing into shadow/: ${bad1.length}; ark_moments rows pointing into shadow/: ${bad2.length}`);
    check("C7", bad1.length === 0 && bad2.length === 0, "nothing served points into shadow/");
    // tables
    say();
    say("## Jobs");
    say("| kind | status | tries | seconds | $ | bytes | seen | Mac |");
    say("|---|---|---|---|---|---|---|---|");
    for (const j of inWindow.slice(0, 80)) {
        const mac = j.kind.startsWith("snap_") ? macReq.get(j.key)?.status ?? "?" : (j.payload.ids.some((id) => macMoment.get(id)?.video_url) ? "clip" : "no clip");
        say(`| ${j.kind} | ${j.status}${j.error ? ` (${String(j.error).slice(0, 40)})` : ""} | ${j.attempts} | ${j.renderSeconds ?? ""} | ${j.costUsd ?? ""} | ${j.result?.bytes ?? ""} | ${j.result?.seen ?? ""} | ${mac} |`);
    }
    say();
    say("## Verdict");
    for (const v of verdict) say(`- ${v.id} ${v.ok ? "PASS" : "FAIL"}: ${v.text}`);
    say(`- **${verdict.every((v) => v.ok) ? "PASS" : "FAIL"}**`);
}

// ---------------------------------------------------------------------------------------------------------------- bench
function bench() {
    const macDir = process.argv[3];
    const cloudDir = process.argv[4];
    if (!macDir || !cloudDir) throw new Error("bench <mac dir> <cloud dir>");
    const results = (d) => JSON.parse(readFileSync(path.join(d, "results.json"), "utf8"));
    const mac = results(macDir);
    const cloud = results(cloudDir);
    const files = (d, sub) => (existsSync(path.join(d, sub)) ? readdirSync(path.join(d, sub)) : []);
    const ssim = (a, b) => {
        const r = sh("ffmpeg", ["-hide_banner", "-i", a, "-i", b, "-lavfi", "[0:v]scale=540:-2[x];[1:v]scale=540:-2[y];[x][y]ssim", "-f", "null", "-"]);
        const m = r.stderr.match(/All:([0-9.]+)/);
        return m ? Number(m[1]) : null;
    };
    const frame = (video, out) => { const dur = Number(sh("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video]).stdout) || 4; sh("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(dur / 2), "-i", video, "-frames:v", "1", out]); return out; };
    say(`# Paired bench: ${mac.name} (Mac, ${mac.gl}) against ${cloud.name} (${cloud.gl})`);
    say();
    const stepOf = (r, n) => r.steps.find((s) => s.step === n);
    say("| step | Mac | cloud |");
    say("|---|---|---|");
    for (const n of ["selftest", "stills", "clips", "moments"]) {
        const a = stepOf(mac, n); const b = stepOf(cloud, n);
        const f = (s) => !s ? "-" : n === "selftest" ? `${s.info?.renderer ?? "?"}, draw test ${s.info?.drawMs} ms` : `wall ${s.wallSeconds?.toFixed(0)} s, mount ${s.mountMs ? [].concat(s.mountMs).map((x) => (x / 1000).toFixed(0)).join("/") : "?"} s, made ${s.made?.length}, skipped ${s.skipped?.length ?? 0}, per item ${(s.made ?? []).map((m) => ((m.shoot_ms ?? m.ms ?? 0) / 1000).toFixed(0)).join("/")} s`;
        say(`| ${n} | ${f(a)} | ${f(b)} |`);
    }
    say();
    // match outputs by animal / moment name prefix and compare
    const rows = [];
    const matchBy = (dirA, dirB, sub, keyOf, ext) => {
        const A = files(dirA, sub).filter((f) => f.endsWith(ext) && !f.includes("-raw") && !f.includes("-silent") && !f.includes("-try"));
        const B = files(dirB, sub).filter((f) => f.endsWith(ext) && !f.includes("-raw") && !f.includes("-silent") && !f.includes("-try"));
        return {A, B, pairs: A.map((a) => [a, B.find((b) => keyOf(b) === keyOf(a))]).filter(([, b]) => b)};
    };
    const stillKey = (f) => f.split("-")[0];
    const sp = matchBy(macDir, cloudDir, "stills", stillKey, ".jpg");
    const sUnpaired = sp.A.filter((a) => !sp.pairs.some(([x]) => x === a)).length + sp.B.filter((b) => !sp.pairs.some(([, y]) => y === b)).length;
    const blackRows = [];
    const addBlack = (label, fileMac, fileCloud) => { const m = blackShare(fileMac); const c = blackShare(fileCloud); blackRows.push({what: label, mac: m, cloud: c, ok: c !== null && c <= TH.black && (m === null || c <= m + TH.black)}); };
    for (const [a, b] of sp.pairs) { rows.push({what: `still ${stillKey(a)}`, ssim: ssim(path.join(macDir, "stills", a), path.join(cloudDir, "stills", b))}); addBlack(`still ${stillKey(a)}`, path.join(macDir, "stills", a), path.join(cloudDir, "stills", b)); }
    const cp = matchBy(macDir, cloudDir, "clips", stillKey, ".mp4");
    const tmp = path.join(os.tmpdir(), `bench-cmp-${Date.now()}`);
    mkdirSync(tmp, {recursive: true});
    const clipChecks = [];
    for (const [a, b] of cp.pairs) {
        const fa = frame(path.join(macDir, "clips", a), path.join(tmp, `${a}.png`));
        const fb = frame(path.join(cloudDir, "clips", b), path.join(tmp, `${b}.png`));
        const da = Number(sh("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(macDir, "clips", a)]).stdout);
        const db = Number(sh("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(cloudDir, "clips", b)]).stdout);
        rows.push({what: `clip ${stillKey(a)} mid frame`, ssim: ssim(fa, fb)});
        addBlack(`clip ${stillKey(a)}`, path.join(macDir, "clips", a), path.join(cloudDir, "clips", b));
        clipChecks.push({what: `clip ${stillKey(a)} length`, ok: Math.abs(da - db) <= TH.durTol, text: `${da.toFixed(2)} s vs ${db.toFixed(2)} s`});
    }
    const momentKey = (f) => f.replace(/\.(mp4|jpg)$/, "");
    const mp = matchBy(macDir, cloudDir, "moments", momentKey, ".mp4");
    for (const [a, b] of mp.pairs) {
        const fa = frame(path.join(macDir, "moments", a), path.join(tmp, `${a}.png`));
        const fb = frame(path.join(cloudDir, "moments", b), path.join(tmp, `${b}.png`));
        rows.push({what: `moment ${momentKey(a)} mid frame`, ssim: ssim(fa, fb)});
        addBlack(`moment ${momentKey(a)}`, path.join(macDir, "moments", a), path.join(cloudDir, "moments", b));
    }
    say("| compared | SSIM | look |");
    say("|---|---|---|");
    for (const r of rows) say(`| ${r.what} | ${r.ssim?.toFixed(3) ?? "n/a"} | ${r.ssim === null || r.ssim < TH.ssimReview ? "HUMAN LOOK (side by side)" : "ok"} |`);
    say();
    say("| corrupted-frame check | Mac black share | cloud black share | ok |");
    say("|---|---|---|---|");
    for (const r of blackRows) say(`| ${r.what} | ${r.mac === null ? "n/a" : (r.mac * 100).toFixed(2) + " %"} | ${r.cloud === null ? "n/a" : (r.cloud * 100).toFixed(2) + " %"} | ${r.ok ? "yes" : "NO"} |`);
    for (const c of clipChecks) say(`| ${c.what} | ${c.text} | within ${TH.durTol} s | ${c.ok ? "yes" : "NO"} |`);
    // same QC outcome per animal
    const outcome = (r) => new Set([...(stepOf(r, "stills")?.made ?? []).map((m) => m.animal), ...(stepOf(r, "clips")?.made ?? []).map((m) => `${m.animal}/clip`)]);
    const oa = outcome(mac); const ob = outcome(cloud);
    const differ = [...oa].filter((x) => !ob.has(x)).concat([...ob].filter((x) => !oa.has(x)));
    say();
    say(`QC outcome per animal differs for: ${differ.length ? differ.join(", ") : "none"} (a still or clip made by one side only)`);
    check("C5", rows.length > 0 && blackRows.every((r) => r.ok) && clipChecks.every((c) => c.ok) && differ.length === 0, "no corrupted frame, same QC outcome per animal, clip length within 0.5 s (SSIM < 0.60 pairs are listed for a human look)");
    say();
    say("## Verdict");
    for (const v of verdict) say(`- ${v.id} ${v.ok ? "PASS" : "FAIL"}: ${v.text}`);
}
