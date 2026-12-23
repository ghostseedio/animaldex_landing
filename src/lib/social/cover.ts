import {spawn} from "child_process";
import {mkdtemp, readFile, rm, stat} from "fs/promises";
import {tmpdir} from "os";
import path from "path";
import {childProcessEnv} from "@/lib/child-process-env";
import {lowPriority} from "@/lib/ffmpeg-slot";
import type {SocialCover} from "@/lib/social/types";

// The chosen cover of a queued short (caption.json). `thumbnail` is an image
// file and `thumbnailAtSeconds` a moment of the video, for every platform;
// `covers.youtube|tiktok|instagram` (a file or a second) replaces both for one.
// No cover fields: null, and the post goes out exactly as before.
// TikTok and Instagram can pick a frame themselves (an offset); YouTube only
// takes an image, so a chosen second is cut from the video here.

export type CoverPlatform = "youtube" | "tiktok" | "instagram";
export type CoverFields = {thumbnail?: unknown; thumbnailAtSeconds?: unknown; covers?: Partial<Record<CoverPlatform, unknown>>};
export type CoverSpec = {file?: unknown; second?: unknown};

export function coverSpecFor(item: CoverFields, platform: CoverPlatform): CoverSpec | null {
    const own = item.covers?.[platform];
    const spec: CoverSpec = own === undefined || own === null
        ? {file: item.thumbnail ?? undefined, second: item.thumbnailAtSeconds ?? undefined}
        : typeof own === "number" ? {second: own} : {file: own};
    return spec.file === undefined && spec.second === undefined ? null : spec;
}

export type CoverDeps = {
    /** Puts a JPEG somewhere public and returns its URL. */
    upload: (jpeg: Buffer, filename: string) => Promise<string>;
    /** Writes a JPEG of `input` (an image, or a video at `second`) to `output`. */
    toJpeg?: (input: string, output: string, second: number | null) => Promise<void>;
};

const MAX_JPEG_BYTES = 8 * 1024 * 1024; // Instagram's cover limit
const message = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 400);

function ffmpegToJpeg(input: string, output: string, second: number | null) {
    return new Promise<void>((resolve, reject) => {
        const run = lowPriority(process.env.FFMPEG_PATH?.trim() || "ffmpeg", [
            "-hide_banner", "-loglevel", "error", "-y", ...(second === null ? [] : ["-ss", String(second)]), "-i", input, "-frames:v", "1", "-q:v", "2", output
        ]);
        const child = spawn(run.command, run.args, {stdio: "ignore", env: childProcessEnv()});
        const timer = setTimeout(() => child.kill("SIGKILL"), 2 * 60_000);
        child.on("error", (error) => { clearTimeout(timer); reject(error); });
        child.on("close", (code) => { clearTimeout(timer); if (code === 0) resolve(); else reject(new Error(`ffmpeg exited ${code}`)); });
    });
}

/** Why `spec` cannot be used, checked without writing or uploading anything (the poster's dry run). */
export async function coverProblem(spec: CoverSpec, dir: string, durationSeconds: number): Promise<string | null> {
    if (spec.file !== undefined) {
        if (typeof spec.file !== "string" || !spec.file) return "the cover file is not a file name";
        const found = await stat(path.resolve(dir, spec.file)).catch(() => null);
        if (!found?.isFile()) return `cover file ${spec.file} is missing`;
    }
    if (spec.second !== undefined) {
        const second = spec.second;
        if (typeof second !== "number" || !Number.isFinite(second) || second < 0 || second >= durationSeconds) return `cover second ${String(second)} is not inside the ${durationSeconds} s video`;
    }
    return null;
}

/**
 * The cover one platform is given. Never throws: a cover that cannot be made
 * comes back as `error`, and the video is posted without it.
 */
export async function prepareCover(platform: CoverPlatform, spec: CoverSpec, dir: string, videoFile: string, durationSeconds: number, deps: CoverDeps): Promise<{cover: SocialCover | null; error: string | null}> {
    const problem = await coverProblem(spec, dir, durationSeconds);
    if (problem) return {cover: null, error: problem};
    const second = spec.second as number | undefined;
    const file = spec.file as string | undefined;
    const offset: SocialCover = platform !== "youtube" && second !== undefined ? {offsetMs: Math.round(second * 1000)} : {};
    if (!file && platform !== "youtube") return {cover: offset, error: null};

    const work = await mkdtemp(path.join(tmpdir(), "animaldex-cover-"));
    try {
        const source = file ? path.resolve(dir, file) : path.resolve(dir, videoFile);
        let bytes = file ? await readFile(source) : null;
        if (!bytes || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.length > MAX_JPEG_BYTES) {
            const output = path.join(work, "cover.jpg");
            await (deps.toJpeg ?? ffmpegToJpeg)(source, output, file ? null : second ?? 0);
            bytes = await readFile(output);
        }
        return {cover: {...offset, imageUrl: await deps.upload(bytes, `cover-${platform}.jpg`)}, error: null};
    } catch (error) {
        return {cover: offset.offsetMs === undefined ? null : offset, error: `cover image not used: ${message(error)}`};
    } finally {
        await rm(work, {recursive: true, force: true}).catch(() => undefined);
    }
}
