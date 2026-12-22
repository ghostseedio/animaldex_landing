/**
 * The Ark's sound player (liveliness wiring): one AudioContext, made only
 * when the viewer taps to turn sound on (`unlock`, from the tap's own
 * handler), so nothing sounds before that, on the web or in the apps' panel.
 *
 * It plays what the pure sound modules decide:
 * - the animals' calls, each at its shared moment (`scheduledCalls`, through
 *   `planCalls`): only the nearest few at once (the tier's voice cap, alarms
 *   first), quieter with distance, panned left or right of the camera;
 * - an alarm call the moment an animal raises one (`reactive.ts` `called`), and (lane CALLS) every context call
 *   the reactive layer starts (`callsNow`: an alarm bout, a warning, a territorial, courtship or contact call),
 *   each from the caller's own bank (`contextBout`), alarms first, taking a calmer voice's place when the cap is full;
 * - the ambient beds the ambient lane picks (`selectAmbientBeds`), looped and
 *   crossfaded as the camera, the weather and the hour change.
 *
 * A call is only ever a species' own recordings (or its kind's, A1), never a
 * held bank, and never one without its manifest's credits (docs/ark-credits.md):
 * every recording heard is listed by `credits()` for the Sounds panel.
 *
 * Downloads wait for the tap too: no manifest or sprite is fetched while
 * sound is off. Under water everything is muffled. The context is suspended
 * while sound is off or the page is hidden.
 *
 * PERF 12-04 (the owner: footsteps, and splashes as animals go into the water): the nearest few animals' steps (and
 * the steered one's), a splash as one goes in, paddling as it swims, a shake-off as it comes out (`frame.fx`, decided
 * in `src/lib/ark-footsteps.ts`), synthesised here from one second of noise made at the tap: nothing downloaded, no
 * recording, listed in the Sounds panel as synthesised.
 */

import {finalStatus, ModelFileError, readIsFinal, retrySeconds} from "@/ark-scene/model-files";
import {blendLoopSeam} from "@/ark-scene/ambient-beds";
import {radialSpeed, whineDoppler, whineLevel, WHINE_HEARD, WHINE_REF} from "@/lib/ark-whine";
import {alarmCall, bedsToPlay, contextBout, listenerMix, planCalls, type ArkBedWanted, type ArkCallSource, type ArkListener, type ArkPlannedCall} from "@/lib/ark-audio-plan";
import {CALL_PRIORITY, type ArkCallType, type ArkContextCall} from "@/lib/ark-call-context";
import {FX_TIERS, SYNTH_CREDIT, fxHeard, fxJitter, fxTone, type ArkFxSound} from "@/lib/ark-footsteps";
import {ARK_SOUND_BUCKET_PATH, ARK_SOUND_TIERS, bedDuck, callVoice, parseSoundManifest, soundAudioUrl, soundCreditLines, soundManifestUrl, speciesCallPace, type ArkCallMood, type ArkSoundCredit, type ArkSoundManifest, type ArkSoundTier} from "@/lib/ark-sound";
import {callVoicing, STARTLE_RADIUS, voiceCarry, voiceProfile} from "@/lib/ark-voice-profile";
import {scheduleUiSound, UI_LEVEL, UI_REPEAT_GAP, type UiSoundName} from "@/lib/ark-ui-sounds";

export type ArkAudioAnimal = {
    id: string;
    speciesProfileId: string;
    kindSpeciesProfileId?: string | null;
    x: number;
    y: number;
    z: number;
    mood: ArkCallMood;
    /** Lane CALLS audibility: its model slug and movement plan (its voice's group), the island's hour, on screen. */
    slug?: string | null;
    plan?: string | null;
    hours?: number;
    visible?: boolean;
};

export type ArkAudioBed = ArkBedWanted & {
    /** The bed's recordists (it is not played without them). */
    credits?: ArkSoundCredit[];
    /** The other format, where `url`'s can't be decoded (WebM Opus on older Safari and iOS web views). */
    fallbackUrl?: string;
    /** Loop from `loopStart` to `loopStart + loopSeconds` (s into the buffer); the whole buffer without them. */
    loopStart?: number;
    loopSeconds?: number;
    /** Seconds to reach a new gain (a time constant of ramp / 3). */
    ramp?: number;
    /** Where to start in the buffer (s, inside the loop): the same moment for every viewer. */
    offset?: number;
    /** Muffled (under water). */
    lowpassHz?: number;
};

/** A one-shot (thunder after lightning): when it sounds (shared ms), how loud, from where. */
export type ArkAudioShot = {id: string; url: string; fallbackUrl?: string; at: number; gain: number; pan?: number; credits?: ArkSoundCredit[]};

export type ArkAudioFrame = {
    /** The shared moment (ms since the epoch): calls fall at the same instants for everyone. */
    nowMs: number;
    listener: ArkListener;
    /** Animals near the camera (the scene passes those within the tier's call distance). */
    animals: ArkAudioAnimal[];
    /** Animals that raised an alarm this frame. */
    alarms: string[];
    /** Lane CALLS: the context calls started this frame (`reactive.ts` `callsNow`), alarms first. */
    calls?: ReadonlyArray<{id: string} & ArkContextCall>;
    beds: ArkAudioBed[];
    underwater?: boolean;
    /** PERF 12-04: steps, splashes, paddling and shake-offs to make (`ark-footsteps.ts`), each at its own shared moment. */
    fx?: ReadonlyArray<ArkFxSound>;
    /** BLOOD MEALS: mosquitoes on the wing near the camera, each her wingbeat's fundamental (`ark-whine.ts` whineHz). */
    whines?: ReadonlyArray<{id: string; x: number; y: number; z: number; hz: number}>;
};

export type ArkAudioOptions = {
    /** The storage host (`https://<project>.supabase.co`); null: no calls (beds with full URLs still play). */
    soundBase: string | null;
    tier: ArkSoundTier;
    volume?: number;
    /** For tests: how to fetch, and how to make the context. */
    fetch?: (url: string) => Promise<{ok: boolean; json(): Promise<unknown>; arrayBuffer(): Promise<ArrayBuffer>}>;
    createContext?: () => AudioContext | null;
    /** The list of recordings heard changed (the Sounds panel). */
    onCredits?: () => void;
};

/** Lane CALLS: how long a cued call waits for its bank to arrive (ms); a catch's cry later than this is not played. */
const CUE_WAIT_MS = 1500;

