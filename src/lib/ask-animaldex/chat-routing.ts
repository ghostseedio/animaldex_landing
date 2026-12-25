/* Ported from the apps' supabase/functions/_shared/animal-chat-routing.ts (AnimalDex strategy/chat-engine, 2026-11-04): keep the two in step. */
/// Which model answers a turn, and how hard it thinks (strategy, 2026-11-04).
///
/// 3.4 (C34-TALK): routed by the turn read's depth only, never by what the turn
/// is about; a turn nobody could read goes to the deep model.
///
/// - A greeting and small talk: the small-talk model (Haiku 5.5), thinking
///   off. A hello cost as much as a real answer on Opus ($0.029 a greeting,
///   CTO audit 2026-11-04) and read no better for it.
/// - An idea, a decision or a problem, a report on a step, and a Trial
///   question: the deep model, at effort medium or higher whatever the
///   animal's stats. Until now the intelligence stat set the effort, so 79%
///   of species answered at low, and a grieving person got one line from a
///   sea star. The stats shape the voice, never the depth.
/// - A live call: the call model, as before (the voice must start at once).
///
/// The deep model for free and for Pro accounts, the small-talk model and the
/// floor are columns of animal_chat_config (migration 20261104170000):
/// deep_model_free, deep_model_pro. Owner decision 2026-12-04 (app
/// DECISIONS 618): the best model (Opus 5.5) for verified Pro only; everyone
/// else, free and signed out, gets Sonnet 5.5 with the same prompts and
/// effort cap. One column changes it without a deploy.
/// small_talk_model and deep_effort_floor; turn_routing false puts every turn
/// back on the single chat model, as before. A missing column keeps its
/// default, so the function can ship before the migration.
/// ANIMAL_CHAT_MAX_EFFORT still caps everything (an emergency brake).
///
/// The animal's system prompt is cached per model, so a conversation that
/// moves between Haiku and the deep model keeps one warm cache for each.

import type {AskTurnDepth} from "@/lib/ask-animaldex/kind-verdict";
import {llmProvider} from "@/lib/gemini-bridge";

export type ChatEffort = "low" | "medium" | "high";

export type ChatRoutingConfig = {
    /// turn_routing: false sends every turn to the single chat model.
    enabled: boolean;
    deepModelFree: string;
    deepModelPro: string;
    smallTalkModel: string;
    deepEffortFloor: ChatEffort;
    /// debate_offers (3.4 C34-TALK): whether an animal may offer a debate in the
    /// chat. Debates are hidden in 3.4 (Round3Hidden, owner 12-09), so a missing
    /// column or anything but true is off: no build is offered one, whatever it
    /// says it draws. Debates already open keep working.
    debateOffers: boolean;
};

export const DEFAULT_CHAT_ROUTING: ChatRoutingConfig = {
    enabled: true,
    deepModelFree: "claude-sonnet-5-5",
    deepModelPro: "claude-opus-5-5",
    smallTalkModel: "claude-haiku-5-5",
    deepEffortFloor: "medium",
    debateOffers: false,
};

const EFFORT_ORDER: ChatEffort[] = ["low", "medium", "high"];

function effortOf(raw: unknown): ChatEffort | null {
    const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    return (EFFORT_ORDER as string[]).includes(value) ? value as ChatEffort : null;
}

function modelOf(raw: unknown, fallback: string): string {
    const value = typeof raw === "string" ? raw.trim() : "";
    return /^claude-[a-z0-9.-]{3,60}$/.test(value) ? value : fallback;
}

/// The config row, defaults for anything missing or malformed.
export function parseChatRoutingConfig(row: Record<string, unknown> | null | undefined): ChatRoutingConfig {
    const r = row ?? {};
    return {
        enabled: r.turn_routing !== false,
        deepModelFree: modelOf(r.deep_model_free, DEFAULT_CHAT_ROUTING.deepModelFree),
        deepModelPro: modelOf(r.deep_model_pro, DEFAULT_CHAT_ROUTING.deepModelPro),
        smallTalkModel: modelOf(r.small_talk_model, DEFAULT_CHAT_ROUTING.smallTalkModel),
        deepEffortFloor: effortOf(r.deep_effort_floor) ?? DEFAULT_CHAT_ROUTING.deepEffortFloor,
        debateOffers: r.debate_offers === true,
    };
}

