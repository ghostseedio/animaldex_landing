/**
 * "Share this moment" (GROWTH item 3): a one-tap vertical clip of what the viewer is watching or steering, made on the
 * device. Free for everyone (it is marketing).
 *
 * How: the Ark's own canvas as a stream (`captureStream`: the frames as presented, so the renderer needs no
 * `preserveDrawingBuffer`), drawn each frame into a 9:16 canvas (the middle of a wide view; the whole of a phone's),
 * the AnimalDex mark over it and the end card's last second and a half (THE ARK · animaldex.app/ark), with the Ark's
 * own sound when it is on (`ArkAudio.captureStream`), recorded by `MediaRecorder` (MP4 where the browser makes it:
 * Safari, recent Chrome; else WebM). Then the system share sheet with the file where the browser can share files
 * (phones), else a download (desktop).
 *
 * The clip films the next `seconds` (15 by default) from the tap: a browser cannot keep the last 15 s without
 * recording all the time, which a phone pays for in battery and heat; a countdown says it is filming. Nothing leaves
 * the device unless the viewer shares it.
 */

export const MOMENT_CLIP_SECONDS = 15;
export const MOMENT_CLIP_END_SECONDS = 1.6;
export const MOMENT_CLIP_URL = "animaldex.app/ark";
const OUT_WIDTH = 720;
const OUT_HEIGHT = 1280;
const FPS = 30;
const LIME = "#c8fa63";

/** The part of a `sw`×`sh` picture a 9:16 frame takes: all of its height (a wide view's middle) or all of its width. */
export function verticalCrop(sw: number, sh: number, aspect = OUT_WIDTH / OUT_HEIGHT): {sx: number; sy: number; sw: number; sh: number} {
    if (!(sw > 0) || !(sh > 0)) return {sx: 0, sy: 0, sw: 0, sh: 0};
    if (sw / sh > aspect) {
        const w = Math.round(sh * aspect);
        return {sx: Math.round((sw - w) / 2), sy: 0, sw: w, sh};
    }
    const h = Math.round(sw / aspect);
    return {sx: 0, sy: Math.round((sh - h) / 2), sw, sh: h};
}

/** The recording's type: MP4 (H.264, AAC) first (it shares everywhere), then WebM. Null: this browser cannot record. */
export function momentClipMime(isTypeSupported: ((type: string) => boolean) | null | undefined): {mime: string; ext: "mp4" | "webm"} | null {
    if (!isTypeSupported) return null;
    const tries: Array<[string, "mp4" | "webm"]> = [
        ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "mp4"],
        ["video/mp4;codecs=avc1,mp4a", "mp4"],
        ["video/mp4", "mp4"],
        ["video/webm;codecs=vp9,opus", "webm"],
        ["video/webm;codecs=vp8,opus", "webm"],
        ["video/webm", "webm"]
    ];
    for (const [mime, ext] of tries) {
        try {
            if (isTypeSupported(mime)) return {mime, ext};
        } catch {
            // (A browser that throws on an unknown type: try the next.)
        }
    }
    return null;
}

/** Whether this device can make a clip at all (else the button offers the link instead). */
export function canRecordMomentClip(): boolean {
    if (typeof window === "undefined" || typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement === "undefined") return false;
    if (typeof HTMLCanvasElement.prototype.captureStream !== "function") return false;
    return Boolean(momentClipMime((type) => MediaRecorder.isTypeSupported(type)));
}

export type MomentClip = {blob: Blob; file: File; mime: string; ext: "mp4" | "webm"; seconds: number};

export type MomentClipOptions = {
    canvas: HTMLCanvasElement;
    /** The Ark's sound (`handle.soundStream()`), or null: a silent clip. */
    audio?: MediaStream | null;
    /** The mark (`/images/brand/lockup-watermark.webp`), loaded. */
    logo: CanvasImageSource & {width: number; height: number};
    seconds?: number;
    /** A line under the mark for the first seconds (the species watched), or null. */
    caption?: string | null;
    /** The file's name without its extension. */
    name?: string;
    /** Seconds filmed so far, each second. */
    onProgress?: (seconds: number) => void;
    signal?: AbortSignal;
};

function drawEndCard(g: CanvasRenderingContext2D, fade: number) {
    g.save();
    g.globalAlpha = Math.min(Math.max(fade, 0), 1);
    g.fillStyle = "rgba(0,0,0,0.55)";
    g.fillRect(0, 0, OUT_WIDTH, OUT_HEIGHT);
    g.fillStyle = "#ffffff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "800 112px system-ui, -apple-system, 'Segoe UI', sans-serif";
    g.fillText("THE ARK", OUT_WIDTH / 2, OUT_HEIGHT / 2 - 60);
    g.font = "800 42px system-ui, -apple-system, 'Segoe UI', sans-serif";
    const width = g.measureText(MOMENT_CLIP_URL).width + 40;
    g.fillStyle = LIME;
    g.fillRect((OUT_WIDTH - width) / 2, OUT_HEIGHT / 2 + 10, width, 64);
    g.fillStyle = "#0e140e";
    g.fillText(MOMENT_CLIP_URL, OUT_WIDTH / 2, OUT_HEIGHT / 2 + 43);
    g.font = "600 30px system-ui, -apple-system, 'Segoe UI', sans-serif";
    g.fillStyle = "rgba(255,255,255,0.86)";
    g.fillText("Real animals, captured by our players", OUT_WIDTH / 2, OUT_HEIGHT / 2 + 130);
    g.restore();
}

