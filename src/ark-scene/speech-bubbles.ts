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
 */

import {SPEECH_YOU_COLOUR, speechChunkAt, speechChunkHold, speechChunks, speechWords, speechWordSeconds, type SpeechChunk} from "@/lib/ark/speech-chunks";

/** Where a speaker's head is on the view (CSS px from its top left), and whether it is clamped in from off the edge. */
export type SpeechAnchor = {x: number; y: number; edge: boolean};

export type SpeechSpeaker = {id: string; colour: string; label?: string | null};

const STYLE_ID = "ark-speech-bubbles-style";
const CSS = `
.ark-sb-layer{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:4;contain:layout style}
.ark-sb{position:absolute;left:0;top:0;will-change:transform;opacity:0;transition:opacity 220ms ease}
.ark-sb[data-on="1"]{opacity:1}
.ark-sb-card{position:relative;transform-origin:50% 100%;max-width:min(252px,72vw);padding:8px 14px 9px;border-radius:18px;background:rgba(10,14,20,.84);-webkit-backdrop-filter:blur(10px) saturate(1.2);backdrop-filter:blur(10px) saturate(1.2);border:1px solid var(--sb-ring);box-shadow:0 10px 30px rgba(0,0,0,.38),0 1px 0 rgba(255,255,255,.06) inset;font:600 15px/1.34 var(--font-sans,ui-sans-serif,system-ui,sans-serif);color:#fff;text-align:center;text-wrap:balance;transition:transform 260ms cubic-bezier(.2,1.4,.4,1)}
.ark-sb[data-on="0"] .ark-sb-card{transform:scale(.86) translateY(6px)}
.ark-sb-tail{position:absolute;left:50%;bottom:-6px;width:12px;height:12px;margin-left:-6px;transform:rotate(45deg);background:rgba(10,14,20,.84);border-right:1px solid var(--sb-ring);border-bottom:1px solid var(--sb-ring);border-bottom-right-radius:3px;transition:opacity 160ms ease}
.ark-sb[data-edge="1"] .ark-sb-tail{opacity:0}
.ark-sb-label{display:block;margin:0 0 2px;font:800 10px/1.2 var(--font-sans,ui-sans-serif,system-ui,sans-serif);letter-spacing:.12em;text-transform:uppercase;color:var(--sb-colour);opacity:.92;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ark-sb-text{display:block;transition:opacity 200ms ease,transform 240ms ease}
.ark-sb-text[data-state="in"]{opacity:0;transform:translateY(7px)}
.ark-sb-text[data-state="out"]{position:absolute;left:14px;right:14px;opacity:0;transform:translateY(-8px)}
.ark-sb-w{display:inline-block;margin:0 .08em;transition:color 140ms ease,opacity 140ms ease,transform 180ms cubic-bezier(.2,1.6,.4,1),text-shadow 180ms ease}
.ark-sb-w[data-w="said"]{color:rgba(255,255,255,.96)}
.ark-sb-w[data-w="now"]{color:var(--sb-colour);font-weight:800;transform:scale(1.1);text-shadow:0 0 14px var(--sb-glow)}
.ark-sb-w[data-w="soon"]{color:rgba(255,255,255,.4)}
.ark-sb-w[data-w="hidden"]{opacity:0}
.ark-sb-you{position:absolute;left:50%;bottom:var(--sb-foot,84px);max-width:min(300px,78vw);padding:9px 15px 10px;border-radius:18px 18px 6px 18px;background:${SPEECH_YOU_COLOUR};color:#0e140e;font:700 15px/1.32 var(--font-sans,ui-sans-serif,system-ui,sans-serif);box-shadow:0 10px 28px rgba(0,0,0,.35);text-wrap:balance;transform:translate(-50%,28px);opacity:0;transition:transform 420ms cubic-bezier(.2,1.2,.4,1),opacity 300ms ease}
.ark-sb-you[data-state="up"]{transform:translate(-50%,0);opacity:1}
.ark-sb-you[data-state="gone"]{transform:translate(-50%,-46px);opacity:0;transition:transform 1100ms ease-in,opacity 900ms ease-in}
.ark-sb-live{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ark-sb-layer[data-still="1"] .ark-sb-card,.ark-sb-layer[data-still="1"] .ark-sb-text,.ark-sb-layer[data-still="1"] .ark-sb-w{transition:opacity 200ms ease;transform:none!important}
.ark-sb-layer[data-still="1"] .ark-sb-you{transition:opacity 300ms ease;transform:translate(-50%,0)!important}
`;

