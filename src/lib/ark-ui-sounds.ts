/**
 * UI CLICK SOUNDS (coordinator 70 for GROWTH's UI clean-up, the owner 12-05: "add sounds to button clicks and ensure
 * buttons feel clicked"): a small kit of soft, natural taps, wood and leaf rather than beeps, synthesised in the
 * browser (no recordings: nothing to license, `SYNTH_CREDIT`'s rule). Played through the Ark's own sound (`ark-audio.ts`
 * `ui`): only once the viewer has turned the Ark's sound on, silent when it is off or the page is hidden, at the Ark's
 * volume, never muffled underwater.
 *
 * How each is made (`UI_SOUNDS`): layers of a short noise burst through a filter (the contact: a fingertip on wood, a
 * leaf brushed) and a pitched "body" (a sine with a quick fall in pitch, the ring of a small wooden bar: a wood block's
 * or a marimba's, Fletcher & Rossing 1998, The Physics of Musical Instruments, ch. 19), each with its own attack, decay
 * and start. Quiet: the loudest is under half the calls' level.
 *
 * Use (any component): `import {uiSound} from "@/lib/ark-ui-sounds"; onClick={() => { uiSound("tap"); ... }}`. It does
 * nothing until an Ark scene with its sound on is on the page (`addUiSoundPlayer`), so calling it anywhere is safe.
 */

export const UI_SOUND_NAMES = ["tap", "toggleOn", "toggleOff", "open", "close", "denied", "success", "steerStart", "steerStop"] as const;
export type UiSoundName = (typeof UI_SOUND_NAMES)[number];

/** One layer: noise through a filter (`noise`), or a sine "body" (`tone`). Times in s; `hz` glides to `endHz` over the layer. */
export type UiLayer = {
    source: "noise" | "tone";
    filter?: "bandpass" | "lowpass" | "highpass";
    q?: number;
    hz: number;
    endHz: number;
    delay: number;
    attack: number;
    decay: number;
    level: number;
};

const wood = (hz: number, endHz: number, delay = 0, level = 1): UiLayer[] => [
    // The contact: a tick of bright noise, a few milliseconds.
    {source: "noise", filter: "bandpass", q: 2.5, hz: 2600, endHz: 2200, delay, attack: 0.001, decay: 0.006, level: 0.55 * level},
    // The bar's ring: a sine falling a little in pitch, gone in a few hundredths of a second.
    {source: "tone", hz, endHz, delay, attack: 0.002, decay: 0.028, level: 0.45 * level}
];

/** The kit (see the header). */
export const UI_SOUNDS: Record<UiSoundName, UiLayer[]> = {
    // A light tap on a small wooden key.
    tap: wood(880, 800),
    // A switch going on: the key's tap and a second, higher, just after (up); off: lower and falling.
    toggleOn: [...wood(740, 700, 0, 0.8), ...wood(990, 960, 0.045, 0.7)],
    toggleOff: [...wood(880, 840, 0, 0.8), ...wood(620, 580, 0.045, 0.65)],
    // A panel opening: a leaf brushed aside (noise swelling and rising), then the tap as it settles.
    open: [{source: "noise", filter: "bandpass", q: 1.1, hz: 900, endHz: 3200, delay: 0, attack: 0.05, decay: 0.035, level: 0.32}, ...wood(820, 780, 0.07, 0.55)],
    // Closing: the brush falling, a softer, lower tap.
    close: [{source: "noise", filter: "bandpass", q: 1.1, hz: 3000, endHz: 900, delay: 0, attack: 0.035, decay: 0.03, level: 0.28}, ...wood(560, 520, 0.05, 0.5)],
    // Not allowed: a soft dull knock, low and short, no ring to it (a fingertip on a cardboard box).
    denied: [
        {source: "noise", filter: "lowpass", q: 0.7, hz: 520, endHz: 300, delay: 0, attack: 0.002, decay: 0.03, level: 0.5},
        {source: "tone", hz: 190, endHz: 150, delay: 0, attack: 0.003, decay: 0.05, level: 0.42}
    ],
    // Caught: two marimba-like notes rising a fourth (E5 then A5), each a soft mallet and a longer ring.
    success: [
        {source: "noise", filter: "bandpass", q: 2, hz: 1800, endHz: 1600, delay: 0, attack: 0.002, decay: 0.008, level: 0.22},
        {source: "tone", hz: 659.3, endHz: 657, delay: 0, attack: 0.004, decay: 0.12, level: 0.38},
        {source: "tone", hz: 2637, endHz: 2630, delay: 0, attack: 0.002, decay: 0.03, level: 0.06},
        {source: "noise", filter: "bandpass", q: 2, hz: 2200, endHz: 2000, delay: 0.12, attack: 0.002, decay: 0.008, level: 0.22},
        {source: "tone", hz: 880, endHz: 877, delay: 0.12, attack: 0.004, decay: 0.16, level: 0.38},
        {source: "tone", hz: 3520, endHz: 3510, delay: 0.12, attack: 0.002, decay: 0.03, level: 0.06}
    ],
    // Steering taken up: two low knocks rising (a hand on a wooden deck); let go: falling.
    steerStart: [...wood(440, 420, 0, 0.75), ...wood(587, 570, 0.07, 0.8)],
    steerStop: [...wood(587, 570, 0, 0.75), ...wood(440, 420, 0.07, 0.7)]
};

