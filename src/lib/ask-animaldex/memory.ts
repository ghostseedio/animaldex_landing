import "server-only";

/**
 * The server half of memory: reading `animal_chat_user_memory` and the
 * reader's chat settings with the service role, and learning from a finished
 * exchange. The prompt text and parsing live in `memory-prompt.ts` and
 * `companion.ts`, which have no server imports so the prompt builders (and
 * their tests) can use them.
 *
 * Writes go through `apply_animal_chat_memory_delta`, as the apps' do: the
 * model returns only what changed and the database merges it under a row lock,
 * so two surfaces learning at once never overwrite each other's facts.
 */

import {noteLessonAnswer, withLessonAsk, type LessonAsk} from "@/lib/ask-animaldex/lesson-answers";
import {createSupabaseServiceClient} from "@/lib/supabase/server";
import {requestAskJSONObject} from "@/lib/ask-animaldex/providers";
import {parseAskMemoryFacts, type AskMemoryFact} from "@/lib/ask-animaldex/memory-prompt";
import {buildAskMemoryDeltaPrompts, EXCLUDED_MEMORY_FACT, memoryMinLength, parseAskMemoryDelta, type AskMemoryRevealedStep} from "@/lib/ask-animaldex/companion";
import {createAskFollowUp, loadAskJourneyNote, saveAskJourney} from "@/lib/ask-animaldex/chat-records-server";
import {applyLifeSimActions, lifeSimActions, loadRecentRevealedSteps} from "@/lib/ask-animaldex/ark-sim";
import {applyBondToneDelta, type BondProfileAdmin, parseBondToneDelta, withBondToneRequest} from "@/lib/ask-animaldex/ark-bond-profile";
import {applyPersonStyle, parsePersonStyle, withPersonStyleRequest} from "@/lib/ask-animaldex/chat-mind";
import {mentionsPrivateNote} from "@/lib/ask-animaldex/private-matters";

export type {AskMemoryFact} from "@/lib/ask-animaldex/memory-prompt";

/** The reader's standing choices about Speak to [Animal]. */
export type AskChatSettings = {
    /** False: no memory is read and nothing is learned. */
    personalisationEnabled: boolean;
    /** False: the animal sets no steps unless asked (the companion loop's opt-out). */
    suggestSteps: boolean;
    /** False: the animal never offers to check back on something. */
    followUpsEnabled: boolean;
    /** False: this person keeps no chat history on the server ("Keep my chats on all my devices" off); missing counts as on. */
    historySync?: boolean;
};

const DEFAULT_SETTINGS: AskChatSettings = {personalisationEnabled: true, suggestSteps: true, followUpsEnabled: true};

/**
 * `animal_chat_settings_for`, service role. A database without the companions
 * migration has no such function; the defaults are what every reader had
 * before it, so that is what they keep.
 */
export async function loadAskChatSettings(userId: string | null): Promise<AskChatSettings> {
    if (!userId) return DEFAULT_SETTINGS;
    const service = createSupabaseServiceClient();
    if (!service) return DEFAULT_SETTINGS;
    try {
        const {data, error} = await service.rpc("animal_chat_settings_for", {p_user_id: userId});
        if (error || !data || typeof data !== "object") return DEFAULT_SETTINGS;
        const row = data as Record<string, unknown>;
        return {
            personalisationEnabled: row.personalisation_enabled !== false,
            suggestSteps: row.suggest_steps !== false,
            followUpsEnabled: row.follow_ups_enabled !== false,
            historySync: row.history_sync !== false
        };
    } catch {
        return DEFAULT_SETTINGS;
    }
}

export async function loadAskMemory(userId: string | null): Promise<AskMemoryFact[]> {
    if (!userId) return [];
    const service = createSupabaseServiceClient();
    if (!service) return [];
    const {data} = await service
        .from("animal_chat_user_memory")
        .select("facts")
        .eq("user_id", userId)
        .maybeSingle();
    // A fact an older version kept about love life, health or money is read by no animal.
    return parseAskMemoryFacts(data?.facts).filter((fact) => !mentionsPrivateNote(fact.fact));
}

/**
 * Learns what this exchange said about the person and merges it. Runs after
 * the answer has gone out; a failure here never touches the conversation.
 * The caller only calls it while personalisation is on.
 */
