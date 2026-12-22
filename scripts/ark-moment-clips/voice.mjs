/**
 * Spoken dialogue for Ark clips (lane CLIP-VOICES, owner 2026-12-20: "always ensure there's dialogue ... If ElevenLabs
 * fails, use Google Cloud, but always use the best voice APIs"; "make dialogue feel natural, no broken sentences, and easy
 * to understand"). Memory: clips-always-dialogue-2026-12-20, social-clip-craft-2026-12-19.
 *
 *   voiceClip({seconds, scene, out, log}) → {take, lines, provider, model, voices, characters, words, vtt} | null
 *
 * 1. Lines: the house LLM (Gemini, through `anthropicClient` and gemini-bridge.ts) writes 1–3 lines from the clip's own
 *    facts (`scene`: what the engine recorded and what the clip shows, the species' field guide), spoken by the animals in
 *    it, never a narrator, never a person's name. Every line is checked: whole sentences of at least four words, a word
 *    budget fitted to the clip, nothing a child should not hear, nothing about players, apps or cameras. A line that fails
 *    is sent back with the reasons (twice); then plain whole-sentence lines from the same facts (`fallbackLines`).
 * 2. Voices: each speaker's species voice (its chat voice, `story-voice.ts`: an override, else its body type, whose
 *    ElevenLabs voice is `animal_chat_voices`), a second speaker of the same voice given a contrasting one. ElevenLabs'
 *    newest model (eleven_v4, the films' model: tts.py STORY_EL_MODEL), one call a line with its neighbours as context
 *    and its word timings, while the clips' daily allowance (CLIP_VOICES_EL_DAY, default 400 characters) and the
 *    account's own characters cover the whole clip; else Google Cloud TTS Chirp 3 HD (one voice per body type). One
 *    provider for a whole clip, never mixed; any ElevenLabs error → the whole clip on Google.
 * 3. Timing: the first line starts 0.45 s in; lines follow with short gaps (0.3–0.6 s); a take a little long is played up
 *    to 15% quicker (pitch kept), a take much too long is written again shorter. Word timings: ElevenLabs' own character
 *    timings, else modelled (characters, a word's own cost and the pauses at punctuation, the card speech's model).
 * 4. The ledger (CLIP_VOICES_LEDGER, default ~/AnimalDex-work/clip-voices/ledger.jsonl): one line a clip, its provider,
 *    voices and characters. Null only when no provider could speak (the caller keeps its sound and logs it).
 */
import {spawn} from "node:child_process";
import {appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
export const CLIP_VOICES_LEDGER = process.env.CLIP_VOICES_LEDGER || "/Users/lennybeadle/AnimalDex-work/clip-voices/ledger.jsonl";
const EL_DAY = Math.max(Number(process.env.CLIP_VOICES_EL_DAY ?? "400") || 0, 0);
const EL_MODEL = process.env.CLIP_VOICES_EL_MODEL || "eleven_v4";
/** Characters kept on the ElevenLabs account beyond a clip (the account's own floor; the films keep their own reserve). */
const EL_RESERVE = 300;
const LLM_MODEL = process.env.CLIP_VOICES_LLM_MODEL || "claude-sonnet-5-5";
const START = 0.45;
const TAIL = 0.45;
const GAP = 0.3;
const MAX_GAP = 0.6;
const MAX_TEMPO = 1.15;
/** Spoken words a second at a natural pace (measured 12-20: Chirp 3 HD ~3.5–3.9 with its pauses trimmed; v4 a little slower). */
const WORDS_PER_SECOND = 3.0;
/** Speech under this share of the clip's window is written again longer (owner 12-20: "too much silence"). */
const FILL = 0.7;
const RATE = 48000;

function run(command, args, input) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {stdio: [input ? "pipe" : "ignore", "pipe", "pipe"]});
        const chunks = [];
        let err = "";
        child.stdout.on("data", (c) => chunks.push(c));
        child.stderr.on("data", (c) => (err += c));
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`${command} exited ${code}: ${err.trim().slice(-300)}`))));
        if (input) child.stdin.end(input);
    });
}

// ------------------------------------------------------------------ the site's code (bundled once a process)
let libPromise = null;
async function lib() {
    if (!libPromise) {
        libPromise = (async () => {
            const {build} = await import("esbuild");
            const outfile = path.join(ROOT, ".ark-golden", "clip-voices", "voice-lib.mjs");
            mkdirSync(path.dirname(outfile), {recursive: true});
            await build({entryPoints: [path.join(HERE, "voice-entry.ts")], outfile, bundle: true, platform: "node", format: "esm", target: ["node20"], tsconfig: path.join(ROOT, "tsconfig.json"), logLevel: "warning",
                banner: {js: "import {createRequire as __cr} from 'node:module'; const require = __cr(import.meta.url);"}});
            return import(`${outfile}?t=${Date.now()}`);
        })();
    }
    return libPromise;
}

// ------------------------------------------------------------------ reads (service role, as record.mjs)
async function rest(pathAndQuery) {
    const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
    if (!url || !key) return [];
    const response = await fetch(`${url}/rest/v1/${pathAndQuery}`, {headers: {apikey: key, Authorization: `Bearer ${key}`}});
    return response.ok ? response.json() : [];
}

