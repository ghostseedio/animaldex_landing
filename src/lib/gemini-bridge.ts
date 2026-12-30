/**
 * Gemini behind the Claude Messages API (owner decision 2026-12-20: "Gemini
 * should be used for everything").
 *
 * The same bridge as the edge functions' supabase/functions/_shared/gemini-bridge.ts.
 *
 * Every Claude call on the server goes through one fetch (anthropic-keys.ts).
 * When LLM_PROVIDER is "gemini" (the default) that fetch hands a Messages
 * request to `geminiMessagesResponse` instead of api.anthropic.com: the request
 * is rewritten for Gemini's generateContent, and Gemini's answer is rewritten
 * back into a Messages response (JSON, or the same server-sent events a Claude
 * stream sends). So every caller (streamed chat, JSON calls, tool loops,
 * vision) keeps its shape, and no Claude request is attempted at all.
 * LLM_PROVIDER=anthropic sends requests to Claude again, unchanged.
 *
 * Models: Opus and Sonnet requests answer on GEMINI_TEXT_MODEL (default
 * gemini-3.8-flash), Haiku requests on GEMINI_LITE_MODEL (default
 * gemini-3.5-flash-lite). A request that already names a gemini-* model keeps it.
 *
 * What maps to what:
 * - system (string or blocks) -> systemInstruction; cache_control is dropped
 *   (Gemini caches a repeated prefix by itself).
 * - messages -> contents (assistant -> model); image and PDF blocks -> inlineData
 *   (url sources are fetched); tool_use -> functionCall, tool_result ->
 *   functionResponse; thinking blocks are dropped. A trailing assistant turn
 *   (a prefill) is left out and stripped from the front of the answer.
 * - tools -> functionDeclarations (input_schema as parametersJsonSchema);
 *   web_search -> googleSearch, web_fetch -> urlContext, code_execution ->
 *   codeExecution. tool_choice -> functionCallingConfig.
 * - output_config.format / output_format json_schema -> responseJsonSchema.
 * - thinking + effort -> thinkingConfig.thinkingLevel. Gemini counts thinking
 *   inside maxOutputTokens, so the request's max_tokens gets a thinking
 *   allowance on top: a reply keeps the room the caller gave it.
 * - temperature, top_p and top_k are not sent to Gemini 3 models (Google
 *   advises leaving them at their defaults there).
 * - Gemini 3 wants each function call's thought signature back on the next
 *   turn; signatures are kept by tool_use id for the life of the process, and
 *   an unknown one is sent as Google's documented skip value.
 *
 * Usage in the answer is in Claude's shape: input_tokens is the uncached
 * prompt, cache_read_input_tokens the cached part, output_tokens includes
 * thinking. `model` is the Gemini model that answered.
 */

export type BridgeEnv = (name: string) => string | undefined;

export const DEFAULT_GEMINI_TEXT_MODEL = "gemini-3.8-flash";
export const DEFAULT_GEMINI_LITE_MODEL = "gemini-3.5-flash-lite";
const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
const SKIP_SIGNATURE = "skip_thought_signature_validator";

/**
 * Who is asked first for a person's own words: "gemini" unless LLM_PROVIDER says "claude-first" (Claude, with Gemini behind
 * it) or "anthropic"/"claude" (Claude alone). "claude-first-public" is "gemini" here: claude-first.ts.
 */
export function llmProvider(env: BridgeEnv): "gemini" | "anthropic" {
  const value = env("LLM_PROVIDER")?.trim().toLowerCase();
  return value === "anthropic" || value === "claude" || value === "claude-first" ? "anthropic" : "gemini";
}

/** True for a Messages create/stream request (not count_tokens or batches). */
export function isMessagesRequest(input: unknown, init?: { method?: string }): boolean {
  const url = typeof input === "string"
    ? input
    : input instanceof URL
    ? input.href
    : (input as { url?: string } | null)?.url ?? "";
  const method = (init?.method ?? (input as { method?: string } | null)?.method ?? "GET").toUpperCase();
  return method === "POST" && /\/v1\/messages(\?|$)/.test(url);
}

/** The Gemini model for a Claude model id. */
export function geminiModelFor(model: string | undefined, env: BridgeEnv): string {
  const requested = (model ?? "").trim();
  if (/^gemini-/i.test(requested)) return requested;
  if (/haiku/i.test(requested)) return env("GEMINI_LITE_MODEL")?.trim() || DEFAULT_GEMINI_LITE_MODEL;
  return env("GEMINI_TEXT_MODEL")?.trim() || DEFAULT_GEMINI_TEXT_MODEL;
}