/** The kit's level against the calls' (the UI sits well under the animals). */
export const UI_LEVEL = 0.35;
/** The same sound again within this (s) is one sound (a click's pointer and click events both firing). */
export const UI_REPEAT_GAP = 0.04;

/** How long a sound rings (s): its last layer's start, attack and five of its decays. */
export function uiSoundLength(name: UiSoundName): number {
    return Math.max(...UI_SOUNDS[name].map((l) => l.delay + l.attack + l.decay * 5));
}

type Ctx = Pick<BaseAudioContext, "currentTime" | "sampleRate" | "createGain" | "createBiquadFilter" | "createOscillator" | "createBufferSource" | "createBuffer">;
const noiseOf = new WeakMap<object, AudioBuffer>();

/** A quarter second of noise for a context, the same each time (a seeded generator: an offline render repeats). */
function noise(ctx: Ctx): AudioBuffer {
    const had = noiseOf.get(ctx);
    if (had) return had;
    const rate = ctx.sampleRate || 44100;
    const buffer = ctx.createBuffer(1, Math.ceil(rate * 0.25), rate);
    const data = buffer.getChannelData(0);
    let s = 0x2f6b9a3d;
    for (let i = 0; i < data.length; i++) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        data[i] = s / 2147483648 - 1;
    }
    noiseOf.set(ctx, buffer);
    return buffer;
}

/** Makes a UI sound on `ctx` into `out` at `when` (the context's time), at `level` (0-1). Returns the nodes started. */
export function scheduleUiSound(ctx: Ctx, out: AudioNode, name: UiSoundName, when: number, level = 1): number {
    let started = 0;
    for (const layer of UI_SOUNDS[name]) {
        const t = when + layer.delay;
        const length = layer.attack + layer.decay * 5;
        const gain = ctx.createGain();
        const peak = layer.level * level;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(peak, t + layer.attack);
        gain.gain.setTargetAtTime(0, t + layer.attack, layer.decay);
        gain.connect(out);
        if (layer.source === "tone") {
            const osc = ctx.createOscillator();
            osc.type = "sine";
            osc.frequency.setValueAtTime(layer.hz, t);
            osc.frequency.exponentialRampToValueAtTime(Math.max(layer.endHz, 20), t + length);
            osc.connect(gain);
            osc.start(t);
            osc.stop(t + length + 0.01);
            osc.onended = () => gain.disconnect();
        } else {
            const src = ctx.createBufferSource();
            src.buffer = noise(ctx);
            const filter = ctx.createBiquadFilter();
            filter.type = layer.filter ?? "bandpass";
            filter.Q.value = layer.q ?? 1;
            filter.frequency.setValueAtTime(layer.hz, t);
            filter.frequency.exponentialRampToValueAtTime(Math.max(layer.endHz, 20), t + length);
            src.connect(filter).connect(gain);
            src.start(t, 0, Math.min(length + 0.01, 0.25));
            src.onended = () => gain.disconnect();
        }
        started++;
    }
    return started;
}

// MARK: The page's players

const players = new Set<(name: UiSoundName) => boolean>();

/**
 * An Ark scene adds its sound's UI player while mounted (the wild island and the town are scenes of their own, each with
 * its own sound); the returned function takes it away again.
 */
export function addUiSoundPlayer(play: (name: UiSoundName) => boolean): () => void {
    players.add(play);
    return () => {
        players.delete(play);
    };
}

/** Plays a UI sound on the first Ark scene whose sound is on (true), else nothing (false). Safe anywhere, any time. */
export function uiSound(name: UiSoundName): boolean {
    for (const play of Array.from(players)) {
        try {
            if (play(name)) return true;
        } catch {
            // (A scene going away: the next one, or nothing.)
        }
    }
    return false;
}
