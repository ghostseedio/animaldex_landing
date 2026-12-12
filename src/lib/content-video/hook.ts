import {HOOK_PRINCIPLES} from "@/lib/hooks/principles";
import {MAX_AI_CLIPS, type FootageRef, type PlanScene, type VideoFormat, type VideoPlan} from "@/lib/content-video/plan";

// The first five seconds of a content video (lane C34-HOOKS, owner 12-12: "outrageous, extreme, unique, beyond the
// imagination, hyper realistic, controversial"). The TS twin of scripts/hooks (Python): a brainstorm of 10–20
// candidates from the page's REAL photos and our footage, a deterministic prefilter (word limits, the 14-day
// uniqueness rule against the hooks stored on admin_content_videos.plan.hook), a SEPARATE judge call on the rubric,
// and the winner prepended to the plan as its opening shot. Everything here is pure; the I/O is in hook-plan.ts.

/** Stored on plan.hook. Plans without it (every video made before 12-12) render exactly as before. */
export const HOOK_PLAN_VERSION = "hook-v1";
export const HOOK_UNIQUE_DAYS = 14;
export const HOOK_MAX_CAPTION_WORDS = 6;
export const HOOK_MAX_SPOKEN_WORDS = 4;
export const HOOK_MAX_SPOKEN_SECONDS = 1.5;
export const HOOK_MIN_SECONDS = 2.4;
export const HOOK_MAX_SECONDS = 5;
/** Below this many source pixels per output pixel height a punch-in turns soft (720p clip, 1080p footage). */
export const HOOK_MIN_CROP_PX = 640;

export const HOOK_FRAMINGS = ["extreme-macro", "close-up", "medium", "wide", "pov", "low-angle"] as const;
export const HOOK_MOTIONS = ["speed-ramp", "crash-zoom", "freeze-burst", "whip", "push-in", "impact-shake", "slow-motion", "real-speed"] as const;
export const HOOK_DEVICES = ["question", "claim", "dare", "warning", "number", "versus", "reveal", "myth"] as const;
/** What the edit can put at t = 0 (an impact always lands on frame 1; the spoken line follows at once). */
export const HOOK_SOUNDS = ["impact", "whoosh", "impact+whoosh"] as const;

export type HookFraming = (typeof HOOK_FRAMINGS)[number];
export type HookMotion = (typeof HOOK_MOTIONS)[number];
export type HookDevice = (typeof HOOK_DEVICES)[number];
export type HookSound = (typeof HOOK_SOUNDS)[number];

/** The formats that get a planned hook. guess hides its animal until the reveal; creature shows an animal that does not exist. */
export const HOOK_FORMATS: readonly VideoFormat[] = ["editorial", "lesson", "scan", "battle", "you_vs", "would_you_rather", "pokemon"];

export function hookFormat(plan: Pick<VideoPlan, "format">) {
    return HOOK_FORMATS.includes(plan.format ?? "editorial");
}

/** A real picture the opening shot may start from: a page photo (animated from that exact frame) or one of our clips. */
export type HookSource = {
    id: string;
    kind: "photo" | "footage";
    desc: string;
    /** photo: its number in the page's images. */
    image?: number;
    footage?: FootageRef;
    /** footage: its length (s); photo: 0. */
    seconds: number;
    width: number;
    height: number;
};

/** One brainstormed hook, as the model returns it (snake_case: the JSON schema's field names). */
export type HookCandidate = {
    idea: string;
    subject: string;
    source_id: string;
    start_s: number;
    focus_x: number;
    focus_y: number;
    zoom: number;
    framing: HookFraming;
    motion: HookMotion;
    hold_s: number;
    impact_s: number;
    caption: string;
    caption_device: HookDevice;
    spoken: string;
    sound: HookSound;
    claim: string;
    claim_basis: string;
    payoff: string;
    opening_prompt: string;
    bridge: string;
};

