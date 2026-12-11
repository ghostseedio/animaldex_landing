/**
 * A death's clip (lane C34-DEATHCLIPS, owner 12-10: "the video isn't showing the last dying moments of the sparrowhawk").
 * An extinction used to get a wide shot of its zone, filmed after the death, so the animal was never in it. Now, in order:
 *
 *   1. REPLAY: the death itself, at its own time. The scene can act any event of the public log again (V2 replay,
 *      `src/ark-scene/replay/README.md`): the clock pinned to the event, the last animal brought in from the record (a
 *      stand-in for whoever is gone now), the live layers fed the record (the dying act: it weakens where it stood, goes
 *      over onto its side, lies still; or the meal that ended the kind: the hunter's approach and catch). That is the
 *      same act every viewer of /ark had at that moment: the place and the pose are pure functions of the shared clock
 *      and the event. `scripts/ark-replay-shots.mjs` films it; the clip is cut from it so it ENDS on the last of the act
 *      (the body lying still; the catch), before the replay's own cut and pull-back to the zone.
 *   2. MEMORIAL: no replay (the record holds no death or meal for it, e.g. a clutch eaten in its nest; or the replay did
 *      not keep the animal in the picture): the newest earlier clip of that same animal (its arrival, its young…).
 *      Its moment's words (drawn by the apps) say it died; nothing burned into this clip says this is the death.
 *   3. ICON: its species' icon art on the extinction's plain tint, a slow push in. Never a landscape without the animal.
 *
 * No paid API calls. The replay needs the event in the public log (`/api/ark/events`) and a GPU (as record.mjs).
 */
import {spawn} from "node:child_process";
import {copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from "node:fs";
import path from "node:path";

const ENCODE = ["-an", "-c:v", "libx264", "-preset", "slow", "-crf", "23", "-maxrate", "2400k", "-bufsize", "4800k", "-pix_fmt", "yuv420p", "-profile:v", "high", "-r", "30", "-movflags", "+faststart"];
/** The extinction's flat tint (`ark-moment-post.tsx` zoneTint). */
const EXTINCTION_TINT = "0x101413";
/** The longest death clip (s): the start is trimmed, never the end. */
const LONGEST = 12;
const SHORTEST = 6;

function run(command, args, {quiet = true} = {}) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {stdio: ["ignore", "pipe", "pipe"]});
        let text = "";
        let err = "";
        child.stdout.on("data", (chunk) => {
            text += chunk;
            if (!quiet) process.stdout.write(chunk);
        });
        child.stderr.on("data", (chunk) => (err += chunk));
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve(text) : reject(new Error(`${path.basename(command)} exited ${code}: ${(err || text).trim().slice(-400)}`))));
    });
}

