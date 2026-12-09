import {stat, writeFile} from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import {overlayFilter, type ArkOverlay} from "@/lib/ark-clips/overlays";
import {CLIP_FPS, CLIP_HEIGHT, CLIP_WIDTH, type ArkMarks} from "@/lib/ark-clips/shots";
import {soundtrackFfmpeg, type ArkSoundtrack} from "@/lib/ark-clips/soundtrack";
import {arkStoryBeats, arkStorySubtitles, arkStoryTimeline, arkStoryReadSeconds, type ArkStoryBeat, type ArkStoryBeats, type ArkStoryScript, type ArkStoryTimeline} from "@/lib/ark-clips/story";
import {renderStoryCard, renderStorySubtitle} from "@/lib/ark-clips/story-overlays";
import type {ArkLook, ArkCut} from "@/lib/ark-clips/trim";

/**
 * A mini story's two files from one filming (C34-MINISTORY):
 *   - social: the AnimalDex mark, big subtitles of each beat, the lesson card, the animal's voice over the Ark's own
 *     sound (ducked under the voice), 15–25 s, 1080×1920 H.264 + AAC;
 *   - clean (Discover, in the apps): the same footage and the Ark's sound, no words, no voice (the apps draw the beats in
 *     the viewer's language and the Power chip), smaller (≤ `CLEAN_MAX_BYTES`).
 */

export type ArkStoryRender = {
    script: ArkStoryScript;
    /** The spoken lines (`speakArkStory`): setup, tension, moment, lesson. null: no voice (subtitles timed to reading). */
    spoken: {provider: "elevenlabs" | "google"; lines: Array<{id: string; file: string; seconds: number}>} | null;
};

export type ArkStoryFiles = {
    videoPath: string;
    posterPath: string;
    cleanVideoPath: string;
    cleanPosterPath: string;
    timeline: ArkStoryTimeline;
    beats: ArkStoryBeats;
    cleanBytes: number;
};

/** The Discover file's largest size (bytes): under the `ark-moment-clips` bucket's 4 MB a file (20270120140000). */
export const CLEAN_MAX_BYTES = Math.floor(3.8 * 1024 * 1024);

/** The voice lines' timing first (the clip's length follows from them). Pure. */
export function arkStoryPlanTimes(story: ArkStoryRender, marks: ArkMarks): ArkStoryTimeline {
    const seconds = (beat: string, text: string) => story.spoken?.lines.find((l) => l.id === beat)?.seconds ?? arkStoryReadSeconds(text);
    const lines = story.script.lines.map((l) => ({beat: l.beat, text: l.text, seconds: seconds(l.beat, l.text)}));
    const lesson = story.script.lessonSpoken ? {seconds: seconds("lesson", story.script.lessonSpoken)} : null;
    return arkStoryTimeline(lines, lesson, marks);
}

/**
 * How much of the kept clip the star is on screen: the share of its looks (about five a second, outside the jump cuts)
 * with most of its body drawn (hidden < 0.5) and big enough to see (fill ≥ 0.02). The picker's gate wants ≥ 0.7. Pure.
 */
export function arkStoryOnScreen(looks: readonly ArkLook[] | null | undefined, cuts: readonly ArkCut[]): number | null {
    const kept = (looks ?? []).filter(([at]) => !cuts.some((cut) => at > cut.from && at < cut.to));
    if (!kept.length) return null;
    return Math.round((kept.filter(([, fill, hidden]) => hidden < 0.5 && fill >= 0.02).length / kept.length) * 100) / 100;
}

type Run = (command: string, args: string[]) => Promise<string>;