type Level = "minimal" | "low" | "medium" | "high";

const THINKING_ALLOWANCE: Record<Level, number> = { minimal: 1024, low: 3072, medium: 8192, high: 16384 };

function isLite(model: string): boolean {
  return /lite/i.test(model);
}

/// Models that take thinkingLevel "minimal" (a 400 otherwise): the Lite ones and 3.5 Flash (the apps' bridge, VOICE-LIVE 2026-12-22:
/// 3.8 Flash refuses it). A voice call answers on 3.5 Flash with minimal thinking (`call-voice.ts` callAnswerModel).
function takesMinimal(model: string): boolean {
  return isLite(model) || /^gemini-3\.5-flash/i.test(model);
}

function isGemini3(model: string): boolean {
  return /^gemini-(3|4|[a-z])/i.test(model) && !/^gemini-2/i.test(model);
}

/** The thinking level for a request: off -> the lowest the model has; else the effort. */
export function thinkingLevelFor(body: Record<string, unknown>, model: string): Level {
  const lowest: Level = takesMinimal(model) ? "minimal" : "low";
  const thinking = body.thinking as { type?: string; budget_tokens?: number } | undefined;
  const outputConfig = body.output_config as { effort?: string } | undefined;
  const effort = String(outputConfig?.effort ?? (body as { effort?: string }).effort ?? "").toLowerCase();
  if (thinking?.type === "disabled") return lowest;
  let level: Level;
  if (effort === "low") level = "low";
  else if (effort === "medium") level = "medium";
  else if (effort === "high" || effort === "max" || effort === "xhigh") level = "high";
  else if (thinking?.type === "enabled" && typeof thinking.budget_tokens === "number") {
    level = thinking.budget_tokens < 2048 ? "low" : thinking.budget_tokens < 8192 ? "medium" : "high";
  } else if (thinking?.type === "enabled" || thinking?.type === "adaptive") level = "medium";
  else level = lowest; // Claude without a thinking field does not think.
  if (level === "minimal" && !takesMinimal(model)) return "low";
  return level;
}

// Thought signatures by tool_use id (Gemini 3 wants them back on the next turn).
const signatures = new Map<string, string>();
function rememberSignature(id: string, signature: string | undefined) {
  if (!signature) return;
  signatures.set(id, signature);
  if (signatures.size > 2000) {
    const first = signatures.keys().next().value;
    if (first !== undefined) signatures.delete(first);
  }
}

type Part = Record<string, unknown>;
type Content = { role: "user" | "model"; parts: Part[] };

function newId(prefix: string): string {
  const random = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().replace(/-/g, "")
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `${prefix}${random.slice(0, 24)}`;
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value.map((block) => (block && typeof block === "object" && (block as { type?: string }).type === "text")
      ? String((block as { text?: unknown }).text ?? "")
      : "").filter(Boolean).join("\n\n");
  }
  return "";
}

