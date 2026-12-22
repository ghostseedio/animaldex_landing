/**
 * Sound for Ark moment clips (owner 12-11: "the Ark moment clips in the Discover feed should have sound"). Every sound is
 * a REAL recording already live in the `animal-chat-sounds` bucket (memory animal-chat-sounds; never synthesised, no
 * music): the moment's habitat soundscape as a quiet bed under the whole clip, and the featured species' own call at its
 * key beat (the other animal's too, e.g. the hunter in a hunt that ended a kind) when that species has its own bank.
 * A species with only a habitat bank gets the bed alone. Gentle fades, loudness normalised for a phone feed
 * (-16 LUFS with a call, -20 LUFS for a bed alone; true peak -1.5 dB), AAC 48 kHz stereo; the video stream is copied.
 *
 *   addSound({file, out, kind, zone, featured, other, death, seed, speech, log})  → {calls: [...], habitat, speech}
 *
 * CLIP-VOICES (owner 12-20: every clip has dialogue): `speech` (voice.mjs `voiceClip`) puts the animals' lines on top. The
 * bed and the calls duck under the voice (sidechain), a call that would land on a line moves to a gap long enough for it
 * (else it stays, 6 dB softer, ducked), and the mix is normalised to -16 LUFS.
 */
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, rmSync} from "node:fs";
import path from "node:path";

const BANKS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animal-chat-sounds/v1";
const CACHE = process.env.ARK_CLIPS_SOUND_CACHE || "/Users/lennybeadle/AnimalDex-work/c34r3-clips/sound-cache";
/** The 13 live habitat soundscapes (scripts/animal-sounds/data/published-habitats.csv in the app repo). */
const HABITAT_AUDIO = {
    reef: "habitat/reef/sprite-8e0e78d2.m4a", "open-ocean": "habitat/open-ocean/sprite-0809ccac.m4a", shore: "habitat/shore/sprite-9f77a0de.m4a",
    river: "habitat/river/sprite-6be9222a.m4a", pond: "habitat/pond/sprite-b8de66d4.m4a", "forest-floor": "habitat/forest-floor/sprite-d04bdf6a.m4a",
    "forest-canopy": "habitat/forest-canopy/sprite-a6e8f999.m4a", rainforest: "habitat/rainforest/sprite-124204c6.m4a",
    grassland: "habitat/grassland/sprite-5cea18c0.m4a", desert: "habitat/desert/sprite-5e750224.m4a", "snow-ice": "habitat/snow-ice/sprite-e229331d.m4a",
    cave: "habitat/cave/sprite-73c8a433.m4a",
};
/** Ark zone → habitat soundscape (mountains share grassland, as the chat banks do). */
const ZONE_HABITAT = {
    woodland: "forest-floor", rainforest: "rainforest", grassland: "grassland", desert: "desert", mountains: "grassland", polar: "snow-ice",
    wetland: "pond", river_lake: "river", seashore: "shore", coral_reef: "reef", open_ocean: "open-ocean", farm_garden: "grassland",
};
const ARRIVAL = new Set(["first_aboard", "your_first_aboard"]);

function run(command, args) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {stdio: ["ignore", "pipe", "pipe"]});
        let out = "";
        let err = "";
        child.stdout.on("data", (c) => (out += c));
        child.stderr.on("data", (c) => (err += c));
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve({out, err}) : reject(new Error(`${command} exited ${code}: ${err.trim().slice(-400)}`))));
    });
}

async function cached(url, name) {
    mkdirSync(CACHE, {recursive: true});
    const file = path.join(CACHE, name);
    if (existsSync(file)) return file;
    const response = await fetch(url, {headers: {"User-Agent": "AnimalDex-ark-moment-clips"}});
    if (!response.ok) return null;
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
    return file;
}

/** A species' own bank: {audio file, calls [[start, seconds], …]}; null when it has only a habitat bank (or none). */
export async function speciesBank(speciesProfileId) {
    if (!speciesProfileId || !/^[0-9a-f-]{36}$/.test(speciesProfileId)) return null;
    const manifestFile = path.join(CACHE, `manifest-${speciesProfileId}.json`);
    let manifest = null;
    if (existsSync(manifestFile)) manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
    else {
        const response = await fetch(`${BANKS}/${speciesProfileId}/manifest.json`, {headers: {"User-Agent": "AnimalDex-ark-moment-clips"}});
        manifest = response.ok ? await response.json() : {kind: "none"};
        mkdirSync(CACHE, {recursive: true});
        writeFileSync(manifestFile, JSON.stringify(manifest));
    }
    if (manifest?.kind !== "species" || !manifest.audio || !Array.isArray(manifest.calls) || !manifest.calls.length) return null;
    const audio = await cached(`${BANKS}/${speciesProfileId}/${manifest.audio}`, `${speciesProfileId}-${manifest.audio}`);
    return audio ? {audio, calls: manifest.calls} : null;
}