export async function rememberAskTurn(params: {
    userId: string | null;
    existing: AskMemoryFact[];
    animalName: string;
    /** The canonical species, stamped on new facts so that animal finds them first. */
    speciesProfileId: string | null;
    userMessage: string;
    answer: string;
    /**
     * The owner's own chat: this exchange also updates their journey with the
     * animal, the visitor-safe note a visitor's animal may repeat. A visitor's
     * exchange is not part of it.
     */
    journey?: {speciesProfileId: string} | null;
    /** The owner's chat with check-ins on: they may have asked the animal to check back. */
    allowFollowUp?: boolean;
    /** Teen mode (`age-band.ts`): only light, everyday facts are kept. */
    teen?: boolean;
    /** Animal Bond (bond_profile, `ark-bond-profile.ts`): the same call also returns a small tone delta for this card's animal. Absent: the prompt is as it was. */
    bondTone?: {captureId: string} | null;
    /**
     * CHAT-MIND (`chat-mind.ts`, chat_mind on for this account): the same call also returns how this message shows they like to talk
     * (`person_style`), merged into their own profile by `apply_animal_chat_person_style_v1`. Absent: the memory prompt is as it was.
     */
    personStyle?: {teen: boolean} | null;
    /**
     * Life sim (docs/life-sim/CONTRACT.md sections 5 and 6), as the apps'
     * `rememberFromTurn` (edge 5a1ff095): the same call also hears how their
     * recent revealed steps went, and whether the problem with this animal
     * (`focus`, the owner's turn only) has turned hard.
     */
    lifeSim?: {
        focus: {id: string; focus: string; sensitive?: boolean} | null;
        /** The step this turn reports on (step_report) and any step done in this reply: the report revises those, so chat detection never judges them. */
        exclude: string[];
        chatMessageRef: string | null;
    } | null;
    /** "Your answers" (`lesson-answers.ts`): the same call also says whether this message answered the animal's question from its lesson. */
    lessonAsk?: LessonAsk | null;
}): Promise<void> {
    if (!params.userId || !params.answer.trim()) return;
    const message = params.userMessage.trim();
    if (message.length < memoryMinLength(true)) return;
    const service = createSupabaseServiceClient();
    if (!service) return;
    const userId = params.userId;
    try {
        const lifeSim = params.lifeSim ?? null;
        const revealed = lifeSim ? await loadRecentRevealedSteps(service, {userId, exclude: lifeSim.exclude}) : [];
        // "ok", "yes", "thanks": nothing to learn, no call to make; while they
        // have a revealed step, a few words may say how it went.
        if (message.length < memoryMinLength(revealed.length > 0)) return;
        const checkedFocus = lifeSim?.focus && lifeSim.focus.sensitive !== true ? lifeSim.focus : null;
        const revealedSteps: AskMemoryRevealedStep[] = revealed.map(({focusId: _focus, ...step}) => step);
        const existingJourney = params.journey ? await loadAskJourneyNote(userId, params.journey.speciesProfileId) : null;
        const memoryPrompts = buildAskMemoryDeltaPrompts({
            existing: params.existing,
            animalName: params.animalName,
            userMessage: params.userMessage,
            answer: params.answer,
            existingJourney,
            allowFollowUp: params.allowFollowUp === true,
            teen: params.teen === true,
            revealedSteps,
            focusSensitiveCheck: checkedFocus ? {problem: checkedFocus.focus} : null
        });
        const toned = params.bondTone ? withBondToneRequest(memoryPrompts) : memoryPrompts;
        const styled = params.personStyle ? withPersonStyleRequest(toned, {teen: params.personStyle.teen}) : toned;
        const prompts = withLessonAsk(styled, params.lessonAsk);
        const raw = await requestAskJSONObject({systemPrompt: prompts.system, userPrompt: prompts.user});
        if (!raw) return;
        noteLessonAnswer(params.lessonAsk, raw);
        const knownIds = new Set(params.existing.map((fact) => fact.id).filter((id): id is string => Boolean(id)));
        const delta = parseAskMemoryDelta(raw, knownIds, {
            teen: params.teen === true,
            stepIds: new Set(revealed.map((step) => step.id)),
            said: params.userMessage
        });
        const tasks: Promise<unknown>[] = [];
        // Animal Bond: the tone delta, clamped to ±0.05 here and capped again by the database.
        const toneDelta = params.bondTone ? parseBondToneDelta((raw as Record<string, unknown>).bond_tone) : null;
        if (params.bondTone && toneDelta) {
            tasks.push(applyBondToneDelta(service as unknown as BondProfileAdmin, {userId, captureId: params.bondTone.captureId, delta: toneDelta}));
        }
        // CHAT-MIND: how this message shows they like to talk, kept to what may be stored (never-keep words, teen rules).
        if (params.personStyle) {
            const style = parsePersonStyle((raw as Record<string, unknown>).person_style, {teen: params.personStyle.teen, excluded: EXCLUDED_MEMORY_FACT, said: params.userMessage});
            tasks.push(applyPersonStyle(service as unknown as Parameters<typeof applyPersonStyle>[0], userId, style));
        }
        if (lifeSim) {
            // The flag first, then the revisions (`applyLifeSimActions`).
            const actions = lifeSimActions({
                stepOutcomes: delta.step_outcomes,
                focusSensitive: delta.focus_sensitive,
                revealed,
                checkedFocus,
                message
            });
            tasks.push(
                applyLifeSimActions(service, {userId, actions, chatMessageRef: lifeSim.chatMessageRef, chatSpeciesProfileId: params.speciesProfileId})
                    .catch((error) => console.warn("[ask-animaldex] ark detection failed", error instanceof Error ? error.message.slice(0, 200) : "unknown"))
            );
        }
        if (params.journey) {
            tasks.push(saveAskJourney({
                userId,
                speciesProfileId: params.journey.speciesProfileId,
                animalName: params.animalName,
                note: delta.journey
            }));
        }
        if (params.allowFollowUp && delta.follow_up && params.speciesProfileId) {
            tasks.push(createAskFollowUp({
                userId,
                speciesProfileId: params.speciesProfileId,
                topic: delta.follow_up.topic,
                revisitAfterDays: delta.follow_up.revisit_after_days
            }));
        }
        if (delta.add.length === 0 && delta.update.length === 0 && delta.retire.length === 0) {
            await Promise.allSettled(tasks);
            return;
        }
        const today = new Date().toISOString().slice(0, 10);
        const {error} = await service.rpc("apply_animal_chat_memory_delta", {
            p_user_id: params.userId,
            p_add: delta.add.map((item) => ({
                ...item,
                animal: params.animalName,
                ...(params.speciesProfileId ? {species_profile_id: params.speciesProfileId} : {}),
                noted_at: today
            })),
            p_update: delta.update,
            p_retire: delta.retire
        });
        if (error) console.warn("[ask-animaldex] memory delta failed", error.message.slice(0, 200));
        await Promise.allSettled(tasks);
    } catch (error) {
        console.warn("[ask-animaldex] memory update failed", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    }
}