/** How far ahead calls are put on the audio clock (ms), and how often the plan is made (ms). */
const LOOKAHEAD_MS = 1500;
const PLAN_EVERY_MS = 250;
/** Downloads at once, and decoded sprites kept. */
const FETCHES_AT_ONCE = 2;
const KEEP_BUFFERS = 28;
/** Beds sit under the calls (lane CALLS audibility, 12-05: 0.5 hid a songbird 20 m off; a quiet garden's ambience is
 * far below a bird's song at that distance, so the bed is lowered a little and ducks under each clear call). */
export const BED_LEVEL = 0.4;
const CALL_LEVEL = 0.9;
/** The scene's level while a spoken conversation plays over it (DIALOGUE-VOICES: the animal sounds stay, under the voices). */
export const SPEECH_UNDER = 0.3;
/** The synthesised steps and splashes sit under the calls. */
const FX_LEVEL = 0.7;

type FxVoice = {ends: number; loudness: number; steered: boolean; stop: () => void};
/** A mosquito's whine, sustained while she flies in hearing (`ark-whine.ts`). */
type WhineVoice = {osc: OscillatorNode; lfo: OscillatorNode | null; gain: GainNode; pan: StereoPannerNode | null; distance: number; at: number};
/** The whines sit under the calls: a thin, close sound. */
const WHINE_LEVEL = 0.32;
/** At most this many at once (the nearest). */
const WHINE_VOICES = 3;

type Voice = {source: AudioBufferSourceNode; gain: GainNode; starts: number; ends: number; mood: ArkCallMood; loudness: number; animalId: string; priority: number};
/** A scheduled calm call's place in the cap: under every context call. */
const CALM_PRIORITY = 1;
type Bed = {source: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode | null; url: string; fadingOut: boolean; stopAt: number; ramp: number};

/** WebM Opus where the browser says it can play it, else M4A (Safari, iOS web views). */
function preferredFormat(): "webm" | "m4a" {
    try {
        const probe = typeof document !== "undefined" ? document.createElement("audio") : null;
        return probe && probe.canPlayType('audio/webm; codecs="opus"') ? "webm" : "m4a";
    } catch {
        return "m4a";
    }
}

function defaultContext(): AudioContext | null {
    const scope = globalThis as unknown as {AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext};
    const Context = scope.AudioContext ?? scope.webkitAudioContext;
    if (!Context) return null;
    try {
        return new Context({latencyHint: "playback"});
    } catch {
        return new Context();
    }
}

export class ArkAudio {
    private ctx: AudioContext | null = null;
    private master: GainNode | null = null;
    private muffle: BiquadFilterNode | null = null;
    /** Lane CALLS audibility: the beds' own bus, ducked while a clear call sounds (`bedDuck`). */
    private bedBus: GainNode | null = null;
    private duck = 1;
    private on = false;
    private hidden = false;
    private volume: number;
    /** DIALOGUE-VOICES: a spoken conversation is playing over the scene: calls and beds sit under it. */
    private underSpeech = false;
    private tier: ArkSoundTier;
    private readonly fetcher: NonNullable<ArkAudioOptions["fetch"]>;
    private readonly manifests = new Map<string, ArkSoundManifest | null>();
    private readonly buffers = new Map<string, AudioBuffer | null>();
    private readonly bufferUsed = new Map<string, number>();
    private readonly loading = new Set<string>();
    private readonly queue: Array<() => Promise<void>> = [];
    private inflight = 0;
    private readonly voices = new Set<Voice>();
    private readonly whines = new Map<string, WhineVoice>();
    private readonly beds = new Map<string, Bed>();
    private readonly started = new Set<string>();
    private scheduledTo = 0;
    private plannedAt = 0;
    private readonly heard = new Set<ArkSoundManifest>();
    /** Each animal's latest call: when it starts (shared ms), how long it lasts (ms) and its type, for its head to come up with it. */
    private readonly calling = new Map<string, {at: number; ms: number; type: ArkCallType | null}>();
    /** Lane CALLS: until when (shared ms) an animal's context call sounds: its calm calls wait. */
    private readonly contextUntil = new Map<string, number>();
    private readonly bedCredits = new Map<string, ArkSoundCredit[]>();
    /** Buffers whose loop seam is already blended. */
    private readonly seamed = new WeakSet<AudioBuffer>();
    private readonly shotsStarted = new Set<string>();
    private disposed = false;
    /** How many calls and beds have started (for the page's tests and the perf numbers). */
    readonly counts = {calls: 0, alarms: 0, context: 0, beds: 0, fetches: 0, shots: 0, fx: 0};
    private noise: AudioBuffer | null = null;
    private readonly fxVoices = new Set<FxVoice>();
    private fxHeard = false;
    /** Lane CALLS: the last calls played (shared ms, who, what), for the page's call log and tests. */
    readonly log: Array<{at: number; animalId: string; speciesProfileId: string; type: ArkCallType | `calm:${ArkCallMood}`; distance: number; level: number; bed: number}> = [];
    /** The beds' combined level now (the root of their levels' squares, after the volume's 1), for the call log. */
    private bedLevel = 0;
    /** Lane CALLS audibility: the last frame's listener and animals in hearing, and the beds' level (the page's audit). */
    heardNow: {listener: ArkListener; animals: ArkAudioAnimal[]; bed: number; tier: ArkSoundTier} | null = null;
    /** The beds' format this device decodes: WebM Opus where it can, else M4A (AAC). */
    readonly format: "webm" | "m4a";

    constructor(private readonly options: ArkAudioOptions) {
        this.volume = Math.min(Math.max(options.volume ?? 0.7, 0), 1);
        this.tier = options.tier;
        this.fetcher = options.fetch ?? ((url) => fetch(url, {cache: "force-cache"}));
        this.format = preferredFormat();
    }

    /** The context exists (the viewer has tapped sound on at least once). */
    get unlocked(): boolean {
        return Boolean(this.ctx);
    }

    /** Sound is on and playing (not hidden). */
    get playing(): boolean {
        return Boolean(this.ctx) && this.on && !this.hidden;
    }

    private tap: MediaStreamAudioDestinationNode | null = null;

    /**
     * GROWTH "Share this moment": the Ark's mix as a MediaStream for a clip (what the viewer hears, after the volume),
     * or null while sound was never turned on (no context: the clip is silent, nothing is made for it).
     */
    captureStream(): MediaStream | null {
        if (this.disposed || !this.ctx || !this.master || typeof this.ctx.createMediaStreamDestination !== "function") return null;
        if (!this.tap) {
            this.tap = this.ctx.createMediaStreamDestination();
            this.master.connect(this.tap);
        }
        return this.tap.stream;
    }

