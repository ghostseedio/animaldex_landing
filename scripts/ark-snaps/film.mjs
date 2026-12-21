/**
 * ARK-CLIPS (owner 2026-12-19, "does it ever send videos? … yes do it, start the clips now"): a short live film of an
 * owner's Ark animal for the chat and calls (request kind "clip", no event). What it is really doing now in the live Ark
 * scene, on the shooter's warm page (`shoot.mjs --watch`), not a replay and never made up.
 *
 *   1. Brought into view as for a still (`prepare`), then the still's own checks pick the camera (`snap`: the angles,
 *      hidden / small / dark band / flat shapes / soft / dark / on something drawn). No angle passes (hidden in its
 *      burrow, under the water, in the leaves): its place instead (`place`: den, water or spot, checked the same way;
 *      `sight.shown` says so, and the apps caption it "Where I am"). Never anything that is not it or its place.
 *   2. Filmed from that view (`aim` then `frame`, the moment clips' recorder): the camera follows it softly, its size held
 *      in the picture; 6 s at 30 fps, 1080×1350 (the stills' 4:5), H.264 through ffmpeg as the moment clips encode, then
 *      its real sound (its zone's soundscape and its own call, `sound.mjs`), at most 2 MB, and a poster (the first frame:
 *      the apps fade from it into the film with nothing jumping).
 *   3. A film of it where it then hid for most of the clip (walked into the bush) is filmed again as its place, when there
 *      is time; else it fails honestly (the apps say "Couldn't film it this time").
 *
 * The shooter's still ladder (`shoot.mjs`, lane SNAP-ROBUST) is not changed: this reuses its page checks by name.
 */
import {createHash} from "node:crypto";
import {spawn} from "node:child_process";
import {copyFileSync, existsSync, readFileSync, statSync, writeFileSync} from "node:fs";
import path from "node:path";
import {addSound} from "../ark-moment-clips/sound.mjs";
import {snapScene, voiceClip} from "../ark-moment-clips/voice.mjs";

export const FILM_SECONDS = 6;
export const FILM_WIDTH = 1080;
export const FILM_HEIGHT = 1350;
export const FILM_MAX_BYTES = 2 * 1024 * 1024;
const FPS = 30;
/** A film of it hidden for most of the clip is filmed again as its place only while the whole stays under this. */
const RETRY_BUDGET_MS = 26_000;
/** The still's extra angles (close, bright, alone) are tried only while the film has been under way less than this. */
const LADDER_BUDGET_MS = 16_000;

/** The place to film when it cannot be seen: in its den or burrow, under the water, else its spot. */
export function filmPlaceRung(where) {
    if (where?.below) return "den";
    if ((where?.under ?? 0) > 0.15) return "water";
    return "spot";
}

/** Whether a followed film showed it well enough: in the picture ≥ 60% of the frames, not hidden ≥ 70% of the looks. */
export function filmSeenWell({frames, seen, looked, clear}) {
    const share = frames ? seen / frames : 0;
    const visible = looked ? clear / looked : null;
    return {ok: share >= 0.6 && (visible === null || visible >= 0.7), share, visible};
}

/** The light words for a place film's sight (as `arkSnapSight` has them). */
export const filmLight = (dark) => (dark > 0.66 ? "night" : dark > 0.25 ? "dusk" : "day");

/**
 * One live film. `ctx`: the shooter's own helpers ({rpc, run, log, out, dry, youngOf, arkSnapState, removeObjects,
 * supabaseUrl, authHeaders, bucket}). Returns the entry as `shoot` does (file = poster, video = the mp4); throws why not.
 */