export async function encodeArkStory(input: {
    story: ArkStoryRender;
    timeline: ArkStoryTimeline;
    rawPath: string;
    rawSeconds: number;
    soundtrack: ArkSoundtrack | null;
    stillAt: number | null;
    push: number;
    logo: string;
    work: string;
    outDir: string;
    stem: string;
    run: Run;
    ffmpeg: string;
    log: (line: string) => void;
}): Promise<ArkStoryFiles> {
    const {story, timeline, run, log} = input;
    const total = timeline.total;
    const T = total.toFixed(2);
    // (The voice longer than the footage: its last frame held, under the card's veil.)
    const extend = Math.max(total - input.rawSeconds + 0.1, 0);
    const pad = extend > 0 ? `,tpad=stop_mode=clone:stop_duration=${extend.toFixed(2)}` : "";
    const pushed = input.push > 0 ? `,scale=w='trunc(${CLIP_WIDTH}*(1+${input.push.toFixed(3)}*t/${T})/2)*2':h='trunc(${CLIP_HEIGHT}*(1+${input.push.toFixed(3)}*t/${T})/2)*2':eval=frame:flags=lanczos,crop=${CLIP_WIDTH}:${CLIP_HEIGHT},setsar=1` : "";
    if (extend > 0) log(`story: the footage held ${extend.toFixed(1)} s at the end for the card`);

    // The words: each line's subtitles, then the card.
    const overlays: ArkOverlay[] = [];
    for (const cue of timeline.cues) for (const sub of arkStorySubtitles(cue)) overlays.push({kind: "caption", label: null, text: sub.text, start: sub.start, stop: sub.stop});
    const files: string[] = [];
    for (let i = 0; i < overlays.length; i += 1) {
        const file = path.join(input.work, `story-sub-${i}.png`);
        await writeFile(file, await renderStorySubtitle(overlays[i].text));
        files.push(file);
    }
    const card = path.join(input.work, "story-card.png");
    await writeFile(card, await renderStoryCard(story.script));
    overlays.push({kind: "end", label: null, text: "", start: timeline.cardAt, stop: total + 0.5});
    files.push(card);

    // The voice: each line at its time.
    const voiceAt: Array<{file: string; at: number; seconds: number}> = [];
    for (const cue of timeline.cues) {
        const line = story.spoken?.lines.find((l) => l.id === cue.beat);
        if (line) voiceAt.push({file: line.file, at: cue.voiceAt, seconds: line.seconds});
    }
    const lessonLine = story.spoken?.lines.find((l) => l.id === "lesson");
    if (lessonLine && timeline.lessonAt !== null) voiceAt.push({file: lessonLine.file, at: timeline.lessonAt, seconds: lessonLine.seconds});

    // ---- social ----
    const videoPath = path.join(input.outDir, `${input.stem}.mp4`);
    const firstOverlay = 2;
    const firstVoice = firstOverlay + files.length;
    const firstArk = firstVoice + voiceAt.length;
    const ark = input.soundtrack ? soundtrackFfmpeg(input.soundtrack, total, firstArk, "ark") : null;
    const duck = voiceAt.length ? voiceAt.map((v) => `between(t,${(v.at - 0.15).toFixed(2)},${(v.at + v.seconds + 0.2).toFixed(2)})`).join("+") : "0";
    const audio: string[] = [];
    if (ark) audio.push(...ark.filter, `[ark]volume='if(${duck},0.3,1)':eval=frame[arkd]`);
    else audio.push(`anullsrc=r=48000:cl=stereo,atrim=0:${T}[arkd]`);
    voiceAt.forEach((v, i) => {
        const ms = Math.round(v.at * 1000);
        audio.push(`[${firstVoice + i}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[v${i}]`);
    });
    if (voiceAt.length) audio.push(`${voiceAt.map((_, i) => `[v${i}]`).join("")}amix=inputs=${voiceAt.length}:duration=longest:normalize=0,volume=1.6[voice]`, `[arkd][voice]amix=inputs=2:duration=first:normalize=0,apad,atrim=0:${T},loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]`);
    else audio.push(`[arkd]apad,atrim=0:${T},aresample=48000[a]`);
    const endAt = timeline.cardAt;
    await run(input.ffmpeg, [
        "-hide_banner", "-loglevel", "error", "-y",
        "-i", input.rawPath,
        "-loop", "1", "-framerate", String(CLIP_FPS), "-t", T, "-i", input.logo,
        ...files.flatMap((file) => ["-loop", "1", "-framerate", String(CLIP_FPS), "-t", T, "-i", file]),
        ...voiceAt.flatMap((v) => ["-i", v.file]),
        ...(ark ? ark.inputs : []),
        "-filter_complex", [
            `[1:v]format=rgba,colorchannelmixer=aa=0.85[logo]`,
            `[0:v]setpts=PTS-STARTPTS${pad}${pushed}[film]`,
            `[film][logo]overlay=x=(W-w)/2:y=110:enable='lt(t,${endAt.toFixed(2)})'[base]`,
            ...overlayFilter(overlays, firstOverlay, "base", "worded"),
            `[worded]format=yuv420p[v]`,
            ...audio
        ].join(";"),
        "-map", "[v]", "-map", "[a]",
        "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-maxrate", "8M", "-bufsize", "16M", "-profile:v", "high",
        "-r", String(CLIP_FPS), "-c:a", "aac", "-b:a", "160k", "-t", T, "-movflags", "+faststart",
        videoPath
    ]);

    // ---- clean (Discover) ----
    const cleanVideoPath = path.join(input.outDir, `${input.stem}.discover.mp4`);
    const cleanArk = input.soundtrack ? soundtrackFfmpeg(input.soundtrack, total, 1, "a") : null;
    const cleanArgs = (crf: number, rate: string, buffer: string) => [
        "-hide_banner", "-loglevel", "error", "-y",
        "-i", input.rawPath,
        ...(cleanArk ? cleanArk.inputs : ["-f", "lavfi", "-t", T, "-i", "anullsrc=r=48000:cl=stereo"]),
        "-filter_complex", [`[0:v]setpts=PTS-STARTPTS${pad}${pushed},format=yuv420p[v]`, ...(cleanArk ? cleanArk.filter : [`[1:a]anull[a]`])].join(";"),
        "-map", "[v]", "-map", "[a]",
        "-c:v", "libx264", "-preset", "medium", "-crf", String(crf), "-maxrate", rate, "-bufsize", buffer, "-profile:v", "high",
        "-r", String(CLIP_FPS), "-c:a", "aac", "-b:a", "96k", "-t", T, "-movflags", "+faststart",
        cleanVideoPath
    ];
    await run(input.ffmpeg, cleanArgs(26, "1.3M", "2.6M"));
    let cleanBytes = (await stat(cleanVideoPath)).size;
    if (cleanBytes > CLEAN_MAX_BYTES) {
        await run(input.ffmpeg, cleanArgs(29, "0.95M", "1.9M"));
        cleanBytes = (await stat(cleanVideoPath)).size;
    }
    if (cleanBytes > CLEAN_MAX_BYTES) throw new Error(`The Discover copy is ${(cleanBytes / 1048576).toFixed(1)} MB, over the bucket's limit`);
    log(`story: social ${path.basename(videoPath)}, Discover ${path.basename(cleanVideoPath)} (${(cleanBytes / 1048576).toFixed(1)} MB), ${total.toFixed(1)} s, card at ${timeline.cardAt.toFixed(1)} s`);

    // ---- posters: the still (the star seen), with the first subtitle on the social one ----
    const at = Math.min(Math.max(input.stillAt ?? 1.2, 0.1), Math.max(timeline.cardAt - 0.3, 0.3));
    const cleanPosterPath = path.join(input.outDir, `${input.stem}.discover.jpg`);
    await run(input.ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-ss", at.toFixed(2), "-i", input.rawPath, "-frames:v", "1", "-q:v", "3", cleanPosterPath]);
    const posterPath = path.join(input.outDir, `${input.stem}.jpg`);
    const logoPng = await sharp(input.logo).png().toBuffer();
    const layers: sharp.OverlayOptions[] = [{input: logoPng, top: 110, left: Math.round((CLIP_WIDTH - (await sharp(logoPng).metadata()).width!) / 2)}];
    if (files[0]) layers.push({input: files[0], top: 0, left: 0});
    await sharp(cleanPosterPath).composite(layers).jpeg({quality: 88}).toFile(posterPath);

    return {videoPath, posterPath, cleanVideoPath, cleanPosterPath, timeline, beats: arkStoryBeats(story.script, timeline, story.spoken?.provider ?? "none"), cleanBytes};
}

export type {ArkStoryBeat};