    /**
     * Turn sound on from a tap: makes (or wakes) the one AudioContext. Call it
     * only inside the tap's own handler: browsers and the apps' web views
     * allow audio to start nowhere else. False when the device has no WebAudio.
     */
    unlock(): boolean {
        if (this.disposed) return false;
        if (!this.ctx) {
            const ctx = (this.options.createContext ?? defaultContext)();
            if (!ctx) return false;
            this.ctx = ctx;
            this.master = ctx.createGain();
            this.master.gain.value = 0;
            this.muffle = ctx.createBiquadFilter();
            this.muffle.type = "lowpass";
            this.muffle.frequency.value = 20000;
            this.muffle.connect(this.master);
            this.master.connect(ctx.destination);
            this.bedBus = ctx.createGain();
            this.bedBus.gain.value = 1;
            this.bedBus.connect(this.muffle);
            // Older WebKit: a silent sample started inside the tap opens the audio for good.
            try {
                const silent = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
                const source = ctx.createBufferSource();
                source.buffer = silent;
                source.connect(ctx.destination);
                source.start(0);
            } catch {
                // Nothing to open.
            }
        }
        void this.ctx.resume?.().catch(() => undefined);
        this.setOn(true);
        return true;
    }

    /** On (needs `unlock` first) or off: the master fades, and off the context sleeps. */
    setOn(on: boolean) {
        if (on && !this.ctx) return;
        this.on = on;
        this.applyMaster();
        if (!this.ctx) return;
        if (on && !this.hidden) void this.ctx.resume?.().catch(() => undefined);
        if (!on) this.sleepSoon();
    }

    /** DIALOGUE-VOICES (owner 2026-12-21: "keep the animal sounds"): lowers the whole scene (calls, beds, steps) under a spoken line. */
    setUnderSpeech(under: boolean) {
        if (this.underSpeech === under) return;
        this.underSpeech = under;
        this.applyMaster();
    }

    setVolume(volume: number) {
        this.volume = Math.min(Math.max(Number.isFinite(volume) ? volume : 0.7, 0), 1);
        this.applyMaster();
    }

    setTier(tier: ArkSoundTier) {
        this.tier = tier;
    }

    /** The page went out of sight (or the app's panel closed): silence and sleep; back on when seen again. */
    setHidden(hidden: boolean) {
        this.hidden = hidden;
        this.applyMaster();
        if (!this.ctx) return;
        if (hidden) this.sleepSoon();
        else if (this.on) void this.ctx.resume?.().catch(() => undefined);
    }

    /** A tap anywhere while sound is on: wakes a context the system suspended (iOS after a call or the lock screen). */
    touch() {
        if (this.ctx && this.on && !this.hidden && this.ctx.state !== "running") void this.ctx.resume?.().catch(() => undefined);
    }

    private applyMaster() {
        if (!this.ctx || !this.master) return;
        const target = this.on && !this.hidden ? this.volume * (this.underSpeech ? SPEECH_UNDER : 1) : 0;
        const at = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues?.(at);
        this.master.gain.setTargetAtTime(target, at, 0.12);
    }

    private sleepSoon() {
        const ctx = this.ctx;
        if (!ctx) return;
        setTimeout(() => {
            if (this.ctx === ctx && (!this.on || this.hidden)) void ctx.suspend?.().catch(() => undefined);
        }, 600);
    }

    // MARK: Downloads (only while on)

    private run(task: () => Promise<void>) {
        this.queue.push(task);
        this.pump();
    }

    private pump() {
        while (this.inflight < FETCHES_AT_ONCE && this.queue.length) {
            const task = this.queue.shift()!;
            this.inflight++;
            task()
                .catch(() => undefined)
                .finally(() => {
                    this.inflight--;
                    this.pump();
                });
        }
    }

    private manifestOf(speciesProfileId: string): ArkSoundManifest | null | undefined {
        if (this.manifests.has(speciesProfileId)) return this.manifests.get(speciesProfileId);
        const base = this.options.soundBase;
        if (!base || this.loading.has(speciesProfileId)) return undefined;
        this.loading.add(speciesProfileId);
        this.run(async () => {
            this.counts.fetches++;
            try {
                const response = await this.fetcher(soundManifestUrl(base, speciesProfileId));
                this.manifests.set(speciesProfileId, response.ok ? parseSoundManifest(await response.json()) : null);
            } catch {
                this.manifests.set(speciesProfileId, null);
            } finally {
                this.loading.delete(speciesProfileId);
            }
        });
        return undefined;
    }

    /**
     * Lane CALLS (a catch, PC-FEEL 12-05): calls cued for a moment by the scene (`cue`), each a bout from the caller's own
     * bank, played once its manifest and recording are in (an animal held, no longer drawn, as a caught prey, too).
     * One whose bank is still on its way waits at most `CUE_WAIT_MS`; none, or held back: dropped.
     */
    private cued: Array<{animal: ArkAudioAnimal; call: ArkContextCall; until: number}> = [];
    /** How many cued bouts were played (tests). */
    cuedPlayed = 0;

    cue(animal: ArkAudioAnimal, call: ArkContextCall, nowMs: number) {
        if (!this.on || this.disposed) return;
        this.cued.push({animal, call, until: nowMs + CUE_WAIT_MS});
        if (this.cued.length > 16) this.cued.shift();
    }

    private stepCued(listener: ArkListener, nowMs: number) {
        if (!this.cued.length) return;
        const base = this.options.soundBase;
        this.cued = this.cued.filter((cue) => {
            if (!base || nowMs > cue.until) return false;
            const a = cue.animal;
            let waiting = false;
            const voice = callVoice({species_profile_id: a.speciesProfileId, kind_species_profile_id: a.kindSpeciesProfileId}, (id) => {
                const manifest = this.manifestOf(id);
                if (manifest === undefined) waiting = true;
                return manifest && manifest.credits.length ? manifest : null;
            });
            if (!voice) return waiting;
            const manifest = this.manifests.get(voice.speciesProfileId)!;
            const buffer = this.bufferOf(soundAudioUrl(base, voice.speciesProfileId, manifest), nowMs);
            if (buffer === undefined) return true;
            if (!buffer) return false;
            const carry = voiceCarry(voiceProfile({voiceSpeciesProfileId: voice.speciesProfileId, slug: a.slug, plan: a.plan}), this.tier);
            const bout = contextBout({id: a.id, x: a.x, y: a.y, z: a.z, ref: carry.ref, max: carry.max}, cue.call, {calls: manifest.calls, grains: manifest.grains, ioi: manifest.rhythm?.ioi ?? null}, listener, nowMs, this.tier);
            let played = false;
            for (const call of bout) played = this.play(call, buffer, manifest, nowMs, CALL_PRIORITY[cue.call.type], voice.speciesProfileId) || played;
            if (played) this.cuedPlayed++;
            return false;
        });
    }