type ConfigAdmin = { from: (table: string) => unknown };

let routingCache: { at: number; value: ChatRoutingConfig } | null = null;
const ROUTING_TTL_MS = 60 * 1000;

/// The live config, read once a minute per function instance; the defaults
/// when it cannot be read.
export async function loadChatRoutingConfig(admin: ConfigAdmin): Promise<ChatRoutingConfig> {
    if (routingCache && Date.now() - routingCache.at < ROUTING_TTL_MS) return routingCache.value;
    let value = DEFAULT_CHAT_ROUTING;
    try {
        // deno-lint-ignore no-explicit-any
        const { data, error } = await (admin.from("animal_chat_config") as any).select("*").eq("singleton", true).maybeSingle();
        if (!error) value = parseChatRoutingConfig(data as Record<string, unknown> | null);
    } catch {
        value = DEFAULT_CHAT_ROUTING;
    }
    routingCache = { at: Date.now(), value };
    return value;
}

/// For tests: forget the cached config.
export function resetChatRoutingCache(): void {
    routingCache = null;
}

export type ChatRoute = {
    tier: "greeting" | "small_talk" | "deep" | "call" | "single_model";
    model: string;
    effort: ChatEffort;
    /// "off" only on Haiku, where thinking can be switched off (Opus 5.5 and
    /// Sonnet 5.5 reject it).
    thinking: "adaptive" | "off";
    /// The server-side fallback on a declined request (not on Haiku 5.5).
    fallback: boolean;
};

export function isHaikuModel(model: string): boolean {
    return /haiku/i.test(model);
}

function capped(effort: ChatEffort, cap: string | null | undefined): ChatEffort {
    const limit = EFFORT_ORDER.indexOf(effortOf(cap) ?? "high");
    return EFFORT_ORDER[Math.min(EFFORT_ORDER.indexOf(effort), limit)];
}

function raised(effort: ChatEffort, floor: ChatEffort): ChatEffort {
    return EFFORT_ORDER[Math.max(EFFORT_ORDER.indexOf(effort), EFFORT_ORDER.indexOf(floor))];
}

/** The persona's model for a real reply: the Pro model for verified Pro only. */
export function deepModelFor(config: ChatRoutingConfig | null | undefined, isPro: boolean): string {
    const c = config ?? DEFAULT_CHAT_ROUTING;
    return isPro ? c.deepModelPro : c.deepModelFree;
}

function light(tier: "greeting" | "small_talk", model: string): ChatRoute {
    const haiku = isHaikuModel(model);
    return { tier, model, effort: "low", thinking: haiku ? "off" : "adaptive", fallback: !haiku };
}

/// ANIMAL_CHAT_QUICK_SENSITIVE ("true" everybody, "testers", else nobody): a sensitive turn thinks at "low", so that its first word comes
/// as soon as any other's. Never where someone may be in danger, nor a turn nobody could read: those think as long as before.
/// (The crisis check is its own step before all this and is not touched. `includes` is asked only for such a turn.)
export async function quickSensitive(
    env: (name: string) => string | undefined,
    read: { depth?: AskTurnDepth | null; sensitive?: boolean; safety?: boolean } | null | undefined,
    focusSensitive: boolean,
    includes: (setting: string | undefined) => Promise<boolean>,
): Promise<boolean> {
    if (llmProvider(env) !== "gemini" || !read?.depth || read.safety === true || !(read.sensitive === true || focusSensitive)) return false;
    return await includes(env("ANIMAL_CHAT_QUICK_SENSITIVE"));
}