const speciesCache = new Map();
/** A species' name and one real line about how it lives (its field guide), for the lines' facts. */
export async function speciesInfo(id) {
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) return null;
    if (speciesCache.has(id)) return speciesCache.get(id);
    const [[profile], [guide]] = await Promise.all([
        rest(`species_profiles?select=id,display_name,animal_name&id=eq.${id}&limit=1`),
        rest(`species_field_guide?select=species_spotlight,species_subtitle_story,diet_summary&species_profile_id=eq.${id}&limit=1`)
    ]);
    const first = (text) => (typeof text === "string" ? (text.match(/^[^.!?]*[.!?]/)?.[0] ?? text).trim().slice(0, 240) : null);
    const info = profile ? {id, name: profile.display_name || profile.animal_name || "animal", about: first(guide?.species_spotlight) ?? first(guide?.species_subtitle_story), diet: first(guide?.diet_summary)} : null;
    speciesCache.set(id, info);
    return info;
}

// ------------------------------------------------------------------ what the clip is about, in words
const ZONE_WORDS = {woodland: "woodland", rainforest: "rainforest", grassland: "grassland", desert: "desert", mountains: "mountains", polar: "polar ice", wetland: "wetland", river_lake: "river", seashore: "seashore", coral_reef: "coral reef", open_ocean: "open ocean", farm_garden: "farm and garden"};
const plain = (name) => String(name ?? "animal").trim();

/**
 * A moment's scene for the lines: who can speak (role → species) and what happened, from its rows' facts and what the
 * clip showed (`about`: record.mjs's account of the filming; `death` for an extinction's clip).
 */
export async function momentScene({rows, about = {}, seconds}) {
    const lead = rows.find((row) => row.kind === "extinction") ?? rows.find((row) => row.facts?.helper_id) ?? rows[0];
    const kind = lead.kind.replace(/^your_/, "");
    const facts = lead.facts ?? {};
    const zone = ZONE_WORDS[lead.zone] ?? lead.zone ?? "Ark";
    const light = about.dark > 0.5 ? "at night" : typeof about.hour === "number" && (about.hour < 7.5 || about.hour > 17) ? "in the low light of dawn or dusk" : "in daylight";
    const scene = {kind, zone, light, seconds, speakers: [], story: [], seen: []};
    if (kind === "friends_together") {
        const [helper, helped, hunter] = await Promise.all([speciesInfo(facts.helper_species), speciesInfo(facts.helped_species), speciesInfo(facts.hunter_species)]);
        const helperName = plain(facts.helper_name ?? helper?.name);
        const helpedName = plain(facts.helped_name ?? helped?.name);
        const hunterName = facts.hunter_name ?? hunter?.name ?? null;
        scene.speakers.push({role: "helped", name: helpedName, speciesId: facts.helped_species, about: helped?.about});
        scene.speakers.push({role: "helper", name: helperName, speciesId: facts.helper_species, about: helper?.about});
        if (hunterName && facts.hunter_species) scene.speakers.push({role: "hunter", name: plain(hunterName), speciesId: facts.hunter_species, about: hunter?.about, optional: true});
        const how = {lookout: `the ${helperName} was the lookout and noticed the ${hunterName ?? "danger"} first`, guard: `the ${helperName} stayed close to the ${helpedName} as a guard`}[facts.how] ?? (facts.how ? `the ${helperName} helped (${facts.how})` : `the ${helperName} helped`);
        const signal = {call: `the ${helperName} called out a warning`, flight: `the ${helperName} suddenly took off, and seeing that warned the ${helpedName}`, presence: `the ${helperName} just being there, close by, kept the ${hunterName ?? "hunter"} away`}[facts.signal] ?? (facts.signal ? `the ${helperName}'s warning was ${facts.signal}` : null);
        const outcome = {abandoned: `the ${hunterName ?? "hunter"} gave up and went away`, escaped: `the ${helpedName} got away safely`, fled: `they both got away`}[facts.outcome] ?? (facts.outcome ? `the outcome: ${facts.outcome}` : null);
        const type = {warned: `the ${helperName} warned the ${helpedName} that a ${hunterName ?? "hunter"} was coming for it`}[facts.type] ?? `a ${facts.type ?? "friendly"} moment between the ${helperName} and the ${helpedName}`;
        scene.story.push(type, how, signal, outcome, facts.cross ? "they are two different kinds of animal" : "they are the same kind of animal");
        scene.seen.push(`first the ${helperName} notices the ${hunterName ?? "danger"}`, `then the ${helpedName} reacts`, "then the two friends together, safe");
    } else if (kind === "extinction") {
        const subject = await speciesInfo(lead.species_profile_id);
        const name = plain(subject?.name);
        scene.speakers.push({role: "last", name, speciesId: lead.species_profile_id, about: subject?.about});
        scene.story.push(`the last ${name} on the Ark has died, so its kind is gone from the Ark`);
        if (facts.first_ark_day) scene.story.push(`its kind first came aboard on Ark day ${facts.first_ark_day}`);
        const source = about.death?.source;
        if (source === "replay" && about.death?.window?.hunt && about.death?.predator) scene.seen.push(`a replay of its last moments, when a ${about.death.predator} hunted it (no blood or wounds are shown; never describe any)`);
        else if (source === "replay") scene.seen.push("a replay of its last moments");
        else if (source === "memorial") scene.seen.push("earlier footage of it, alive, going about its day");
        else scene.seen.push("its picture");
        scene.mood = "quiet, tender, a gentle goodbye in its own words, looking back on its life; not frightening";
    } else {
        const subject = await speciesInfo(lead.species_profile_id);
        const name = plain(subject?.name);
        scene.speakers.push({role: "subject", name, speciesId: lead.species_profile_id, about: subject?.about, diet: subject?.diet});
        if (kind === "young" || kind === "first_young") {
            const n = Number(facts.young) || null;
            scene.story.push(`this ${name} has just had ${n ? `${n} ${n === 1 ? "baby" : "babies"}` : "babies"}${facts.from_egg ? ", which hatched from eggs" : ""}${kind === "first_young" ? ", the first young of its kind born on the Ark" : ""}`);
            scene.seen.push(`the parent${about.shot?.young ? " with its young close by" : ""}`);
        } else if (kind === "new_generation" || kind === "line") {
            scene.story.push(`${name}s born on the Ark have now reached generation ${facts.generation ?? "a new"}: this one's family has lived here for ${facts.generation ?? "many"} generations`);
            scene.seen.push(`a ${name} of the newest generation`);
        } else if (kind === "first_aboard") {
            scene.story.push(`this ${name} has just arrived on the Ark: it is its very first day here, and the ${zone} is its new home`);
            scene.seen.push(`the ${name} in its new home, looking around`);
        } else if (kind === "snap") {
            scene.story.push(`the ${name} going about its day${about.act ? ` (${String(about.act).replace(/_/g, " ")})` : ""}`);
            scene.seen.push(`the ${name}, filmed live`);
        } else {
            scene.story.push(`a moment in the life of this ${name}: ${kind.replace(/_/g, " ")}`);
            scene.seen.push(`the ${name}`);
        }
        if (about.shot?.mode === "zone") scene.seen.push(`a wide view over the ${zone}`);
    }
    scene.story = scene.story.filter(Boolean);
    return scene;
}

