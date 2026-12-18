import {anthropicApiKey, anthropicClient} from "@/lib/anthropic-keys";
import sharp from "sharp";
import {
    buildPlanUserPrompt,
    normalizePlan,
    parseModelJson,
    PLAN_JSON_SCHEMA,
    PLAN_SYSTEM_PROMPT,
    type VideoPlan,
    type VideoSource
} from "@/lib/content-video/plan";
import {
    BATTLE_JSON_SCHEMA,
    BATTLE_SYSTEM_PROMPT,
    buildBattleUserPrompt,
    buildCreatureUserPrompt,
    CREATURE_JSON_SCHEMA,
    CREATURE_SYSTEM_PROMPT,
    buildGuessUserPrompt,
    buildScanUserPrompt,
    buildLessonUserPrompt,
    buildPokemonUserPrompt,
    buildWouldYouRatherUserPrompt,
    buildYouVsUserPrompt,
    GUESS_JSON_SCHEMA,
    GUESS_SYSTEM_PROMPT,
    LESSON_JSON_SCHEMA,
    LESSON_SYSTEM_PROMPT,
    SCAN_JSON_SCHEMA,
    SCAN_SYSTEM_PROMPT,
    normalizeBattlePlan,
    normalizeCreaturePlan,
    normalizeGuessPlan,
    normalizeScanPlan,
    normalizeLessonPlan,
    normalizePokemonPlan,
    normalizeWouldYouRatherPlan,
    normalizeYouVsPlan,
    POKEMON_JSON_SCHEMA,
    POKEMON_SYSTEM_PROMPT,
    WOULD_YOU_RATHER_JSON_SCHEMA,
    WOULD_YOU_RATHER_SYSTEM_PROMPT,
    YOU_VS_JSON_SCHEMA,
    YOU_VS_SYSTEM_PROMPT
} from "@/lib/content-video/formats";
import {loadImageBytes} from "@/lib/content-video/source";
import {experimentBrief, type Experiment} from "@/lib/social-lab/arms";
import {aiFetch} from "@/lib/ai-usage-context";

// Writes the script and shot plan: Claude first, then OpenAI, then Gemini.
// Each one SEES the photos, so the shots and motion prompts describe what is
// actually in them. Any reply is held to the format by normalizePlan. There is
// no review step (removed Nov 7 2026 on the founder's word): every script is made.

type PlanImage = {index: number; base64: string};
type Prompt = {system: string; schema: Record<string, unknown>};
type Provider = {name: "claude" | "openai" | "gemini"; generate: (prompt: Prompt, user: string, images: PlanImage[]) => Promise<string>};

/** Small JPEGs for the model: enough to judge a photo, cheap in tokens. */
async function prepareImages(source: VideoSource): Promise<PlanImage[]> {
    const prepared = await Promise.all(source.images.map(async (image) => {
        try {
            const bytes = await loadImageBytes(image.src);
            const jpeg = await sharp(bytes).rotate().resize(768, 768, {fit: "inside", withoutEnlargement: true}).jpeg({quality: 78}).toBuffer();
            return {index: image.index, base64: jpeg.toString("base64")};
        } catch (error) {
            console.warn(`[content-video] skipping image ${image.src}: ${error instanceof Error ? error.message : error}`);
            return null;
        }
    }));
    return prepared.filter((image): image is PlanImage => image !== null);
}