export async function filmLive(page, item, ctx) {
    const {rpc, run, log, out, dry, youngOf, arkSnapState, removeObjects, supabaseUrl, authHeaders, bucket} = ctx;
    const t0 = Date.now();
    const id = item.voyage_animal_id;
    const name = id.slice(0, 8);
    const ev = (fn, args) => page.evaluate(fn, args);
    try {
        await ev((t) => window.__clips.setClock?.(t), item.at ?? null).catch(() => undefined);
        // (Its young: a network blip leaves them out of the picture rather than losing the film.)
        const kids = await youngOf(id).catch(() => []);
        const withIds = kids.length ? await ev((ids) => window.__clips.juvenile(ids), kids) : [];
        await ev(() => window.__clips.snapMode(true));
        const prepared = await ev(([t, secs, o]) => window.__clips.prepare(t, secs, o), [{animalId: id, withIds, speciesProfileId: null, zone: null, wide: false}, FILM_SECONDS, {shownWait: 8000}]);
        const shot = prepared.shot;
        if (shot.mode !== "animal" || shot.subject !== id) throw new Error(`not drawn in the scene (${shot.why})`);
        const about = await ev(([a, w]) => window.__clips.about(a, w), [id, shot.with]);
        if (!about) throw new Error("gone from the scene while filmed");
        const prepMs = Date.now() - t0;

        // The camera: the still's own checked angle, else its place's.
        const pickView = async (forcePlace) => {
            if (!forcePlace) {
                // The still's own angles, then (as the still's ladder, by the real reason, while there is time) nearer and
                // lower for one hidden or small, brighter for one too dark, it alone when its young were off the picture.
                const reasons = [];
                const viewOf = (snapped) => {
                    const best = snapped.best ? snapped.tries?.[snapped.best.index] : null;
                    if (!best) reasons.push(...(snapped.tries ?? []).flatMap((t) => t.why ?? []));
                    return best ? {view: {polar: best.polar, azimuth: best.azimuth, distance: best.distance}, place: null, why: null} : null;
                };
                const first = viewOf(await ev(([a, w]) => window.__clips.snap(a, w, {}), [id, shot.with]));
                if (first) return first;
                const has = (re) => reasons.some((w) => re.test(w));
                const rungs = [
                    has(/^hidden|^small|^not in the picture/) ? {label: "close", withIds: shot.with, opts: {angles: "close"}} : null,
                    has(/^dark \d/) ? {label: "bright", withIds: shot.with, opts: {angles: "low", stops: 1.5}} : null,
                    shot.with.length && has(/^small|^too close/) ? {label: "alone", withIds: [], opts: {}} : null,
                ].filter(Boolean);
                for (const rung of rungs) {
                    if (Date.now() - t0 > LADDER_BUDGET_MS) break;
                    const found = viewOf(await ev(([a, w, o]) => window.__clips.snap(a, w, o), [id, rung.withIds, rung.opts]).catch(() => ({tries: []})));
                    if (found) {
                        log(`  film: from the ${rung.label} angle`);
                        return found;
                    }
                }
                log(`  film: no angle of it passed (${[...new Set(reasons.map((w) => w.replace(/ [0-9.]+$/, "")))].join(", ").slice(0, 200)}): its place`);
            }
            const where = await ev((a) => window.__clips.whereabouts?.(a) ?? null, id).catch(() => null);
            const rung = filmPlaceRung(where);
            for (const stops of prepared.dark > 0.5 ? [0, 1.5] : [0]) {
                const placed = await ev(([a, r, s]) => window.__clips.place?.(a, r, s) ?? {error: "no place()"}, [id, rung, stops]);
                const best = placed.best ? placed.tries?.[placed.best.index] : null;
                if (best) return {view: {polar: best.polar, azimuth: best.azimuth, distance: best.distance}, place: rung, why: null};
                if (rung !== "spot") {
                    const spot = await ev(([a, s]) => window.__clips.place?.(a, "spot", s) ?? {error: "no place()"}, [id, stops]);
                    const sBest = spot.best ? spot.tries?.[spot.best.index] : null;
                    if (sBest) return {view: {polar: sBest.polar, azimuth: sBest.azimuth, distance: sBest.distance}, place: "spot", why: null};
                }
            }
            return {view: null, place: null, why: `neither it nor its place could be filmed clearly (${rung})`};
        };

        // One take from a view: frames piped to ffmpeg (the moment clips' encoder), counted for how well it was seen.
        const record = async (pick, file) => {
            const aimed = await ev(([v, s, o]) => window.__clips.aim(v, s, o), [pick.view, FILM_SECONDS, {place: pick.place}]);
            if (aimed?.error) throw new Error(`could not aim: ${aimed.error}`);
            const encoder = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-an", "-vf", `scale=${FILM_WIDTH}:${FILM_HEIGHT}:flags=lanczos`, "-c:v", "libx264", "-preset", "medium", "-crf", "24", "-maxrate", "2000k", "-bufsize", "4000k", "-pix_fmt", "yuv420p", "-profile:v", "high", "-r", String(FPS), "-movflags", "+faststart", file], {stdio: ["pipe", "ignore", "pipe"]});
            let encoderError = "";
            encoder.stderr.on("data", (chunk) => (encoderError += chunk));
            const encoded = new Promise((resolve, reject) => encoder.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}: ${encoderError.slice(-300)}`)))));
            const count = {frames: 0, seen: 0, looked: 0, clear: 0};
            const acts = new Map();
            let poster = null;
            const probes = [];
            for (;;) {
                const frame = await ev(() => window.__clips.frame(0.88));
                const bytes = Buffer.from(frame.image.slice(frame.image.indexOf(",") + 1), "base64");
                if (!encoder.stdin.write(bytes)) await new Promise((resolve) => encoder.stdin.once("drain", resolve));
                count.frames += 1;
                if (frame.seen) count.seen += 1;
                if (frame.hidden !== null && frame.hidden !== undefined) {
                    count.looked += 1;
                    if (frame.hidden <= 0.5) count.clear += 1;
                }
                if (frame.act) acts.set(frame.act, (acts.get(frame.act) ?? 0) + 1);
                if (!poster) poster = bytes;
                if (frame.probe && probes.length < 3) probes.push(frame.probe);
                if (frame.done) break;
                // CLIP-MACRO (a 2.5 mm wall spider the film lost at once): out of the picture for nearly all of its
                // first second, the take is given up there, leaving time to film its place.
                if (!pick.place && count.frames === FPS && count.seen < FPS * 0.2) {
                    count.aborted = true;
                    break;
                }
            }
            encoder.stdin.end();
            await encoded;
            return {count, acts, poster, probes};
        };

        let pick = await pickView(false);
        if (!pick.view) throw new Error(pick.why);
        const silent = path.join(out, `${name}-clip-${Date.now()}-silent.mp4`);
        const recT0 = Date.now();
        let take = await record(pick, silent);
        let check = pick.place ? {ok: true, share: 1, visible: null} : take.count.aborted ? {ok: false, share: take.count.seen / Math.max(take.count.frames, 1), visible: null} : filmSeenWell(take.count);
        if (!check.ok) {
            log(`  film: it was hidden for most of it (in the picture ${(check.share * 100).toFixed(0)}%, not hidden ${check.visible === null ? "n/a" : `${(check.visible * 100).toFixed(0)}%`}); ${JSON.stringify(take.probes.slice(0, 2))}`);
            if (Date.now() - t0 > RETRY_BUDGET_MS) throw new Error(`not seen well enough (in the picture ${(check.share * 100).toFixed(0)}%), no time to film its place`);
            await ev(() => window.__clips.end());
            await ev(([t, secs, o]) => window.__clips.prepare(t, secs, o), [{animalId: id, withIds: [], speciesProfileId: null, zone: null, wide: false}, FILM_SECONDS, {shownWait: 4000}]);
            pick = await pickView(true);
            if (!pick.view) throw new Error(pick.why);
            take = await record(pick, silent);
            check = {ok: true, share: 1, visible: null};
        }
        const recMs = Date.now() - recT0;
        await ev(() => window.__clips.end());
        const file = silent.replace(/-silent\.mp4$/, ".mp4");
        const soundT0 = Date.now();
        let sound = null;
        // CLIP-VOICES (owner 12-20: every clip has dialogue): the animal says what it is doing (voice.mjs), over its sound.
        let speech = null;
        try {
            if (about.species) speech = await voiceClip({seconds: FILM_SECONDS, scene: await snapScene({speciesId: about.species, act: about.act ?? null, zone: about.zone ?? shot.zone, dark: prepared.dark, young: pick.place ? 0 : shot.with.length, seconds: FILM_SECONDS}), out: silent.replace(/-silent\.mp4$/, "-voice"), log, clip: `snap:${id}`});
        } catch (error) {
            log(`  film: no voice (${error instanceof Error ? error.message.slice(0, 120) : error})`);
        }
        try {
            sound = await addSound({file: silent, out: file, kind: "snap", zone: about.zone ?? shot.zone, featured: pick.place ? null : about.species ?? null, other: null, death: null, seed: id, speech, log});
        } catch (error) {
            // (No soundscape: the film goes silent rather than not at all.)
            log(`  film: no sound (${error instanceof Error ? error.message.slice(0, 120) : error})`);
            copyFileSync(silent, file);
        }
        const posterFile = file.replace(/\.mp4$/, ".jpg");
        if (take.poster) writeFileSync(posterFile, take.poster);
        if (!existsSync(posterFile)) await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-frames:v", "1", "-q:v", "4", posterFile]);
        // The poster as the stills are: 1080×1350 JPEG, at most 300 KB.
        await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", posterFile, "-vf", `scale=${FILM_WIDTH}:${FILM_HEIGHT}:flags=lanczos`, "-q:v", "5", "-pix_fmt", "yuvj420p", `${posterFile}.tmp.jpg`]);
        copyFileSync(`${posterFile}.tmp.jpg`, posterFile);
        const bytes = await fitFilm(file, run, log);
        if (bytes === null) throw new Error("over 2 MB even at CRF 34");
        const probe = JSON.parse(await run("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=width,height,codec_name", "-of", "json", file]));
        const video = (probe.streams ?? []).find((s) => s.codec_name === "h264");
        if (!video || video.width !== FILM_WIDTH || video.height !== FILM_HEIGHT) throw new Error(`off-brief film: ${JSON.stringify(probe.streams)}`);
        const seconds = Math.round(Number(probe.format.duration) * 100) / 100;
        const busiest = [...take.acts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
        const drawn = await ev((a) => window.__clips.drawn(a), id).catch(() => null);
        const state = arkSnapState({...about, drawn, act: busiest ?? about.act ?? null}, {young: pick.place ? 0 : shot.with.length, dark: prepared.dark, ...(pick.place ? {sight: {light: filmLight(prepared.dark), shown: pick.place}} : {})});
        if (pick.place) delete state.pose_reads;
        const takenAt = new Date().toISOString();
        const entry = {voyage_animal_id: id, capture_id: item.capture_id, kind: "clip", file: posterFile, video: file, seconds, bytes, shown: pick.place, seen: Math.round(check.share * 100) / 100, visible: check.visible, acts: Object.fromEntries(take.acts), sound, taken_at: takenAt, world: prepared.world, state, about, prep_ms: prepMs, record_ms: recMs, sound_ms: Date.now() - soundT0, shoot_ms: Date.now() - t0, id: null, url: null};
        log(`  clip${pick.place ? ` (its ${pick.place})` : ""} ${(bytes / 1048576).toFixed(2)} MB, ${seconds} s, in ${(entry.shoot_ms / 1000).toFixed(1)} s (prepare ${(prepMs / 1000).toFixed(1)}, film ${(recMs / 1000).toFixed(1)}); seen ${(check.share * 100).toFixed(0)}%; acts ${JSON.stringify(entry.acts)}; ${JSON.stringify(state)}`);
        if (!dry) {
            const stem = `${takenAt.slice(0, 10)}/${id}-${createHash("sha1").update(`${id}|clip|${Date.now()}`).digest("hex").slice(0, 8)}`;
            // (CLIP-VOICES: the lines' word timings beside the film, same stem, for the apps' captions.)
            const upload = async (local, objectName, type) => {
                const response = await fetch(`${supabaseUrl}/storage/v1/object/${bucket}/${objectName}`, {method: "POST", headers: {...authHeaders, "Content-Type": type, "Cache-Control": "max-age=31536000", "x-upsert": "false"}, body: readFileSync(local)});
                if (!response.ok) throw new Error(`upload ${objectName} ${response.status}: ${(await response.text()).slice(0, 200)}`);
            };
            await upload(file, `${stem}.mp4`, "video/mp4");
            await upload(posterFile, `${stem}.jpg`, "image/jpeg");
            // (CLIP-CAPTIONS-UI: the caption files never cost the film. A bucket that does not take them yet, or a failed upload, leaves a film
            // without captions, like every older film; the film itself is recorded either way, as record.mjs does for its clips.)
            if (speech) {
                await upload(speech.wordsFile, `${stem}.words.json`, "application/json").catch((error) => log(`  words not uploaded: ${error.message}`));
                await upload(speech.vttFile, `${stem}.vtt`, "text/vtt").catch((error) => log(`  vtt not uploaded: ${error.message}`));
            }
            const recorded = await rpc("ark_snap_record_v1", {p_capture: item.capture_id, p_animal: id, p_taken_at: takenAt, p_image_path: `${stem}.jpg`, p_width: FILM_WIDTH, p_height: FILM_HEIGHT, p_state: state, p_kind: "clip", p_video_path: `${stem}.mp4`, p_seconds: seconds});
            entry.id = recorded?.id ?? null;
            entry.url = `${supabaseUrl}/storage/v1/object/public/${bucket}/${stem}.mp4`;
            await removeObjects(Array.isArray(recorded?.pruned) ? recorded.pruned : []);
            log(`  uploaded; clip ${entry.id}`);
        }
        return entry;
    } finally {
        await ev(() => window.__clips.end()).catch(() => undefined);
        await ev(() => window.__clips.snapMode(false)).catch(() => undefined);
    }
}

/** A film over 2 MB encoded again at a lower quality (its sound copied) until it fits; null if never. */
async function fitFilm(file, run, log) {
    if (statSync(file).size <= FILM_MAX_BYTES) return statSync(file).size;
    const smaller = file.replace(/\.mp4$/, "-fit.mp4");
    for (const crf of [27, 30, 34]) {
        await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-c:v", "libx264", "-preset", "medium", "-crf", String(crf), "-maxrate", "1600k", "-bufsize", "3200k", "-pix_fmt", "yuv420p", "-profile:v", "high", "-r", String(FPS), "-c:a", "copy", "-movflags", "+faststart", smaller]);
        if (statSync(smaller).size <= FILM_MAX_BYTES) {
            copyFileSync(smaller, file);
            log(`  film encoded again at CRF ${crf}: ${(statSync(file).size / 1048576).toFixed(2)} MB`);
            return statSync(file).size;
        }
    }
    return null;
}