/** How the edit plays the opening shot (plan.scenes[0].hook). */
export type HookShot = {
    source: "photo" | "footage";
    motion: HookMotion;
    /** footage: source second of frame 1. */
    from: number;
    /** The punch-in: footage is cropped at render; a photo is cropped before it is animated. */
    focusX: number;
    focusY: number;
    zoom: number;
    /** Output second of the decisive instant (second impact + shake + flash), or null. */
    impactAt: number | null;
    sound: HookSound;
};

export type HookScore = {avg: number; min: number; gates: boolean; pass: boolean; items: Record<string, number>; note: string};

/** What plan.hook keeps: the winner (read back by the uniqueness rule) and how it was chosen. */
export type HookRecord = {
    version: typeof HOOK_PLAN_VERSION;
    at: string;
    caption: string;
    accent: string;
    caption_device: HookDevice;
    framing: HookFraming;
    motion: HookMotion;
    idea: string;
    subject: string;
    spoken: string;
    sound: HookSound;
    claim: string;
    claim_basis: string;
    payoff: string;
    source: {kind: HookSource["kind"]; id: string};
    opening_prompt: string;
    surface: "social";
    score: HookScore;
    candidates: number;
    survivors: number;
    dropped: Array<{caption: string; problems: string[]}>;
    usd: number;
};

/** A hook from the last 14 days (admin_content_videos), for the uniqueness rule. Old videos only have a caption. */
export type RecentHook = {videoId: string; day: string; caption: string; framing?: string; motion?: string; captionDevice?: string; idea?: string};

// ---------------------------------------------------------------- prompts

export const HOOK_RUBRIC = `Rubric (score each 0–10, 10 = best):
S1 Frame-1 stop: frame 1 (t=0.00) is already the most arresting image: a clear, big subject mid-action (0: logo, title card, black/fade-in, establishing wide, empty scene).
S2 Motion from frame 1: strong motion in the first 0.5 s (strike, lunge, burst, fast push-in, speed ramp) (0: static still or a slow drift).
S3 Extreme / unexpected: the most intense, strange or "impossible but true" moment the material has (0: a calm animal standing around).
S4 Hyper-real: real footage at its best camera, macro/extreme close-up, slow motion, or a photoreal generated shot that starts from the animal's real picture (0: low-res, game-looking, obvious CG, wrong species look).
S5 Provocation (true): a bold, defensible claim or question people will argue about (0: a label, a title, nothing).
S6 Sound from frame 1: an impact, a call, a whoosh or a voice line at t≈0 (0: silence or a slow music fade-in).
S7 Text: ≤ 6 words, huge, high contrast, inside the safe area (0: long sentence, small, or no text where needed).
S8 Unique: a visual idea, framing and first caption not used in the last 14 days (0: the same opener pattern as other videos).
Gates: G3 the claim is TRUE for this species and defensible (no fake facts, no invented numbers, no attacks on real people or groups, no platform-breaking shock); G4 the hook pays off later in the video.`;

