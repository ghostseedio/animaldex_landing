/**
 * SPEECH-BUBBLES (owner 2026-12-19): what is said in the Ark, over the speaker's head.
 *
 * - The chat's animal, while its chat is out of sight (the web's chat hidden, the phone's Ark over the chat, a call):
 *   its reply in short pieces (`speech-chunks.ts`), each fading as the next comes up, the word being said lit in its
 *   colour and popped; the words follow the voice when it is heard (`word`), else the jaw's own pace.
 * - The reader's own message rises from the foot of the view and fades.
 * - Two animals talking (an overheard conversation, a gathering): each line over its speaker, in its colour, the last
 *   one fading as the next speaker starts.
 *
 * Drawn as page elements over the canvas (no GPU work): placed each frame from the scene's `anchorOf` (its head on the
 * screen, or null when it is not drawn, behind the camera, well off the view or behind the ground), clamped inside the
 * view, kept apart from each other. Reduced motion: no pop and no rise, plain fades.
 *
 * Steady (owner 2026-12-20: bubbles escaped their box and the text flashed):
 * - The words sit in a clipped stage whose size is measured for the whole piece (the words still to come laid out, faint),
 *   so a lit word changes only its colour and glow: one weight for every word, no scale, no re-wrap, no remount. A new
 *   piece crossfades in the same stage while the stage eases to its size; a long word breaks inside the box.
 * - The bubble moves by transform only, at whole device pixels, eased; a head that is lost for an instant (a hill's edge,
 *   a step behind a rock) keeps its bubble where it was rather than blinking it off and on.
 */

import {SPEECH_YOU_COLOUR, speechWords, type SpeechChunk} from "@/lib/ark/speech-chunks";
import {SpeechLineClock} from "@/lib/ark/speech-line-clock";

/** Where a speaker's head is on the view (CSS px from its top left), and whether it is clamped in from off the edge. */
export type SpeechAnchor = {x: number; y: number; edge: boolean};

export type SpeechSpeaker = {id: string; colour: string; label?: string | null};