async function duration(file) {
    const {out} = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", file]);
    return Number(JSON.parse(out).format.duration);
}

/**
 * Where each call goes, from the moment's facts. `death`: {hunt, source} of an extinction's clip. Returns
 * [{bank, call index, at s, gain dB}], the bed's fade-out seconds and its level.
 */
function design({kind, featured, other, death, seconds, together}) {
    const placed = [];
    const room = (at) => seconds - at - 0.8;
    if (together) {
        // FRIENDS-TOGETHER: the lookout's own call at its warning when the warning was a call (`featured`: the lookout);
        // the helped one's call (`other`) once it is safe. No call is put where the engine had none.
        if (featured && together.call) placed.push({bank: featured, call: 0, at: Math.max(0.3, together.warnAt), gain: 0, max: 2.2});
        if (other && room(together.after) >= 1.0) placed.push({bank: other, call: 0, at: together.after, gain: -4, max: 2.0});
        return {placed, fadeOut: 1.4};
    }
    if (kind === "extinction" && death?.hunt) {
        // The hunter's call as it closes in; the prey's own call near the catch.
        if (other) placed.push({bank: other, call: 0, at: 0.4, gain: 0, max: 2.2});
        if (featured) placed.push({bank: featured, call: 0, at: Math.max(1.8, seconds - 3), gain: -2, max: 1.6});
        return {placed, fadeOut: 1.6};
    }
    if (kind === "extinction") {
        // The last of its kind: one soft call early, then the place alone, fading slowly.
        if (featured) placed.push({bank: featured, call: 0, at: 0.8, gain: -4, max: 2.6});
        return {placed, fadeOut: Math.min(3, seconds / 3)};
    }
    if (featured) {
        const first = ARRIVAL.has(kind) ? 1.0 : 0.8;
        placed.push({bank: featured, call: 0, at: first, gain: 0, max: 3.2});
        const firstEnd = first + Math.min(featured.calls[0][1], 3.2);
        const second = Math.max(4.2, firstEnd + 1.0);
        if (featured.calls.length > 1 && room(second) >= 1.0) placed.push({bank: featured, call: 1, at: second, gain: -3, max: 3.0});
    }
    if (other) placed.push({bank: other, call: 0, at: Math.max(2.4, seconds / 2), gain: -3, max: 2.0});
    return {placed, fadeOut: 1.2};
}

/**
 * Mux real sound into `file` (H.264, no audio) → `out` (same video, AAC 48 kHz stereo). `featured`/`other`: species
 * profile ids. `seed`: anything stable for the moment (picks where in the 20 s soundscape the bed starts).
 */
/** CLIP-VOICES: each call moved off the spoken lines when a gap can hold it, else softened (it is also ducked). Pure. */
export function clearOfSpeech(placed, intervals, seconds) {
    if (!intervals?.length) return placed;
    const gaps = [];
    let from = 0;
    for (const [t0, t1] of [...intervals].sort((a, b) => a[0] - b[0])) {
        if (t0 - from > 0) gaps.push([from, t0]);
        from = Math.max(from, t1);
    }
    if (seconds - from > 0) gaps.push([from, seconds - 0.3]);
    const taken = [];
    return placed.map((p) => {
        const length = Math.min(p.bank.calls[Math.min(p.call, p.bank.calls.length - 1)][1], p.max);
        const overlaps = intervals.some(([t0, t1]) => p.at < t1 && p.at + length > t0);
        if (!overlaps) return p;
        const free = gaps.find(([g0, g1]) => g1 - g0 >= Math.min(length, 1.2) + 0.1 && !taken.some(([a, b]) => g0 < b && g1 > a));
        if (free) {
            taken.push(free);
            return {...p, at: free[0] + 0.05, max: Math.min(p.max, free[1] - free[0] - 0.1)};
        }
        return {...p, gain: p.gain - 6};
    });
}