export const HOOK_BRAINSTORM_PROMPT = `${HOOK_PRINCIPLES}

You are the hook director of AnimalDex's short-form channel (YouTube Shorts, TikTok, Reels). The rest of the video is already written; you write its first seconds. You get the video's REAL pictures (numbered page photos and contact strips of our own filmed clips, each labelled with its source id), the planned script (the payoff must be inside it), the page text and facts, and the hook log of the last 14 days.

Brainstorm the requested number of DIFFERENT hook candidates for the opening shot (seconds 0 to hold_s). Make them genuinely different from each other (different moments, framings, motion devices, caption devices, claims) and different from the hook log.

Fields:
- source_id: the picture frame 1 starts from (a photo id or a footage id from the list). The opening shot always starts from that real picture: a photo is animated by an image-to-video model from that exact frame; footage plays from start_s.
- start_s: footage: the second of frame 1 (pick the strongest moment you can see in its strip); photo: 0.
- focus_x, focus_y (0..1): where the subject's key detail is in that picture; zoom: the punch-in at frame 1, from 1.0 up to that source's "zoom at most" (sharper beyond that it cannot go; a candidate over it is dropped).
- framing, motion: the shot. motion is the edit's device from frame 1: speed-ramp (a burst into slow motion), crash-zoom, freeze-burst, whip, push-in (fast), impact-shake, slow-motion, real-speed.
- hold_s 2.4–5: how long the opening shot holds; impact_s: the output second of the decisive instant (a second impact, shake and flash) or -1 for none.
- caption: at most 6 words, exactly one accent word wrapped in *stars* (e.g. "Smarter than *your* dog?"). It is the huge on-screen text over the opening shot; it must say the whole idea on its own.
- caption_device: what kind of caption it is.
- spoken: 1–4 words said at t = 0 (under 1.5 seconds), never a copy of the caption; it talks like a person who just saw it, not a narrator.
- sound: what lands at frame 1 with it.
- claim, claim_basis: the factual claim behind the caption and spoken words, and which given fact (quote it) or well-documented knowledge supports it. If you cannot defend it, do not propose it.
- payoff: where the planned script delivers what the hook promises (name the scene).
- opening_prompt: photo sources only (else ""): one or two sentences for the image-to-video model: the camera move and the TRUE behaviour of this exact species from this exact frame, already mid-action at frame 1, photoreal wildlife footage. Never a behaviour this species does not do, never another animal added, no text.
- bridge: the planned first scene's line rewritten so it continues straight from your hook without repeating its words (same facts, same length or shorter), or "" to keep it as written. Read the hook and this next line together as one sentence a viewer hears: it must keep the original line's meaning, and it must never answer a dare or a "would you" question in a way that says a risky act is fine (a dare about touching a dangerous animal is answered with the real risk, not "they're wrong"). If the planned line clashes with your hook, rewrite it or pick another hook.
- subject: the animal on screen at frame 1 (common name).`;

export const HOOK_JUDGE_PROMPT = `${HOOK_PRINCIPLES}

You are the hook judge: strict, independent, unimpressed. You did not write these candidates. Each comes with a mock of its frame 1 (the real picture cropped and zoomed as planned, with its caption), in the attached grid, labelled #index. A photo source is animated from exactly that frame by an image-to-video model following the candidate's opening_prompt, and the edit adds the motion device on top; footage plays as filmed from that frame. So judge S2 and S3 from the frame plus the opening_prompt (photo) or what the footage shows, but never credit motion or drama the frame cannot plausibly lead to. Score every candidate on the rubric. A calm animal standing around is never above 4 on S3. A game-looking or cut-out picture is never above 4 on S4. A label or title is never above 3 on S5. The edit always lands an impact at t = 0 and the spoken line right after, so S6 depends on how well the chosen sound and words fit the picture. Each candidate also shows next_line, the line the viewer hears right after the hook. Then the gates: g3_true (true for this species and defensible from the facts given, read together with next_line: false when the pair implies something untrue or that a risky act is safe; when in doubt, false), g4_payoff (the planned script delivers it), surface_ok (social: documentary-level blood is allowed, fast, no lingering wounds, no carcass feeding). One short note each: the biggest weakness.

${HOOK_RUBRIC}`;