/** Films the next `seconds` of the Ark as a vertical clip with the mark. Rejects when aborted or the browser cannot. */
export async function recordMomentClip(options: MomentClipOptions): Promise<MomentClip> {
    const type = momentClipMime(typeof MediaRecorder !== "undefined" ? (t) => MediaRecorder.isTypeSupported(t) : null);
    if (!type || typeof options.canvas.captureStream !== "function") throw new Error("unsupported");
    const seconds = Math.min(Math.max(options.seconds ?? MOMENT_CLIP_SECONDS, 3), 30);
    const source = options.canvas.captureStream(FPS);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = source;
    await video.play().catch(() => undefined);

    const out = document.createElement("canvas");
    out.width = OUT_WIDTH;
    out.height = OUT_HEIGHT;
    const g = out.getContext("2d");
    if (!g) throw new Error("unsupported");
    const stream = out.captureStream(FPS);
    for (const track of options.audio?.getAudioTracks() ?? []) stream.addTrack(track.clone());
    const recorder = new MediaRecorder(stream, {mimeType: type.mime, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 128_000});
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
        if (event.data && event.data.size) chunks.push(event.data);
    };
    const logoWidth = Math.round(OUT_WIDTH * 0.28);
    const logoHeight = Math.round((options.logo.height / Math.max(options.logo.width, 1)) * logoWidth);

    let raf = 0;
    let started = 0;
    let lastSecond = -1;
    const stopped = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
    });
    const draw = (now: number) => {
        if (!started) started = now;
        const t = (now - started) / 1000;
        const vw = video.videoWidth || options.canvas.width;
        const vh = video.videoHeight || options.canvas.height;
        const crop = verticalCrop(vw, vh);
        g.fillStyle = "#000";
        g.fillRect(0, 0, OUT_WIDTH, OUT_HEIGHT);
        if (crop.sw && crop.sh) g.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, OUT_WIDTH, OUT_HEIGHT);
        const endAt = seconds - MOMENT_CLIP_END_SECONDS;
        if (t < endAt) {
            g.globalAlpha = 0.85;
            g.drawImage(options.logo, (OUT_WIDTH - logoWidth) / 2, 56, logoWidth, logoHeight);
            g.globalAlpha = 1;
            if (options.caption && t < 4) {
                g.save();
                g.font = "800 40px system-ui, -apple-system, 'Segoe UI', sans-serif";
                g.textAlign = "center";
                g.fillStyle = "#ffffff";
                g.shadowColor = "rgba(0,0,0,0.7)";
                g.shadowBlur = 12;
                g.fillText(options.caption.slice(0, 40), OUT_WIDTH / 2, 56 + logoHeight + 60);
                g.restore();
            }
        } else drawEndCard(g, (t - endAt) / 0.3);
        const whole = Math.floor(t);
        if (whole !== lastSecond) {
            lastSecond = whole;
            options.onProgress?.(Math.min(whole, seconds));
        }
        if (t >= seconds || options.signal?.aborted) {
            if (recorder.state !== "inactive") recorder.stop();
            return;
        }
        raf = requestAnimationFrame(draw);
    };
    recorder.start(1000);
    raf = requestAnimationFrame(draw);
    try {
        await stopped;
    } finally {
        cancelAnimationFrame(raf);
        for (const track of stream.getTracks()) track.stop();
        for (const track of source.getTracks()) track.stop();
        video.srcObject = null;
    }
    if (options.signal?.aborted) throw new DOMException("aborted", "AbortError");
    const blob = new Blob(chunks, {type: type.mime.split(";")[0]});
    const name = `${(options.name || "animaldex-ark").replace(/[^a-z0-9-]+/gi, "-").toLowerCase()}.${type.ext}`;
    return {blob, file: new File([blob], name, {type: blob.type}), mime: type.mime, ext: type.ext, seconds};
}

/** The share sheet with the file where the browser can share files (phones), else a download. */
export async function shareMomentClip(clip: MomentClip, words: {title: string; text: string; url: string}): Promise<"shared" | "downloaded" | "cancelled"> {
    const data = {files: [clip.file], title: words.title, text: `${words.text} ${words.url}`};
    if (typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({files: [clip.file]})) {
        try {
            await navigator.share(data);
            return "shared";
        } catch (error) {
            if ((error as DOMException)?.name === "AbortError") return "cancelled";
            // (Some browsers refuse a file they said they could share: the download below.)
        }
    }
    const href = URL.createObjectURL(clip.blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = clip.file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 60_000);
    return "downloaded";
}