    /** Sounds that failed to arrive: how many times in a row, and when they may be asked for again (`performance.now()`). */
    private readonly retries = new Map<string, {count: number; until: number}>();

    private bufferOf(url: string, now: number): AudioBuffer | null | undefined {
        if (this.buffers.has(url)) {
            this.bufferUsed.set(url, now);
            return this.buffers.get(url);
        }
        const ctx = this.ctx;
        if (!ctx || this.loading.has(url)) return undefined;
        // (One that only failed to arrive waits its turn before it is asked for again.)
        const again = this.retries.get(url);
        if (again && performance.now() < again.until) return undefined;
        this.loading.add(url);
        this.run(async () => {
            this.counts.fetches++;
            try {
                const response = await this.fetcher(url);
                if (!response.ok) {
                    // (A fetcher that gives no status, a test's: final, as every failure was before.)
                    const status = (response as {status?: number}).status;
                    throw new ModelFileError(`sound ${status ?? "not read"}`, typeof status === "number" ? finalStatus(status) : true);
                }
                const data = await response.arrayBuffer();
                const buffer = await new Promise<AudioBuffer>((resolve, reject) => {
                    const promised = ctx.decodeAudioData(data, resolve, reject) as unknown as Promise<AudioBuffer> | undefined;
                    promised?.then?.(resolve, reject);
                });
                this.buffers.set(url, buffer);
                this.bufferUsed.set(url, now);
                this.retries.delete(url);
                this.evictBuffers();
            } catch (error) {
                // A file that is not there, or is not sound: never asked for again. One that only failed to arrive (a
                // phone changing networks): again when it is next wanted, after a wait that grows; before, that sound
                // was silent for the whole visit.
                if (readIsFinal(error)) this.buffers.set(url, null);
                else {
                    const count = (this.retries.get(url)?.count ?? 0) + 1;
                    this.retries.set(url, {count, until: performance.now() + retrySeconds(count) * 1000});
                }
            } finally {
                this.loading.delete(url);
            }
        });
        return undefined;
    }

    private evictBuffers() {
        const live = this.buffers.size;
        if (live <= KEEP_BUFFERS) return;
        const busy = new Set(Array.from(this.beds.values()).map((bed) => bed.url));
        const order = Array.from(this.bufferUsed.entries()).filter(([url]) => !busy.has(url)).sort((a, b) => a[1] - b[1]);
        for (let i = 0; i < live - KEEP_BUFFERS && i < order.length; i++) {
            this.buffers.delete(order[i][0]);
            this.bufferUsed.delete(order[i][0]);
        }
    }

    // MARK: Every frame

    step(frame: ArkAudioFrame) {
        if (!this.ctx || !this.master || this.disposed) return;
        const ctx = this.ctx;
        const nowMs = frame.nowMs;
        // Ended voices go.
        this.voices.forEach((voice) => {
            if (ctx.currentTime > voice.ends + 0.05) this.voices.delete(voice);
        });
        this.retireBeds(ctx.currentTime);
        this.stepWhines(this.on && !this.hidden ? frame.whines ?? [] : [], frame.listener);
        if (!this.on || this.hidden) {
            this.scheduledTo = nowMs + LOOKAHEAD_MS;
            return;
        }
        const lowpass = frame.beds.reduce((low, bed) => (bed.lowpassHz && bed.lowpassHz < low ? bed.lowpassHz : low), frame.underwater ? 650 : 20000);
        this.muffle?.frequency.setTargetAtTime(lowpass, ctx.currentTime, 0.15);

        // Who could call: its own (or its kind's) bank, credited, not held back.
        const sources: ArkCallSource[] = [];
        const voiceOf = new Map<string, {manifest: ArkSoundManifest; speciesProfileId: string}>();
        for (const animal of frame.animals) {
            const d = Math.hypot(animal.x - frame.listener.x, animal.y - frame.listener.y, animal.z - frame.listener.z);
            // (No voice carries past 160 m: its manifest is not even asked for.)
            if (d > 160) continue;
            const voice = callVoice({species_profile_id: animal.speciesProfileId, kind_species_profile_id: animal.kindSpeciesProfileId}, (id) => {
                const manifest = this.manifestOf(id);
                return manifest && manifest.credits.length ? manifest : null;
            });
            if (!voice) continue;
            // Lane CALLS audibility: its voice's group (a breed's is its kind's: a beagle barks as a dog), its reach and rate.
            const profile = voiceProfile({voiceSpeciesProfileId: voice.speciesProfileId, slug: animal.slug, plan: animal.plan});
            const carry = voiceCarry(profile, this.tier);
            if (d > carry.max) continue;
            const manifest = this.manifests.get(voice.speciesProfileId)!;
            voiceOf.set(animal.id, {manifest, speciesProfileId: voice.speciesProfileId});
            // (A startle-prone one, a dog: the others close by, awake, set it calling more.)
            const othersNear = profile.startle > 0 ? frame.animals.reduce((n, o) => n + (o.id !== animal.id && o.mood !== "asleep" && Math.hypot(o.x - animal.x, o.z - animal.z) < STARTLE_RADIUS ? 1 : 0), 0) : 0;
            const voicing = callVoicing(profile, manifest.calls, animal.mood, animal.hours ?? 12, othersNear);
            sources.push({id: animal.id, x: animal.x, y: animal.y, z: animal.z, mood: animal.mood, pace: speciesCallPace(manifest), callCount: manifest.calls.length, ref: carry.ref, max: carry.max, voicing, visible: animal.visible});
        }
        const base = this.options.soundBase;
        const urlOf = (id: string) => {
            const v = voiceOf.get(id);
            return v && base ? soundAudioUrl(base, v.speciesProfileId, v.manifest) : null;
        };

        // Lane CALLS: the context calls at once, alarms first, each a bout from its own bank (they take a calmer
        // voice's place when the cap is full).
        const called = new Set<string>();
        for (const c of frame.calls ?? []) {
            const source = sources.find((s) => s.id === c.id);
            const url = source ? urlOf(c.id) : null;
            if (!source || !url) continue;
            const voice = voiceOf.get(c.id)!;
            const buffer = this.bufferOf(url, nowMs);
            if (!buffer) continue;
            if (c.type === "alarm") called.add(c.id);
            const bout = contextBout(source, c, {calls: voice.manifest.calls, grains: voice.manifest.grains, ioi: voice.manifest.rhythm?.ioi ?? null}, frame.listener, nowMs, this.tier);
            for (const call of bout) this.play(call, buffer, voice.manifest, nowMs, CALL_PRIORITY[c.type], voice.speciesProfileId);
        }
        // Lane CALLS: the calls cued for a moment (a catch's cry), alarms' priority.
        this.stepCued(frame.listener, nowMs);
        // Alarms at once (they take the place of the quietest calm call when the cap is full).
        for (const id of frame.alarms) {
            if (called.has(id)) continue;
            const source = sources.find((s) => s.id === id);
            const url = source ? urlOf(id) : null;
            if (!source || !url) continue;
            const call = alarmCall(source, frame.listener, nowMs, this.tier);
            const buffer = this.bufferOf(url, nowMs);
            if (call && buffer) this.play(call, buffer, voiceOf.get(id)!.manifest, nowMs, CALL_PRIORITY.alarm, voiceOf.get(id)!.speciesProfileId);
        }

        // The calm calls of the coming moment, planned a few times a second.
        if (nowMs - this.plannedAt >= PLAN_EVERY_MS || nowMs < this.plannedAt) {
            this.plannedAt = nowMs;
            const from = Math.max(this.scheduledTo, nowMs);
            const to = nowMs + LOOKAHEAD_MS;
            if (to > from) {
                // Their sprites load as they come into hearing.
                for (const source of sources) {
                    const url = urlOf(source.id);
                    if (url) this.bufferOf(url, nowMs);
                }
                for (const call of planCalls(sources, frame.listener, from, to, this.tier)) {
                    const key = `${call.animalId}@${call.at}`;
                    if (this.started.has(key)) continue;
                    // (One giving a context call now does not also make its calm call over it.)
                    if ((this.contextUntil.get(call.animalId) ?? -Infinity) > call.at - 400) continue;
                    const url = urlOf(call.animalId);
                    const buffer = url ? this.bufferOf(url, nowMs) : null;
                    if (!buffer) continue;
                    if (this.play(call, buffer, voiceOf.get(call.animalId)!.manifest, nowMs, CALM_PRIORITY, voiceOf.get(call.animalId)!.speciesProfileId)) this.started.add(key);
                }
                this.scheduledTo = to;
                if (this.started.size > 512) this.started.clear();
            }
        }

        if (frame.fx?.length) this.playFx(frame);
        this.stepBeds(frame, nowMs);
        this.heardNow = {listener: frame.listener, animals: frame.animals, bed: this.bedLevel, tier: this.tier};
        // The beds ducked while a clear call sounds, back up as it ends (down fast, up slowly).
        const t = ctx.currentTime;
        const duck = bedDuck(Array.from(this.voices).filter((v) => v.starts <= t + 0.02 && v.ends >= t).map((v) => v.loudness * CALL_LEVEL));
        if (this.bedBus && Math.abs(duck - this.duck) > 0.01) {
            this.bedBus.gain.setTargetAtTime(duck, t, duck < this.duck ? 0.03 : 0.35);
            this.duck = duck;
        }
    }