/**
 * An Ark snap clip's scene (scripts/ark-snaps: a live 6 s film, or the replay of one recorded event of the animal): the
 * animal speaks about what it is doing. `event`: the replayed event's kind (meal, escaped, mated, young), if any.
 */
export async function snapScene({speciesId, act = null, event = null, zone = null, dark = 0, young = 0, seconds}) {
    const subject = await speciesInfo(speciesId);
    const name = plain(subject?.name);
    const where = ZONE_WORDS[zone] ?? zone ?? "Ark";
    const doing = {meal: "finding something to eat", escaped: "getting away from a hunter that came for it", mated: "spending time with its mate", young: "looking after its young"}[event]
        ?? (act ? String(act).replace(/_/g, " ") : "going about its day");
    return {kind: "snap", zone: where, light: dark > 0.5 ? "at night" : "in daylight", seconds, mood: event === "escaped" ? "a little breathless, then relieved" : null,
        speakers: [{role: "subject", name, speciesId, about: subject?.about}],
        story: [`this ${name} is ${doing}`, young ? `its young are close by` : null].filter(Boolean),
        seen: [event ? `a replay of the ${name} ${doing}` : `the ${name}, filmed live, ${doing}`]};
}

// ------------------------------------------------------------------ the lines
export function wordBudget(seconds, lines = 2) {
    const window = Math.max(seconds - START - TAIL - GAP * (lines - 1), 2);
    return {most: Math.max(Math.floor(window * WORDS_PER_SECOND), 6), least: Math.max(Math.floor(window * WORDS_PER_SECOND * 0.7), 5)};
}

const BANNED = /\b(users?|players?|owners?|usernames?|apps?|animaldex|subscribe|tap|camera|video|clip|filmed|lesson|blood|bloody|kill|killed|dead body|gore|eat you|stupid|hate)\b/i;
const words = (text) => text.trim().split(/\s+/).filter(Boolean);