export function routeChatTurn(params: {
    /// How much the turn deserves (the turn read's depth, 3.4 C34-TALK): light
    /// goes to the small-talk model; full, or no read at all, to the deep model.
    /// Never a bucket of what it is about: a fact question can be full.
    /// Ignored for a greeting.
    depth: AskTurnDepth | null;
    greeting: boolean;
    call: boolean;
    /// A report on their step, or a Trial question: the deep model whatever the words.
    forceDeep?: boolean;
    /// Ark snaps (`ark-snap.ts`): the turn carries the live snap block. The small-talk model does not keep to it, so
    /// the deep model answers, a hello too, at low effort for a hello (tester-only while the switch is off).
    liveMedia?: boolean;
    /// Orders (`ark-orders/`): the turn is a command the animal's own rules already judged (the judge is code, not a model);
    /// its reply only says the decision. The small-talk model answers, whatever the depth: a command turn costs less than
    /// an ordinary one (DESIGN §8.3). A step report or a Trial question (`forceDeep`) and the live-media turn keep the deep model.
    orderOnly?: boolean;
    /// Verified Pro (take_animal_chat_turn_v2), for the deep model.
    isPro: boolean;
    /// The animal's own effort (animal-persona.ts): a floor for the deep turn, never its ceiling.
    personaEffort: ChatEffort;
    /// ANIMAL_CHAT_MAX_EFFORT; medium when unset.
    maxEffort?: string | null;
    /// quickSensitive: this deep turn thinks at "low". Never a step report or a Trial question (`forceDeep`).
    quick?: boolean;
    config: ChatRoutingConfig;
    /// CLAUDE_ANIMAL_CHAT_MODEL: every turn's model with routing off.
    chatModel: string;
    /// CLAUDE_ANIMAL_CALL_MODEL.
    callModel: string;
}): ChatRoute {
    const cap = params.maxEffort ?? "medium";
    if (params.call) return { tier: "call", model: params.callModel, effort: "low", thinking: "off", fallback: false };
    if (!params.config.enabled) {
        // One model for every turn, but still the best one for Pro only.
        const single = params.isPro ? params.chatModel : params.config.deepModelFree;
        const haiku = isHaikuModel(single);
        return {
            tier: "single_model",
            model: single,
            effort: params.greeting ? "low" : capped(params.personaEffort, cap),
            thinking: "adaptive",
            fallback: !haiku,
        };
    }
    if (params.greeting && !params.liveMedia) return light("greeting", params.config.smallTalkModel);
    if (params.orderOnly && !params.forceDeep && !params.liveMedia) return light("small_talk", params.config.smallTalkModel);
    if (params.depth === "light" && !params.forceDeep && !params.liveMedia) return light("small_talk", params.config.smallTalkModel);
    const model = deepModelFor(params.config, params.isPro);
    if (params.greeting || params.depth === "light" || params.quick && !params.forceDeep) {
        return {tier: "deep", model, effort: "low", thinking: "adaptive", fallback: !isHaikuModel(model)};
    }
    return {
        tier: "deep",
        model,
        effort: capped(raised(params.personaEffort, params.config.deepEffortFloor), cap),
        thinking: "adaptive",
        fallback: !isHaikuModel(model),
    };
}

/**
 * Which debate surfaces a turn may use (3.4 C34-TALK): none unless
 * animal_chat_config.debate_offers is true, whatever the build says it draws
 * (a 3.3 build still says "debate"). `cards`: the owner's one-to-one chat that
 * draws cards (not a call, not a Trial); `ownerCall`: their own call. Debates
 * already open keep working: they never go through this chat.
 */
export function debateSurfaces(params: {
    cards: boolean;
    ownerCall: boolean;
    advertised: readonly unknown[];
    debateOffers: boolean;
}): {debateCards: boolean; callDebates: boolean} {
    const says = params.debateOffers && params.advertised.includes("debate");
    return {debateCards: params.cards && says, callDebates: params.ownerCall && says};
}