const STYLE_ID = "ark-speech-bubbles-style";
const CSS = `
.ark-sb-layer{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:4;contain:layout style}
.ark-sb{position:absolute;left:0;top:0;will-change:transform;opacity:0;transition:opacity 220ms ease}
.ark-sb[data-on="1"]{opacity:1}
.ark-sb-card{position:relative;box-sizing:content-box;max-width:calc(100vw - 24px);padding:8px 14px 9px;border-radius:18px;background:rgba(10,14,20,.84);-webkit-backdrop-filter:blur(10px) saturate(1.2);backdrop-filter:blur(10px) saturate(1.2);border:1px solid var(--sb-ring);box-shadow:0 10px 30px rgba(0,0,0,.38),0 1px 0 rgba(255,255,255,.06) inset;font:700 15px/1.34 var(--font-sans,ui-sans-serif,system-ui,sans-serif);color:#fff;text-align:center;transform-origin:50% 100%;transition:transform 260ms cubic-bezier(.2,1.4,.4,1)}
.ark-sb[data-on="0"] .ark-sb-card{transform:scale(.86) translateY(6px)}
.ark-sb-tail{position:absolute;left:50%;bottom:-6px;width:12px;height:12px;margin-left:-6px;transform:rotate(45deg);background:rgba(10,14,20,.84);border-right:1px solid var(--sb-ring);border-bottom:1px solid var(--sb-ring);border-bottom-right-radius:3px;transition:opacity 160ms ease}
.ark-sb[data-edge="1"] .ark-sb-tail{opacity:0}
.ark-sb-label{display:block;width:0;min-width:100%;margin:0 0 2px;font:800 10px/1.2 var(--font-sans,ui-sans-serif,system-ui,sans-serif);letter-spacing:.12em;text-transform:uppercase;color:var(--sb-colour);opacity:.92;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ark-sb-stage{position:relative;overflow:hidden;overflow:clip;transition:width 160ms ease-out,height 160ms ease-out}
.ark-sb-stage[data-snap="1"]{transition:none}
.ark-sb-text{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;opacity:1;transition:opacity 160ms ease 80ms}
.ark-sb-text[data-state="in"]{opacity:0;transition:none}
.ark-sb-text[data-state="out"]{opacity:0;transition:opacity 120ms ease;pointer-events:none}
.ark-sb-line{flex:none;box-sizing:content-box;text-align:center;text-wrap:balance;overflow-wrap:anywhere}
.ark-sb-w{transition:color 140ms ease,text-shadow 180ms ease}
.ark-sb-w[data-w="said"]{color:rgba(255,255,255,.96)}
.ark-sb-w[data-w="now"]{color:var(--sb-colour);text-shadow:0 0 14px var(--sb-glow)}
.ark-sb-w[data-w="soon"]{color:rgba(255,255,255,.4)}
.ark-sb-you{position:absolute;left:50%;bottom:var(--sb-foot,84px);width:max-content;max-width:min(300px,78vw);padding:9px 15px 10px;border-radius:18px 18px 6px 18px;background:${SPEECH_YOU_COLOUR};color:#0e140e;font:700 15px/1.32 var(--font-sans,ui-sans-serif,system-ui,sans-serif);box-shadow:0 10px 28px rgba(0,0,0,.35);text-wrap:balance;overflow-wrap:anywhere;transform:translate(-50%,28px);opacity:0;transition:transform 420ms cubic-bezier(.2,1.2,.4,1),opacity 300ms ease}
.ark-sb-you[data-state="up"]{transform:translate(-50%,0);opacity:1}
.ark-sb-you[data-state="gone"]{transform:translate(-50%,-46px);opacity:0;transition:transform 1100ms ease-in,opacity 900ms ease-in}
.ark-sb-hint{position:absolute;left:50%;top:100%;margin-top:10px;transform:translateX(-50%);display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:rgba(10,14,20,.84);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);color:rgba(255,255,255,.88);font:700 11px/1.2 var(--font-sans,ui-sans-serif,system-ui,sans-serif);white-space:nowrap;pointer-events:auto;cursor:pointer}
.ark-sb[data-on="0"] .ark-sb-hint{pointer-events:none}
.ark-sb-hint:hover{color:#fff;border-color:rgba(255,255,255,.4)}
.ark-sb-hint svg{width:12px;height:12px;flex:none}
.ark-sb-live{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ark-sb-layer[data-still="1"] .ark-sb-card{transition:opacity 200ms ease;transform:none!important}
.ark-sb-layer[data-still="1"] .ark-sb-stage{transition:none}
.ark-sb-layer[data-still="1"] .ark-sb-w{transition:none}
.ark-sb-layer[data-still="1"] .ark-sb-you{transition:opacity 300ms ease;transform:translate(-50%,0)!important}
`;