async function seconds(file) {
    return Number(JSON.parse(await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", file])).format.duration);
}

/**
 * The part of a replay to keep, from its summary entry: a hunt (a predator in the cast) from just before its act (the
 * approach) through the catch; a dying act from once it is under way to the replay's cut ("to the body's last minutes",
 * then a pull-back where a small body is lost) or the act's end. With the harness's `track` (who was drawn when), the
 * clip also ends a beat after the last one was last drawn (an eaten one is gone once caught: the clip must not run on
 * over empty ground), and the last one must be drawn in most of what is kept. Null when it was not kept in the picture.
 */
export function replayWindow(entry) {
    const marks = entry?.marks;
    const report = entry?.report;
    if (!marks || !report?.acted) return null;
    const cast = entry.plan?.cast ?? [];
    const last = cast.find((c) => c.role === "last");
    let seen = last ? report.seen?.[last.id]?.shown ?? 0 : 0;
    if (seen < 70) return null;
    const hunt = cast.some((c) => c.role === "predator");
    const cut = (report.cuts ?? []).map((c) => c.at).filter((t) => t > marks.act).sort((a, b) => a - b)[0];
    let end = Math.min(cut !== undefined ? cut - 0.1 : marks.actEnd, marks.actEnd, marks.total - 0.1);
    let start = hunt ? Math.max(marks.act - 0.5, 0) : marks.act + 1.5;
    // (A hunt ends on the catch: after it the scene shows the meal (its red pool spreading) or the hunter leaving.)
    if (hunt) end = Math.min(end, marks.act + 6.5);
    // The samples at which one of the cast was drawn (its running count went up since the sample before).
    const track = Array.isArray(entry.track) ? entry.track : [];
    const drawnOf = (id) => {
        const out = [];
        for (let i = 1; i < track.length; i++) {
            const [t, now] = track[i];
            const before = track[i - 1][1];
            if (id && now[id] && before[id]) out.push([t, now[id][1] > before[id][1]]);
        }
        return out;
    };
    const drawn = drawnOf(last?.id);
    if (drawn.length) {
        const shownAt = drawn.filter(([t, on]) => on && t >= start).map(([t]) => t);
        if (!shownAt.length) return null;
        // (Ends a beat after it was last drawn: the hunter on its catch, or the body lying still.)
        end = Math.min(end, shownAt[shownAt.length - 1] + (hunt ? 1.5 : 0.3));
        start = Math.max(start, end - LONGEST);
        // A dying act: the last one drawn in most of the clip. A hunt: the hunter is (the prey is not counted while the
        // shot holds the chase's lead), and the prey is drawn in it at least once (checked above).
        const gate = hunt ? drawnOf(cast.find((c) => c.role === "predator")?.id) : drawn;
        const inside = gate.filter(([t]) => t >= start && t <= end);
        seen = inside.length ? Math.round((inside.filter(([, on]) => on).length / inside.length) * 100) : 0;
        if (seen < 60) return null;
    }
    start = Math.max(start, end - LONGEST);
    // (A hunt that ends quickly keeps more of the approach rather than fall under the shortest clip.)
    if (end - start < SHORTEST && hunt) start = Math.max(end - SHORTEST, 0);
    if (end - start < SHORTEST) return null;
    return {start: Math.round(start * 100) / 100, end: Math.round(end * 100) / 100, hunt, seen};
}

/**
 * @param o.eventId   the extinction's voyage event
 * @param o.voyageJson  this run's saved `/api/ark/voyage`
 * @returns {{file, poster, source: "replay"|"memorial"|"icon", why, window?, from?}}
 */
export async function deathClip({root, site, rest, out, name, eventId, voyageJson, speciesProfileId, log}) {
    const file = path.join(out, `${name}.mp4`);
    const poster = path.join(out, `${name}.jpg`);
    const [event] = await rest(`voyage_events?select=id,at,kind,payload,species_profile_id&id=eq.${Number(eventId)}`);
    const lastId = event?.payload?.lastAnimalId ?? null;
    const notes = [];

    // 1. The replay of the death itself.
    if (event) {
        try {
            const dir = path.join(out, `.replay-${eventId}`);
            mkdirSync(dir, {recursive: true});
            copyFileSync(voyageJson, path.join(dir, "voyage.json"));
            const since = new Date(Date.parse(event.at) - 10 * 60_000).toISOString();
            const response = await fetch(`${site}/api/ark/events?since=${encodeURIComponent(since)}`, {headers: {"User-Agent": "AnimalDex-ark-moment-clips"}});
            if (!response.ok) throw new Error(`/api/ark/events ${response.status}`);
            writeFileSync(path.join(dir, "events.json"), Buffer.from(await response.arrayBuffer()));
            await run(process.execPath, [path.join(root, "scripts/ark-replay-shots.mjs"), "--data", dir, "--out", dir, "--events", String(eventId), "--width", "1080", "--height", "1920", "--step", "1"]);
            const summary = JSON.parse(readFileSync(path.join(dir, `summary-${eventId}.json`), "utf8"));
            const entry = summary.events.find((e) => e.kind === "extinct" && e.marks);
            const window = replayWindow(entry);
            const raw = entry ? path.join(dir, `${entry.name}.mp4`) : null;
            if (window && raw && existsSync(raw)) {
                await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(window.start), "-to", String(window.end), "-i", raw, ...ENCODE, file]);
                // (The poster: the hunt's catch, or the dying act a third of the way in, the animal still on its feet.)
                const at = window.hunt ? Math.min(window.start + 6.5, window.end - 0.5) : window.start + (window.end - window.start) * 0.3;
                await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(at), "-i", raw, "-frames:v", "1", "-q:v", "4", poster]);
                log(`  death: the replay of event ${eventId}, ${window.start}–${window.end} s (${window.hunt ? "the hunt that ended it" : "its dying act"}; the animal drawn ${window.seen}%)`);
                // (The hunter's page slug: its real call goes in the clip's sound, sound.mjs.)
                const predatorSlug = window.hunt ? entry.plan?.cast?.find((c) => c.role === "predator")?.slug ?? null : null;
                return {file, poster, source: "replay", why: window.hunt ? "the hunt that ended its kind" : "its last moments", window, predatorSlug};
            }
            notes.push(entry ? `the replay did not keep it in the picture (${JSON.stringify(entry.report?.seen ?? {})})` : `no replay: ${(summary.errors?.[0] ?? "the event could not be prepared").toString().slice(0, 160)}`);
        } catch (error) {
            notes.push(`replay failed: ${error instanceof Error ? error.message.slice(0, 200) : error}`);
        }
    } else notes.push(`event ${eventId} not found`);

    // 2. A memorial: the newest earlier clip of that same animal.
    if (lastId) {
        const [earlier] = await rest(`ark_moments?select=id,kind,happened_at,video_url,poster_url&subject_animal_id=eq.${lastId}&video_url=not.is.null&kind=neq.extinction&order=happened_at.desc&limit=1`);
        if (earlier?.video_url) {
            try {
                for (const [url, local] of [[earlier.video_url, file], [earlier.poster_url, poster]]) {
                    if (!url) continue;
                    const response = await fetch(url);
                    if (!response.ok) throw new Error(`${url.split("/").pop()} ${response.status}`);
                    writeFileSync(local, Buffer.from(await response.arrayBuffer()));
                }
                if (!earlier.poster_url) await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", "2", "-i", file, "-frames:v", "1", "-q:v", "4", poster]);
                log(`  death: ${notes.join("; ")}; a memorial: its ${earlier.kind} clip of ${earlier.happened_at.slice(0, 16)}`);
                return {file, poster, source: "memorial", why: notes.join("; "), from: {moment: earlier.id, kind: earlier.kind, at: earlier.happened_at}};
            } catch (error) {
                notes.push(`memorial failed: ${error instanceof Error ? error.message : error}`);
            }
        } else notes.push("no earlier clip of it");
    }

    // 3. Its species' icon art.
    const [species] = await rest(`species_profiles?select=landing_page_slug,normalized_identity_key&id=eq.${speciesProfileId ?? event?.species_profile_id}`);
    const slug = species?.landing_page_slug?.trim() || species?.normalized_identity_key?.trim();
    if (!slug) throw new Error(`${notes.join("; ")}; and no species slug for its icon`);
    const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
    let art = null;
    for (const url of [`${supabaseUrl}/storage/v1/object/public/animals/${encodeURIComponent(slug)}.webp`, `${site}/api/species-artwork/${encodeURIComponent(slug)}?size=640`]) {
        const response = await fetch(url);
        if (response.ok && (response.headers.get("content-type") ?? "").startsWith("image/")) {
            art = Buffer.from(await response.arrayBuffer());
            break;
        }
    }
    if (!art) throw new Error(`${notes.join("; ")}; and no icon art for ${slug}`);
    const icon = path.join(out, `${name}-icon`);
    writeFileSync(icon, art);
    // 8 s: the icon (760 px wide) a little above the middle (the post's words sit at the bottom), pushed in 6%.
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=${EXTINCTION_TINT}:s=1080x1920:r=30:d=8`, "-i", icon,
        "-filter_complex", "[1:v]scale=760:-1,format=rgba[ic];[0:v][ic]overlay=(W-w)/2:(H-h)/2-200,scale=iw*(1+0.06*t/8):-1:eval=frame,crop=1080:1920,setsar=1,fps=30[v]",
        "-map", "[v]", "-t", "8", ...ENCODE, file]);
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", "1", "-i", file, "-frames:v", "1", "-q:v", "4", poster]);
    log(`  death: ${notes.join("; ")}; its species' icon art (${slug})`);
    return {file, poster, source: "icon", why: notes.join("; ")};
}

export {seconds as clipSeconds};