/** Problems with a set of lines (none: they may be spoken). Pure. */
export function checkLines(lines, {roles, most, least}) {
    const problems = [];
    if (!Array.isArray(lines) || !lines.length) return ["no lines"];
    if (lines.length > 3) problems.push("more than three lines");
    let total = 0;
    lines.forEach((line, i) => {
        const text = String(line?.text ?? "").trim();
        const at = `line ${i + 1}`;
        if (!roles.includes(line?.speaker)) problems.push(`${at}: unknown speaker "${line?.speaker}"`);
        if (!text) return problems.push(`${at}: empty`);
        total += words(text).length;
        if (!/[.!?]["']?$/.test(text)) problems.push(`${at}: does not end as a sentence`);
        if (/\.\.\.|…|—|--|;|\(|\)|\*|\[|\]|#|@|\bhttps?:/.test(text)) problems.push(`${at}: use plain spoken sentences (no ellipses, dashes, brackets or symbols)`);
        if (BANNED.test(text)) problems.push(`${at}: a word that does not belong ("${text.match(BANNED)[0]}")`);
        if (/\b[A-Z]{3,}\b/.test(text)) problems.push(`${at}: no shouting in capitals`);
        const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
        if (sentences.length > 2) problems.push(`${at}: at most two sentences in a line`);
        for (const sentence of sentences) {
            const n = words(sentence).length;
            if (n < 4) problems.push(`${at}: "${sentence}" is a fragment; every sentence needs at least four words and a full thought`);
            if (n > 22) problems.push(`${at}: a sentence of ${n} words is too long to follow`);
        }
    });
    if (total > most) problems.push(`${total} words in all: at most ${most} fit the clip`);
    if (total < least) problems.push(`${total} words in all: at least ${least} are needed to fill the clip`);
    const speakers = new Set(lines.map((line) => line?.speaker));
    if (roles.length > 1 && !roles.slice(0, 2).every((role) => speakers.has(role)) && lines.length > 1) problems.push(`both ${roles.slice(0, 2).join(" and ")} should speak`);
    return problems;
}

function promptFor(scene, budget, lineCount) {
    const who = scene.speakers.map((s) => `- "${s.role}": the ${s.name}${s.optional ? " (optional, one line at most)" : ""}${s.about ? `. Real fact: ${s.about}` : ""}`).join("\n");
    return [
        `Write the spoken lines for a ${Math.round(scene.seconds)}-second vertical clip of real animal species living on the AnimalDex Ark, a shared island world. The animals themselves speak; there is no narrator.`,
        ``,
        `What happened (true, from the Ark's record; use nothing else as fact):`,
        ...scene.story.map((s) => `- ${s}`),
        `Where: the ${scene.zone}, ${scene.light}.`,
        `What the clip shows, in order: ${scene.seen.join("; ")}.`,
        scene.mood ? `Mood: ${scene.mood}.` : ``,
        ``,
        `Who may speak (use these keys as "speaker"):`,
        who,
        ``,
        `How to write it:`,
        `- ${lineCount} lines in all, between ${budget.least} and ${budget.most} words in total, said in order with short pauses.`,
        `- Every line is one or two complete, natural sentences, the way people really talk in a good family film: a full thought with a subject and a verb, contractions welcome. Never clipped fragments or telegraph speech like "Water. Rising. Go!", no lists, no lone one-word exclamations.`,
        `- Easy to understand: everyday words a seven-year-old knows, one idea per sentence.`,
        `- Write it like a scene from a warm animated nature film: the lines answer each other (a question and its answer, a thank-you and a reply) and carry real feeling, so a viewer cares within the first seconds.`,
        `- Each animal speaks in the first person as itself and calls the others by their everyday short name ("that coot", "the caracara"), never the full species name. Never a person's name, a username, a player or an owner.`,
        `- The first line opens the clip, so it hooks at once: what this animal feels or wants right now.`,
        `- Someone who sees only this clip must understand what happened: say the main fact above plainly in the lines.`,
        `- Say only what the facts and the clip show. Do not invent injuries, food, names, numbers or events (nothing was born, hatched or arrived today unless the facts say so). Gentle and true for children: no blood, no gore, no fear-mongering.`,
        `- Never mention cameras, videos, apps, games, players or lessons.`,
        `- "tone": one plain word for how the line is said (for example warm, relieved, curious, proud, nervous, quiet, playful).`,
        ``,
        `The style, from a different scene (do not copy its words): a rabbit says "Did you hear that? Something is moving in the long grass." and a deer answers "I heard it too, so let's walk away slowly, together."`,
        ``,
        `Answer with JSON only: {"lines":[{"speaker":"<key>","tone":"<word>","text":"<the words>"}]}`
    ].filter((line, i, all) => line !== `` || all[i - 1] !== ``).join("\n");
}

function parseLines(text) {
    const body = String(text ?? "").replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
    const json = body.slice(body.indexOf("{"), body.lastIndexOf("}") + 1);
    const parsed = JSON.parse(json);
    return (parsed.lines ?? []).map((line) => ({speaker: String(line.speaker ?? "").trim(), tone: String(line.tone ?? "").trim().toLowerCase().replace(/[^a-z ]/g, "").slice(0, 20) || null, text: String(line.text ?? "").replace(/\s+/g, " ").trim()}));
}

/** Plain whole sentences from the same facts, when the model's lines never pass (never fragments). Pure. */
export function fallbackLines(scene) {
    const role = (r) => scene.speakers.find((s) => s.role === r);
    const short = (s) => `${String(s?.name ?? "animal").split(/\s+/).slice(-1)[0].toLowerCase()}`;
    if (scene.kind === "friends_together") {
        const hunter = role("hunter");
        return [
            {speaker: "helped", tone: "nervous", text: `I didn't see that ${hunter ? short(hunter) : "hunter"} coming for me at all.`},
            {speaker: "helper", tone: "warm", text: `I was watching out for you, and now it has gone away.`}
        ];
    }
    if (scene.kind === "extinction") return [{speaker: "last", tone: "quiet", text: `I was the last of my kind here, and I loved every day of my life.`}];
    if (scene.kind === "young" || scene.kind === "first_young") return [{speaker: "subject", tone: "warm", text: `My little ones are here at last, and I'm keeping them close.`}, {speaker: "subject", tone: "tender", text: `Stay near me while you learn your way around.`}];
    if (scene.kind === "first_aboard") return [{speaker: "subject", tone: "curious", text: `This is my very first day here, so I'm taking a good look around.`}];
    return [{speaker: "subject", tone: "calm", text: `This is my home, and there is always something new to see here.`}];
}

/** The lines for a scene: the model's, checked, else the fallback. `budgetScale` < 1 asks for fewer words (a re-write). */
export async function writeLines(scene, {log = () => {}, budgetScale = 1} = {}) {
    const lineCount = scene.speakers.length > 1 ? (scene.seconds >= 9 ? "2 or 3" : "2") : scene.seconds >= 9 ? "2" : "1 or 2";
    const base = wordBudget(scene.seconds, scene.speakers.length > 1 || scene.seconds >= 9 ? 2 : 1);
    const budget = {most: Math.max(Math.floor(base.most * budgetScale), 6), least: Math.max(Math.floor(base.least * budgetScale), 5)};
    const roles = scene.speakers.map((s) => s.role);
    const {anthropicClient} = await lib();
    const client = anthropicClient();
    const messages = [{role: "user", content: promptFor(scene, budget, lineCount)}];
    let tokens = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const reply = await client.messages.create({model: LLM_MODEL, max_tokens: 700, temperature: 0.6, messages});
            tokens += (reply.usage?.input_tokens ?? 0) + (reply.usage?.output_tokens ?? 0);
            const text = reply.content?.filter((b) => b.type === "text").map((b) => b.text).join("") ?? "";
            let lines;
            try {
                lines = parseLines(text);
            } catch {
                messages.push({role: "assistant", content: text || "{}"}, {role: "user", content: "That was not valid JSON. Answer with the JSON only."});
                continue;
            }
            const problems = checkLines(lines, {roles, ...budget});
            if (!problems.length) return {lines, source: "llm", attempts: attempt + 1, tokens, budget};
            log(`  lines: try ${attempt + 1} sent back (${problems.slice(0, 3).join("; ")})`);
            messages.push({role: "assistant", content: text}, {role: "user", content: `Please write them again. Problems:\n- ${problems.join("\n- ")}\nAnswer with the JSON only.`});
        } catch (error) {
            log(`  lines: the model failed (${error instanceof Error ? error.message.slice(0, 160) : error})`);
            break;
        }
    }
    return {lines: fallbackLines(scene), source: "fallback", attempts: 3, tokens, budget};
}

// ------------------------------------------------------------------ voices
const CONTRAST = ["small_forager", "gentle_giant", "cool_cat", "bear", "trickster", "songbird", "swift_hunter", "waterbird"];
/**
 * Library voices the chat table names by another account's copy (its id there), and their library id, which is the id an
 * account that added the voice from the library sees (12-20: Zoe, Helen and Kaelen added to the clips' account).
 */
const LIBRARY_ORIGINALS = {"9BWtsMINqrJLrRacOk9x": "M6ic45wruJGWAxLFEMNK", "XB0fDUnXU5powFXDhCwa": "ImnfuV8oxhB7ya99oJfc", "2EiwWnXFnvU5JabPnv8n": "10NkTYmU7tSz3Kkl3Lex"};
let voiceRows = null;
async function chatVoices() {
    if (!voiceRows) voiceRows = new Map((await rest("animal_chat_voices?select=voice_key,label,elevenlabs_voice_id,base_speed,enabled")).map((r) => [r.voice_key, r]));
    return voiceRows;
}

/** One voice per speaker (its species' chat voice), never two speakers of one clip on the same voice. */
export async function castVoices(speakers) {
    const {resolveArkStoryVoice, ARK_STORY_GOOGLE_VOICES} = await lib();
    const rows = await chatVoices();
    const used = new Set();
    const cast = {};
    for (const speaker of speakers) {
        let voice = await resolveArkStoryVoice(speaker.speciesId, speaker.name);
        if (used.has(voice.voiceKey)) {
            const key = CONTRAST.find((k) => !used.has(k) && ARK_STORY_GOOGLE_VOICES[k]) ?? voice.voiceKey;
            const row = rows.get(key);
            voice = {voiceKey: key, label: row?.label ?? null, elevenlabsVoiceId: row?.enabled === false ? null : row?.elevenlabs_voice_id ?? null, baseSpeed: Number(row?.base_speed) || 1, googleVoice: ARK_STORY_GOOGLE_VOICES[key]};
        }
        used.add(voice.voiceKey);
        cast[speaker.role] = voice;
    }
    return cast;
}

// ------------------------------------------------------------------ the allowance and the ledger
export function elevenSpentToday(file = CLIP_VOICES_LEDGER, day = new Date().toISOString().slice(0, 10)) {
    if (!existsSync(file)) return 0;
    let sum = 0;
    for (const text of readFileSync(file, "utf8").split("\n")) {
        if (!text) continue;
        try {
            const row = JSON.parse(text);
            if (row.provider === "elevenlabs" && String(row.at).startsWith(day)) sum += Number(row.characters) || 0;
        } catch {
            // a torn line is skipped
        }
    }
    return sum;
}

function ledgerLine(entry) {
    mkdirSync(path.dirname(CLIP_VOICES_LEDGER), {recursive: true});
    appendFileSync(CLIP_VOICES_LEDGER, `${JSON.stringify({at: new Date().toISOString(), ...entry})}\n`);
}

/** The voices this ElevenLabs account can use (library voices must be added to an account; premade ones are everywhere). */
let accountVoices = null;
async function elevenVoices(key) {
    if (accountVoices) return accountVoices;
    try {
        const response = await fetch("https://api.elevenlabs.io/v2/voices?page_size=100", {headers: {"xi-api-key": key}, signal: AbortSignal.timeout(20_000)});
        accountVoices = response.ok ? new Set(((await response.json()).voices ?? []).map((v) => v.voice_id)) : null;
    } catch {
        accountVoices = null;
    }
    return accountVoices;
}

async function elevenLeft(key) {
    try {
        const response = await fetch("https://api.elevenlabs.io/v1/user/subscription", {headers: {"xi-api-key": key}, signal: AbortSignal.timeout(20_000)});
        if (!response.ok) return null;
        const body = await response.json();
        return typeof body.character_count === "number" && typeof body.character_limit === "number" ? Math.max(body.character_limit - body.character_count, 0) : null;
    } catch {
        return null;
    }
}

// ------------------------------------------------------------------ speech
/** Any audio → 48 kHz mono 16-bit PCM, its silence at both ends trimmed. */
async function pcmOf(bytes) {
    return run("ffmpeg", ["-v", "error", "-i", "pipe:0", "-af", "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse", "-ac", "1", "-ar", String(RATE), "-f", "s16le", "pipe:1"], bytes);
}

async function elevenLine(line, voice, key, previous, next) {
    const tag = line.tone ? `[${line.tone}] ` : "";
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice.elevenlabsVoiceId)}/with-timestamps?output_format=mp3_44100_128`, {
        method: "POST",
        headers: {"xi-api-key": key, "Content-Type": "application/json"},
        body: JSON.stringify({text: tag + line.text, model_id: EL_MODEL, previous_text: previous ?? undefined, next_text: next ?? undefined}),
        signal: AbortSignal.timeout(90_000)
    });
    if (!response.ok) throw new Error(`elevenlabs_${response.status}:${(await response.text()).slice(0, 160)}`);
    const body = await response.json();
    const mp3 = Buffer.from(body.audio_base64, "base64");
    // The spoken words' times from the call's character times (the tag skipped), relative to the first spoken character.
    let timed = null;
    const al = body.alignment;
    if (al?.characters?.length) {
        const out = [];
        let cur = "";
        let cs = null;
        let pe = 0;
        for (let i = tag.length; i < al.characters.length; i++) {
            const c = al.characters[i];
            if (/\s/.test(c)) {
                if (cur) out.push({w: cur, t0: cs, t1: pe});
                cur = "";
                cs = null;
            } else {
                cs = cs === null ? al.character_start_times_seconds[i] : cs;
                cur += c;
                pe = al.character_end_times_seconds[i];
            }
        }
        if (cur) out.push({w: cur, t0: cs, t1: pe});
        if (out.length === words(line.text).length && out.length) {
            const head = out[0].t0;
            timed = out.map((w, i) => ({w: words(line.text)[i], t0: Math.max(w.t0 - head, 0), t1: Math.max(w.t1 - head, 0.02)}));
        }
    }
    return {pcm: await pcmOf(mp3), timed, characters: tag.length + line.text.length};
}

async function googleLine(line, voice, key) {
    const call = (audioConfig) => fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(key)}`, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({input: {text: line.text}, voice: {languageCode: "en-US", name: voice.googleVoice}, audioConfig}),
        signal: AbortSignal.timeout(60_000)
    });
    const base = {audioEncoding: "LINEAR16", sampleRateHertz: 24000};
    let response = await call({...base, speakingRate: Math.min(Math.max(voice.baseSpeed, 0.9), 1.1)});
    if (response.status === 400) response = await call(base);
    if (!response.ok) throw new Error(`google_tts_${response.status}:${(await response.text()).slice(0, 160)}`);
    const body = await response.json();
    if (!body.audioContent) throw new Error("google_tts_empty");
    return {pcm: await pcmOf(Buffer.from(body.audioContent, "base64")), timed: null, characters: line.text.length};
}