    /**
     * BLOOD MEALS: each mosquito on the wing in hearing a sustained voice (a sawtooth at her wingbeat, softened, with a
     * slight flutter), its loudness, pan and Doppler-ish pitch followed every frame; out of hearing, faded and stopped.
     */
    private stepWhines(list: ReadonlyArray<{id: string; x: number; y: number; z: number; hz: number}>, listener: ArkListener) {
        const ctx = this.ctx!;
        const t = ctx.currentTime;
        const heard = list
            .map((w) => ({w, mix: listenerMix(listener, w.x, w.y, w.z, WHINE_REF, WHINE_HEARD)}))
            .filter((h) => h.mix.distance < WHINE_HEARD)
            .sort((a, b) => a.mix.distance - b.mix.distance)
            .slice(0, WHINE_VOICES);
        const keep = new Set(heard.map((h) => h.w.id));
        this.whines.forEach((voice, id) => {
            if (keep.has(id)) return;
            voice.gain.gain.setTargetAtTime(0, t, 0.08);
            try {
                voice.osc.stop(t + 0.5);
                voice.lfo?.stop(t + 0.5);
            } catch {
                // Done.
            }
            this.whines.delete(id);
        });
        if (typeof ctx.createOscillator !== "function") return;
        for (const {w, mix} of heard) {
            let voice = this.whines.get(w.id);
            if (!voice) {
                const osc = ctx.createOscillator();
                osc.type = "sawtooth";
                osc.frequency.value = w.hz;
                const soften = typeof ctx.createBiquadFilter === "function" ? ctx.createBiquadFilter() : null;
                if (soften) {
                    soften.type = "lowpass";
                    soften.frequency.value = 2600;
                }
                const gain = ctx.createGain();
                gain.gain.value = 0;
                const pan = typeof ctx.createStereoPanner === "function" ? ctx.createStereoPanner() : null;
                (soften ? osc.connect(soften).connect(gain) : osc.connect(gain));
                if (pan) gain.connect(pan).connect(this.muffle!);
                else gain.connect(this.muffle!);
                // (Her wingbeat wavers a little, a few times a second.)
                const lfo = ctx.createOscillator();
                lfo.frequency.value = 5 + (w.hz % 3);
                const depth = ctx.createGain();
                depth.gain.value = w.hz * 0.012;
                lfo.connect(depth).connect(osc.frequency);
                osc.start(t);
                lfo.start(t);
                voice = {osc, lfo, gain, pan, distance: mix.distance, at: t};
                this.whines.set(w.id, voice);
            }
            const away = radialSpeed(voice.distance, mix.distance, t - voice.at);
            voice.distance = mix.distance;
            voice.at = t;
            voice.osc.frequency.setTargetAtTime(whineDoppler(w.hz, away), t, 0.05);
            voice.gain.gain.setTargetAtTime(whineLevel(mix.distance) * WHINE_LEVEL, t, 0.05);
            if (voice.pan) voice.pan.pan.setTargetAtTime(mix.pan, t, 0.05);
        }
    }