export const HOOK_CANDIDATES_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["candidates"],
    properties: {
        candidates: {
            type: "array",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["idea", "subject", "source_id", "start_s", "focus_x", "focus_y", "zoom", "framing", "motion", "hold_s", "impact_s", "caption", "caption_device", "spoken", "sound", "claim", "claim_basis", "payoff", "opening_prompt", "bridge"],
                properties: {
                    idea: {type: "string"},
                    subject: {type: "string"},
                    source_id: {type: "string"},
                    start_s: {type: "number"},
                    focus_x: {type: "number"},
                    focus_y: {type: "number"},
                    zoom: {type: "number"},
                    framing: {type: "string", enum: [...HOOK_FRAMINGS]},
                    motion: {type: "string", enum: [...HOOK_MOTIONS]},
                    hold_s: {type: "number"},
                    impact_s: {type: "number"},
                    caption: {type: "string"},
                    caption_device: {type: "string", enum: [...HOOK_DEVICES]},
                    spoken: {type: "string"},
                    sound: {type: "string", enum: [...HOOK_SOUNDS]},
                    claim: {type: "string"},
                    claim_basis: {type: "string"},
                    payoff: {type: "string"},
                    opening_prompt: {type: "string"},
                    bridge: {type: "string"}
                }
            }
        }
    }
} as const;

export const HOOK_JUDGE_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["scores"],
    properties: {
        scores: {
            type: "array",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["idx", "s1_frame1", "s2_motion", "s3_extreme", "s4_hyperreal", "s5_provocation", "s6_sound", "s7_text", "s8_unique", "g3_true", "g4_payoff", "surface_ok", "note"],
                properties: {
                    idx: {type: "integer"},
                    s1_frame1: {type: "integer"},
                    s2_motion: {type: "integer"},
                    s3_extreme: {type: "integer"},
                    s4_hyperreal: {type: "integer"},
                    s5_provocation: {type: "integer"},
                    s6_sound: {type: "integer"},
                    s7_text: {type: "integer"},
                    s8_unique: {type: "integer"},
                    g3_true: {type: "boolean"},
                    g4_payoff: {type: "boolean"},
                    surface_ok: {type: "boolean"},
                    note: {type: "string"}
                }
            }
        }
    }
} as const;

export function hookLogDigest(rows: RecentHook[], max = 40) {
    if (!rows.length) return "(empty: no hooks in the last 14 days)";
    return rows.slice(0, max).map((row) => `- ${row.day}: ${row.framing ? `[${row.framing}/${row.motion}/${row.captionDevice}] ` : ""}"${row.caption}"${row.idea ? ` — ${row.idea.slice(0, 110)}` : ""}`).join("\n");
}

/** The planned script, scene by scene, so the hook knows what it must pay off. */
export function scriptDigest(plan: Pick<VideoPlan, "scenes" | "hookText" | "ctaNarration">) {
    return [
        `Planned hook text (to be replaced): ${plan.hookText}`,
        ...plan.scenes.map((scene, index) => `Scene ${index + 1}${index === 0 ? " (the planned first scene)" : ""}: "${scene.narration}"${scene.overlay ? ` [on screen: ${scene.overlay}]` : ""}`),
        plan.ctaNarration ? `Last line: "${plan.ctaNarration}"` : ""
    ].filter(Boolean).join("\n");
}

export function hookSourceList(sources: HookSource[]) {
    return sources.map((source) => source.kind === "photo"
        ? `- ${source.id}: page photo ${source.width}x${source.height}, zoom at most ${maxHookZoom(source).toFixed(2)}; ${source.desc || "(no description)"}`
        : `- ${source.id}: our own filmed clip, ${source.seconds.toFixed(1)} s, zoom at most ${maxHookZoom(source).toFixed(2)} (strip frames at the marked seconds); ${source.desc}`).join("\n");
}

// ---------------------------------------------------------------- prefilter