function providers(): Provider[] {
    const list: Provider[] = [];
    const claudeKey = anthropicApiKey();
    if (claudeKey) {
        list.push({
            name: "claude",
            generate: async ({system, schema}, user, images) => {
                const client = anthropicClient({apiKey: claudeKey, feature: "content-video/llm"});
                const response = await client.beta.messages.create({
                    model: process.env.CONTENT_VIDEO_CLAUDE_MODEL?.trim() || "claude-opus-5-5",
                    max_tokens: 8000,
                    betas: ["server-side-fallback-2026-07-01"],
                    fallbacks: "default",
                    output_config: {effort: "medium", format: {type: "json_schema", schema}},
                    system,
                    messages: [{
                        role: "user",
                        content: [
                            ...images.flatMap((image) => [
                                {type: "text" as const, text: `Photo ${image.index}:`},
                                {type: "image" as const, source: {type: "base64" as const, media_type: "image/jpeg" as const, data: image.base64}}
                            ]),
                            {type: "text" as const, text: user}
                        ]
                    }]
                });
                if (response.stop_reason === "refusal") throw new Error("claude_refused");
                const text = response.content.map((block) => (block.type === "text" ? block.text : "")).join("");
                if (!text.trim()) throw new Error("claude_empty");
                return text;
            }
        });
    }
    const openaiKey = process.env.OPENAI_API_KEY?.trim();
    if (openaiKey) {
        list.push({
            name: "openai",
            generate: async ({system, schema}, user, images) => {
                const response = await aiFetch("content-video/llm")("https://api.openai.com/v1/chat/completions", {
                    method: "POST",
                    headers: {Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json"},
                    body: JSON.stringify({
                        model: process.env.CONTENT_VIDEO_OPENAI_MODEL?.trim() || "gpt-4o",
                        response_format: {type: "json_object"},
                        messages: [
                            {role: "system", content: `${system}\n\nJSON shape: ${JSON.stringify(schema)}`},
                            {
                                role: "user",
                                content: [
                                    ...images.flatMap((image) => [
                                        {type: "text", text: `Photo ${image.index}:`},
                                        {type: "image_url", image_url: {url: `data:image/jpeg;base64,${image.base64}`, detail: "low"}}
                                    ]),
                                    {type: "text", text: user}
                                ]
                            }
                        ]
                    }),
                    signal: AbortSignal.timeout(180_000)
                });
                if (!response.ok) throw new Error(`openai_${response.status}:${(await response.text()).slice(0, 300)}`);
                const body = await response.json() as {choices?: Array<{message?: {content?: string}}>};
                const content = body.choices?.[0]?.message?.content;
                if (!content?.trim()) throw new Error("openai_empty");
                return content;
            }
        });
    }
    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (geminiKey) {
        list.push({
            name: "gemini",
            generate: async ({system, schema}, user, images) => {
                const model = process.env.CONTENT_VIDEO_GEMINI_MODEL?.trim() || "gemini-2.5-flash";
                const response = await aiFetch("content-video/llm")(
                    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
                    {
                        method: "POST",
                        headers: {"Content-Type": "application/json"},
                        body: JSON.stringify({
                            systemInstruction: {parts: [{text: `${system}\n\nJSON shape: ${JSON.stringify(schema)}`}]},
                            contents: [{
                                role: "user",
                                parts: [
                                    ...images.flatMap((image) => [{text: `Photo ${image.index}:`}, {inline_data: {mime_type: "image/jpeg", data: image.base64}}]),
                                    {text: user}
                                ]
                            }],
                            generationConfig: {responseMimeType: "application/json", temperature: 0.8}
                        }),
                        signal: AbortSignal.timeout(180_000)
                    }
                );
                if (!response.ok) throw new Error(`gemini_${response.status}:${(await response.text()).slice(0, 300)}`);
                const body = await response.json() as {candidates?: Array<{content?: {parts?: Array<{text?: string}>}}>};
                const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
                if (!text.trim()) throw new Error("gemini_empty");
                return text;
            }
        });
    }
    return list;
}

export type GeneratedPlan = {plan: VideoPlan; provider: Provider["name"]; failures: string[]};

/** The planner for the source's format: its prompt, its schema and the check that holds the reply to it. */
function plannerFor(source: VideoSource, experiment: Experiment | null): {prompt: Prompt; user: string; normalize: (value: unknown) => VideoPlan | null} {
    const brief = experiment ? `\n\n${experimentBrief(experiment)}` : "";
    if (source.format === "battle") {
        return {prompt: {system: BATTLE_SYSTEM_PROMPT, schema: BATTLE_JSON_SCHEMA}, user: buildBattleUserPrompt(source) + brief, normalize: (value) => normalizeBattlePlan(value, source, experiment)};
    }
    if (source.format === "creature") {
        return {prompt: {system: CREATURE_SYSTEM_PROMPT, schema: CREATURE_JSON_SCHEMA}, user: buildCreatureUserPrompt(source) + brief, normalize: (value) => normalizeCreaturePlan(value, source, experiment)};
    }
    if (source.format === "scan") {
        return {prompt: {system: SCAN_SYSTEM_PROMPT, schema: SCAN_JSON_SCHEMA}, user: buildScanUserPrompt(source) + brief, normalize: (value) => normalizeScanPlan(value, source, experiment)};
    }
    if (source.format === "guess") {
        return {prompt: {system: GUESS_SYSTEM_PROMPT, schema: GUESS_JSON_SCHEMA}, user: buildGuessUserPrompt(source) + brief, normalize: (value) => normalizeGuessPlan(value, source, experiment)};
    }
    if (source.format === "you_vs") {
        return {prompt: {system: YOU_VS_SYSTEM_PROMPT, schema: YOU_VS_JSON_SCHEMA}, user: buildYouVsUserPrompt(source) + brief, normalize: (value) => normalizeYouVsPlan(value, source, experiment)};
    }
    if (source.format === "would_you_rather") {
        return {prompt: {system: WOULD_YOU_RATHER_SYSTEM_PROMPT, schema: WOULD_YOU_RATHER_JSON_SCHEMA}, user: buildWouldYouRatherUserPrompt(source) + brief, normalize: (value) => normalizeWouldYouRatherPlan(value, source, experiment)};
    }
    if (source.format === "pokemon") {
        return {prompt: {system: POKEMON_SYSTEM_PROMPT, schema: POKEMON_JSON_SCHEMA}, user: buildPokemonUserPrompt(source) + brief, normalize: (value) => normalizePokemonPlan(value, source, experiment)};
    }
    if (source.format === "lesson") {
        return {prompt: {system: LESSON_SYSTEM_PROMPT, schema: LESSON_JSON_SCHEMA}, user: buildLessonUserPrompt(source) + brief, normalize: (value) => normalizeLessonPlan(value, source, experiment)};
    }
    return {prompt: {system: PLAN_SYSTEM_PROMPT, schema: PLAN_JSON_SCHEMA}, user: buildPlanUserPrompt(source, experiment), normalize: (value) => normalizePlan(value, source.images.length)};
}

/** Writes the plan; with an experiment, its arms steer the prompt and are recorded on the plan for the hook lab. */
export async function generateVideoPlan(source: VideoSource, experiment: Experiment | null = null): Promise<GeneratedPlan> {
    return writePlan(source, experiment);
}

async function writePlan(source: VideoSource, experiment: Experiment | null): Promise<GeneratedPlan> {
    const list = providers();
    if (!list.length) throw new Error("No AI provider is configured (CLAUDE_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY)");
    const images = await prepareImages(source);
    if (!images.length) throw new Error("None of the page's images could be loaded");
    // List only the photos that loaded; each keeps its number, labelled the same in the prompt and the attachments.
    const loaded = new Set(images.map((image) => image.index));
    const visible: VideoSource = {...source, images: source.images.filter((image) => loaded.has(image.index))};
    const planner = plannerFor(visible, experiment);
    const user = planner.user;

    const failures: string[] = [];
    for (const provider of list) {
        try {
            const raw = await provider.generate(planner.prompt, user, images);
            const plan = planner.normalize(parseModelJson(raw));
            if (!plan) throw new Error("unusable plan");
            // A photo number the model used must be one it was shown.
            for (const scene of plan.scenes) {
                if (!loaded.has(scene.image)) scene.image = images[0].index;
            }
            if (experiment) {
                plan.experiment = experiment;
                plan.ending = experiment.ending === "loop" ? "loop" : "cta_card";
            }
            return {plan, provider: provider.name, failures};
        } catch (error) {
            failures.push(`${provider.name}: ${(error instanceof Error ? error.message : String(error)).slice(0, 200)}`);
        }
    }
    throw new Error(`Every AI provider failed — ${failures.join("; ")}`);
}