    /** PERF 12-04: the frame's steps and water sounds, made from noise (the nearest and the steered first; the tier's cap). */
    private playFx(frame: ArkAudioFrame) {
        const ctx = this.ctx!;
        if (typeof ctx.createBiquadFilter !== "function" || typeof ctx.createBufferSource !== "function") return;
        const noise = (this.noise ??= makeNoise(ctx));
        if (!noise) return;
        const t = ctx.currentTime;
        this.fxVoices.forEach((v) => {
            if (t > v.ends + 0.05) this.fxVoices.delete(v);
        });
        const cap = FX_TIERS[this.tier].voices;
        for (const sound of frame.fx ?? []) {
            const heard = fxHeard(sound.kind);
            const mix = listenerMix(frame.listener, sound.x, sound.y, sound.z, 2.5, heard);
            if (mix.distance > heard) continue;
            const jitter = fxJitter(sound.id, sound.at);
            const tone = fxTone(sound, jitter);
            const loudness = tone.level * mix.gain;
            if (loudness < 0.01) continue;
            if (this.fxVoices.size >= cap) {
                // (Full: it takes the quietest one's place if it is louder, or the steered one's own step.)
                const quietest = Array.from(this.fxVoices).filter((v) => !v.steered).sort((a, b) => a.loudness - b.loudness)[0];
                if (!quietest || (quietest.loudness >= loudness && !sound.steered)) continue;
                this.fxVoices.delete(quietest);
                quietest.stop();
            }
            const when = t + Math.max(0, (sound.at - frame.nowMs) / 1000);
            const length = tone.attack + tone.decay * 4;
            const source = ctx.createBufferSource();
            source.buffer = noise;
            const filter = ctx.createBiquadFilter();
            filter.type = tone.filter;
            filter.Q.value = tone.q;
            filter.frequency.setValueAtTime(tone.hz, when);
            filter.frequency.exponentialRampToValueAtTime(Math.max(tone.endHz, 40), when + length);
            const gain = ctx.createGain();
            const peak = loudness * FX_LEVEL;
            gain.gain.setValueAtTime(0, when);
            gain.gain.linearRampToValueAtTime(peak, when + tone.attack);
            gain.gain.setTargetAtTime(0, when + tone.attack, tone.decay);
            const pan = typeof ctx.createStereoPanner === "function" ? ctx.createStereoPanner() : null;
            if (pan) pan.pan.value = mix.pan;
            const out: AudioNode = pan ?? gain;
            if (pan) gain.connect(pan);
            out.connect(this.muffle!);
            source.connect(filter).connect(gain);
            const nodes: AudioNode[] = [source, filter, gain];
            if (pan) nodes.push(pan);
            const oscillators: OscillatorNode[] = [];
            // A shake's rattle: the noise's level swung a dozen times a second.
            if (tone.tremolo > 0 && typeof ctx.createOscillator === "function") {
                const wobble = ctx.createOscillator();
                wobble.frequency.value = tone.tremolo;
                const depth = ctx.createGain();
                depth.gain.value = peak * 0.8;
                wobble.connect(depth).connect(gain.gain);
                wobble.start(when);
                wobble.stop(when + length);
                oscillators.push(wobble);
                nodes.push(wobble, depth);
            }
            // A heavy foot's (or a big plunge's) thump under it.
            if (tone.thumpHz > 0 && typeof ctx.createOscillator === "function") {
                const thump = ctx.createOscillator();
                thump.type = "sine";
                thump.frequency.setValueAtTime(tone.thumpHz * 1.6, when);
                thump.frequency.exponentialRampToValueAtTime(tone.thumpHz, when + 0.06);
                const level = ctx.createGain();
                level.gain.setValueAtTime(0, when);
                level.gain.linearRampToValueAtTime(peak * 0.9, when + 0.004);
                level.gain.setTargetAtTime(0, when + 0.004, Math.min(tone.decay, 0.08));
                thump.connect(level).connect(out);
                thump.start(when);
                thump.stop(when + Math.min(length, 0.5));
                oscillators.push(thump);
                nodes.push(thump, level);
            }
            // (Its own stretch of the noise: no two steps the same.)
            const offset = jitter * Math.max(noise.duration - length, 0);
            source.start(when, offset, Math.min(length, noise.duration));
            const voice: FxVoice = {
                ends: when + length,
                loudness,
                steered: Boolean(sound.steered),
                stop: () => {
                    for (const node of [source, ...oscillators]) {
                        try {
                            node.stop();
                        } catch {
                            // Not started, or done.
                        }
                    }
                }
            };
            source.onended = () => {
                this.fxVoices.delete(voice);
                for (const node of nodes) {
                    try {
                        node.disconnect();
                    } catch {
                        // Gone.
                    }
                }
            };
            this.fxVoices.add(voice);
            this.counts.fx++;
            if (!this.fxHeard) {
                this.fxHeard = true;
                this.options.onCredits?.();
            }
        }
    }

    private play(call: ArkPlannedCall, buffer: AudioBuffer, manifest: ArkSoundManifest, nowMs: number, priority: number, speciesProfileId = ""): boolean {
        const ctx = this.ctx!;
        const span = call.grain ? manifest.grains[call.call] : manifest.calls[call.call] ?? manifest.calls[0];
        if (!span) return false;
        const cap = ARK_SOUND_TIERS[this.tier].calls;
        const loudness = call.gain;
        // (A context call's cap counts callers: a bout's calls follow one another, never over each other.)
        const others = call.type ? Array.from(this.voices).filter((v) => v.animalId !== call.animalId) : null;
        if ((others ? new Set(others.map((v) => v.animalId)).size : this.voices.size) >= cap) {
            if (priority <= CALM_PRIORITY) return false;
            // A context call (an alarm first) takes the quietest calmer caller's place.
            const quietest = (others ?? Array.from(this.voices)).filter((v) => v.priority < priority).sort((a, b) => a.priority - b.priority || a.loudness - b.loudness)[0];
            if (!quietest) return false;
            for (const v of Array.from(this.voices)) if (v.animalId === quietest.animalId && v.priority < priority) this.stopVoice(v);
        }
        const when = ctx.currentTime + Math.max(0, (call.at - nowMs) / 1000);
        const [offset, duration] = span;
        if (offset >= buffer.duration) return false;
        const length = Math.min(duration, buffer.duration - offset);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = call.rate;
        const gain = ctx.createGain();
        gain.gain.value = loudness * CALL_LEVEL;
        let pan: StereoPannerNode | null = null;
        if (typeof ctx.createStereoPanner === "function") {
            pan = ctx.createStereoPanner();
            pan.pan.value = call.pan;
            source.connect(gain).connect(pan).connect(this.muffle!);
        } else {
            source.connect(gain).connect(this.muffle!);
        }
        source.start(when, offset, length);
        const voice: Voice = {source, gain, starts: when, ends: when + length / Math.max(call.rate, 0.5), mood: call.mood, loudness, animalId: call.animalId, priority};
        source.onended = () => {
            this.voices.delete(voice);
            try {
                source.disconnect();
                gain.disconnect();
                pan?.disconnect();
            } catch {
                // Already gone.
            }
        };
        this.voices.add(voice);
        const ms = (length / Math.max(call.rate, 0.5)) * 1000;
        // (A bout's later calls keep the head up from its first.)
        const before = this.calling.get(call.animalId);
        const joined = before && call.type && before.type === call.type && call.at <= before.at + before.ms + 1500;
        this.calling.set(call.animalId, joined ? {at: before.at, ms: call.at + ms - before.at, type: call.type ?? null} : {at: call.at, ms, type: call.type ?? null});
        if (this.calling.size > 64) this.calling.delete(this.calling.keys().next().value as string);
        if (call.type) {
            this.contextUntil.set(call.animalId, Math.max(this.contextUntil.get(call.animalId) ?? 0, call.at + ms));
            if (this.contextUntil.size > 64) this.contextUntil.delete(this.contextUntil.keys().next().value as string);
        }
        this.log.push({at: call.at, animalId: call.animalId, speciesProfileId, type: call.type ?? `calm:${call.mood}`, distance: Math.round(call.distance * 10) / 10, level: Math.round(loudness * CALL_LEVEL * 1000) / 1000, bed: Math.round(this.bedLevel * bedDuck([loudness * CALL_LEVEL]) * 1000) / 1000});
        if (this.log.length > 400) this.log.splice(0, this.log.length - 400);
        if (!this.heard.has(manifest)) {
            this.heard.add(manifest);
            this.options.onCredits?.();
        }
        if (call.type === "alarm" || (!call.type && call.mood === "alarm")) this.counts.alarms++;
        else if (call.type) this.counts.context++;
        else this.counts.calls++;
        return true;
    }