/** Words for the overlap test: lowercase, stars dropped, words of 3+ letters or numbers (as scripts/hooks). */
export function hookWords(value: string) {
    return new Set((value.toLowerCase().replace(/\*/g, "").match(/[a-z0-9']+/g) ?? []).filter((word) => word.length > 2 || /^\d+$/.test(word)));
}

export function wordJaccard(a: string, b: string) {
    const left = hookWords(a);
    const right = hookWords(b);
    let shared = 0;
    left.forEach((word) => {
        if (right.has(word)) shared += 1;
    });
    return shared / Math.max(1, left.size + right.size - shared);
}

function firstWords(value: string) {
    return value.toLowerCase().replace(/\*/g, "").split(/\s+/).filter(Boolean).slice(0, 2).join(" ");
}

/** The 14-day rule: the same framing+motion+caption-device triple, or a caption overlapping ≥ 0.5, is a repeat. */
export function uniquenessProblems(candidate: Pick<HookCandidate, "framing" | "motion" | "caption_device" | "caption" | "idea">, rows: RecentHook[], videoId?: string) {
    const problems: string[] = [];
    for (const row of rows) {
        // A re-made video replaces its own hook.
        if (videoId && row.videoId === videoId) continue;
        if (row.framing && row.framing === candidate.framing && row.motion === candidate.motion && row.captionDevice === candidate.caption_device) {
            problems.push(`same framing+motion+device as ${row.videoId.slice(0, 8)} (${row.day})`);
        }
        if (row.caption && wordJaccard(candidate.caption, row.caption) >= 0.5) problems.push(`caption too close to "${row.caption}"`);
        const opening = firstWords(candidate.caption);
        if (row.caption && opening.includes(" ") && opening === firstWords(row.caption)) problems.push(`caption opens like "${row.caption}"`);
        if (row.idea && wordJaccard(candidate.idea, row.idea) >= 0.6) problems.push(`visual idea too close to ${row.videoId.slice(0, 8)}`);
    }
    return problems;
}

export function captionWords(caption: string) {
    return caption.replace(/\*/g, " ").split(/\s+/).filter(Boolean);
}

/** The accent word (between the stars), or null unless there is exactly one single-word accent. */
export function captionAccent(caption: string) {
    const match = caption.match(/^[^*]*\*([^*\s]+)\*[^*]*$/);
    return match ? match[1] : null;
}

/** Roughly how long a short line takes to say at the brisk voice (≈ 15 letters a second, plus pauses). */
export function estimateSpokenSeconds(line: string) {
    const letters = line.replace(/[^\p{L}\p{N}]/gu, "").length;
    const pauses = (line.match(/[.,!?;:—–]/g) ?? []).length;
    return letters / 15 + pauses * 0.12 + 0.15;
}

export type PrefilterContext = {sources: Map<string, HookSource>; rows: RecentHook[]; videoId?: string; forbidden?: string[]};

/** Deterministic checks before any candidate reaches the judge. [] = it survives. */
export function checkHookCandidate(candidate: HookCandidate, context: PrefilterContext): string[] {
    const problems: string[] = [];
    const source = context.sources.get(candidate.source_id);
    if (!source) return [`unknown source ${candidate.source_id}`];
    const words = captionWords(candidate.caption).length;
    if (!words || words > HOOK_MAX_CAPTION_WORDS) problems.push(`caption ${words} words`);
    if (!captionAccent(candidate.caption)) problems.push("caption needs exactly one *accent* word");
    const spoken = candidate.spoken.trim().split(/\s+/).filter(Boolean);
    if (!spoken.length || spoken.length > HOOK_MAX_SPOKEN_WORDS) problems.push(`spoken ${spoken.length} words`);
    else if (estimateSpokenSeconds(candidate.spoken) > HOOK_MAX_SPOKEN_SECONDS) problems.push("spoken line over 1.5 s");
    if (!(candidate.hold_s >= HOOK_MIN_SECONDS - 0.05 && candidate.hold_s <= HOOK_MAX_SECONDS + 0.05)) problems.push(`hold ${candidate.hold_s} s`);
    if (!(candidate.focus_x >= 0 && candidate.focus_x <= 1 && candidate.focus_y >= 0 && candidate.focus_y <= 1)) problems.push("focus outside the picture");
    const maxZoom = maxHookZoom(source);
    if (!(candidate.zoom >= 1 && candidate.zoom <= maxZoom + 0.01)) problems.push(`zoom ${candidate.zoom} (max ${maxZoom.toFixed(2)} for this picture)`);
    if (candidate.impact_s >= 0 && candidate.impact_s > candidate.hold_s) problems.push("impact after the shot ends");
    if (source.kind === "footage" && !(candidate.start_s >= 0 && candidate.start_s <= Math.max(0, source.seconds - 1))) problems.push(`start ${candidate.start_s} s outside the clip`);
    if (source.kind === "photo" && candidate.opening_prompt.trim().length < 20) problems.push("photo source without an opening prompt");
    if (!candidate.claim.trim() || !candidate.claim_basis.trim()) problems.push("claim without a basis");
    const said = `${candidate.caption} ${candidate.spoken}`.toLowerCase();
    for (const word of context.forbidden ?? []) {
        if (word && said.includes(word.toLowerCase())) problems.push(`names "${word}" (the format keeps it for later)`);
    }
    return [...problems, ...uniquenessProblems(candidate, context.rows, context.videoId)];
}

/** The deepest punch-in a picture holds before it turns soft. */
export function maxHookZoom(source: Pick<HookSource, "kind" | "width" | "height">) {
    if (source.kind === "footage") return 1.6;
    const portraitHeight = Math.min(source.height, (source.width * 16) / 9);
    return Math.max(1, Math.min(2.2, portraitHeight / HOOK_MIN_CROP_PX));
}

// ---------------------------------------------------------------- judge

export type JudgeScore = {
    idx: number;
    s1_frame1: number;
    s2_motion: number;
    s3_extreme: number;
    s4_hyperreal: number;
    s5_provocation: number;
    s6_sound: number;
    s7_text: number;
    s8_unique: number;
    g3_true: boolean;
    g4_payoff: boolean;
    surface_ok: boolean;
    note: string;
};

export function summariseScore(score: JudgeScore): HookScore {
    const clamp = (value: number) => Math.max(0, Math.min(10, Math.round(Number(value) || 0)));
    const values = [score.s1_frame1, score.s2_motion, score.s3_extreme, score.s4_hyperreal, score.s5_provocation, score.s6_sound, score.s7_text, score.s8_unique].map(clamp);
    const avg = Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100;
    const gates = Boolean(score.g3_true && score.g4_payoff && score.surface_ok);
    return {
        avg,
        min: Math.min(...values),
        gates,
        pass: gates && avg >= 7 && Math.min(...values) >= 4,
        items: Object.fromEntries(["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"].map((key, index) => [key, values[index]])),
        note: String(score.note ?? "").slice(0, 300)
    };
}

/** Best first: gates, then a pass, then the average. Unscored candidates sink. */
export function rankCandidates<T extends {score: HookScore | null}>(entries: T[]) {
    const key = (entry: T) => entry.score ? [Number(entry.score.gates), Number(entry.score.pass), entry.score.avg] : [-1, -1, -1];
    return [...entries].sort((a, b) => {
        const [x, y] = [key(a), key(b)];
        return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
    });
}

/**
 * Real motion beats a still (coordinator 12-12): when the top gated candidate opens on a photo, a gated footage
 * candidate within 0.5 of its average moves ahead of it. A photo only animates when an image-to-video clip can be
 * made; otherwise it plays as a push on the still. Pure; keeps every other order.
 */
export function preferFootage<T extends {candidate: {source_id: string}; score: HookScore | null}>(ranked: T[], kindOf: (candidate: T["candidate"]) => string | undefined): T[] {
    const top = ranked[0];
    if (!top?.score?.gates || kindOf(top.candidate) !== "photo") return ranked;
    const alt = ranked.find((entry) => entry.score?.gates && kindOf(entry.candidate) === "footage" && entry.score.avg >= top.score!.avg - 0.5);
    return alt ? [alt, ...ranked.filter((entry) => entry !== alt)] : ranked;
}

// ---------------------------------------------------------------- the winner, into the plan

function clamp01(value: number) {
    return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0.5));
}

/**
 * Prepends the winning hook as the plan's opening shot (scene 0), shifting every scene index the plan refers to
 * (reuseClip, the battle HUD's fight scenes). The planned first scene keeps its picture and, when the hook
 * rewrote it, takes the bridge line. When the plan already used its whole AI-clip budget, its last plain photo
 * clip becomes a still, so the hook costs no more clips than before. Pure.
 */
export function applyHookWinner(plan: VideoPlan, candidate: HookCandidate, source: HookSource, score: HookScore, meta: {candidates: number; survivors: number; dropped: Array<{caption: string; problems: string[]}>; usd: number; at?: string}): VideoPlan {
    const accent = captionAccent(candidate.caption) ?? captionWords(candidate.caption).at(-1) ?? "";
    const hookText = captionWords(candidate.caption).join(" ");
    const shot: HookShot = {
        source: source.kind,
        motion: candidate.motion,
        from: source.kind === "footage" ? Math.max(0, candidate.start_s) : 0,
        focusX: clamp01(candidate.focus_x),
        focusY: clamp01(candidate.focus_y),
        zoom: Math.min(Math.max(candidate.zoom, 1), maxHookZoom(source)),
        impactAt: candidate.impact_s > 0.25 && candidate.impact_s < candidate.hold_s ? Math.round(candidate.impact_s * 100) / 100 : null,
        sound: candidate.sound
    };
    const firstImage = plan.scenes[0]?.image ?? 1;
    const opening: PlanScene = {
        narration: candidate.spoken.trim(),
        overlay: "",
        visual: source.kind === "photo" ? "ai_clip" : "image",
        image: source.image ?? firstImage,
        focusX: shot.focusX,
        motionPrompt: source.kind === "photo" ? candidate.opening_prompt.trim() : "",
        subject: candidate.subject,
        minSeconds: Math.min(HOOK_MAX_SECONDS, Math.max(HOOK_MIN_SECONDS, candidate.hold_s)),
        hook: shot,
        ...(source.kind === "footage" && source.footage ? {footage: source.footage} : {})
    };
    const shifted = plan.scenes.map((scene, index) => {
        const next: PlanScene = {...scene, ...(scene.reuseClip !== undefined ? {reuseClip: scene.reuseClip + 1} : {})};
        if (index === 0 && candidate.bridge.trim()) next.narration = candidate.bridge.trim();
        return next;
    });
    const scenes = [opening, ...shifted];
    const before = plan.scenes.filter((scene) => scene.visual === "ai_clip").length;
    if (opening.visual === "ai_clip" && before >= MAX_AI_CLIPS) {
        for (let index = scenes.length - 1; index >= 1; index -= 1) {
            const scene = scenes[index];
            if (scene.visual !== "ai_clip" || scene.fx || scene.chain || scene.keyframePrompt || scenes[index + 1]?.chain) continue;
            scenes[index] = {...scene, visual: "image"};
            break;
        }
    }
    const record: HookRecord = {
        version: HOOK_PLAN_VERSION,
        at: meta.at ?? new Date().toISOString(),
        caption: candidate.caption.trim(),
        accent,
        caption_device: candidate.caption_device,
        framing: candidate.framing,
        motion: candidate.motion,
        idea: candidate.idea,
        subject: candidate.subject,
        spoken: candidate.spoken.trim(),
        sound: candidate.sound,
        claim: candidate.claim,
        claim_basis: candidate.claim_basis,
        payoff: candidate.payoff,
        source: {kind: source.kind, id: source.id},
        opening_prompt: candidate.opening_prompt,
        surface: "social",
        score,
        candidates: meta.candidates,
        survivors: meta.survivors,
        dropped: meta.dropped.slice(0, 10),
        usd: Math.round(meta.usd * 10_000) / 10_000
    };
    return {
        ...plan,
        hookText,
        scenes,
        ...(plan.hud ? {hud: {...plan.hud, fightScenes: plan.hud.fightScenes.map((index) => index + 1)}} : {}),
        hook: record
    };
}