async function mediaPart(source: Record<string, unknown>, fallbackMime: string, fetchImpl: typeof fetch): Promise<Part | null> {
  const type = source.type;
  if (type === "base64" && typeof source.data === "string") {
    return { inlineData: { mimeType: String(source.media_type ?? fallbackMime), data: source.data } };
  }
  if (type === "text" && typeof source.data === "string") return { text: source.data };
  if (type === "url" && typeof source.url === "string") {
    const response = await fetchImpl(source.url);
    if (!response.ok) throw new Error(`gemini_bridge_media_fetch_${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    const mime = response.headers.get("content-type")?.split(";")[0]?.trim() || fallbackMime;
    return { inlineData: { mimeType: mime, data: btoa(binary) } };
  }
  return null;
}

async function blockParts(
  block: Record<string, unknown>,
  toolNames: Map<string, string>,
  fetchImpl: typeof fetch,
): Promise<Part[]> {
  switch (block.type) {
    case "text":
      return typeof block.text === "string" && block.text.length > 0 ? [{ text: block.text }] : [];
    case "image": {
      const part = await mediaPart((block.source ?? {}) as Record<string, unknown>, "image/jpeg", fetchImpl);
      return part ? [part] : [];
    }
    case "document": {
      const part = await mediaPart((block.source ?? {}) as Record<string, unknown>, "application/pdf", fetchImpl);
      return part ? [part] : [];
    }
    case "tool_use":
    case "server_tool_use": {
      if (block.type === "server_tool_use") return [];
      const id = String(block.id ?? "");
      toolNames.set(id, String(block.name ?? ""));
      return [{
        functionCall: { name: String(block.name ?? ""), args: (block.input ?? {}) as Record<string, unknown> },
        thoughtSignature: signatures.get(id) ?? SKIP_SIGNATURE,
      }];
    }
    case "tool_result": {
      const id = String(block.tool_use_id ?? "");
      const name = toolNames.get(id) ?? "tool";
      const content = block.content;
      const extra: Part[] = [];
      if (Array.isArray(content)) {
        for (const inner of content) {
          if (inner && typeof inner === "object" && (inner as { type?: string }).type !== "text") {
            extra.push(...await blockParts(inner as Record<string, unknown>, toolNames, fetchImpl));
          }
        }
      }
      const text = textOf(content);
      return [
        { functionResponse: { name, response: block.is_error ? { error: text } : { result: text } } },
        ...extra,
      ];
    }
    default:
      // thinking, redacted_thinking, web_search_tool_result, ... have no Gemini form.
      return [];
  }
}

function functionDeclarationSchema(schema: unknown): Record<string, unknown> {
  if (!schema || typeof schema !== "object") return { type: "object", properties: {} };
  const clean = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(clean);
    if (!value || typeof value !== "object") return value;
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (key === "$schema" || key === "cache_control") continue;
      out[key] = clean(inner);
    }
    return out;
  };
  return clean(schema) as Record<string, unknown>;
}

export type GeminiRequest = { model: string; body: Record<string, unknown>; prefill: string };

/** The Gemini generateContent body for a Claude Messages body. */
export async function toGeminiRequest(
  claude: Record<string, unknown>,
  env: BridgeEnv,
  fetchImpl: typeof fetch = (input, init) => fetch(input, init),
): Promise<GeminiRequest> {
  const model = geminiModelFor(claude.model as string | undefined, env);
  const toolNames = new Map<string, string>();
  const contents: Content[] = [];
  const messages = Array.isArray(claude.messages) ? [...claude.messages as Record<string, unknown>[]] : [];

  // A trailing assistant turn is a prefill: Gemini starts a new turn instead.
  let prefill = "";
  const last = messages[messages.length - 1];
  if (last && last.role === "assistant") {
    prefill = textOf(typeof last.content === "string" ? last.content : last.content).trimEnd();
    messages.pop();
  }

  for (const message of messages) {
    const role = message.role === "assistant" ? "model" : "user";
    const parts: Part[] = [];
    if (typeof message.content === "string") {
      if (message.content.length > 0) parts.push({ text: message.content });
    } else if (Array.isArray(message.content)) {
      for (const block of message.content as Record<string, unknown>[]) {
        parts.push(...await blockParts(block, toolNames, fetchImpl));
      }
    }
    if (parts.length === 0) continue;
    const previous = contents[contents.length - 1];
    if (previous && previous.role === role) previous.parts.push(...parts);
    else contents.push({ role, parts });
  }
  if (contents.length === 0) contents.push({ role: "user", parts: [{ text: "." }] });

  const body: Record<string, unknown> = { contents };
  const systemText = textOf(claude.system);
  if (systemText.trim()) body.systemInstruction = { parts: [{ text: systemText }] };

  // Tools.
  const tools: Record<string, unknown>[] = [];
  const declarations: Record<string, unknown>[] = [];
  if (Array.isArray(claude.tools)) {
    for (const tool of claude.tools as Record<string, unknown>[]) {
      const type = String(tool.type ?? "");
      if (type.startsWith("web_search")) tools.push({ googleSearch: {} });
      else if (type.startsWith("web_fetch")) tools.push({ urlContext: {} });
      else if (type.startsWith("code_execution")) tools.push({ codeExecution: {} });
      else if (tool.name && (type === "" || type === "custom")) {
        declarations.push({
          name: String(tool.name),
          ...(tool.description ? { description: String(tool.description) } : {}),
          parametersJsonSchema: functionDeclarationSchema(tool.input_schema),
        });
      }
    }
  }
  if (declarations.length > 0) tools.unshift({ functionDeclarations: declarations });
  if (tools.length > 0) body.tools = tools;

  const choice = claude.tool_choice as { type?: string; name?: string } | undefined;
  if (choice && declarations.length > 0) {
    const mode = choice.type === "any" || choice.type === "tool" ? "ANY" : choice.type === "none" ? "NONE" : "AUTO";
    body.toolConfig = {
      functionCallingConfig: {
        mode,
        ...(choice.type === "tool" && choice.name ? { allowedFunctionNames: [choice.name] } : {}),
      },
    };
  }

  // Generation settings.
  const level = thinkingLevelFor(claude, model);
  const generationConfig: Record<string, unknown> = {};
  const maxTokens = typeof claude.max_tokens === "number" ? claude.max_tokens : 4096;
  generationConfig.maxOutputTokens = Math.min(65_536, maxTokens + THINKING_ALLOWANCE[level]);
  generationConfig.thinkingConfig = { thinkingLevel: level };
  if (!isGemini3(model)) {
    if (typeof claude.temperature === "number") generationConfig.temperature = claude.temperature;
    if (typeof claude.top_p === "number") generationConfig.topP = claude.top_p;
    if (typeof claude.top_k === "number") generationConfig.topK = claude.top_k;
  }
  if (Array.isArray(claude.stop_sequences) && claude.stop_sequences.length > 0) {
    generationConfig.stopSequences = (claude.stop_sequences as string[]).slice(0, 5);
  }
  const format = ((claude.output_config as { format?: unknown } | undefined)?.format ?? claude.output_format) as
    | { type?: string; schema?: unknown }
    | undefined;
  if (format?.type === "json_schema" && format.schema) {
    generationConfig.responseMimeType = "application/json";
    generationConfig.responseJsonSchema = functionDeclarationSchema(format.schema);
  }
  body.generationConfig = generationConfig;
  return { model, body, prefill };
}

type GeminiPayload = {
  candidates?: {
    content?: { parts?: Part[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    cachedContentTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    toolUsePromptTokenCount?: number;
  };
  responseId?: string;
  modelVersion?: string;
};

const REFUSAL_REASONS = new Set([
  "SAFETY",
  "PROHIBITED_CONTENT",
  "BLOCKLIST",
  "SPII",
  "RECITATION",
  "IMAGE_SAFETY",
  "LANGUAGE",
]);

function claudeUsage(meta: GeminiPayload["usageMetadata"]) {
  const prompt = (meta?.promptTokenCount ?? 0) + (meta?.toolUsePromptTokenCount ?? 0);
  const cached = meta?.cachedContentTokenCount ?? 0;
  return {
    input_tokens: Math.max(0, prompt - cached),
    cache_read_input_tokens: cached,
    cache_creation_input_tokens: 0,
    output_tokens: (meta?.candidatesTokenCount ?? 0) + (meta?.thoughtsTokenCount ?? 0),
  };
}

function stopReason(finish: string | undefined, blocked: string | undefined, hasToolUse: boolean) {
  if (hasToolUse) return { stop_reason: "tool_use", stop_details: null };
  if (blocked) return { stop_reason: "refusal", stop_details: { type: "refusal", category: blocked.toLowerCase() } };
  if (finish === "MAX_TOKENS") return { stop_reason: "max_tokens", stop_details: null };
  if (finish && REFUSAL_REASONS.has(finish)) {
    return { stop_reason: "refusal", stop_details: { type: "refusal", category: finish.toLowerCase() } };
  }
  return { stop_reason: "end_turn", stop_details: null };
}

function stripPrefill(text: string, prefill: string): string {
  if (!prefill) return text;
  let trimmed = text.trimStart();
  // Gemini may wrap JSON in a code fence where Claude would continue the "{".
  if (trimmed.startsWith("```")) {
    trimmed = trimmed.replace(/^```[a-zA-Z]*[ \t]*\n?/, "").replace(/\n?```\s*$/, "").trimStart();
  }
  return trimmed.startsWith(prefill) ? trimmed.slice(prefill.length) : text;
}

/** A Claude Messages response for a whole Gemini answer. */
export function toClaudeMessage(payload: GeminiPayload, model: string, prefill = ""): Record<string, unknown> {
  const candidate = payload.candidates?.[0];
  const content: Record<string, unknown>[] = [];
  let text = "";
  const flushText = () => {
    if (text) content.push({ type: "text", text });
    text = "";
  };
  let firstText = true;
  for (const part of candidate?.content?.parts ?? []) {
    if (part.thought === true) continue;
    if (typeof part.text === "string") {
      text += firstText ? stripPrefill(part.text, prefill) : part.text;
      firstText = false;
    } else if (part.functionCall && typeof part.functionCall === "object") {
      flushText();
      const call = part.functionCall as { id?: string; name?: string; args?: unknown };
      const id = newId("toolu_");
      rememberSignature(id, part.thoughtSignature as string | undefined);
      content.push({ type: "tool_use", id, name: call.name ?? "", input: call.args ?? {} });
    }
  }
  flushText();
  const hasToolUse = content.some((block) => block.type === "tool_use");
  const blocked = payload.promptFeedback?.blockReason;
  return {
    id: `msg_${payload.responseId ?? newId("gem")}`,
    type: "message",
    role: "assistant",
    model: payload.modelVersion ?? model,
    content,
    ...stopReason(candidate?.finishReason, blocked, hasToolUse),
    stop_sequence: null,
    usage: claudeUsage(payload.usageMetadata),
  };
}

function claudeErrorResponse(status: number, message: string): Response {
  const type = status === 429
    ? "rate_limit_error"
    : status === 401 || status === 403
    ? "authentication_error"
    : status >= 500
    ? "api_error"
    : "invalid_request_error";
  // 503 from Gemini means overloaded; Claude says 529 and the SDK retries both.
  const claudeStatus = status === 503 ? 529 : status;
  return new Response(JSON.stringify({ type: "error", error: { type, message: `gemini: ${message}` } }), {
    status: claudeStatus,
    headers: { "content-type": "application/json" },
  });
}

function sse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** Claude's stream events for Gemini's server-sent events. */
function claudeEventStream(
  geminiBody: ReadableStream<Uint8Array>,
  model: string,
  prefill: string,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = geminiBody.getReader();
  let buffer = "";
  let index = -1;
  let textOpen = false;
  let hasToolUse = false;
  let finish: string | undefined;
  let blocked: string | undefined;
  let usage: GeminiPayload["usageMetadata"];
  let responseModel = model;
  let pendingPrefill = prefill;
  let prefillHeld = "";

  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(sse("message_start", {
        type: "message_start",
        message: {
          id: newId("msg_gem"),
          type: "message",
          role: "assistant",
          model,
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
        },
      })));
    },
    async pull(controller) {
      const push = (event: string, data: unknown) => controller.enqueue(encoder.encode(sse(event, data)));
      const closeText = () => {
        if (textOpen) push("content_block_stop", { type: "content_block_stop", index });
        textOpen = false;
      };
      const handle = (payload: GeminiPayload) => {
        if (payload.modelVersion) responseModel = payload.modelVersion;
        if (payload.usageMetadata) usage = payload.usageMetadata;
        if (payload.promptFeedback?.blockReason) blocked = payload.promptFeedback.blockReason;
        const candidate = payload.candidates?.[0];
        if (candidate?.finishReason) finish = candidate.finishReason;
        for (const part of candidate?.content?.parts ?? []) {
          if (part.thought === true) continue;
          if (typeof part.text === "string" && part.text.length > 0) {
            let text = part.text;
            if (pendingPrefill) {
              // Hold the start until it can be compared with the prefill.
              prefillHeld += text;
              if (prefillHeld.trimStart().length < pendingPrefill.length + 12) continue;
              text = stripPrefill(prefillHeld, pendingPrefill);
              pendingPrefill = "";
              prefillHeld = "";
              if (!text) continue;
            }
            if (!textOpen) {
              index += 1;
              textOpen = true;
              push("content_block_start", { type: "content_block_start", index, content_block: { type: "text", text: "" } });
            }
            push("content_block_delta", { type: "content_block_delta", index, delta: { type: "text_delta", text } });
          } else if (part.functionCall && typeof part.functionCall === "object") {
            closeText();
            const call = part.functionCall as { name?: string; args?: unknown };
            const id = newId("toolu_");
            rememberSignature(id, part.thoughtSignature as string | undefined);
            hasToolUse = true;
            index += 1;
            push("content_block_start", {
              type: "content_block_start",
              index,
              content_block: { type: "tool_use", id, name: call.name ?? "", input: {} },
            });
            push("content_block_delta", {
              type: "content_block_delta",
              index,
              delta: { type: "input_json_delta", partial_json: JSON.stringify(call.args ?? {}) },
            });
            push("content_block_stop", { type: "content_block_stop", index });
          }
        }
      };
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let emitted = false;
          let cut: number;
          while ((cut = buffer.search(/\r?\n\r?\n/)) >= 0) {
            const chunk = buffer.slice(0, cut);
            buffer = buffer.slice(cut).replace(/^\r?\n\r?\n/, "");
            const data = chunk.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("");
            if (!data) continue;
            try {
              handle(JSON.parse(data) as GeminiPayload);
              emitted = true;
            } catch {
              // A line that is not JSON: skip it.
            }
          }
          if (emitted) return; // let the consumer read what was pushed
        }
        if (buffer.trim()) {
          const data = buffer.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("");
          if (data) {
            try {
              handle(JSON.parse(data) as GeminiPayload);
            } catch {
              // ignore
            }
          }
          buffer = "";
        }
        if (pendingPrefill && prefillHeld) {
          const text = stripPrefill(prefillHeld, pendingPrefill).replace(/\n?```\s*$/, "");
          pendingPrefill = "";
          if (text) {
            if (!textOpen) {
              index += 1;
              textOpen = true;
              push("content_block_start", { type: "content_block_start", index, content_block: { type: "text", text: "" } });
            }
            push("content_block_delta", { type: "content_block_delta", index, delta: { type: "text_delta", text } });
          }
        }
        closeText();
        const reason = stopReason(finish, blocked, hasToolUse);
        push("message_delta", {
          type: "message_delta",
          delta: { stop_reason: reason.stop_reason, stop_sequence: null, ...(reason.stop_details ? { stop_details: reason.stop_details } : {}) },
          usage: claudeUsage(usage),
        });
        push("message_stop", { type: "message_stop", model: responseModel });
        controller.close();
      } catch (error) {
        push("error", { type: "error", error: { type: "api_error", message: `gemini stream: ${String((error as Error)?.message ?? error)}` } });
        controller.close();
      }
    },
    cancel(reason) {
      void reader.cancel(reason).catch(() => {});
    },
  });
}

/**
 * Answers a Claude Messages request (its JSON body) with Gemini, as a Claude
 * Messages response: JSON, or Claude's event stream when the body asks for
 * `stream: true`. Never calls Anthropic.
 */
export async function geminiMessagesResponse(
  bodyText: string,
  options: { env: BridgeEnv; signal?: AbortSignal | null; fetchImpl?: typeof fetch },
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const apiKey = options.env("GEMINI_API_KEY")?.trim();
  if (!apiKey) return claudeErrorResponse(401, "GEMINI_API_KEY is not set");
  let claude: Record<string, unknown>;
  try {
    claude = JSON.parse(bodyText) as Record<string, unknown>;
  } catch {
    return claudeErrorResponse(400, "request body is not JSON");
  }
  let request: GeminiRequest;
  try {
    request = await toGeminiRequest(claude, options.env, fetchImpl);
  } catch (error) {
    return claudeErrorResponse(400, String((error as Error)?.message ?? error));
  }
  const stream = claude.stream === true;
  const url = `${GEMINI_BASE}/models/${encodeURIComponent(request.model)}:${
    stream ? "streamGenerateContent?alt=sse" : "generateContent"
  }`;
  const send = (body: Record<string, unknown>) =>
    fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
      signal: options.signal ?? undefined,
    });
  let response = await send(request.body);
  // Some built-in tools cannot sit beside function declarations on every
  // model: retry once with the function declarations only.
  if (response.status === 400 && Array.isArray(request.body.tools) && (request.body.tools as unknown[]).length > 1) {
    const text = await response.text();
    if (/tool/i.test(text)) {
      const tools = (request.body.tools as Record<string, unknown>[]).filter((tool) => tool.functionDeclarations);
      response = await send({ ...request.body, tools });
    } else {
      return claudeErrorResponse(400, text.slice(0, 500));
    }
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    return claudeErrorResponse(response.status, text.slice(0, 500));
  }
  if (stream) {
    if (!response.body) return claudeErrorResponse(502, "empty stream");
    return new Response(claudeEventStream(response.body, request.model, request.prefill), {
      status: 200,
      headers: { "content-type": "text/event-stream", "request-id": newId("req_gem") },
    });
  }
  const payload = await response.json() as GeminiPayload;
  return new Response(JSON.stringify(toClaudeMessage(payload, request.model, request.prefill)), {
    status: 200,
    headers: { "content-type": "application/json", "request-id": newId("req_gem") },
  });
}