    private stopVoice(voice: Voice) {
        this.voices.delete(voice);
        try {
            voice.source.stop();
        } catch {
            // Not started yet, or done.
        }
    }

    /** A bed's URL: as given when absolute or site-relative, else inside the sound bucket's `v1/`. */
    private resolve(url: string): string | null {
        if (/^(https?:|blob:|data:)/.test(url) || url.startsWith("/")) return url;
        const base = this.options.soundBase;
        if (!base) return null;
        return `${base.replace(/\/$/, "")}/${ARK_SOUND_BUCKET_PATH}/${url.replace(/^\.?\//, "")}`;
    }

    private stepBeds(frame: ArkAudioFrame, nowMs: number) {
        const ctx = this.ctx!;
        const resolved = frame.beds.flatMap((bed) => {
            if ((bed.credits?.length ?? 0) === 0) return [];
            // Its own format, or the other where this one failed to decode here.
            const first = this.resolve(bed.url);
            const other = bed.fallbackUrl ? this.resolve(bed.fallbackUrl) : null;
            const url = first && this.buffers.get(first) === null && other ? other : first;
            return url ? [{...bed, url}] : [];
        });
        const wanted = bedsToPlay(resolved, ARK_SOUND_TIERS[this.tier].beds);
        const keep = new Set(wanted.map((bed) => bed.id));
        this.bedLevel = Math.hypot(...wanted.map((bed) => Math.min(Math.max(bed.gain, 0), 1) * BED_LEVEL));
        for (const bed of wanted) {
            const level = Math.min(Math.max(bed.gain, 0), 1) * BED_LEVEL;
            const constant = Math.max((bed.ramp ?? 2.4) / 3, 0.05);
            const playing = this.beds.get(bed.id);
            if (playing && playing.url === bed.url) {
                // Still sounding (or fading out and wanted again): to its new level.
                playing.fadingOut = false;
                playing.stopAt = Infinity;
                playing.gain.gain.setTargetAtTime(level, ctx.currentTime, constant);
                if (playing.pan) playing.pan.pan.setTargetAtTime(bed.pan ?? 0, ctx.currentTime, 0.5);
                continue;
            }
            const buffer = this.bufferOf(bed.url, nowMs);
            if (!buffer) continue;
            // Another file for the same bed (its fallback): the old one stops.
            if (playing) {
                playing.fadingOut = true;
                playing.stopAt = 0;
                this.retireBeds(ctx.currentTime);
            }
            const loopStart = bed.loopStart ?? 0;
            const looped = typeof bed.loopSeconds === "number" && bed.loopSeconds > 0 && loopStart + bed.loopSeconds <= buffer.duration;
            // Once per buffer: the loop's first milliseconds continue from its last, so the codec leaves no tick at the seam.
            if (looped && !this.seamed.has(buffer)) {
                for (let c = 0; c < buffer.numberOfChannels; c++) blendLoopSeam(buffer.getChannelData(c), buffer.sampleRate, loopStart, bed.loopSeconds!);
                this.seamed.add(buffer);
            }
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.loop = true;
            if (looped) {
                source.loopStart = loopStart;
                source.loopEnd = loopStart + bed.loopSeconds!;
            }
            const gain = ctx.createGain();
            gain.gain.value = 0;
            let pan: StereoPannerNode | null = null;
            if (typeof ctx.createStereoPanner === "function") {
                pan = ctx.createStereoPanner();
                pan.pan.value = bed.pan ?? 0;
                source.connect(gain).connect(pan).connect(this.bedBus ?? this.muffle!);
            } else {
                source.connect(gain).connect(this.bedBus ?? this.muffle!);
            }
            // At the shared point of its loop (the same moment for every viewer), else its own point of the buffer.
            const at = looped && typeof bed.offset === "number" && bed.offset >= loopStart && bed.offset < loopStart + bed.loopSeconds! ? bed.offset : looped ? loopStart : (buffer.duration * ((nowMs / 1000) % 97)) / 97;
            source.start(ctx.currentTime, at);
            gain.gain.setTargetAtTime(level, ctx.currentTime, constant);
            this.beds.set(bed.id, {source, gain, pan, url: bed.url, fadingOut: false, stopAt: Infinity, ramp: Math.max(bed.ramp ?? 2.4, 0.3)});
            this.counts.beds++;
            if (bed.credits && !this.bedCredits.has(bed.url)) {
                this.bedCredits.set(bed.url, bed.credits);
                this.options.onCredits?.();
            }
        }
        this.beds.forEach((bed, id) => {
            if (!keep.has(id) && !bed.fadingOut) this.fadeBed(bed, ctx.currentTime);
        });
    }

    private fadeBed(bed: Bed, at: number) {
        bed.fadingOut = true;
        bed.gain.gain.setTargetAtTime(0, at, bed.ramp / 3);
        bed.stopAt = at + bed.ramp * 1.6;
    }