export async function addSound({file, out, kind, zone, featured, other, death, seed, together = null, speech = null, log = () => {}}) {
    const seconds = await duration(file);
    const habitat = ZONE_HABITAT[zone] ?? "grassland";
    const bed = await cached(`${BANKS}/${HABITAT_AUDIO[habitat]}`, `${habitat}.m4a`);
    if (!bed) throw new Error(`no habitat soundscape for ${habitat}`);
    const featuredBank = await speciesBank(featured);
    const otherBank = other && other !== featured ? await speciesBank(other) : null;
    const designed = design({kind, featured: featuredBank, other: otherBank, death, seconds, together});
    const fadeOut = designed.fadeOut;
    const placed = speech ? clearOfSpeech(designed.placed, speech.intervals, seconds) : designed.placed;
    const bedLength = await duration(bed);
    const hash = parseInt(createHash("sha1").update(String(seed ?? file)).digest("hex").slice(0, 8), 16);
    const bedStart = bedLength > seconds + 0.5 ? (hash % Math.floor((bedLength - seconds) * 10)) / 10 : 0;

    // Inputs: 0 the video, 1 the bed (looped), then one input per placed call.
    const inputs = ["-i", file, "-stream_loop", "-1", "-i", bed];
    const chains = [];
    const fmt = "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo";
    // The bed sits ~14 dB under the calls (the banks are cut at similar loudness; measured on 12 soundscapes + 6 banks).
    chains.push(`[1:a]atrim=start=${bedStart}:duration=${seconds},asetpts=PTS-STARTPTS,${fmt},volume=-14dB,afade=t=in:d=0.8,afade=t=out:st=${Math.max(seconds - fadeOut, 0).toFixed(2)}:d=${fadeOut.toFixed(2)}[bed]`);
    const labels = ["[bed]"];
    placed.forEach((p, i) => {
        const [start, length] = p.bank.calls[Math.min(p.call, p.bank.calls.length - 1)];
        const keep = Math.min(length, p.max, seconds - p.at - 0.3);
        if (keep < 0.25) return;
        inputs.push("-i", p.bank.audio);
        const fadeOutCall = Math.min(0.35, keep / 3);
        chains.push(`[${inputs.filter((x) => x === "-i").length - 1}:a]atrim=start=${start}:duration=${keep.toFixed(3)},asetpts=PTS-STARTPTS,${fmt},afade=t=in:d=0.04,afade=t=out:st=${(keep - fadeOutCall).toFixed(3)}:d=${fadeOutCall.toFixed(3)},volume=${p.gain}dB,adelay=${Math.round(p.at * 1000)}:all=1[c${i}]`);
        labels.push(`[c${i}]`);
    });
    const calls = labels.length - 1;
    const target = calls || speech ? -16 : -20;
    let mix = `${chains.join(";")};${labels.join("")}amix=inputs=${labels.length}:normalize=0:duration=first,atrim=duration=${seconds},${fmt}`;
    if (speech) {
        // CLIP-VOICES: the voice on top; the place and its calls duck ~10 dB under it and come back between lines.
        inputs.push("-i", speech.take);
        const v = inputs.filter((x) => x === "-i").length - 1;
        mix = `${mix}[amb];[${v}:a]atrim=duration=${seconds},asetpts=PTS-STARTPTS,${fmt},volume=6dB,asplit=2[vo][vk];[amb][vk]sidechaincompress=threshold=0.02:ratio=8:attack=15:release=350[duck];[duck][vo]amix=inputs=2:normalize=0:duration=first,atrim=duration=${seconds},${fmt}`;
    }

    // Pass 1: measure the mix; pass 2: linear loudness normalisation to the target (EBU R128), then mux.
    const measured = await run("ffmpeg", ["-hide_banner", "-nostats", ...inputs, "-filter_complex", `${mix},loudnorm=I=${target}:TP=-1.5:LRA=11:print_format=json`, "-f", "null", "-"]);
    const json = measured.err.slice(measured.err.lastIndexOf("{"), measured.err.lastIndexOf("}") + 1);
    const m = JSON.parse(json);
    const norm = `loudnorm=I=${target}:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000,${fmt}`;
    const tmp = `${out}.part.mp4`;
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...inputs, "-filter_complex", `${mix},${norm}[a]`, "-map", "0:v:0", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", process.env.ARK_CLIPS_AUDIO_BITRATE || "128k", "-ar", "48000", "-ac", "2", "-t", String(seconds), "-movflags", "+faststart", tmp]);
    renameSync(tmp, out);
    const summary = {habitat, bedStart, speech: speech ? {provider: speech.provider, model: speech.model, voices: speech.voices, characters: speech.characters, lines: speech.lines.map((l) => ({role: l.speaker.role, text: l.text, t0: l.t0, t1: l.t1})), source: speech.source} : null, calls: placed.filter((p) => Math.min(p.bank.calls[Math.min(p.call, p.bank.calls.length - 1)][1], p.max, seconds - p.at - 0.3) >= 0.25).map((p) => ({species: p.bank === featuredBank ? featured : other, at: p.at, call: p.call})), lufs: target, measured: Number(m.input_i)};
    log(`  sound: ${habitat} bed${calls ? ` + ${calls} real call(s) at ${placed.map((p) => `${p.at.toFixed(1)} s`).join(", ")}` : " only (no own bank)"}${speech ? ` + ${speech.lines.length} spoken line(s) (${speech.provider})` : ""}; ${target} LUFS`);
    if (existsSync(tmp)) rmSync(tmp);
    return summary;
}