function hexToRgba(hex: string, alpha: number): string {
    const match = /^#?([0-9a-f]{6})$/iu.exec(hex.trim());
    if (!match) return `rgba(255,255,255,${alpha})`;
    const n = parseInt(match[1], 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** The width of the text in a bubble at most (CSS px), for a view `view` px wide: the card is that plus its padding. */
export function speechTextWidth(view: number): number {
    return Math.max(72, Math.min(252, Math.floor(view * 0.72) - 30, Math.floor(view) - 54));
}
/** Four lines at most in one piece: a longer run is cut off at the box, never past it (15 px at 1.34). */
const MAX_TEXT_HEIGHT = 81;
/** The card's padding and border around its stage (CSS px). */
const CARD_X = 30;
const CARD_Y = 19;
/** A lost head keeps its bubble where it was this long (s), then it fades. */
const LOST_HOLD = 0.7;

type WordState = "said" | "now" | "soon";

/** One speaker's line: its words as they come, when each is said, and its bubble. */
class Line {
    readonly el: HTMLDivElement;
    private readonly card: HTMLDivElement;
    private readonly labelEl: HTMLSpanElement;
    private readonly stage: HTMLDivElement;
    /** The piece on show: its layer, its block of words, and the words it was drawn from. */
    private textEl: HTMLSpanElement | null = null;
    private lineEl: HTMLSpanElement | null = null;
    private shownKey = "";
    /** When each word is lit, and the voice or the wait it follows (`speech-line-clock.ts`). */
    private readonly clock = new SpeechLineClock();
    private shownChunk = -1;
    /** What the words were last painted for ("chunk:word:saying"). */
    private paintedFor = "";
    /** The widest the text may be, and the label's own width (CSS px). */
    private maxText = 252;
    private labelWidth = 0;
    private labelHeight = 0;
    done = false;
    /** When it was asked to go (s), or Infinity. */
    goneAt = Infinity;
    removed = false;
    /** Its place on the view, eased. */
    x = NaN;
    y = NaN;
    /** Its box when it has settled (CSS px; the stage eases to it). */
    width = 0;
    height = 0;
    visible = false;
    /** When its head was lost (s), or NaN while it is found. */
    lostAt = NaN;
    /** The tail hides while the bubble is held in from the view's edge (kept steady: it does not flicker at the limit). */
    edge = false;

    constructor(readonly key: string, readonly speaker: SpeechSpeaker, layer: HTMLElement, private readonly announce: (text: string) => void) {
        this.el = document.createElement("div");
        this.el.className = "ark-sb";
        this.el.dataset.on = "0";
        this.el.setAttribute("aria-hidden", "true");
        this.el.style.setProperty("--sb-colour", speaker.colour);
        this.el.style.setProperty("--sb-ring", hexToRgba(speaker.colour, 0.38));
        this.el.style.setProperty("--sb-glow", hexToRgba(speaker.colour, 0.45));
        this.card = document.createElement("div");
        this.card.className = "ark-sb-card";
        this.labelEl = document.createElement("span");
        this.labelEl.className = "ark-sb-label";
        if (speaker.label) this.labelEl.textContent = speaker.label;
        else this.labelEl.style.display = "none";
        this.stage = document.createElement("div");
        this.stage.className = "ark-sb-stage";
        this.stage.dataset.snap = "1";
        const tail = document.createElement("span");
        tail.className = "ark-sb-tail";
        this.card.append(this.labelEl, this.stage, tail);
        this.el.append(this.card);
        layer.append(this.el);
    }

    private hint: HTMLButtonElement | null = null;

    /**
     * OVERHEARD-LOG (owner 2026-12-21: dialogue he could not hear looked broken): a line READ, never heard, says so with a small chip under
     * its bubble, "Not voiced · Hear it", that opens the conversation's strip. A plain speaker-off glyph (no emoji).
     */
    setUnvoiced(hint: {label: string; onTap: () => void} | null) {
        if (!hint) {
            this.hint?.remove();
            this.hint = null;
            return;
        }
        if (this.hint) {
            if (this.hint.textContent !== hint.label) this.hint.lastChild!.textContent = hint.label;
            return;
        }
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ark-sb-hint";
        button.dataset.testid = "ark-speech-unvoiced";
        button.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8h2.8L10 4.8v10.4L6.3 12H3.5z"/><path d="M13.5 7.5l4 5M17.5 7.5l-4 5"/></svg>';
        button.append(document.createTextNode(hint.label));
        // (A touch on the chip is the chip's, never the world's: no tap or orbit starts under it.)
        for (const type of ["pointerdown", "pointerup", "touchstart", "mousedown", "wheel"]) button.addEventListener(type, (event) => event.stopPropagation(), {passive: true});
        button.addEventListener("click", (event) => {
            event.stopPropagation();
            hint.onTap();
        });
        this.el.append(button);
        this.hint = button;
    }

    /** The widest its text may be (from the view's width); a change re-fits the piece on show. */
    setMaxText(pixels: number) {
        if (pixels === this.maxText) return;
        this.maxText = pixels;
        this.refit();
    }

    /** Measure again (a web font arrived, the view changed width): the stage eases to the new size. */
    refit() {
        this.refitLabel();
        if (this.lineEl) this.fit(this.lineEl, false);
    }

    /** More of what it says, as it appears. */
    feed(chunk: string, now: number) {
        this.clock.feed(chunk, now);
    }

    /** All of what it says (a line read whole: a conversation's). */
    setText(text: string, now: number) {
        this.clock.setText(text, now);
    }

    /** The voice reached word `word` of `text` (its spoken words, one space between). */
    voice(word: number, text: string | null, now: number) {
        this.clock.voice(word, text, now);
    }

    /** VOICE-WAIT: this reply will be spoken, so the bubble waits for the voice (`speech-line-clock.ts`). */
    awaitVoice(now: number) {
        this.clock.awaitVoice(now);
    }

    voiceAwaited(on: boolean, now: number) {
        this.clock.voiceAwaited(on, now);
    }

    end(now: number) {
        if (this.done) return;
        this.done = true;
        this.clock.end(now);
    }

    /** Whether it has something to show now; draws its words. */
    step(now: number): boolean {
        if (now >= this.goneAt) return false;
        const view = this.clock.view(now);
        if (!view) return false;
        const {words, chunks, chunkIndex, current, saying} = view;
        const chunk = chunks[chunkIndex];
        const key = words.slice(chunk.from, chunk.to).join(" ");
        // (The dots and the words are different pieces: the dots crossfade into the first piece in the same box.)
        const piece = view.waiting ? -2 : chunkIndex;
        if (piece !== this.shownChunk || !this.lineEl) this.drawChunk(chunk, words, piece);
        else if (key !== this.shownKey) this.syncChunk(chunk, words);
        const signature = `${piece}:${current}:${saying ? 1 : 0}`;
        if (signature !== this.paintedFor) {
            this.paintedFor = signature;
            this.paint(chunk.from, current, saying);
        }
        return true;
    }

    /** Colour only: said words lit white, the one being said in the speaker's colour, those to come faint. */
    private paint(from: number, current: number, saying: boolean) {
        const spans = this.lineEl?.children;
        if (!spans) return;
        for (let index = 0; index < spans.length; index += 1) {
            const at = from + index;
            // (Words still to come show faint, as the films' captions do: the whole piece reads at once, the said ones lit.)
            const state: WordState = at < current || (at === current && !saying) ? "said" : at === current ? "now" : "soon";
            const span = spans[index] as HTMLElement;
            if (span.dataset.w !== state) span.dataset.w = state;
        }
    }

    private fill(line: HTMLElement, words: string[], chunk: SpeechChunk) {
        line.textContent = "";
        for (let index = chunk.from; index < chunk.to; index += 1) this.addWord(line, words[index], index > chunk.from);
    }

    private addWord(line: HTMLElement, word: string, spaced: boolean) {
        const span = document.createElement("span");
        span.className = "ark-sb-w";
        span.dataset.w = "soon";
        span.textContent = word;
        if (spaced) line.append(document.createTextNode(" "));
        line.append(span);
    }

    /** The piece on show is longer, or reworded (the stream went on): the words that came are added in place, no remount. */
    private syncChunk(chunk: SpeechChunk, words: string[]) {
        const line = this.lineEl!;
        const shown = this.shownKey ? this.shownKey.split(" ") : [];
        const next = words.slice(chunk.from, chunk.to);
        const grown = next.length >= shown.length && shown.every((word, index) => word === next[index]);
        if (grown) for (let index = shown.length; index < next.length; index += 1) this.addWord(line, next[index], index > 0);
        else this.fill(line, words, chunk);
        this.shownKey = next.join(" ");
        this.paintedFor = "";
        this.fit(line, false);
    }

    /**
     * Measure the piece whole, words still to come laid out, and set the stage to it: the box is its full size from the
     * start of the piece, and the stage eases there (no snap but the first).
     */
    private fit(line: HTMLElement, snap: boolean) {
        line.style.width = "max-content";
        line.style.maxWidth = `${this.maxText}px`;
        const textWidth = Math.min(this.maxText, line.offsetWidth + 2);
        const textHeight = line.offsetHeight + 1;
        line.style.width = `${textWidth}px`;
        line.style.maxWidth = "";
        // (Even widths: the centred box sits on whole pixels.)
        const wide = Math.max(textWidth, Math.min(this.labelWidth, this.maxText));
        const width = wide + (wide % 2);
        const height = Math.min(textHeight, MAX_TEXT_HEIGHT);
        this.stage.dataset.snap = snap ? "1" : "0";
        this.stage.style.width = `${width}px`;
        this.stage.style.height = `${height}px`;
        this.width = width + CARD_X;
        this.height = height + CARD_Y + (this.speaker.label ? this.labelHeight : 0);
    }

    private drawChunk(chunk: SpeechChunk, words: string[], chunkIndex: number) {
        const layer = document.createElement("span");
        layer.className = "ark-sb-text";
        const line = document.createElement("span");
        line.className = "ark-sb-line";
        layer.append(line);
        this.fill(line, words, chunk);
        const old = this.textEl;
        const fresh = chunkIndex !== this.shownChunk;
        if (old && fresh) {
            // The old piece fades where it is while the new one fades in, in the same box.
            old.dataset.state = "out";
            window.setTimeout(() => old.remove(), 200);
            layer.dataset.state = "in";
            requestAnimationFrame(() => {
                layer.dataset.state = "";
            });
        } else old?.remove();
        this.stage.append(layer);
        if (!this.labelWidth) this.refitLabel();
        this.textEl = layer;
        this.lineEl = line;
        this.shownKey = words.slice(chunk.from, chunk.to).join(" ");
        this.shownChunk = chunkIndex;
        this.paintedFor = "";
        this.fit(line, !old);
        if (fresh && chunkIndex >= 0) this.announce(`${this.speaker.label ? `${this.speaker.label}: ` : ""}${this.shownKey}`);
    }

    private refitLabel() {
        if (!this.speaker.label) return;
        this.labelWidth = Math.ceil(this.labelEl.scrollWidth);
        this.labelHeight = Math.ceil(this.labelEl.offsetHeight) + 2;
    }

    remove() {
        if (this.removed) return;
        this.removed = true;
        this.el.dataset.on = "0";
        window.setTimeout(() => this.el.remove(), 300);
    }
}

export class SpeechBubbles {
    private readonly layer: HTMLDivElement;
    private readonly live: HTMLDivElement;
    private readonly lines = new Map<string, Line>();
    private lastStep = 0;
    private youTimer: number | null = null;
    private you: HTMLDivElement | null = null;
    /** How far up from the view's foot the page's own bar reaches (CSS px): bubbles stay above it. */
    private foot = 0;
    private readonly refitAll = () => this.lines.forEach((line) => line.refit());

    constructor(host: HTMLElement, reducedMotion: boolean) {
        if (!document.getElementById(STYLE_ID)) {
            const style = document.createElement("style");
            style.id = STYLE_ID;
            style.textContent = CSS;
            document.head.append(style);
        }
        this.layer = document.createElement("div");
        this.layer.className = "ark-sb-layer";
        this.layer.dataset.testid = "ark-speech-bubbles";
        this.live = document.createElement("div");
        this.live.className = "ark-sb-live";
        this.live.setAttribute("aria-live", "polite");
        this.layer.append(this.live);
        host.append(this.layer);
        this.setReducedMotion(reducedMotion);
        // (A web font that arrives after a piece was measured: measured again, no jump.)
        document.fonts?.addEventListener?.("loadingdone", this.refitAll);
    }

    setReducedMotion(reduced: boolean) {
        this.layer.dataset.still = reduced ? "1" : "0";
    }

    /** How far up from the view's foot the reader's own bubble sits (CSS px; over the page's composer). */
    setFoot(pixels: number) {
        this.foot = Math.max(0, pixels);
        this.layer.style.setProperty("--sb-foot", `${Math.round(pixels)}px`);
    }

    private announce = (text: string) => {
        this.live.textContent = text;
    };

    /** A new line for `key` (any line it had goes); a line already up for another key fades as this one speaks. */
    start(key: string, speaker: SpeechSpeaker, now: number, options: {awaitVoice?: boolean; unvoiced?: {label: string; onTap: () => void}} = {}): void {
        this.drop(key);
        const line = new Line(key, speaker, this.layer, this.announce);
        if (options.unvoiced) line.setUnvoiced(options.unvoiced);
        // VOICE-WAIT: a reply that will be spoken waits for its voice instead of starting on the silent clock.
        if (options.awaitVoice) line.awaitVoice(now);
        this.lines.set(key, line);
    }

    has(key: string): boolean {
        const line = this.lines.get(key);
        return Boolean(line && !line.removed);
    }

    feed(key: string, chunk: string, now: number) {
        this.lines.get(key)?.feed(chunk, now);
    }

    setText(key: string, text: string, now: number) {
        this.lines.get(key)?.setText(text, now);
    }

    voice(key: string, word: number, text: string | null, now: number) {
        this.lines.get(key)?.voice(word, text, now);
    }

    /** VOICE-WAIT: this line's reply will be spoken (told after it began, before any word of it showed). */
    awaitVoice(key: string, now: number) {
        this.lines.get(key)?.awaitVoice(now);
    }

    /** VOICE-WAIT: the voice of this line is (still) awaited, or no longer (it failed, or none will be asked for). */
    voiceAwaited(key: string, on: boolean, now: number) {
        this.lines.get(key)?.voiceAwaited(on, now);
    }

    end(key: string, now: number) {
        this.lines.get(key)?.end(now);
    }

    /** Its line goes at once. */
    drop(key: string) {
        const line = this.lines.get(key);
        if (!line) return;
        line.remove();
        this.lines.delete(key);
    }

    /** Every line whose key starts with `prefix` goes. */
    dropAll(prefix = "") {
        for (const key of [...this.lines.keys()]) if (key.startsWith(prefix)) this.drop(key);
        if (!prefix) this.dropYou();
    }

    /** The reader's own words, rising from the foot of the view. */
    said(text: string, reducedMotion: boolean) {
        const words = speechWords(text);
        if (!words.length) return;
        this.dropYou();
        const bubble = document.createElement("div");
        bubble.className = "ark-sb-you";
        bubble.setAttribute("aria-hidden", "true");
        const shown = words.length > 22 ? `${words.slice(0, 22).join(" ")}…` : words.join(" ");
        bubble.textContent = shown;
        this.layer.append(bubble);
        this.you = bubble;
        requestAnimationFrame(() => requestAnimationFrame(() => {
            bubble.dataset.state = "up";
        }));
        const hold = 2200 + Math.min(words.length, 22) * 180;
        this.youTimer = window.setTimeout(() => {
            bubble.dataset.state = "gone";
            this.youTimer = window.setTimeout(() => {
                bubble.remove();
                if (this.you === bubble) this.you = null;
            }, reducedMotion ? 400 : 1200);
        }, hold);
    }

    private dropYou() {
        if (this.youTimer !== null) window.clearTimeout(this.youTimer);
        this.youTimer = null;
        this.you?.remove();
        this.you = null;
    }

    /** Speakers with a line up now (for the scene: the mouth, the camera). */
    speaking(): string[] {
        return [...this.lines.values()].filter((line) => line.visible).map((line) => line.speaker.id);
    }

    /**
     * Each frame: what each line shows, and where. `anchorOf` gives the speaker's head on the view or null (not drawn,
     * behind the camera, too far off the view, behind the ground): its bubble then waits unseen.
     */
    step(now: number, anchorOf: (id: string) => SpeechAnchor | null, width: number, height: number, topInset = 0, shown: (key: string) => boolean = () => true) {
        const dt = this.lastStep ? Math.min(Math.max(now - this.lastStep, 0), 0.1) : 0;
        this.lastStep = now;
        const k = dt > 0 ? 1 - Math.exp(-dt / 0.1) : 1;
        const maxText = speechTextWidth(width);
        const bottom = height - Math.max(12, this.foot > 0 ? this.foot + 8 : 0);
        const placed: Line[] = [];
        // (The newest line's speaker talks: an older line of another speaker fades once the newer one is up.)
        const order = [...this.lines.values()];
        let newestShown: Line | null = null;
        for (const line of order) {
            const showing = line.step(now);
            if (!showing) {
                line.visible = false;
                line.el.dataset.on = "0";
                if (line.done && now > 0 && !line.removed && line.goneAt === Infinity) line.goneAt = now + 0.3;
                if (line.goneAt !== Infinity && now >= line.goneAt) {
                    line.remove();
                    this.lines.delete(line.key);
                }
                continue;
            }
            line.setMaxText(maxText);
            if (!shown(line.key)) {
                line.visible = false;
                line.el.dataset.on = "0";
                continue;
            }
            newestShown = line;
            const anchor = anchorOf(line.speaker.id);
            let tx: number;
            let ty: number;
            if (!anchor) {
                // A head lost for an instant (a hill's edge, a step behind a rock): the bubble stays where it was, then goes.
                if (!line.visible || !Number.isFinite(line.x)) {
                    line.visible = false;
                    line.el.dataset.on = "0";
                    continue;
                }
                if (Number.isNaN(line.lostAt)) line.lostAt = now;
                if (now - line.lostAt > LOST_HOLD) {
                    line.visible = false;
                    line.el.dataset.on = "0";
                    continue;
                }
                tx = line.x;
                ty = line.y;
            } else {
                line.lostAt = NaN;
                const w = line.width || 120;
                const h = line.height || 40;
                tx = Math.min(Math.max(anchor.x, w / 2 + 10), width - w / 2 - 10);
                ty = Math.min(Math.max(anchor.y - 12, h + 10 + topInset), bottom);
                const off = Math.max(Math.abs(tx - anchor.x), Math.abs(ty - (anchor.y - 12)));
                // (Steady at the limit: held in beyond 6 px, back out under 2.)
                line.edge = anchor.edge || off > 6 || (line.edge && off >= 2);
            }
            if (!Number.isFinite(line.x) || !line.visible) {
                line.x = tx;
                line.y = ty;
            } else {
                line.x = Math.abs(tx - line.x) < 0.2 ? tx : line.x + (tx - line.x) * k;
                line.y = Math.abs(ty - line.y) < 0.2 ? ty : line.y + (ty - line.y) * k;
            }
            line.visible = true;
            line.el.dataset.edge = line.edge ? "1" : "0";
            placed.push(line);
        }
        // Older lines of other speakers step back once a newer one is talking.
        for (const line of placed) {
            if (newestShown && line !== newestShown && line.done && line.speaker.id !== newestShown.speaker.id && line.goneAt === Infinity) line.goneAt = now + 0.45;
        }
        // Kept apart: a bubble over another one moves up above it.
        placed.sort((a, b) => b.y - a.y);
        for (let i = 0; i < placed.length; i += 1) {
            for (let j = 0; j < i; j += 1) {
                const a = placed[j];
                const b = placed[i];
                const overlapX = (a.width + b.width) / 2 + 8 - Math.abs(a.x - b.x);
                const overlapY = b.y - (a.y - a.height - 8);
                if (overlapX > 0 && overlapY > 0 && b.y <= a.y) b.y = Math.max(b.height + 10 + topInset, b.y - overlapY);
            }
        }
        // Moved by transform alone, on whole device pixels (text on a half pixel shimmers as the bubble drifts).
        const ratio = window.devicePixelRatio || 1;
        const snap = (value: number) => Math.round(value * ratio) / ratio;
        for (const line of placed) {
            line.el.style.transform = `translate(${snap(line.x)}px, ${snap(line.y)}px) translate(-50%, -100%)`;
            line.el.dataset.on = "1";
        }
    }

    dispose() {
        document.fonts?.removeEventListener?.("loadingdone", this.refitAll);
        this.dropYou();
        this.lines.forEach((line) => line.remove());
        this.lines.clear();
        this.layer.remove();
    }
}