    private retireBeds(at: number) {
        this.beds.forEach((bed, id) => {
            if (!bed.fadingOut || at < bed.stopAt) return;
            try {
                bed.source.stop();
                bed.source.disconnect();
                bed.gain.disconnect();
                bed.pan?.disconnect();
            } catch {
                // Done.
            }
            if (this.beds.get(id) === bed) this.beds.delete(id);
        });
    }

    /** Fetch (and decode) these now, ahead of need (thunder once a storm is near). Only while sound is on. */
    preload(urls: Array<string | undefined>) {
        if (!this.ctx || !this.on) return;
        const now = Date.now();
        for (const url of urls) {
            const resolved = url ? this.resolve(url) : null;
            if (resolved) this.bufferOf(resolved, now);
        }
    }

    /**
     * A one-shot at its shared moment (thunder `at`, after its flash): played once, panned, not counted against the
     * calls' cap; skipped when its sprite isn't in yet or its moment has passed.
     */
    shot(clip: ArkAudioShot, nowMs: number): boolean {
        const ctx = this.ctx;
        if (!ctx || !this.master || !this.on || this.hidden || (clip.credits?.length ?? 0) === 0) return false;
        const key = `${clip.id}@${clip.at}`;
        if (this.shotsStarted.has(key) || clip.at < nowMs - 250) return false;
        const first = this.resolve(clip.url);
        const other = clip.fallbackUrl ? this.resolve(clip.fallbackUrl) : null;
        const url = first && this.buffers.get(first) === null && other ? other : first;
        const buffer = url ? this.bufferOf(url, nowMs) : null;
        if (!buffer) return false;
        this.shotsStarted.add(key);
        if (this.shotsStarted.size > 256) this.shotsStarted.clear();
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        const gain = ctx.createGain();
        gain.gain.value = Math.min(Math.max(clip.gain, 0), 1) * BED_LEVEL * 1.6;
        let pan: StereoPannerNode | null = null;
        if (typeof ctx.createStereoPanner === "function") {
            pan = ctx.createStereoPanner();
            pan.pan.value = clip.pan ?? 0;
            source.connect(gain).connect(pan).connect(this.muffle!);
        } else {
            source.connect(gain).connect(this.muffle!);
        }
        source.start(ctx.currentTime + Math.max(0, (clip.at - nowMs) / 1000));
        source.onended = () => {
            try {
                source.disconnect();
                gain.disconnect();
                pan?.disconnect();
            } catch {
                // Gone.
            }
        };
        this.counts.shots++;
        if (clip.credits && !this.bedCredits.has(clip.id)) {
            this.bedCredits.set(clip.id, clip.credits);
            this.options.onCredits?.();
        }
        return true;
    }

    /** Every recording heard in this visit (calls and beds), one line per recordist, licence and source. */
    credits(): Array<{text: string; page: string | null; license: string}> {
        const bedManifests = Array.from(this.bedCredits.values()).map((credits) => ({credits}) as unknown as ArkSoundManifest);
        const lines = soundCreditLines([...Array.from(this.heard), ...bedManifests]);
        // (The steps and splashes: no recording, made here.)
        return this.fxHeard ? [...lines, {...SYNTH_CREDIT}] : lines;
    }

    /** The recordists of one species' own voice (the tap card's "Sounds:" line), once its manifest is in. */
    creditsFor(speciesProfileId: string, kindSpeciesProfileId?: string | null): Array<{text: string; page: string | null; license: string}> {
        const voice = callVoice({species_profile_id: speciesProfileId, kind_species_profile_id: kindSpeciesProfileId}, (id) => this.manifests.get(id) ?? null);
        return voice ? soundCreditLines([this.manifests.get(voice.speciesProfileId)]) : [];
    }

    /** An animal's latest call heard (shared ms, length, and its context type: null for a calm call), or null. */
    callOf(animalId: string): {at: number; ms: number; type: ArkCallType | null} | null {
        return this.calling.get(animalId) ?? null;
    }

    /** Voices sounding now and beds playing (for stats). */
    activity(): {voices: number; beds: number; on: boolean} {
        return {voices: this.voices.size + this.fxVoices.size, beds: Array.from(this.beds.values()).filter((bed) => !bed.fadingOut).length, on: this.playing};
    }

    private uiAt = new Map<UiSoundName, number>();
    /** The UI sounds made (for tests and the page's audit). */
    uiCount = 0;

    /**
     * UI CLICK SOUNDS (`ark-ui-sounds.ts`): a button's tap, a toggle, a panel, a catch, on the Ark's own sound: only while
     * it is on and seen, at its volume (the master), never muffled (the master, after the underwater filter). False when
     * not made (sound off, never turned on, the same sound a moment ago).
     */
    ui(name: UiSoundName): boolean {
        const ctx = this.ctx;
        if (!ctx || !this.master || !this.on || this.hidden || this.disposed) return false;
        if (typeof ctx.createOscillator !== "function" || typeof ctx.createBufferSource !== "function") return false;
        const t = ctx.currentTime;
        if (t - (this.uiAt.get(name) ?? -1) < UI_REPEAT_GAP) return false;
        this.uiAt.set(name, t);
        if (ctx.state === "suspended") void ctx.resume?.().catch(() => undefined);
        scheduleUiSound(ctx, this.master, name, t + 0.005, UI_LEVEL);
        this.uiCount++;
        return true;
    }

    dispose() {
        this.disposed = true;
        this.voices.forEach((voice) => this.stopVoice(voice));
        this.fxVoices.forEach((voice) => voice.stop());
        this.fxVoices.clear();
        this.whines.forEach((voice) => {
            try {
                voice.osc.stop();
                voice.lfo?.stop();
            } catch {
                // Done.
            }
        });
        this.whines.clear();
        this.beds.forEach((bed) => {
            try {
                bed.source.stop();
            } catch {
                // Done.
            }
        });
        this.beds.clear();
        this.queue.length = 0;
        void this.ctx?.close?.().catch(() => undefined);
        this.ctx = null;
    }
}

/** One second of white noise (the same every visit), the steps' and splashes' only source. */
function makeNoise(ctx: AudioContext): AudioBuffer | null {
    try {
        const rate = ctx.sampleRate || 44100;
        const buffer = ctx.createBuffer(1, rate, rate);
        const data = buffer.getChannelData(0);
        let seed = 0x2545f491;
        for (let i = 0; i < data.length; i++) {
            seed ^= seed << 13;
            seed ^= seed >>> 17;
            seed ^= seed << 5;
            data[i] = ((seed >>> 0) / 4294967296) * 2 - 1;
        }
        return buffer;
    } catch {
        return null;
    }
}