/** Word times across a line by the card speech's model (characters + 1.8 a word + pauses at punctuation). Pure. */
export function modelledWords(text, seconds) {
    const list = words(text);
    const cost = list.map((w) => w.replace(/[^\p{L}\p{N}']/gu, "").length + 1.8 + (/[.!?]$/.test(w) ? 7 : /[,:]$/.test(w) ? 3 : 0));
    const total = cost.reduce((a, b) => a + b, 0) || 1;
    let at = 0;
    return list.map((w, i) => {
        const t0 = (at / total) * seconds;
        at += cost[i];
        // (the pause after a full stop or a comma is not the word's own sound)
        const pause = /[.!?]$/.test(w) ? 7 : /[,:]$/.test(w) ? 3 : 0;
        return {w, t0, t1: ((at - pause) / total) * seconds};
    });
}

async function tempoPcm(pcm, factor) {
    if (Math.abs(factor - 1) < 0.005) return pcm;
    return run("ffmpeg", ["-v", "error", "-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", "pipe:0", "-af", `atempo=${factor.toFixed(4)}`, "-f", "s16le", "pipe:1"], pcm);
}

async function speakAll(lines, cast, provider, keys) {
    const out = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const voice = cast[line.speaker];
        const spoken = provider === "elevenlabs" ? await elevenLine(line, voice, keys.eleven, lines[i - 1]?.text, lines[i + 1]?.text) : await googleLine(line, voice, keys.google);
        out.push({...spoken, seconds: spoken.pcm.length / 2 / RATE});
    }
    return out;
}

const r3 = (n) => Math.round(n * 1000) / 1000;
const vttTime = (t) => {
    const ms = Math.round(t * 1000);
    const h = String(Math.floor(ms / 3_600_000)).padStart(2, "0");
    const m = String(Math.floor((ms % 3_600_000) / 60_000)).padStart(2, "0");
    const s = String(Math.floor((ms % 60_000) / 1000)).padStart(2, "0");
    return `${h}:${m}:${s}.${String(ms % 1000).padStart(3, "0")}`;
};

/**
 * The whole clip's dialogue: lines, voices, a take exactly `seconds` long (`<out>/voice.wav`, 48 kHz mono), word timings
 * (`words`, also `<out>/words.json`) and a WebVTT (`<out>/voice.vtt`). Null when nobody could speak.
 */
export async function voiceClip({seconds, scene, out, log = () => {}, clip = null, force = null}) {
    mkdirSync(out, {recursive: true});
    const keys = {eleven: process.env.ELEVENLABS_API_KEY?.trim() || null, google: process.env.GOOGLE_TTS_API_KEY?.trim() || null};
    let written = await writeLines(scene, {log});
    const cast = await castVoices(scene.speakers);
    const window = seconds - START - TAIL;
    let spoken = null;
    let provider = null;
    let tempo = 1;
    for (let round = 0; round < 3; round++) {
        const characters = written.lines.reduce((sum, l) => sum + l.text.length + (l.tone ? l.tone.length + 3 : 0), 0);
        const allowance = EL_DAY - elevenSpentToday();
        let useEleven = force !== "google" && Boolean(keys.eleven) && written.lines.every((l) => cast[l.speaker]?.elevenlabsVoiceId) && characters <= allowance;
        if (useEleven) {
            const known = await elevenVoices(keys.eleven);
            // (A library voice the account added has its library id there, not the chat table's copy's id.)
            if (known) for (const v of Object.values(cast)) if (v.elevenlabsVoiceId && !known.has(v.elevenlabsVoiceId) && known.has(LIBRARY_ORIGINALS[v.elevenlabsVoiceId])) v.elevenlabsVoiceId = LIBRARY_ORIGINALS[v.elevenlabsVoiceId];
            const missing = known ? written.lines.map((l) => cast[l.speaker]).filter((v) => !known.has(v.elevenlabsVoiceId)).map((v) => v.voiceKey) : [];
            if (missing.length) {
                useEleven = false;
                log(`  voice: the ElevenLabs account does not have the ${[...new Set(missing)].join(", ")} voice: Google`);
            }
        }
        if (useEleven) {
            const left = await elevenLeft(keys.eleven);
            useEleven = left !== null && left >= characters + EL_RESERVE;
            if (!useEleven) log(`  voice: ElevenLabs has ${left ?? "unknown"} characters left: Google`);
        } else if (force !== "google" && characters > allowance) log(`  voice: the clips' ElevenLabs allowance today has ${Math.max(allowance, 0)} of ${EL_DAY} characters left: Google`);
        spoken = null;
        if (useEleven) {
            try {
                spoken = await speakAll(written.lines, cast, "elevenlabs", keys);
                provider = "elevenlabs";
            } catch (error) {
                log(`  voice: ElevenLabs failed (${error instanceof Error ? error.message.slice(0, 160) : error}): Google for the whole clip`);
            }
        }
        if (!spoken) {
            if (!keys.google) {
                log("  voice: no GOOGLE_TTS_API_KEY and no ElevenLabs: no dialogue");
                return null;
            }
            try {
                spoken = await speakAll(written.lines, cast, "google", keys);
                provider = "google";
            } catch (error) {
                log(`  voice: Google failed too (${error instanceof Error ? error.message.slice(0, 160) : error}): no dialogue`);
                return null;
            }
        }
        // Spent characters are logged even when the take is then written again shorter (they were paid for).
        if (provider === "elevenlabs") ledgerLine({clip, provider, model: EL_MODEL, characters: spoken.reduce((s, x) => s + x.characters, 0), note: "take"});
        const total = spoken.reduce((s, x) => s + x.seconds, 0) + GAP * (spoken.length - 1);
        tempo = total > window ? total / window : 1;
        if (total < window * FILL && round < 2) {
            log(`  voice: ${total.toFixed(1)} s of speech for a ${window.toFixed(1)} s window: written again longer`);
            const longer = await writeLines(scene, {log, budgetScale: Math.min((window / total) * 0.85, 1.6)});
            if (longer.source === "llm") {
                written = longer;
                continue;
            }
        }
        if (tempo <= MAX_TEMPO) break;
        if (round < 2) {
            log(`  voice: ${total.toFixed(1)} s of speech for a ${window.toFixed(1)} s window: written again shorter`);
            written = await writeLines(scene, {log, budgetScale: (window / total) * 0.9 * (round ? 0.85 : 1)});
            continue;
        }
        // (Last resort: the last line dropped while the rest still runs over.)
        while (spoken.length > 1 && (spoken.reduce((s, x) => s + x.seconds, 0) + GAP * (spoken.length - 1)) / window > MAX_TEMPO) {
            spoken.pop();
            written.lines.pop();
        }
        tempo = Math.min(Math.max((spoken.reduce((s, x) => s + x.seconds, 0) + GAP * (spoken.length - 1)) / window, 1), 1.25);
    }
    // Placed: from START, gaps grown (to MAX_GAP) when there is room, so the speech fills the clip without long silences.
    for (const s of spoken) {
        s.pcm = await tempoPcm(s.pcm, tempo);
        s.seconds = s.pcm.length / 2 / RATE;
        if (s.timed) s.timed = s.timed.map((w) => ({...w, t0: w.t0 / tempo, t1: w.t1 / tempo}));
    }
    const speech = spoken.reduce((sum, s) => sum + s.seconds, 0);
    const gap = spoken.length > 1 ? Math.min(Math.max((window - speech) / (spoken.length - 1), GAP), MAX_GAP) : 0;
    const samples = Math.round(seconds * RATE);
    const take = new Int16Array(samples);
    let at = START;
    const placed = [];
    written.lines.forEach((line, i) => {
        const s = spoken[i];
        const from = Math.round(at * RATE);
        const pcm = new Int16Array(s.pcm.buffer, s.pcm.byteOffset, Math.floor(s.pcm.length / 2));
        for (let k = 0; k < pcm.length && from + k < samples; k++) take[from + k] = pcm[k];
        const speaker = scene.speakers.find((sp) => sp.role === line.speaker);
        const timed = s.timed ?? modelledWords(line.text, s.seconds);
        placed.push({speaker: {role: line.speaker, name: speaker?.name ?? null, species_profile_id: speaker?.speciesId ?? null}, text: line.text, tone: line.tone ?? null, t0: r3(at), t1: r3(Math.min(at + s.seconds, seconds)),
            aligned: Boolean(s.timed), words: timed.map((w) => ({w: w.w, t0: r3(Math.min(at + w.t0, seconds)), t1: r3(Math.min(at + w.t1, seconds))}))});
        at += s.seconds + gap;
    });
    const takeFile = path.join(out, "voice.wav");
    const header = Buffer.alloc(44);
    const data = Buffer.from(take.buffer);
    header.write("RIFF", 0);
    header.writeUInt32LE(36 + data.length, 4);
    header.write("WAVE", 8);
    header.write("fmt ", 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(RATE, 24);
    header.writeUInt32LE(RATE * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write("data", 36);
    header.writeUInt32LE(data.length, 40);
    writeFileSync(takeFile, Buffer.concat([header, data]));
    const characters = spoken.reduce((s, x) => s + x.characters, 0);
    const voices = Object.fromEntries(Object.entries(cast).filter(([role]) => placed.some((l) => l.speaker.role === role)).map(([role, v]) => [role, provider === "elevenlabs" ? `elevenlabs:${v.voiceKey}` : `google:${v.googleVoice}`]));
    const result = {version: 1, provider, model: provider === "elevenlabs" ? EL_MODEL : "chirp3-hd", seconds: r3(seconds), lines: placed, source: written.source};
    writeFileSync(path.join(out, "words.json"), JSON.stringify(result, null, 1));
    const vtt = `WEBVTT\n\n${placed.map((l, i) => `${i + 1}\n${vttTime(l.t0)} --> ${vttTime(l.t1)}\n<v ${l.speaker.name ?? l.speaker.role}>${l.text}`).join("\n\n")}\n`;
    writeFileSync(path.join(out, "voice.vtt"), vtt);
    ledgerLine({clip, provider, model: result.model, voices, characters: provider === "elevenlabs" ? 0 : characters, google_characters: provider === "google" ? characters : 0, eleven_characters: provider === "elevenlabs" ? characters : 0, lines: placed.map((l) => `${l.speaker.role}: ${l.text}`), source: written.source, tempo: r3(tempo), note: "clip"});
    log(`  voice: ${provider} (${Object.values(voices).join(", ")}), ${placed.length} line(s), ${characters} characters, tempo ${tempo.toFixed(2)}, lines by ${written.source}: ${placed.map((l) => `${l.speaker.role}: "${l.text}"`).join(" / ")}`);
    return {take: takeFile, wordsFile: path.join(out, "words.json"), vttFile: path.join(out, "voice.vtt"), lines: placed, provider, model: result.model, voices, characters, tempo, source: written.source, intervals: placed.map((l) => [l.t0, l.t1])};
}