function hexToRgba(hex: string, alpha: number): string {
    const match = /^#?([0-9a-f]{6})$/iu.exec(hex.trim());
    if (!match) return `rgba(255,255,255,${alpha})`;
    const n = parseInt(match[1], 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** One speaker's line: its words as they come, when each is said, and its bubble. */
class Line {
    readonly el: HTMLDivElement;
    private readonly card: HTMLDivElement;
    private readonly labelEl: HTMLSpanElement;
    private textEl: HTMLSpanElement | null = null;
    private raw = "";
    /** Whole words so far (the stream's last, unfinished word waits). */
    private words: string[] = [];
    private chunks: SpeechChunk[] = [];
    /** When each word is said (s), with no voice to follow. */
    private starts: number[] = [];
    private ends: number[] = [];
    private clockEnd = 0;
    /** The voice: its words and the one being said (-1 between). */
    private voiceWords: string[] | null = null;
    private voiceWord = -1;
    private voiceAt = 0;
    private voiceSaying = false;
    private shownChunk = -1;
    private shownWord = -2;
    done = false;
    /** When it was asked to go (s), or Infinity. */
    goneAt = Infinity;
    removed = false;
    /** Its place on the view, eased. */
    x = NaN;
    y = NaN;
    width = 0;
    height = 0;
    visible = false;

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
        const tail = document.createElement("span");
        tail.className = "ark-sb-tail";
        this.card.append(this.labelEl, tail);
        this.el.append(this.card);
        layer.append(this.el);
    }

    /** More of what it says, as it appears. */
    feed(chunk: string, now: number) {
        this.raw += chunk;
        this.update(now);
    }

    /** All of what it says (a line read whole: a conversation's). */
    setText(text: string, now: number) {
        this.raw = text;
        this.update(now);
    }

    private update(now: number) {
        // (A word is whole once something follows it, or the line is done.)
        const ready = this.done ? this.raw : this.raw.replace(/\S+$/u, "");
        const words = speechWords(ready);
        if (words.length < this.words.length) {
            // (Rewritten: the clock starts over from now.)
            this.starts = [];
            this.ends = [];
            this.clockEnd = 0;
        }
        this.words = words;
        this.chunks = speechChunks(words);
        let at = Math.max(now, this.clockEnd);
        for (let index = this.starts.length; index < words.length; index += 1) {
            // Far behind the text: talk faster, as the jaw does.
            const behind = at - now;
            const pace = behind > 1.2 ? 0.6 : behind > 0.6 ? 0.8 : 1;
            this.starts.push(at);
            at += speechWordSeconds(words[index]) * pace;
            this.ends.push(at);
        }
        this.clockEnd = at;
    }

    /** The voice reached word `word` of `text` (its spoken words, one space between). */
    voice(word: number, text: string | null, now: number) {
        if (text !== null) {
            const words = text.split(" ").filter(Boolean);
            if (words.length) this.voiceWords = words;
        }
        if (!this.voiceWords) return;
        // (Between two words the last one stays, no longer lit.)
        this.voiceSaying = word >= 0;
        if (word >= 0) this.voiceWord = Math.min(word, this.voiceWords.length - 1);
        this.voiceAt = now;
    }

    end(now: number) {
        if (this.done) return;
        this.done = true;
        this.update(now);
    }

    /** When its last piece has been up long enough to read (s). */
    private finishedAt(): number {
        if (this.voiceWords) return this.voiceAt + speechChunkHold(4);
        const last = this.chunks[this.chunks.length - 1];
        return last ? (this.ends[this.ends.length - 1] ?? 0) + speechChunkHold(last.to - last.from) : 0;
    }

    /** Whether it has something to show now; draws its words. */
    step(now: number): boolean {
        if (now >= this.goneAt) return false;
        const voiced = this.voiceWords !== null;
        const words = voiced ? this.voiceWords! : this.words;
        if (!words.length) return false;
        let current: number;
        if (voiced) current = this.voiceWord;
        else {
            current = -1;
            while (current + 1 < this.starts.length && this.starts[current + 1] <= now) current += 1;
        }
        if (current < 0 && !voiced) return false;
        if (this.done && now > this.finishedAt()) return false;
        const chunks = voiced ? speechChunks(words) : this.chunks;
        const chunkIndex = speechChunkAt(chunks, Math.max(current, 0));
        const chunk = chunks[chunkIndex];
        if (!chunk) return false;
        // The last word said and its piece's hold over: the word stays lit only while it is being said.
        const saying = voiced ? current >= 0 && this.voiceSaying : now < (this.ends[current] ?? 0);
        if (chunkIndex !== this.shownChunk || !this.textEl || this.textEl.childElementCount !== chunk.to - chunk.from) this.drawChunk(chunk, words, chunkIndex !== this.shownChunk, chunkIndex);
        if (current !== this.shownWord || !saying) {
            const spans = this.textEl!.children;
            for (let index = 0; index < spans.length; index += 1) {
                const at = chunk.from + index;
                // (Words still to come show faint, as the films' captions do: the whole piece reads at once, the said ones lit.)
                const state = at < current || (at === current && !saying) ? "said" : at === current ? "now" : "soon";
                (spans[index] as HTMLElement).dataset.w = state;
            }
            this.shownWord = saying ? current : -2;
        }
        return true;
    }

    private drawChunk(chunk: SpeechChunk, words: string[], fresh: boolean, chunkIndex: number) {
        const next = document.createElement("span");
        next.className = "ark-sb-text";
        for (let index = chunk.from; index < chunk.to; index += 1) {
            const span = document.createElement("span");
            span.className = "ark-sb-w";
            span.dataset.w = "hidden";
            span.textContent = words[index];
            next.append(span);
            if (index < chunk.to - 1) next.append(document.createTextNode(" "));
        }
        const old = this.textEl;
        if (old && fresh) {
            old.dataset.state = "out";
            window.setTimeout(() => old.remove(), 260);
            next.dataset.state = "in";
            this.card.insertBefore(next, this.labelEl.nextSibling);
            requestAnimationFrame(() => {
                next.dataset.state = "";
            });
        } else {
            old?.remove();
            this.card.insertBefore(next, this.labelEl.nextSibling);
        }
        if (fresh) this.announce(`${this.speaker.label ? `${this.speaker.label}: ` : ""}${words.slice(chunk.from, chunk.to).join(" ")}`);
        this.textEl = next;
        this.shownChunk = chunkIndex;
        this.shownWord = -3;
        this.width = this.card.offsetWidth;
        this.height = this.card.offsetHeight;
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
    }

    setReducedMotion(reduced: boolean) {
        this.layer.dataset.still = reduced ? "1" : "0";
    }

    /** How far up from the view's foot the reader's own bubble sits (CSS px; over the page's composer). */
    setFoot(pixels: number) {
        this.layer.style.setProperty("--sb-foot", `${Math.round(pixels)}px`);
    }

    private announce = (text: string) => {
        this.live.textContent = text;
    };

    /** A new line for `key` (any line it had goes); a line already up for another key fades as this one speaks. */
    start(key: string, speaker: SpeechSpeaker, now: number): void {
        this.drop(key);
        this.lines.set(key, new Line(key, speaker, this.layer, this.announce));
        void now;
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
        const k = dt > 0 ? 1 - Math.exp(-dt / 0.07) : 1;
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
            if (!shown(line.key)) {
                line.visible = false;
                line.el.dataset.on = "0";
                continue;
            }
            newestShown = line;
            const anchor = anchorOf(line.speaker.id);
            if (!anchor) {
                line.visible = false;
                line.el.dataset.on = "0";
                continue;
            }
            const w = line.width || 120;
            const h = line.height || 40;
            const tx = Math.min(Math.max(anchor.x, w / 2 + 10), width - w / 2 - 10);
            const ty = Math.min(Math.max(anchor.y - 12, h + 10 + topInset), height - 12);
            if (!Number.isFinite(line.x) || !line.visible) {
                line.x = tx;
                line.y = ty;
            } else {
                line.x += (tx - line.x) * k;
                line.y += (ty - line.y) * k;
            }
            line.visible = true;
            line.el.dataset.edge = anchor.edge || Math.abs(tx - anchor.x) > 2 || Math.abs(ty - (anchor.y - 12)) > 2 ? "1" : "0";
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
        for (const line of placed) {
            line.el.style.transform = `translate(${line.x.toFixed(1)}px, ${line.y.toFixed(1)}px) translate(-50%, -100%)`;
            line.el.dataset.on = "1";
        }
    }

    dispose() {
        this.dropYou();
        this.lines.forEach((line) => line.remove());
        this.lines.clear();
        this.layer.remove();
    }
}
