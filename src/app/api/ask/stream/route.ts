import {keepLessonAnswer, lessonAsk} from "@/lib/ask-animaldex/lesson-answers";
import {arkTalkTurn} from "@/data/ark-talk";
import {NextResponse} from "next/server";

/**
 * Ask AnimalDex, streamed.
 *
 * The web port of the apps' `generate-applied-insight` streaming path. Same
 * prompts, same `§§FOLLOW_UPS§§` sentinel held back mid-stream, same
 * `{persona}` / `{delta}` / `{done, follow_up_prompts}` / `{error}` event
 * contract — so the client is the same state machine the app runs.
 *
 * On a species page the animal itself speaks (Speak to [Animal]): Claude
 * first, its stats and System Dynamics rhythm as dials, its nature (how it
 * holds a conversation, lives its day and senses the world), its record at
 * the end of a cached system prompt, the conversation as real turns, each
 * reply's length from the moment, stories of its own life when it chooses to
 * tell one, and a greeting when the reader opens an empty thread
 * (`greeting: true`).
 *
 * Deliberately not a proxy to that edge function: it requires a signed-in
 * account and a capture or species id, and an anonymous reader on a species
 * page has neither. The web's entitlement is the daily Ask allowance instead,
 * which is also what keeps the public species page out of a paywall. The one
 * exception is a visitor talking to another person's Ark animal
 * (`ark_animal_id`): only a signed-in reader may, and the gate, the facts and
 * the thread are the function's, so that turn is passed to it as it is.
 *
 * On a signed-in reader's own card the animal works on their life with them
 * (the companion loop, `companion-focus.ts`): its focus, the step it set, a
 * step done, another of their animals it sends them to. It records what it did
 * in hidden lines after the follow-ups, which are taken out here, written with
 * the service role, and reported as `companion` (and the new `bond`) in
 * `done`, in the edge function's shape. A `referral_id` greeting opens on the
 * referred problem, or says nothing once it has been taken up. It also passes
 * on who visited, checks back on what they asked it to, and keeps the
 * visitor-safe journey note.
 *
 * 3.2 "Your step" (docs/your-step/SPEC.md, section 4; the apps'
 * `generate-applied-insight` at AnimalDex r32-server 25c163e8): a message may
 * carry `step_report: {step_id}`, which means they tapped "I did it" and their
 * report is already attached (`attach_animal_step_report_v1`). It is checked
 * against the step that is open; the animal is told the message is the report
 * and what was attached, never the media, and takes no side on it (no kind's
 * verdict). The owner's chat says it draws `card` (and `step`), so the animal
 * gets the card medium and offers its Warmup (once, on the first day, while
 * not passed) and its Trials with cards, as in the apps; never a visitor, a
 * call or a Trial thread. A step set here never makes a check-in
 * (`p_check_in_on_set: false`): the card's "I'll do it" does. The `done`
 * event's `companion` carries `open_step`, `trial_set` its step's id, and
 * `trial_done` its id and the XP it paid; the chat's step card is keyed off
 * them. On a call the loop is context only: nothing is set or done, and
 * `done` has no `companion`.
 *
 * 3.2 Debates (docs/debates/SERVER.md, "The chat"; the apps'
 * `generate-applied-insight` at AnimalDex r32d-server 1e27f77d, SPEC section
 * 6): the owner's chat also says it takes `debate`, so the card medium
 * describes the hidden debate marker and the loop's rules carry the one-time
 * offer of other animals' ways, in the animal's own words, naming up to three
 * of the owner's own animals. The animal may make it in this reply
 * (`companion.debate`) only with the loop on, not in a greeting, with steps
 * offered (Power earned or not, Debates v2), no crisis words, no debate marker in the
 * conversation yet, and `debate_chat_state` saying the switch is on, this
 * animal has neither offered nor hosted one on the problem and a private
 * debate is still free today. A reply with the marker is noted
 * (`debate_note_offer`), and, when the offer was allowed, `done.companion`
 * carries `debate_offer: {problem, with}` for the quick replies and the setup
 * band. A call whose request says `debate` may make the same offer by voice
 * (`companion.debate: {may_offer, may_hand_over}`) and writes hidden
 * DEBATE_OFFER / DEBATE lines, stripped here; a yes it may hand over is the
 * call's top-level `done.debate_request: {problem, with}`. The `comparison`
 * card is gone. The debate itself runs through the edge function
 * (`/api/ask/debate`), never here, and never on a call.
 *
 * On someone else's card the animal is theirs: it talks about its owner only
 * from what the owner shares (`animal_chat_owner_context`), tells the visitor
 * once that it passes visits on, and passes on the gist.
 *
 * Every answered turn of a signed-in reader notes that they talked to this
 * animal today (`animal_chat_species_days`), for how many people have, and
 * (docs/chat-sync/SPEC.md, section 2; AnimalDex df8d2dc0) is kept in their
 * chat history, so their other devices show the thread: the message and the
 * reply as shown, through `record_animal_chat_messages_v1` with
 * `p_surface: "web"` (a hello is its reply alone), a voice call's turns too
 * (their words, never the sound). Never a Trial thread, never a signed-out
 * reader, never a failed turn; before the
 * migration nothing is written. A message sent from the Talk front door, or
 * the first one in a chat opened from a referral, says so (`origin:
 * "front_door" | "referral"`, docs/talk-front-door/SPEC.md, section 6.3): it
 * is kept as the person's message's `meta.origin`; anything else is ignored.
 *
 * A species with no card, from someone who holds no live card of it (or has
 * no account), is a public chat (SPEC section 4): the animal meets them and
 * sets and offers nothing (`ANIMAL_PUBLIC_CHAT_RULES`), as in the apps.
 */

import {buildAskPacket} from "@/data/ask-grounding";
import {getAskWildProfile} from "@/data/ask-wild-profile";
import {loadAskCompanion, type AskCompanion} from "@/data/ask-companion-voice";
import {loadAskStatQuantiles} from "@/data/ask-stat-quantiles";
import {loadAskCaptureContext} from "@/data/ask-capture-context";
import {loadAskRecordExtras} from "@/data/ask-animal-record";
import {loadAskChatSettings, loadAskMemory, rememberAskTurn} from "@/lib/ask-animaldex/memory";
import {asksForOtherTrial} from "@/lib/ask-animaldex/other-trial";
import {type ChatMind, individualVoiceLines, loadChatMind, personMindLines} from "@/lib/ask-animaldex/chat-mind";
import {askFastJSON} from "@/lib/ask-animaldex/ark-server";
import {askFailureLine} from "@/lib/ask-animaldex/failure-line";
import {
    parseVoiceQuiz,
    parseWarmupVoice,
    replySendsWarmup,
    type VoiceQuiz,
    voiceCardsOn,
    voiceWarmupTurn,
    type WarmupVoiceDone,
    warmupFirstQuestionLines,
    warmupStarted
} from "@/lib/ask-animaldex/voice-parity";
import {
    arkRevisionPromptLines,
    chatMessageRefFor,
    loadUnmentionedRevisions,
    markRevisionsMentioned,
    tagStepForSim,
    visitorOwnerContext,
    type ArkRevisionMention,
    type StepTagAnimal
} from "@/lib/ask-animaldex/ark-sim";
import {arkChatAsksArk, arkChatPromptLines, startArkChatReads, type ArkChatLines} from "@/lib/ask-animaldex/ark-chat";
import {startTurnReads} from "@/lib/ask-animaldex/turn-reads";
import {
    adviceTurnRead,
    HELP_ADVICE_FEATURE,
    HELP_ADVICE_MS,
    HELP_ADVICE_TOKENS,
    helpAdviceDone,
    helpAdviceLines,
    helpCallLines,
    helpNow,
    type HelpCall,
    type HelpTurn,
    loadHelpCall,
    mayHoldAdvice,
    payHelpAdvice,
    qualityLabels,
    startHelpTurn,
    wordsWereTapped
} from "@/lib/ask-animaldex/help-advice";
import {loadSurvivalTalk, planReadLines, survivalPlainReadOn, type SurvivalTalk} from "@/lib/ask-animaldex/ark-orders/survival-talk";
import {bondIntentChip, type BondIntentChip, type BondIntentName, extractIntentLine} from "@/lib/ask-animaldex/ark-bond-intent";
import {bondGuardOn} from "@/lib/ask-animaldex/ark-bond";
import {BondReplyGuard} from "@/lib/ask-animaldex/reply-guards";
import {
    loadTalkChat,
    loadTalkWild,
    saysTalkChat,
    showsTrialCard,
    TALK_CALL_REPLY_LINE,
    TALK_STORY_ROOM_LINE,
    TALK_WILD_ROSTER_MAX,
    TALK_WORDS_ONLY_LINE,
    type TalkChat,
    talkLessonLines,
    type TalkPrompt,
    talkTrialCardLines,
    type TalkWildAnimal,
    talkWildLines,
    tellLesson,
    withoutDrawings
} from "@/lib/ask-animaldex/talk-chat";
import {trialWord} from "@/lib/ask-animaldex/trial-words";
import {fitSketches, sketchFittedSource} from "@/lib/ask-animaldex/sketch-lines";
import {loadWarmupMisses, type WarmupMiss, warmupMissedLines} from "@/lib/ask-animaldex/warmup-missed";
import {ARK_SNAP_VISUAL, arkSnapAutoRequest, arkSnapFilteredSource, type ArkSnapOffer, arkSnapPrompt, loadArkSnapOffer, requestArkSnap} from "@/lib/ask-animaldex/ark-snap";
import {
    arkFirstness,
    arkShowcaseTurn,
    arkSnapSentLately,
    type ArkThreadFacts,
    GREETING_READ_MAX_CHARS,
    loadArkThreadFacts,
    planShowcaseChips,
    requestGreetingCheck,
    showcaseChipLines,
    showcaseFallbackFollowUps,
    withFallbackFollowUps
} from "@/lib/ask-animaldex/ark-showcase";
import {arkOnlyLines, arkOnlyTurn, cutClosingQuestion, diedRecently, withoutClosingQuestion} from "@/lib/ask-animaldex/ark-chat-self";
import {ownShape, ownShapeSource} from "@/lib/ask-animaldex/reply-shape";
import {chatMessageId} from "@/lib/ask-animaldex/chat-history";
import {resolveReplyLanguage} from "@/lib/ask-animaldex/reply-language";
import {
    ASK_CRISIS_PATTERN,
    askHistoryAsTurns,
    dedupeCurrentQuestion,
    fallbackAskGreeting
} from "@/lib/ask-animaldex/companion";
import {
    ASK_RESPONSE_HEADERS,
    askLanguageName,
    endAskTurn,
    refundAskTurn,
    takeAskGreeting,
    takeAskTurn,
    resolveAskHistory,
    resolveAskRequestId,
    resolveAskQuestion,
    resolveAskSubject,
    resolveAskViewer,
    resolveUtcOffset
} from "@/lib/ask-animaldex/request";
import {buildAskGreetingUserPrompt, buildAskUserPrompt, shortWordsFor} from "@/lib/ask-animaldex/grounding";
import {
    ASK_FOLLOW_UP_SENTINEL,
    buildAskStreamingSystemBlocks,
    buildAskSystemPrompt,
    splitStreamedReply,
    normalizeFollowUpSentinel,
    visibleAnswerSoFar,
    askRichColumns,
    type AskConversationTurn,
    type AskVisualMedium
} from "@/lib/ask-animaldex/prompt";
import {
    askAnswerSource,
    askChatMaxEffort,
    availableAskProviders,
    claudeAskKey,
    requestAskAnswerJSON,
    resolveClaudeAskModel,
    type AnswerDeltaSource,
    type AskProviderName
} from "@/lib/ask-animaldex/providers";
import {askKindVerdictEnabled, askOrderPromptLines, askStanceMemoryConfig} from "@/lib/ask-animaldex/kind-verdict";
import {mayBeOrder, preParseOrder, saysOnlyYes, type PreParse} from "@/lib/ask-animaldex/animal-order-words";
import {arkAsleepBody, arkSleepGateOn, readArkTalkBlock, type ArkTalkBlock} from "@/lib/ask-animaldex/ark-talk-block";
import {ZOO_WAIT_VISUAL, decodeZooWait} from "@/lib/zoo-wait";
import {CALL_ORDER_READ_FEATURE, CALL_ORDER_READ_MS, readCallOrder, type CallOrderRead} from "@/lib/ask-animaldex/call-order-read";
import {asksTypedOrder, readTypedOrder, readWithTypedOrder, TYPED_ORDER_READ_FEATURE, TYPED_ORDER_READ_MS} from "@/lib/ask-animaldex/typed-order-read";
import {orderActFromRequest} from "@/lib/ask-animaldex/ark-orders/chip-order";
import type {OrderVocabulary} from "@/lib/ask-animaldex/ark-orders/acts";
import {ordersAllowed, type OrdersAdmin} from "@/lib/ask-animaldex/ark-orders/gate";
import {guidedFromRequest, guidedPromptLines} from "@/lib/ask-animaldex/ark-guided";
import {mentionPromptLines, mentionsFromRequest} from "@/lib/ask-animaldex/ark-mentions-chat";
// SHOWCASE (owner 2026-12-19): the choices under a bare @mention, with their measured distance; real charts; around-me.
import type {MentionChoices} from "@/lib/ask-animaldex/ark-orders/mention-choices";
import {measureReach, reachLevelOf, reachSwitch, type LevelAdmin, type ReachAdmin} from "@/lib/ask-animaldex/ark-orders/reach";
import {reachAtlasWithin} from "@/lib/ask-animaldex/ark-reach-atlas";
import {chartWordsForLocale} from "@/lib/ask-animaldex/chart-words";
import {type AnimalCharts, buildAnimalCharts, chartFilteredSource, chartMenu, chartPromptLines, crossDomainTitles, filterChartFences, loadLessonChartData, SHOWCASE_VISUAL} from "@/lib/ask-animaldex/data-chart";
import {arkAroundLines, arkAroundOffered} from "@/lib/ask-animaldex/ark-around-prompt";
import {bareMentionChoices, type BareMentionInput} from "@/lib/ask-animaldex/ark-mention-bare";
// ARK-AWARE (the apps' lane ARK-AWARE, byte-for-byte twin `ark-aware/chat.ts`): the animals on the person's screen, a tap, and negotiation.
import {type AwareChatPrep, awareChatPrepare} from "@/lib/ask-animaldex/ark-aware/chat";
import {arkCardsWanted, cardsExtras, loadTurnCards, type TurnCardsRpc} from "@/lib/ark-cards/turn";
import {type BefriendAdmin, befriendOffered} from "@/lib/ask-animaldex/ark-orders/befriend";
import {isKindName} from "@/lib/ask-animaldex/ark-orders/resolve";
import {loadOrderSpeciesSlug, orderAskFor, orderVocabularyFor, type OrderSlugAdmin} from "@/lib/ask-animaldex/ark-orders-chat";
import {loadMentionTargets as loadMentionRead, reachEnds as orderReachEnds, type MentionRead, type MentionTarget as OrderMentionTarget} from "@/lib/ask-animaldex/ark-orders/mentions";
import {askVerdictModel, loadAskHeldStances, rememberAskStance, requestAskSmallJSON, requestAskTurnRead} from "@/lib/ask-animaldex/kind-verdict-server";
import {isDeepTurn, type TurnKind} from "@/lib/ask-animaldex/turn-kind";
import type {AskTurnDepth} from "@/lib/ask-animaldex/kind-verdict";
import {
    buildNextOptions,
    loadArkDangerOffer,
    type ArkDangerOffer,
    extractNextLine,
    nextOptionsLines,
    offerOnCard,
    ORDER_CHIP_VISUAL,
    type NextOffer,
    type NextOption,
    type NextType
} from "@/lib/ask-animaldex/next";
import {
    arkStoryTodayLines,
    loadArkStoryToday,
    loadNextTaste,
    ownerWarmup,
    recordNextShown,
    type ArkStoryToday
} from "@/lib/ask-animaldex/next-data";
import {asksForPageSummary, pageSummaryLines} from "@/lib/ask-animaldex/lesson-page";
import {loadCardDeck} from "@/data/ask-cards";
import {nextSteps, NO_CARDS, shownCardLines} from "@/lib/ask-animaldex/cards";
import {smallTalkByWords} from "@/lib/ask-animaldex/small-talk";
import {askTimingLine} from "@/lib/ask-animaldex/ask-timing";
import {prestartAnswerSource} from "@/lib/ask-animaldex/answer-prestart";
import {angleForClient, askRecordFacets, loadAnglesHeard, recordAngleHeard} from "@/lib/ask-animaldex/angle";
import {
    DEFAULT_CHAT_ROUTING,
    debateSurfaces,
    deepModelFor,
    loadChatRoutingConfig,
    quickSensitive,
    routeChatTurn
} from "@/lib/ask-animaldex/chat-routing";
import {settingIncludes} from "@/lib/ask-animaldex/tester-setting";
import {withoutAiLines} from "@/lib/ask-animaldex/ai-line";
import {loadGuestSafety, loadSafetyTurn, pageSafetyTurn, planAiLine, SAFETY_OFF, safetyChatKey, safetySoon, type SafetyTurn} from "@/lib/ask-animaldex/chat-safety";
import {logSafetyEvent, type CrisisCheck, type CrisisDecision} from "@/lib/ask-animaldex/crisis";
import {askCrisis, crisisAnswer, crisisSoon, decideCrisis} from "@/lib/ask-animaldex/crisis-turn";
import {isYoung, SAFETY_RETRY, safetyGuard, safetyPromptLines} from "@/lib/ask-animaldex/under-18";
import {ageRestrictedBody, loadAgeBand, TEEN_MODE_LINES, teenMemoryAllowed, type AgeBand} from "@/lib/ask-animaldex/age-band";
import {chatsClosed, CLOSED_FIELDS, closedReply, withoutClosedTurns} from "@/lib/ask-animaldex/closed-chats";
import {recentAnimalReplies, recordVocabulary, turnGuideLines} from "@/lib/ask-animaldex/reply-guards";
import {createSupabaseServiceClient} from "@/lib/supabase/server";
import {
    askPersonaDials,
    askPersonaFrame,
    capAskEffort,
    type AskChatEffort,
    type AskPersonaFrame
} from "@/lib/ask-animaldex/persona";
import {askAnimalNatureFor, askHowYouMetLine, askRightNowLine} from "@/lib/ask-animaldex/nature";
import {askReplyLengthFor, askReplyLengthLine, askRoomForAStory} from "@/lib/ask-animaldex/reply-length";
import {askOwnLifePromptSection, askStorytellingLine, cleanAskOwnStory, extractAskOwnStory} from "@/lib/ask-animaldex/stories";
import {
    answerWithAskVisitorNotice,
    askVisitorNotesEnabled,
    askVisitorNoticeText,
    askVisitorNotesPromptSection,
    withAskVisitorNotice
} from "@/lib/ask-animaldex/visitor-notes";
import {askChatBlockVisuals, askSupportedVisuals} from "@/lib/ask-animaldex/visuals";
import {askCallTurn, resolveAskCallQuestion} from "@/lib/ask-animaldex/call-voice";
import {CALL_REPLY_LINE} from "@/lib/ask-animaldex/call-speech";
import {askCallsOffered} from "@/lib/ask-animaldex/call-gate";
// CALL-FAST: a call's reads made while the person is still talking (`call-shelf.ts`).
import {CallShelf, callPrepareOn, callShelfKey, callShelves, callSignIns} from "@/lib/ask-animaldex/call-shelf";
import {callAccessToken, callPrepareAnswer, callPrepareGate} from "@/lib/ask-animaldex/call-prepare-server";
import {callVoiceKeys, loadCallVoiceRows} from "@/lib/ask-animaldex/call-voice";
import {resolveStepReport} from "@/lib/your-step";
import {
    bondForClient,
    companionPromptLines,
    companionWarmup,
    NO_DEBATE,
    conversationOffersDebate,
    conversationOffersWarmup,
    debateOfferAnimals,
    extractCompanionLines,
    parseDebateMarker,
    debateOfferProblem,
    secondOpinionFields,
    type CompanionLines
} from "@/lib/ask-animaldex/companion-focus";
import {
    applyCompanionLines,
    loadOwnerCompanion,
    noteDebateOffer,
    privateDebatesToday,
    takeAnimalReferral,
    type OwnerCompanion
} from "@/lib/ask-animaldex/companion-loop-server";
import {
    loadAskDueFollowUp,
    loadAskOwnerContext,
    holdsLiveCard,
    loadAskOwnStories,
    loadAskPendingVisitorNotes,
    recordAskChatTranscript,
    markAskFollowUpRaised,
    markAskVisitorNotesDelivered,
    recordAskCompanionDay,
    recordAskTalkDay,
    resolveAskVisitorRelay,
    saveAskOwnStory,
    saveAskVisitorNote
} from "@/lib/ask-animaldex/chat-records-server";
import {chatMessageOrigin} from "@/lib/ask-animaldex/chat-history";
import {ARK_CHAT_DEATH_LOCK_FLAG, arkAnimalGoneBody, arkTurnRefused} from "@/lib/ark-chat-death-lock";
import {loadAppFeatureFlags} from "@/data/app-feature-flags";
import {isAppFeatureOn} from "@/lib/app-feature-flags";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function askJson(body: unknown, status = 200) {
    return NextResponse.json(body, {status, headers: ASK_RESPONSE_HEADERS});
}

const STREAM_HEADERS = {
    ...ASK_RESPONSE_HEADERS,
    "Content-Type": "text/event-stream; charset=utf-8",
    Connection: "keep-alive",
    // Without this, nginx and some CDN edges buffer the whole body and the
    // reader waits out the entire generation before seeing one word — which is
    // the exact failure streaming was added to remove.
    "X-Accel-Buffering": "no"
} as const;

/** Survival world: the standing plan's question goes after every other order line. No lines: the order question as it was. */
function withPlanLines<T extends {extra?: readonly string[]}>(order: T, planLines: string[]): T {
    return planLines.length > 0 ? {...order, extra: [...(order.extra ?? []), ...planLines]} : order;
}

/** The three qualities a kind's lesson builds (`species_top_qualities`), for the judge of advice. The same for everyone: kept ten minutes. */
const keptQualities = new Map<string, {at: number; value: Promise<string[]>}>();
function lessonQualities(service: NonNullable<ReturnType<typeof createSupabaseServiceClient>>, speciesProfileId: string): Promise<string[]> {
    const kept = keptQualities.get(speciesProfileId);
    if (kept && Date.now() - kept.at < 600_000) return kept.value;
    const value = Promise.resolve(service.rpc("species_top_qualities", {p_species_profile_id: speciesProfileId, p_limit: 3}))
        .then(({data}) => qualityLabels(data), () => [] as string[]);
    keptQualities.set(speciesProfileId, {at: Date.now(), value});
    // (None, or unreadable: asked again next time.)
    void value.then((labels) => labels.length > 0 || keptQualities.delete(speciesProfileId));
    return value;
}

export async function POST(request: Request) {
    // When the message arrived: it is kept in their history at this time.
    const askedAt = new Date();
    // The turn's timing line counts from here (askTimingLine).
    const startedMs = performance.now();
    let body: Record<string, unknown>;
    try {
        body = await request.json() as Record<string, unknown>;
    } catch {
        return askJson({error: "invalid_request"}, 400);
    }
    // CALL-FAST: the page heard a call open, or the first word of a turn. The reads below that do not depend on the words are made now and
    // kept for that turn. No message is taken, no model asked, nothing written.
    const preparing = body.action === "call_prepare";
    if (preparing) {
        const early = await callPrepareGate(request, body);
        if (early) return askJson(early, 200);
        body = {...body, call: true, greeting: false, question: ""};
    }
    // A visitor talking to another person's animal on the Ark: that turn is the
    // chat function's (`data/ark-talk.ts`), and nothing below runs for it.
    if (body.ark_animal_id !== undefined) return arkTalkTurn(request, body);

    // The animal's opening line: it speaks before the reader has said anything.
    const isGreeting = body.greeting === true;
    const question = isGreeting || preparing ? "" : body.call === true ? resolveAskCallQuestion(body.question) : resolveAskQuestion(body.question);
    if (!isGreeting && !preparing && !question) return askJson({error: "invalid_question"}, 400);
    // Which door the message came in by (talk front door SPEC 6.3): kept on it in their history, nothing else.
    const origin = isGreeting ? null : chatMessageOrigin(body.origin);

    const subject = resolveAskSubject(body.subject);
    // The animal's record is keyed by the subject alone: it loads while the
    // reader is resolved, instead of after (the apps' function starts its
    // reads beside the sign-in check the same way).
    // CALL-FAST: a call's turn takes what was read while they were talking. Before the sign-in is checked, only for a token this process
    // checked moments ago. Other turns have no shelf and read as always.
    const calling = !isGreeting && body.call === true && callPrepareOn(process.env.CALL_PREPARE);
    const callToken = calling ? await callAccessToken(request) : null;
    const knownCaller = callToken ? callSignIns.find(callToken) : null;
    const shelfKeyFor = (userId: string) => callShelfKey({userId, captureId: subject.captureId, slug: subject.slug, language: body.locale});
    let shelf: CallShelf | null = knownCaller ? callShelves.find(shelfKeyFor(knownCaller.userId)) ?? new CallShelf() : null;
    /** A read by name: the one kept for this turn, or one started now. */
    const reads = <T, >(name: string, load: () => Promise<T>): Promise<T> => shelf ? shelf.read(name, load) : load();
    const basePacketPending = reads("packet", () => buildAskPacket({subject, question: question ?? ""}));
    basePacketPending.catch(() => undefined);
    // How this animal talks (its voice card) and the stances it already holds
    // key off the record alone, so they start as soon as it is in, beside the
    // reader's sign-in and the first reads, not after them: its kind's verdict
    // waits on both, and the reply waits on the verdict (reply speed,
    // docs/perf-2026-11-06/reply-speed.md in the app repo). Read for a visit,
    // a call or a Trial too, where they go unused: two small reads.
    const companionEarly: Promise<AskCompanion | null> = basePacketPending.then(
        (packet) => (packet.scope === "species" && packet.species ? reads("companion", () => loadAskCompanion(packet.species!)) : null)
    );
    companionEarly.catch(() => undefined);
    const stanceMemoryEarly = askStanceMemoryConfig();
    const heldStancesEarly = stanceMemoryEarly && question && !isGreeting
        ? companionEarly.then(
            // (A stance held before its lesson changed was taken from the old one.)
            (companion) => basePacketPending.then((packet) => (companion?.speciesProfileId && !packet.species?.oldLessonHidden
                ? loadAskHeldStances(companion.speciesProfileId, question, stanceMemoryEarly.source)
                : [])),
            () => []
        )
        : null;
    heldStancesEarly?.catch(() => undefined);
    const viewer = await resolveAskViewer(request, knownCaller);
    // Kept only now that the sign-in is checked.
    const shelfKey = calling && viewer.userId ? shelfKeyFor(viewer.userId) : null;
    // A typed turn: what a call read before it is out of date. (A call's own hello keeps what was read as it opened.)
    if (body.call !== true && viewer.userId) callShelves.forget(shelfKeyFor(viewer.userId));
    if (!shelfKey) shelf = null;
    else {
        if (!shelf) {
            shelf = callShelves.find(shelfKey) ?? new CallShelf();
            shelf.keepStarted("packet", basePacketPending);
        }
        callShelves.keep(shelfKey, shelf);
        if (callToken && !knownCaller) callSignIns.note(callToken, viewer.userId!, viewer.isPro);
    }
    /** Once a turn was answered: what it changed is read anew by the next one. */
    const dropShelf = () => callShelves.drop(shelfKey, shelf);
    const service = createSupabaseServiceClient();
    // The animal may have asked them for help (`help-advice.ts`): its open call, read from the first moment (the database checks the card is
    // theirs and the switch), and the three qualities its lesson builds. Never for a hello, a Trial or an emergency by its words.
    const helpCallPending: Promise<HelpCall | null> = service && viewer.userId && subject.captureId && !isGreeting && !subject.trialContext &&
            !ASK_CRISIS_PATTERN.test(question ?? "")
        ? reads("help_open", () => loadHelpCall(service, {userId: viewer.userId!, captureId: subject.captureId!}))
        : Promise.resolve(null);
    const helpQualitiesPending: Promise<string[]> = service && viewer.userId && subject.captureId && !isGreeting && !subject.trialContext
        ? reads("help_qualities", () => companionEarly.then((companion) => (companion?.speciesProfileId ? lessonQualities(service, companion.speciesProfileId) : []), () => []))
        : Promise.resolve([]);
    // Our own line above the first answer, the newer parts of the emergency check and reply, and what an animal keeps to with this reader
    // (`chat-safety.ts`): the database answers, for the apps and the website alike.
    const safetyChat = safetyChatKey({captureId: subject.captureId, slug: subject.slug, call: body.call === true});
    // (Never kept, and no `call_prepare` reads them: the safety rules, the age, gone, asleep, today's messages.)
    const safetyPending = !service || preparing
        ? Promise.resolve(SAFETY_OFF)
        : viewer.userId ? loadSafetyTurn(service, viewer.userId, safetyChat) : loadGuestSafety(service);
    // The history must not carry the message being sent; an older client
    // still appends it, so a trailing copy of the question is dropped here.
    const history = dedupeCurrentQuestion(resolveAskHistory(withoutAiLines(withoutClosedTurns(body.history))), question ?? "");
    // Whether the message is an emergency (`crisis-turn.ts`), asked with this reader's rules.
    const crisisKey = claudeAskKey();
    const askForCrisis = (rules: SafetyTurn, timeoutMs?: number): Promise<CrisisCheck | null> => question && !isGreeting
        ? askCrisis(rules, {message: question, history}, {apiKey: crisisKey, model: askVerdictModel(), timeoutMs})
        : Promise.resolve(null);
    let crisisRead: Promise<CrisisCheck | null> | null = null;
    // 3.4 Companions S4 (`lib/ark-chat-death-lock.ts`): a turn on a card whose Ark animal is gone is refused with the
    // server's own 409 `{code: "animal_gone"}`, before any allowance is taken; behind app_feature_flags
    // `ark_chat_death_lock` (off: as today). Greetings and an emergency are never refused: the crisis word list says so, and
    // (safety_crisis_check) the check, asked first; an emergency then gets its reply below, like any other.
    if (viewer.signedIn && !isGreeting && !preparing && subject.captureId && await arkTurnRefused({
        isGreeting,
        isEmergency: ASK_CRISIS_PATTERN.test(question ?? ""),
        captureId: subject.captureId,
        service: service as unknown as Parameters<typeof arkTurnRefused>[0]["service"],
        lockOn: async () => isAppFeatureOn(await loadAppFeatureFlags(), ARK_CHAT_DEATH_LOCK_FLAG)
    })) {
        const rules = await safetyPending;
        if (rules.on.has("safety_crisis_check")) crisisRead = askForCrisis(rules);
        if (!crisisRead || !decideCrisis(rules, question ?? "", await crisisRead).crisis) {
            return askJson(arkAnimalGoneBody(subject.captureId.toLowerCase()), 409);
        }
    }
    // Who they are by age (`age-band.ts`, SPEC 3.1): under 13, Talk is closed;
    // 13 to 17, teen mode; unknown (and every signed-out reader), as before.
    // Which model answers (`chat-routing.ts`), cached a minute per process:
    // a miss is read here, beside everything, not after the verdict.
    const routingConfigPending = service ? loadChatRoutingConfig(service) : null;
    routingConfigPending?.catch(() => undefined);
    const ageBandPending: Promise<AgeBand> = viewer.userId && service && !preparing ? loadAgeBand(service, viewer.userId) : Promise.resolve("unknown");
    ageBandPending.catch(() => undefined);
    // Whether the animal chats are closed for this reader (`closed-chats.ts`), account or not: asked beside everything, answered below.
    const closedPending = service && !preparing
        ? chatsClosed(service, viewer.userId, {clock: resolveUtcOffset(body.utc_offset_minutes), country: request.headers.get("cf-ipcountry")})
        : Promise.resolve(false);

    // A greeting is free: it never touches the message allowance or credits.
    // Every other message takes one from today's budget (or one credit past
    // it), with one id per message, reused when that message is retried (and
    // by the one-piece retry below), so the same message is never charged twice.
    // Taken beside the first reads rather than before them; the reply waits
    // for it only where it decides something.
    const ratePending = isGreeting || preparing
        ? null
        : takeAskTurn(request, viewer, {
            requestId: resolveAskRequestId(body.requestId),
            payWithCredits: body.payWithCredits === true,
            // The same id with a different question (or to a different animal) is a new message, not a free retry.
            message: ["web", JSON.stringify(subject ?? null), typeof body.captureId === "string" ? body.captureId : null, question]
        });
    ratePending?.catch(() => undefined);
    const refund = async () => {
        const taken = ratePending ? await ratePending.catch(() => null) : null;
        if (taken?.allowed) await refundAskTurn(viewer, taken);
    };
    // How this run of the message ended, where nothing is refunded: answered, or over with nothing in it.
    const ended = (answered: boolean) => {
        void ratePending?.then((taken) => (taken.allowed ? endAskTurn(viewer, taken, answered) : undefined)).catch(() => undefined);
    };
    // VOICE-CONTROL (2026-12-22, `ark-talk-block.ts`; the apps' VOICE-LIVE sleep gate, owner 2026-12-21: "if animals are sleeping, they
    // shouldn't allow talking"): the reader's own card's Ark animal asleep, dormant or lying up takes no turn, typed or by voice, here as
    // in the apps. Read from the first moment beside the others (the read itself checks the card is theirs); an emergency is never
    // stopped by it. A species chat with no card is not asked; Talk to another's animal went to the edge above, which has its own gate.
    const sleepBlockPending: Promise<ArkTalkBlock | null> = !preparing && service && viewer.userId && subject.captureId && arkSleepGateOn() &&
            !ASK_CRISIS_PATTERN.test(question ?? "")
        ? readArkTalkBlock(service as unknown as Parameters<typeof readArkTalkBlock>[0], {userId: viewer.userId, captureId: subject.captureId, locale: typeof body.locale === "string" ? body.locale : null})
        : Promise.resolve(null);
    sleepBlockPending.catch(() => undefined);
    // The zoo wait (the owner, 26 December; `zoo_wait_read`, the apps' _shared/zoo-wait.ts): the reader's own new zoo animal is not talked to
    // before its release. Only a page that can draw how long is stopped, and what cannot be read or drawn is no wait: nobody is shut out by a fault.
    const zooWaitPending: Promise<unknown> = !preparing && service && viewer.userId && subject.captureId && !ASK_CRISIS_PATTERN.test(question ?? "") &&
            Array.isArray(body.supported_visuals) && body.supported_visuals.includes(ZOO_WAIT_VISUAL)
        ? Promise.resolve(service.rpc("zoo_wait_read", {p_user: viewer.userId, p_capture: subject.captureId})).then(({data, error}) => (error || !decodeZooWait(data) ? null : data), () => null)
        : Promise.resolve(null);

    if (availableAskProviders({animalVoice: true}).length === 0) {
        // No key configured is an outage, not an empty answer. Returning a
        // cheerful fallback here is how a revoked key hides behind a 200.
        console.error("[ask-animaldex] no model provider configured");
        await refund();
        return askJson({error: "unavailable"}, 503);
    }

    // Whether it is an emergency, read beside everything else; nothing is
    // streamed before it says no. A call's voice must start at once, so there
    // the prompt's own exception holds, or (safety_crisis_everywhere) it is
    // read while the reply's model starts.
    const crisisPending: Promise<CrisisCheck | null> = crisisRead ?? (body.call === true
        ? safetySoon(safetyPending).then((rules) => rules.on.has("safety_crisis_everywhere") ? askForCrisis(rules, 2_500) : null)
        : crisisSoon(safetyPending, (rules) => askForCrisis(rules)));
    crisisPending.catch(() => undefined);
    const crisisFor = async (check = crisisPending): Promise<CrisisDecision> => isGreeting
        ? {crisis: false, category: null, source: null}
        : decideCrisis(safety, question ?? "", await check.catch(() => null));
    // The conversation as sent, whole, for the cards already offered in it: a
    // card at the end of a long reply still counts, as the apps read it.
    const sentHistory = (Array.isArray(body.history) ? body.history as unknown[] : [])
        .filter((turn): turn is {role?: string | null; content?: string | null} => Boolean(turn) && typeof turn === "object");
    const [basePacket, wildProfile, settings, card, rate] = await Promise.all([
        basePacketPending,
        reads("wild_profile", () => getAskWildProfile(viewer.userId)),
        reads("settings", () => loadAskChatSettings(viewer.userId)),
        // The card the chat is about: whose it is, its name, how they met.
        // Only for a signed-in reader; a signed-out one is never anyone's
        // owner or visitor.
        viewer.signedIn ? reads("capture", () => loadAskCaptureContext(subject.captureId)) : Promise.resolve(null),
        ratePending ?? Promise.resolve(null)
    ]);
    const ageBand = await ageBandPending;
    // (A hello from another animal's referral comes into a chat that is already going, and sends none of it.)
    const safety = pageSafetyTurn(await safetyPending, {
        key: safetyChat,
        signedIn: Boolean(viewer.userId),
        history,
        goesOn: isGreeting && body.referral_id !== undefined,
        quietMinutes: body.quiet_minutes,
        country: request.headers.get("cf-ipcountry")
    });
    /** One fixed text, in the shape they asked for. */
    const fixedResponse = (text: string, fields: Record<string, unknown>): Response => {
        if (body.mode === "complete") return askJson({answer: text, follow_up_prompts: [], ...fields});
        const frames = `data: ${JSON.stringify({delta: text})}\n\ndata: ${JSON.stringify({done: true, follow_up_prompts: [], ...fields})}\n\n`;
        return new Response(frames, {status: 200, headers: STREAM_HEADERS});
    };
    /**
     * The fixed reply to a crisis (`crisis-helplines.ts`): the reader's
     * language and country (Cloudflare's), never charged, nothing offered or
     * remembered, kept in their history as they saw it.
     */
    const crisisResponse = async (decision: CrisisDecision): Promise<Response> => {
        await refund();
        const reply = (call: boolean) => crisisAnswer(safety, {
            decision,
            languageName: askLanguageName(body.locale),
            requestCountry: request.headers.get("cf-ipcountry"),
            teen: ageBand === "teen" || ageBand === "under_13" || isYoung(safety),
            call
        });
        // On a call it is read aloud, without links; the call's screen, the chat and their history have the one with them.
        const onCall = body.call === true;
        const text = reply(onCall);
        const written = onCall ? reply(false) : text;
        if (service) {
            void logSafetyEvent(service, {
                userId: viewer.userId,
                speciesProfileId: null,
                surface: "web",
                action: "crisis_reply",
                category: decision.category,
                source: decision.source ?? "pattern",
                ageBand
            });
        }
        if (viewer.userId) {
            void recordAskChatTranscript({
                userId: viewer.userId,
                captureId: subject.captureId,
                speciesProfileId: null,
                aboutTrial: Boolean(subject.trialContext),
                greeting: false,
                requestId: resolveAskRequestId(body.requestId) ?? null,
                question: question ?? "",
                answer: written,
                askedAt,
                stepReport: null,
                followUpId: null,
                origin
            });
        }
        return fixedResponse(text, {
            turn_kind: "crisis" as TurnKind,
            angle: null,
            signed_in: viewer.signedIn,
            conversation_mode: "auto",
            talk_quiet: true,
            ...(onCall ? {chat_answer: written} : {})
        });
    };
    // Under 13, Talk is closed (SPEC 3.1): the message goes back, nothing is
    // read or kept; an emergency still gets the helplines.
    if (ageBand === "under_13") {
        const crisis = await crisisFor();
        if (crisis.crisis) return await crisisResponse(crisis);
        await refund();
        if (service) {
            void logSafetyEvent(service, {
                userId: viewer.userId,
                speciesProfileId: null,
                surface: "web",
                action: "age_restricted",
                category: null,
                source: "age_gate",
                ageBand
            });
        }
        return askJson(ageRestrictedBody(askLanguageName(body.locale)), 403);
    }
    // The animal chats are closed for them, whoever they are: the sentence, and the message goes back. An emergency first, on a call too.
    if (await closedPending) {
        const crisis = await crisisFor(body.call === true && !safety.on.has("safety_crisis_everywhere") ? askForCrisis(safety) : crisisPending);
        if (crisis.crisis) return await crisisResponse(crisis);
        await refund();
        return fixedResponse(closedReply(askLanguageName(body.locale)), {...CLOSED_FIELDS, signed_in: viewer.signedIn, ...(isGreeting ? {greeting: true} : {})});
    }
    // (Their Ark animal is gone, so nothing but the reply to the emergency follows.)
    if (crisisRead) return await crisisResponse(await crisisFor());
    // Under 18 with the rules for that on (`under-18.ts`): until the end of the year they turn 18.
    const young = isYoung(safety);
    const teen = ageBand === "teen" || young;
    if (rate && !rate.allowed) {
        // Out of messages is never a reason to miss an emergency.
        const crisis = await crisisFor();
        if (crisis.crisis) return await crisisResponse(crisis);
        return askJson({
            error: "limit_reached",
            // The apps' reasons: the day's allowance is used, or the reader
            // chose to pay and the balance cannot cover a message.
            reason: young ? "daily_limit_reached" : rate.reason ?? "daily_limit_reached",
            remaining: 0,
            limit: rate.limit,
            retryAfterSeconds: rate.retryAfterSeconds,
            resetsAt: rate.resetsAt,
            signedIn: viewer.signedIn,
            isPro: rate.isPro,
            // (Nothing to buy so that the two can go on talking.)
            ...(young ? {canBuy: false} : rate.creditOverflow ? {creditOverflow: rate.creditOverflow} : {})
        }, 429);
    }
    // Still in the zoo's care: no model, the message goes back, the page shows how long. An emergency first.
    const zooWait = await zooWaitPending;
    if (zooWait) {
        const crisis = safety.on.has("safety_crisis_check") ? await crisisFor() : null;
        if (crisis?.crisis) return await crisisResponse(crisis);
        await refund();
        return askJson({error: "animal_waiting", wait: zooWait}, 409);
    }
    // VOICE-CONTROL: asleep (or dormant, or lying up): no model, the message goes back, the page says so.
    const sleepBlock = await sleepBlockPending.catch(() => null);
    if (sleepBlock) {
        const crisis = safety.on.has("safety_crisis_check") ? await crisisFor() : null;
        if (crisis?.crisis) return await crisisResponse(crisis);
        await refund();
        return askJson(arkAsleepBody(sleepBlock), 409);
    }
    const ownsCapture = Boolean(card && viewer.userId && card.ownerId === viewer.userId);
    // On someone else's card the animal is theirs.
    const isVisit = Boolean(card && viewer.userId && card.ownerId !== viewer.userId);
    // Personalisation off: no memory is read and nothing is learned.
    const personalise = viewer.signedIn && settings.personalisationEnabled;
    const speaksAsAnimal = basePacket.scope === "species" && Boolean(basePacket.species);
    // A live voice call (`call-voice.ts`): a fast model, a short spoken reply,
    // and its voice streamed back in this stream with the words.
    const isCall = !isGreeting && body.call === true && speaksAsAnimal && askCallsOffered(viewer.signedIn);
    // VOICE-PARITY (lib/ask-animaldex/voice-parity.ts, owner 2026-12-22): a call from a page that draws cards beside it ("voice_cards")
    // runs the companion loop as typed chat does (steps, Trials, the Warmup by voice), gets the Ark's cards, and an order said on it
    // goes through the orders path (the apps' VOICE-LIVE rule: only when its words alone read as an order, never while practising).
    const callCards = isCall && voiceCardsOn(body.supported_visuals);
    if (isGreeting && !speaksAsAnimal) {
        // Only an animal speaks first; the site-wide assistant waits to be asked.
        return askJson({error: "greeting_unavailable"}, 400);
    }
    // How this animal talks: its voice card, or the record-derived fallback.
    // Read first: its kind's verdict and the owner's reads key off it, so it
    // no longer waits for the memory and the quantiles beside it.
    const companionPending: Promise<AskCompanion | null> = speaksAsAnimal && basePacket.species
        ? companionEarly
        : Promise.resolve(null as AskCompanion | null);
    companionPending.catch(() => undefined);
    // (Kept here if it started before the sign-in was checked: by now it has started, so it cannot wait on itself.)
    if (speaksAsAnimal) shelf?.keepStarted("companion", companionPending);
    // The canonical species, as the companion read resolves it.
    const speciesIdPending = companionPending.then(
        (companion) => (speaksAsAnimal ? companion?.speciesProfileId ?? null : null),
        () => null as string | null
    );
    // "I did it" (3.2): this message is their report on the open step, if it
    // still is that step (checked with the loop below).
    const stepReportId = isGreeting ? null : resolveStepReport(body.step_report)?.stepId ?? null;
    // "Summarise this", tapped on its lesson page (`lesson-page.ts`): it tells what that page says. Nobody has to read what they meant, and
    // the small-talk model answers, whichever account asks.
    const pageSummary = !isGreeting && !isCall && speaksAsAnimal && !subject.trialContext &&
        asksForPageSummary({question: question ?? "", tapped: wordsWereTapped(body), pageText: basePacket.pageContext?.text});
    // Small talk the words alone can route (`small-talk.ts`, the owner's
    // small-talk shortcut, as the apps' function does): a hello, a thanks, a
    // laugh goes to the small-talk model without waiting for its kind's
    // verdict. Never a step report, a Trial question or a call.
    const smallTalk = pageSummary || !isGreeting && !stepReportId && !subject.trialContext && !isCall && smallTalkByWords({
        message: question ?? "",
        names: [card?.nickname, basePacket.species?.name],
        lastAnimalMessage: history.filter((turn) => turn.role === "assistant").at(-1)?.content ?? null
    });
    // Its kind's verdict on what they asked (`kind-verdict.ts`), settled as
    // natural history while the rest of the turn loads, so the animal argues
    // its own side rather than the sensible one. Not on a visit, a Trial or a
    // call, and not on a report on their step: that is not a problem to take a side on.
    const verdictKey = claudeAskKey();
    const verdictSpecies = basePacket.species;
    // The animal keeps one stance per kind of problem across everyone (the
    // apps' animal_species_stances): what it already holds comes in beside the
    // companion read, and what it settles is kept after.
    const stanceMemory = stanceMemoryEarly;
    // The chat is the Ark animal (decision 438, `ark-chat.ts`): on the owner's own card, the read also says whether
    // they are asking about the Ark, while the server's Ark switches are on (off, its prompt is unchanged).
    const arkAsks: Promise<boolean> = service && ownsCapture && speaksAsAnimal && !isCall && !subject.trialContext
        ? arkChatAsksArk(service, {captureThread: true})
        : Promise.resolve(false);
    // Orders (`ark-orders/`, behind ark_orders and its tester list): asked only in the owner's own card thread, never on a hello,
    // a report on a step, a call, a Trial or an emergency. Off for this account, nothing below differs from before.
    // (VOICE-PARITY: a call turn only when its words alone read as an order, and never while practice-guiding.)
    // VOICE-CONTROL (the apps' `call-order-read.ts`, owner 2026-12-22): said aloud, an order is rarely a plain imperative ("hey, why don't
    // you go hide", "I think you should rest now", "go hunting"). A call turn is asked whenever its words MAY be an order (an act, a verb of
    // going or a danger word anywhere in a short sentence), and a small model then reads that one sentence (below).
    const callMayOrder = callCards && Boolean(question) && guidedFromRequest(body.guided)?.mode !== "practice";
    const callWordsOrder: PreParse | null = callMayOrder
        ? preParseOrder(question ?? "", {language: askLanguageName(body.locale), knownKind: isKindName})
        : null;
    // (A bare yes, "yeah do that", right after the animal offered to do something is asked too: the read is given what it said.)
    const callLastLine = callMayOrder
        ? (Array.isArray(body.history) ? body.history as Array<{role?: unknown; content?: unknown} | null> : [])
            .filter((turn) => turn?.role === "assistant" && typeof turn.content === "string").at(-1)?.content as string | undefined ?? null
        : null;
    const callSaysOrder = callMayOrder && (callWordsOrder !== null || mayBeOrder(question ?? "", {language: askLanguageName(body.locale)}) ||
        (Boolean(callLastLine) && saysOnlyYes(question ?? "", {language: askLanguageName(body.locale)}) &&
            mayBeOrder(callLastLine ?? "", {language: askLanguageName(body.locale), long: true})));
    const ordersGate: Promise<boolean> | null = service && viewer.userId && ownsCapture && speaksAsAnimal && subject.captureId && question &&
            !isGreeting && (!isCall || callSaysOrder) && !stepReportId && !subject.trialContext && !ASK_CRISIS_PATTERN.test(question)
        ? ordersAllowed(service, viewer.userId)
        : null;
    ordersGate?.catch(() => undefined);
    // @mention (the web-match pass, 2026-12-19; CONTRACT-MENTIONS): the cards the person tagged in this message. Read only where Orders
    // are (the owner's own card thread, a message, no hello or call), re-resolved by the database from the card ids alone (nothing the
    // client says about a tag is trusted), and told to the animal as who each tag is and whether it can be reached. Off for this account
    // (`ark_mentions`: the database answers `off`), or unreadable: no lines, the turn is what it was.
    const mentionInputs = ordersGate && question ? mentionsFromRequest(body.mentions, question) : [];
    const mentionReadPending: Promise<MentionRead | null> = mentionInputs.length > 0 && service && viewer.userId && subject.captureId && ordersGate
        ? ordersGate.then((on) => (on
            ? loadMentionRead(service as unknown as OrdersAdmin, {userId: viewer.userId as string, actorCaptureId: subject.captureId as string, mentions: mentionInputs})
            : null), () => null)
        : Promise.resolve(null);
    mentionReadPending.catch(() => undefined);
    const mentionLinesPending: Promise<string[]> = mentionReadPending.then((read) => mentionPromptLines((read?.targets ?? []).map((target) => ({
        token: target.token,
        state: target.state,
        own: target.own,
        name: target.name ?? target.kindName ?? "",
        kindName: target.kindName ?? ""
    }))), () => []);
    mentionLinesPending.catch(() => undefined);
    // ARK-AWARE (the apps' `ark-aware/chat.ts`): the animals on the person's screen (`visible_animals`, a tap's `tapped_animal_id`) re-read by the
    // database from their ids alone, and an open negotiation; only where Orders are asked and ark_aware is on for this person. None: null.
    const awarePrep: AwareChatPrep | null = ordersGate && service && viewer.userId && subject.captureId
        ? awareChatPrepare(service as never, {userId: viewer.userId, captureId: subject.captureId, query: body, ordersGate, nowMs: Date.now()})
        : null;
    awarePrep?.lines.catch(() => undefined);
    const awareSeen = Boolean(awarePrep && awarePrep.seen.length > 0);
    // The turn read's extra order lines: what is on screen, and an open negotiation.
    const awareLinesPending: Promise<string[]> = awarePrep ? awarePrep.lines.then((lines) => lines, () => [] as string[]) : Promise.resolve([] as string[]);
    // SHOWCASE (owner 2026-12-19): a build that says "showcase" draws real charts, the lesson / domain / chart chips and the choices under a
    // bare @mention (`ark-orders/mention-choices.ts`; typed chat only). A bare mention's choices carry the measured distance to that animal
    // (`ark-orders/reach.ts`): the engine's switches and the world's atlas (read once per instance, never waited on past 2.5 s), asked only
    // when the message mentions someone; off, or unreadable: the choices come without a distance.
    const showcaseAsked = speaksAsAnimal && !isCall && Array.isArray(body.supported_visuals) && body.supported_visuals.includes(SHOWCASE_VISUAL);
    const reachSwitchPending = (mentionInputs.length > 0 || awareSeen) && service ? reachSwitch(service as unknown as ReachAdmin) : null;
    const reachAtlasPending: Promise<Awaited<ReturnType<typeof reachAtlasWithin>>> | null = reachSwitchPending
        ? reachSwitchPending.then((sw) => (sw.on ? reachAtlasWithin(sw.layout) : null), () => null)
        : null;
    const reachLevelPending: Promise<number | null> | null = reachSwitchPending && service
        ? reachSwitchPending.then((sw) => reachLevelOf(service as unknown as LevelAdmin, sw, subject.captureId), () => null)
        : null;
    reachAtlasPending?.catch(() => undefined);
    reachLevelPending?.catch(() => undefined);
    // Friendship (`ark-orders/befriend.ts`): "go say hello to the crow", "make friends with the otter" are the act `befriend` only
    // while the app flag ark_befriend and the engine's ties and befriend switches are all on; asked only where Orders are, one
    // cached read a minute. Off (or unreadable), the animal's acts, the read's prompt and the words' parse are what they were.
    const befriendGate: Promise<boolean> | null = ordersGate && service
        ? ordersGate.then((on) => (on ? befriendOffered(service as unknown as BefriendAdmin) : false), () => false)
        : null;
    befriendGate?.catch(() => undefined);
    // A plain imperative ("spin 10 times", "come here") is read by its words alone (`animal-order-words.ts`): with Orders on,
    // the turn read is then not asked at all and the reply starts at once.
    const quickOrder: PreParse | null = ordersGate && question ? preParseOrder(question, {language: askLanguageName(body.locale), knownKind: isKindName}) : null;
    // AWARE-FIX (the edge's chipAct): a chip that is an order (an aware line's "Go and hide", an order hint, the next chip's order) carries its
    // act (`order_act`): the order path runs from it, and the turn read is not asked what the words meant.
    const chipAct: string | null = ordersGate ? orderActFromRequest(body.order_act) : null;
    // This animal's own acts (the will engine's, by its body, and its kind's catalog), when Orders are on: the read's order question.
    // @mention orders (the apps' `ark-orders/mentions.ts`): the tags the database answered for; with any, `follow` joins the acts and the read is told the tags.
    const orderMentionTagsPending: Promise<string[]> = mentionReadPending.then((read) => read?.targets.map((target) => target.token) ?? [], () => [] as string[]);
    orderMentionTagsPending.catch(() => undefined);
    const orderVocabularyPending: Promise<OrderVocabulary | null> = ordersGate && service && verdictSpecies
        ? Promise.all([ordersGate, speciesIdPending, befriendGate ?? Promise.resolve(false), orderMentionTagsPending, awareLinesPending]).then(([on, speciesId, befriend, tags, awareLines]) =>
            on && speciesId
                ? orderVocabularyFor(service as unknown as OrderSlugAdmin, speciesId, verdictSpecies.slug, {befriend: befriend === true, ...(tags.length > 0 || awareLines.length > 0 ? {mentions: true} : {})})
                : null
        ).catch(() => null)
        : Promise.resolve(null);
    orderVocabularyPending.catch(() => undefined);
    // VOICE-CONTROL: the call's order read, started now beside the loads (only with Orders on for this account; plain words need none).
    // It reads the kind's own acts, so "go hunting" or "play" said to a kind that hunts or plays is an order too.
    const callOrderReadPending: Promise<CallOrderRead | null> | null = isCall && callSaysOrder && ordersGate && !callWordsOrder?.confident
        ? orderVocabularyPending.then((vocabulary) => vocabulary
            ? readCallOrder({
                vocabulary,
                message: question ?? "",
                animalName: verdictSpecies?.name ?? null,
                lastAnimalLine: callLastLine
            }, {
                ask: (prompt) => askFastJSON({prompt, feature: CALL_ORDER_READ_FEATURE, timeoutMs: CALL_ORDER_READ_MS, maxTokens: 160})
            })
            : null
        ).catch(() => null)
        : null;
    // Survival world (`ark-orders/survival-talk.ts`): the person's standing plan and real present; null unless survival_flow and
    // survival_world are on for them, and then everything below is as it was.
    const survivalTalk: Promise<SurvivalTalk | null> = ordersGate && service && viewer.userId && subject.captureId
        ? ordersGate.then((on) => (on ? loadSurvivalTalk(service as never, {userId: viewer.userId as string, captureId: subject.captureId as string}) : null), () => null)
        : Promise.resolve(null);
    const startKindVerdict = (verdictSpecies: NonNullable<typeof basePacket.species>, orderAsk: Promise<OrderVocabulary | null> | null) => Promise.all([
            companionPending,
            // Started with the record (heldStancesEarly); the same read.
            stanceMemory && heldStancesEarly
                ? speciesIdPending.then((speciesId) => (speciesId ? heldStancesEarly : []))
                : Promise.resolve([]),
            // The angles this reader has already heard from this animal (`angle.ts`).
            speciesIdPending.then((speciesId) => (speciesId && viewer.userId && service ? loadAnglesHeard(service, viewer.userId, speciesId) : [])),
            arkAsks,
            orderAsk ?? Promise.resolve(null),
            orderAsk ? orderMentionTagsPending : Promise.resolve([] as string[]),
            orderAsk ? awareLinesPending : Promise.resolve([] as string[]),
            orderAsk ? survivalTalk.then((talk) => (talk ? planReadLines(talk) : []), () => [] as string[]) : Promise.resolve([] as string[])
        ]).then(
            ([companion, held, heard, askArk, vocabulary, mentionTags, awareLines, planLines]) => requestAskTurnRead({
                key: verdictKey!,
                input: {
                    animalName: verdictSpecies.name,
                    scientificName: verdictSpecies.scientificName,
                    powerName: verdictSpecies.power?.principleName ?? verdictSpecies.newLesson?.word ?? null,
                    coreLesson: verdictSpecies.power?.coreLesson ?? verdictSpecies.newLesson?.sentence ?? null,
                    principleExpression: verdictSpecies.power?.principleExpression ?? null,
                    shortMotto: verdictSpecies.power?.shortMotto ?? null,
                    biologicalBasis: verdictSpecies.power?.biologicalBasis ?? null,
                    applicationExample: verdictSpecies.power?.applicationExample ?? null,
                    adviceStyle: companion?.voice?.advice_style ?? null,
                    // Only a real voice card's lens: the stand-in card has no first question.
                    stance: companion?.voice?.first_question ? companion.voice.stance : null,
                    firstQuestion: companion?.voice?.first_question ?? null,
                    message: question!,
                    history,
                    held,
                    facets: askRecordFacets(verdictSpecies),
                    heard,
                    ...(askArk ? {askArk: true} : {}),
                    // (Whether they want to hear about this one animal itself: it then answers about the Ark and nothing else, `arkOnlyTurn`.)
                    ...(ownsCapture && subject.captureId ? {askYou: true} : {}),
                    // Orders: the read also says whether they are telling the animal to do something (its own acts, its places).
                    ...(vocabulary ? {order: withPlanLines(orderAskFor(vocabulary, mentionTags, awareLines)!, planLines)} : {})
                }
            }).then((read) => {
                const verdict = read?.verdict ?? null;
                if (verdict && verdict.kind !== "idea" && stanceMemory) {
                    void speciesIdPending.then((speciesId) => (speciesId ? rememberAskStance(speciesId, verdict, stanceMemory.source) : undefined));
                }
                return read;
            }),
            () => null
        // A failure inside the read (not only in the loads) is no verdict, never
        // a rejection nobody awaits.
        ).catch(() => null);
    // Not for small talk by its words: a hello has no side to take, and the
    // turn never waits for it.
    const canReadKind = Boolean(verdictKey && askKindVerdictEnabled() && speaksAsAnimal && verdictSpecies && question &&
            !isVisit && !isCall && !stepReportId && !subject.trialContext && !ASK_CRISIS_PATTERN.test(question));
    // (ARK-AWARE: with animals on screen the read is always asked: it is what says which one the person means.)
    const skipsRead = Boolean((chipAct || quickOrder?.confident && !awareSeen) && ordersGate && mentionInputs.length === 0);
    // Not for small talk by its words: a hello has no side to take, and the turn never waits for it (`turn-reads.ts`).
    // A plain imperative ("stay home") can be a standing plan: for a survival person it is read for that beside the reply.
    // Off switch: SURVIVAL_PLAN_PLAIN_READ=off.
    const {kindVerdict: firstRead, planRead} = startTurnReads({
        canRead: canReadKind,
        smallTalk,
        skipsRead,
        chip: Boolean(chipAct),
        ordersGate,
        survivalTalk,
        plainReadOn: survivalPlainReadOn(process.env.SURVIVAL_PLAN_PLAIN_READ),
        start: (withOrders) => startKindVerdict(verdictSpecies!, withOrders ? orderVocabularyPending : null)
    });
    // The owner, 26 December: "keep getting failures, need to make this 100% robust" (the apps' `typed-order-read.ts`). A typed message is
    // asked the call's small question too, beside its turn read, and `kindVerdict` is both answers put together. A bare "yes" to what the
    // animal offered to do is asked as well: it has no turn read of its own.
    const typedLastLine = ordersGate && !isCall ? history.filter((turn) => turn.role === "assistant").at(-1)?.content ?? null : null;
    const typedYes = Boolean(typedLastLine) && saysOnlyYes(question ?? "", {language: askLanguageName(body.locale)}) &&
        mayBeOrder(typedLastLine ?? "", {language: askLanguageName(body.locale), long: true});
    const typedOrderRead: Promise<CallOrderRead | null> | null = ordersGate && !isCall && !chipAct && !skipsRead &&
            (canReadKind && !smallTalk && asksTypedOrder(question ?? "") || typedYes)
        ? orderVocabularyPending.then((vocabulary) => vocabulary
            ? readTypedOrder({
                vocabulary,
                message: question ?? "",
                animalName: verdictSpecies?.name ?? null,
                lastAnimalLine: typedLastLine
            }, {
                ask: (prompt) => askFastJSON({prompt, feature: TYPED_ORDER_READ_FEATURE, timeoutMs: TYPED_ORDER_READ_MS, maxTokens: 160})
            })
            : null
        ).catch(() => null)
        : null;
    let typedOrderNote: {from: string; second: string} | null = null;
    const kindVerdict = typedOrderRead && canReadKind && !smallTalk
        ? readWithTypedOrder(
            firstRead,
            typedOrderRead,
            question ?? "",
            typedYes || mayBeOrder(question ?? "", {language: askLanguageName(body.locale)}),
            (from, said) => {
                typedOrderNote = {from, second: said};
            }
        )
        : firstRead;
    // With a call that can still earn something, the small model is asked beside the turn read whether these words are advice from the animal's
    // lesson: only words of their own, never a tap, a report, small talk or a bare order nobody reads first.
    const helpTurn: HelpTurn | null = ownsCapture && speaksAsAnimal && verdictSpecies && question && !preparing
        ? startHelpTurn({
            call: helpCallPending,
            lesson: helpQualitiesPending.then((qualities) => (verdictSpecies.power
                ? {
                    animal: verdictSpecies.name,
                    title: verdictSpecies.power.principleName ?? null,
                    lesson: verdictSpecies.power.coreLesson ?? null,
                    motto: verdictSpecies.power.shortMotto ?? null,
                    principles: [verdictSpecies.power.principleExpression, verdictSpecies.power.biologicalBasis].flatMap((one) => one ?? []),
                    qualities
                }
                : null)),
            message: question,
            history,
            judged: mayHoldAdvice(question, !stepReportId && !smallTalk && !skipsRead && !wordsWereTapped(body)),
            ask: (prompt) => (verdictKey ? requestAskSmallJSON({key: verdictKey, prompt, feature: HELP_ADVICE_FEATURE, timeoutMs: HELP_ADVICE_MS, maxTokens: HELP_ADVICE_TOKENS}) : Promise.resolve(null))
        })
        : null;
    // A Trial question is grounded on that Trial and kept there.
    const aboutTrial = Boolean(subject.trialContext);
    // The owner's turn: the bond, and (personalisation on, not a Trial) the
    // companion loop. Anything that fails leaves the animal without it.
    const ownerSpeciesIdPending = speciesIdPending.then((speciesId) => (ownsCapture && viewer.userId ? speciesId : null));
    const followUpsOn = personalise && settings.followUpsEnabled;
    // Its Trials and qualities, its taxonomy; on a visit, what it may say
    // about its owner; for the owner, a check-in they asked for (on the first
    // thing they say) and who visited (in the hello or the first reply).
    const animalOwnerId = card?.ownerId ?? viewer.userId;
    const ownerTalksFirst = isGreeting || history.filter((turn) => turn.role === "assistant").length <= 1;
    // The owner's own one-to-one chat draws the Warmup and Trials cards when it
    // says so (`supported_visuals: ["step", "card"]`), as the 3.2 apps do, and
    // the debate card when it also says "debate" (3.2 Debates). Never a
    // visitor, a call or a Trial thread; groups have their own route.
    const advertised = Array.isArray(body.supported_visuals) ? body.supported_visuals : [];
    // (Its page has a new lesson its data does not have yet: no Warmup, Trial or cards of the old one, `old-lesson.ts`.)
    const oldLessonHidden = basePacket.species?.oldLessonHidden === true;
    const cards = speaksAsAnimal && ownsCapture && !isCall && !aboutTrial && !oldLessonHidden && advertised.includes("card");
    // 3.4 C34-TALK: debates are hidden, so no offer is made unless animal_chat_config.debate_offers
    // turns them back on, whatever the build says it draws (a 3.3 build still says "debate").
    // A missing column, or no way to read it, is off.
    const debateOffersOn = ((await routingConfigPending?.catch(() => null)) ?? DEFAULT_CHAT_ROUTING).debateOffers;
    const {debateCards, callDebates} = debateSurfaces({
        cards,
        ownerCall: speaksAsAnimal && ownsCapture && isCall,
        advertised,
        debateOffers: debateOffersOn
    });
    // Rich answers (docs/rich-chat/SPEC.md, section 1): a client that draws
    // headings, tables and text diagrams says "rich", with how many monospace
    // characters fit across its reply column. One-to-one replies only: never
    // a call or a Trial thread (groups and debates have their own routes).
    const rich = speaksAsAnimal && !isCall && !aboutTrial && advertised.includes("rich")
        ? {columns: askRichColumns(body.text_columns)}
        : null;
    // A call whose request says "debate" (SPEC section 6): the spoken offer,
    // and a yes handed to the chat (`done.debate_request`); gated above (`callDebates`).
    // The animal may offer a debate once for a problem, from the first problem
    // (Debates v2), never in a crisis; `debate_chat_state` is read with the
    // owner's loop.
    const debateStateAsked = (debateCards || callDebates) && personalise && !isGreeting &&
        settings.suggestSteps !== false && !ASK_CRISIS_PATTERN.test(question ?? "") &&
        (callDebates || !conversationOffersDebate(sentHistory));
    // Everything else the prompt needs, in one round beside the companion read:
    // the memory and the quantiles at once, the owner's and the species'
    // reads as soon as the canonical species is known. Before, these were two
    // rounds, one after the other. A hello's daily cap is read here too, unless
    // another animal sent them (referral_id), which the loop below decides.
    const referralRequested = typeof body.referral_id === "string" && UUID_PATTERN.test(body.referral_id.trim());
    // 3.4 C34-TALK (`next.ts`): a build that draws the one "what's next" chip says "next" (one-to-one, never a
    // call); only then is the rule in its prompt and `done.next` sent. The offers they let pass with this
    // animal lately are never made again; a missing table (the migration not applied) reads as none.
    const nextAsked = speaksAsAnimal && !isCall && advertised.includes("next");
    // (SNAP-ROBUST: and how they take the animal's picture offers, "see": muted after 3 let pass in a day. SHOWCASE: and whether
    // today's few feature offers are made.)
    const nextEventsPending: Promise<{letPass: NextType[]; seeLikes: boolean; capped?: boolean}> = nextAsked && viewer.userId && service
        ? speciesIdPending.then((id) => (id ? loadNextTaste(service, viewer.userId!, id) : {letPass: [] as NextType[], seeLikes: false}), () => ({letPass: [] as NextType[], seeLikes: false}))
        : Promise.resolve({letPass: [] as NextType[], seeLikes: false});
    nextEventsPending.catch(() => undefined);
    // SHOWCASE: the lesson's own stored chart, read only for a build that draws real charts (one small read; the other charts come
    // from rows the turn already holds).
    const lessonChartDataPending: Promise<{visualization: unknown; dynamics: Record<string, unknown> | null}> = showcaseAsked && service
        ? speciesIdPending.then((id) => (id ? loadLessonChartData(service, id) : {visualization: null, dynamics: null}), () => ({visualization: null, dynamics: null}))
        : Promise.resolve({visualization: null, dynamics: null});
    lessonChartDataPending.catch(() => undefined);
    // Today's Ark story this animal already sent them, for a hello to pick up; only in the owner's own card thread.
    const arkStoryPending: Promise<ArkStoryToday | null> = personalise && ownsCapture && !isCall && !aboutTrial && subject.captureId &&
            viewer.userId && service
        ? loadArkStoryToday(service, {userId: viewer.userId, captureId: subject.captureId, now: askedAt})
        : Promise.resolve(null);
    arkStoryPending.catch(() => undefined);
    // CHAT-MIND (`chat-mind.ts`, the apps' `_shared/chat-mind.ts`; web-match 2026-12-19): how this person likes to talk, in ONE rpc beside these
    // reads, and the gate (null = chat_mind off for them: the database answers NULL while the app flags `chat_mind` / `chat_mind_testers_only`
    // keep them out, and the turn is exactly what it was). Typed turns and hellos only: not a call, not a Trial thread. Fails quiet (no lines).
    const mindPending: Promise<ChatMind | null> = personalise && speaksAsAnimal && !isCall && !aboutTrial && viewer.userId && service
        ? speciesIdPending.then((id) => (id ? loadChatMind(service as unknown as Parameters<typeof loadChatMind>[0], viewer.userId as string) : null), () => null)
        : Promise.resolve(null);
    mindPending.catch(() => undefined);
    // Ark snaps (`ark-snap.ts`, the edge's own): a fresh real still of this card's own Ark animal, in the owner's own
    // card thread, for a client that draws one ("snap"). The SQL holds the switch, the tester list and the 3 hours.
    // SNAP-FIX (owner 2026-12-19): on a voice call too (a client that draws it on the call screen says "snap" there): one read beside the
    // others, no model call.
    const arkSnapPending: Promise<ArkSnapOffer | null> = speaksAsAnimal && ownsCapture && !aboutTrial && subject.captureId &&
            viewer.userId && service && advertised.includes(ARK_SNAP_VISUAL)
        ? reads("ark_snap", () => loadArkSnapOffer(service, {userId: viewer.userId!, captureId: subject.captureId!}))
        : Promise.resolve(null);
    arkSnapPending.catch(() => undefined);
    // SURVIVAL-ODDS: hunters can reach its own animal now and a Trial today would count: the Trial is then the one next thing, with the
    // real numbers (`voyage_danger_offer_v1`, service role). One read beside the others, no model call; a failure is no offer.
    const arkDangerPending: Promise<ArkDangerOffer | null> = !preparing && !basePacket.species?.oldLessonHidden && speaksAsAnimal && ownsCapture && !aboutTrial && subject.captureId && viewer.userId && service
        ? loadArkDangerOffer(service as unknown as Parameters<typeof loadArkDangerOffer>[0], {userId: viewer.userId, captureId: subject.captureId})
        : Promise.resolve(null);
    arkDangerPending.catch(() => undefined);
    // A fresh still at the chat's start (a hello, or the first reply) when the newest is over 30 min old: never waited
    // on (the SQL keeps it to one per animal per 30 min).
    void arkSnapPending.then((offer) => {
        if (service && !preparing && viewer.userId && subject.captureId && arkSnapAutoRequest(offer, {greeting: isGreeting, history: sentHistory.map((turn) => ({role: String(turn.role ?? "")}))})) {
            return requestArkSnap(service, {userId: viewer.userId, captureId: subject.captureId, source: "chat"});
        }
    }).catch(() => undefined);
    // SHOWCASE (`ark-showcase.ts`, owner 2026-12-18): a hello carries the animal's photo unless this chat sent one in the
    // last 3 hours. The thread the server keeps says whether one went out; a small model reads whether their message is a
    // hello, in any language (the app's own hello needs no read). Both start with the offer, only when there is one.
    const arkThreadPending: Promise<ArkThreadFacts | null> = service && viewer.userId && subject.captureId
        ? arkSnapPending.then((offer) => (offer ? reads("ark_thread", () => loadArkThreadFacts(service, {userId: viewer.userId!, captureId: subject.captureId!, now: askedAt})) : null)).catch(() => null)
        : Promise.resolve(null);
    const arkSentHistory = sentHistory.map((turn) => ({role: String(turn.role ?? ""), content: turn.content ?? ""}));
    const arkHelloPending: Promise<boolean | null> = Promise.all([arkSnapPending, arkThreadPending]).then(async ([offer, thread]) => {
        const readerKey = claudeAskKey();
        // (Never on a call: no extra model call there; a call turn is no hello.)
        if (!offer || !readerKey || isGreeting || isCall || stepReportId || !question || question.length > GREETING_READ_MAX_CHARS) return null;
        if (arkSnapSentLately(thread, arkSentHistory, settings.historySync)) return null;
        return await requestGreetingCheck({apiKey: readerKey, model: askVerdictModel(), message: question, timeoutMs: 2_000});
    }).catch(() => null);
    arkHelloPending.catch(() => undefined);
    // The chat is the Ark animal (`ark-chat.ts`): the edge's Ark reads for the owner's own turn, started beside the
    // loop (the same rule as the revisions: personalisation on, not a Trial, not a call). A question's kin facts
    // wait for the turn read.
    const arkReadsPending = ownerSpeciesIdPending.then((ownerSpeciesId) =>
        // (FABLE-AWARENESS: a call that is not an order reads its Ark animal too, as a call: `ark-chat.ts` then reads only the self
        // facts and what happened lately, and gives the call's short lines.)
        ownerSpeciesId && viewer.userId && service && personalise && !aboutTrial
            ? startArkChatReads(service, {
                userId: viewer.userId,
                speciesProfileId: ownerSpeciesId,
                captureId: subject.captureId ?? null,
                greeting: isGreeting,
                call: isCall && !callSaysOrder,
                ...(shelf ? {keep: reads} : {})
            }, smallTalk ? null : kindVerdict, ordersGate)
            : null
    );
    const ownerPending: Promise<OwnerCompanion | null> = ownerSpeciesIdPending.then((ownerSpeciesId) =>
        ownerSpeciesId && viewer.userId
            ? reads(`owner:${stepReportId}:${debateStateAsked}`, () => loadOwnerCompanion({
                userId: viewer.userId!,
                speciesProfileId: ownerSpeciesId,
                loopOn: personalise && !aboutTrial,
                // "I did it": the report on the open step, already attached.
                stepReportId,
                debateState: debateStateAsked
            }))
                .catch(() => null as OwnerCompanion | null)
            : (null as OwnerCompanion | null)
    );
    // The new Talk (`talk-chat.ts`), for a page that says it draws it, on their own card, never in a Trial thread: whether they are let in,
    // and where they are with this lesson. Null for everybody else: the prompt and the answer are then what they were.
    const talkReader = viewer.client;
    const talkPending: Promise<TalkChat | null> = service && talkReader && viewer.userId && ownsCapture && subject.captureId && speaksAsAnimal && !aboutTrial &&
            saysTalkChat(body.supported_visuals)
        ? reads("talk", () => loadTalkChat(service, () => talkReader, {userId: viewer.userId!, captureId: subject.captureId!}))
        : Promise.resolve(null);
    // They tell their Warmup's result and missed something: which question, and what is right (`warmup-missed.ts`), for the animal alone.
    // Read with the server's own key, beside the other reads, only for a line that reads like the page's result.
    const warmupMissedPending: Promise<WarmupMiss[]> = service && personalise && !aboutTrial && !isGreeting && !isCall && !stepReportId
        ? ownerSpeciesIdPending.then((ownerSpeciesId) =>
            ownerSpeciesId && viewer.userId
                ? loadWarmupMisses(service, {userId: viewer.userId, speciesProfileId: ownerSpeciesId, message: question ?? "", now: askedAt})
                : []
        ).catch(() => [])
        : Promise.resolve([]);
    // Wild kinds it may send them to when none of theirs fits: only for something real they brought, with few animals of their own.
    const talkWildPending: Promise<TalkWildAnimal[]> = personalise && !isGreeting && !isCall
        ? Promise.all([talkPending, ownerPending, kindVerdict, speciesIdPending]).then(([talk, owner, read, speciesId]) =>
            talk && service && viewer.userId && owner?.loop && owner.loop.roster.length <= TALK_WILD_ROSTER_MAX &&
                isDeepTurn(read?.kind ?? null) && !read?.safety && !read?.sensitive
                ? loadTalkWild(service, {userId: viewer.userId, words: question ?? "", exclude: speciesId})
                : []
        ).catch(() => [])
        : Promise.resolve([]);
    const [memory, companion, quantiles, owner, extras, ownerContext, dueFollowUp, visitorNotes, ownStories, holdsSpecies, greetingTaken, arkRevisions] =
        await Promise.all([
            speaksAsAnimal && personalise ? reads("memory", () => loadAskMemory(viewer.userId)) : Promise.resolve([]),
            companionPending,
            // The persona's bands are cut on the live catalogue's spread.
            speaksAsAnimal ? loadAskStatQuantiles() : Promise.resolve(null),
            ownerPending,
            speciesIdPending.then((speciesId) => (speciesId ? reads("extras", () => loadAskRecordExtras(speciesId)) : null)),
            speciesIdPending.then((speciesId) =>
                isVisit && speciesId && card && viewer.userId
                    ? reads("owner_context", () => loadAskOwnerContext({viewerId: viewer.userId!, ownerId: card.ownerId, speciesProfileId: speciesId}))
                    : null
            ),
            ownerSpeciesIdPending.then((ownerSpeciesId) =>
                ownerSpeciesId && viewer.userId && followUpsOn && !history.some((turn) => turn.role === "user") && !aboutTrial
                    ? reads("follow_up", () => loadAskDueFollowUp(viewer.userId!, ownerSpeciesId))
                    : null
            ),
            ownerSpeciesIdPending.then((ownerSpeciesId) =>
                ownerSpeciesId && viewer.userId && askVisitorNotesEnabled() && ownerTalksFirst
                    ? reads("visitor_notes", () => loadAskPendingVisitorNotes(viewer.userId!, ownerSpeciesId))
                    : []
            ),
            speciesIdPending.then((speciesId) => (speciesId && animalOwnerId ? reads("own_stories", () => loadAskOwnStories(animalOwnerId, speciesId)) : [])),
            // A species with no card: whether they hold a live card of it (a public chat when not).
            !speaksAsAnimal || subject.captureId || aboutTrial
                ? Promise.resolve(null as boolean | null)
                : !viewer.userId
                ? Promise.resolve(false as boolean | null)
                : speciesIdPending.then((speciesId) => (speciesId ? reads("holds", () => holdsLiveCard(viewer.userId!, speciesId)) : null)),
            isGreeting && !referralRequested ? takeAskGreeting(request, viewer) : Promise.resolve(null as boolean | null),
            // Life sim (docs/life-sim/CONTRACT.md section 4; the apps' edge 5a1ff095): what
            // changed since this animal last spoke, for it to mention once. Read beside the
            // loop; it never fails a turn. Not on a call, where the loop is context only.
            ownerSpeciesIdPending.then((ownerSpeciesId) =>
                ownerSpeciesId && viewer.userId && service && personalise && !aboutTrial && !isCall
                    ? loadUnmentionedRevisions(service, {userId: viewer.userId, speciesProfileId: ownerSpeciesId})
                    : [] as ArkRevisionMention[]
            )
        ]);
    const speciesId = speaksAsAnimal ? companion?.speciesProfileId ?? null : null;
    const ownerSpeciesId = ownsCapture && viewer.userId ? speciesId : null;
    // A public species chat (SPEC section 4): nobody's card, and nothing of theirs to set or offer.
    const publicChat = speaksAsAnimal && !subject.captureId && !aboutTrial && !isVisit && holdsSpecies === false;
    // Web only (2026-11-01): there too the animal may set one step, which the
    // chat shows with the app as the way to take it on. Nothing is saved.
    // ASK_PUBLIC_STEPS=off turns it off.
    // Only for a client that draws it ("step" in supported_visuals, as the 3.2
    // apps send it; the web chat says it on every one-to-one turn).
    const publicSteps = publicChat && advertised.includes("step") && !isCall && !isGreeting && !pageSummary && process.env.ASK_PUBLIC_STEPS !== "off"
        && (!viewer.signedIn || settings.suggestSteps !== false);
    const loop = owner?.loop ?? null;
    const talkRead = await talkPending;
    const talk = talkRead && basePacket.species?.oldLessonHidden ? {...talkRead, lesson: null} : talkRead;
    const talkWild = loop && talk ? await talkWildPending : [];
    const warmupMissed = loop ? await warmupMissedPending : [];
    const mayOfferWarmup = () => !oldLessonHidden && settings.suggestSteps !== false && companionWarmup({
        ownerProgress: owner?.progress ?? {},
        daysTalked: 0,
        offeredInConversation: conversationOffersWarmup(sentHistory)
    }).may_offer;
    // The Warmup's questions, read as the reader (get_species_training: never the answers).
    const readVoiceQuiz = (reader: NonNullable<typeof viewer.client>, id: string) =>
        reads("voice_quiz", () => Promise.resolve(reader.rpc("get_species_training", {p_species_profile_id: id}))).catch(() => null);
    // CALL-FAST: `call_prepare` ends here. Nothing above asked a model, took a message or wrote anything.
    if (preparing) {
        if (!isCall || !shelf) return askJson({prepared: false}, 200);
        if (callCards && loop && ownerSpeciesId && viewer.client && mayOfferWarmup()) void readVoiceQuiz(viewer.client, ownerSpeciesId);
        const voiceRows = callVoiceKeys() && service && companion?.speciesProfileId
            ? reads("voice", () => loadCallVoiceRows(service, {speciesProfileId: companion.speciesProfileId!, animalName: basePacket.species?.name ?? "", stats: companion.stats ?? null})).catch(() => null)
            : null;
        await Promise.all([arkReadsPending, arkThreadPending]).catch(() => undefined);
        await Promise.race([shelf.settled(), new Promise((resolve) => setTimeout(resolve, 6_000))]);
        return askJson(await callPrepareAnswer({voiceKey: (await voiceRows)?.voiceKey ?? null, locale: body.locale, wantsHum: body.wants_hum === true}), 200);
    }
    if (shelf) console.info("[ask-animaldex] call shelf", JSON.stringify({found: shelf.found, of: shelf.size, age_ms: shelf.age}));
    // An answer to its Warmup changes what was read, however the turn ends; a turn answered in one piece takes the reads with it.
    if (body.mode === "complete" || parseWarmupVoice(body.warmup_voice)) dropShelf();
    // 3.2 Debates: whether the offer may be made in this reply, and on a call whether a yes may be handed over.
    const debate = owner?.debate ?? NO_DEBATE;
    // Another of their animals sent them here about something not yet taken up.
    const referral = loop?.state?.referral ?? null;
    // How the animal talks is read from each message, as in the apps since
    // 2026-10-28; a Trial thread is training, as the apps force it.
    const mode = aboutTrial ? "training" as const : "auto" as const;
    // The site's language, else the one their message settles, else the thread's (reply-language.ts): never the place an animal lives in
    // (app 2026-12-19: an Arabic speaker on an English app got Hebrew replies from the place the animal was met).
    const replyLanguage = resolveReplyLanguage({localeName: askLanguageName(body.locale), message: question ?? "", history});
    const languageName = replyLanguage.name;
    const languageScript = replyLanguage.script;
    const languageFromMessage = replyLanguage.source === "message" || replyLanguage.source === "thread";

    // On a visit: what it may say about its owner, and whether it passes the
    // visit on (the visitor has been told, by a fixed line in their language).
    const visitorContext = isVisit ? ownerContext ?? {has_spoken: false, journey: null} : null;
    const ownerName = typeof visitorContext?.owner_name === "string" ? visitorContext.owner_name.trim() : "";
    const relay = isVisit && askVisitorNotesEnabled() && speciesId && card && viewer.userId && ownerName
        ? await resolveAskVisitorRelay({visitorId: viewer.userId, ownerId: card.ownerId, speciesProfileId: speciesId, history})
        : null;
    const relayOn = Boolean(relay && !relay.blocked);
    // Not told yet: this answer tells them, and what they say now stays here.
    const visitorNotice = relayOn && relay && !relay.noticed ? askVisitorNoticeText(languageName, ownerName) : null;
    const relayThisTurn = relayOn && Boolean(relay?.noticed) && !isGreeting;

    // A streamed small-talk turn, and a call's (safety_crisis_everywhere), reads
    // its crisis check at the stream, where its reply's model starts beside it (below).
    const deferCrisis = (smallTalk || isCall && safety.on.has("safety_crisis_everywhere")) && body.mode !== "complete";
    // Every other typed turn: nothing is answered before the crisis check says
    // no, as in the apps' function. Until 2026-11-07 the web read it only for
    // the age gate and the limit, and answered an emergency in the animal's voice.
    if (!isGreeting && !deferCrisis) {
        const crisis = await crisisFor();
        if (crisis.crisis) return await crisisResponse(crisis);
    }
    // What the turn is (`turn-kind.ts`): the verdict's read; none when it failed.
    // Its kind's verdict is used only when nobody is hurting them. Small talk
    // by its words does not wait: it is chat, with no side to take.
    const messageRead = smallTalk ? null : await kindVerdict;
    // Advice for an animal that asked for help: what the judge has said by now, and not a moment longer. It fits: paid at once, beside the
    // reply, and the turn is a short answer about the animal itself.
    const helpQuiet = messageRead?.safety === true || messageRead?.sensitive === true ||
        (loop?.state?.focus as {sensitive?: boolean} | null | undefined)?.sensitive === true;
    const help = await helpNow(helpTurn, helpQuiet);
    const helpPaying = help.advice && help.call && !isCall && service && viewer.userId
        ? payHelpAdvice(service, {userId: viewer.userId, call: help.call})
        : null;
    const adviceDone = async (): Promise<Record<string, unknown>> => service && viewer.userId
        ? helpAdviceDone(service, {userId: viewer.userId, turn: helpTurn, paying: helpPaying, call: isCall, quiet: helpQuiet}).catch(() => ({}))
        : {};
    const turnRead = help.advice ? adviceTurnRead(messageRead) : messageRead;
    // 3.4 C34-TALK: the read's own words, never a word list's guess. Its kind is only the take's shape and an
    // admin label; the model is picked by its depth (light: a line back; full, or no read: the deep model).
    const turnKind: TurnKind | null = isGreeting ? null : smallTalk ? "chat" : turnRead?.kind ?? null;
    const turnDepth: AskTurnDepth | null = isGreeting ? null : smallTalk ? "light" : turnRead?.depth ?? null;
    const verdictForPrompt = turnRead?.verdict && !turnRead.safety ? turnRead.verdict : null;
    // The behaviour the take is built on, for the chip under the reply (SPEC 3.3).
    const chosenAngle = isDeepTurn(turnKind) ? verdictForPrompt?.latch ?? null : null;
    const clientAngle = angleForClient(chosenAngle, speciesId);
    // After a take on an idea or a decision, the debate offer is a second opinion.
    const secondOpinion = turnKind === "idea" || turnKind === "decision";
    // Teen mode: nothing sensitive reaches the prompt.
    const promptMemory = teen ? memory.filter((fact) => teenMemoryAllowed(fact.fact)) : memory;

    // The Ark's lines (`ark-chat.ts`, the edge's order after the revisions): the step's, the card's own Ark animal,
    // the hello's meal or its kin, or its kin when they ask about the Ark. Only with the loop, as the edge.
    const arkReads = await arkReadsPending;
    // Orders: this animal's own acts (resolved beside the turn read; null when they are off for this account).
    const orderVocabulary = ordersGate && await ordersGate.catch(() => false) ? await orderVocabularyPending : null;
    const survival = orderVocabulary ? await survivalTalk.catch(() => null) : null;
    // Friendship: whether `befriend` is one of its acts this turn (the same answer the vocabulary was built with).
    const orderBefriend = orderVocabulary && befriendGate ? await befriendGate.catch(() => false) : false;
    // @mention orders: what the database answered for the mentioned cards, and (the engine's `order_reach` on) the measured distance to a
    // `here` target; off or unreadable, the order is judged on the zone rule (`too_far_away`), as the edge does.
    const orderMentionRead = ordersGate && orderVocabulary ? await mentionReadPending.catch(() => null) : null;
    const orderReachAtlas = (orderMentionRead || (awareSeen && orderVocabulary)) && reachAtlasPending ? await reachAtlasPending.catch(() => null) : null;
    const orderReachLevel = orderReachAtlas && reachLevelPending ? await reachLevelPending.catch(() => null) : null;
    const orderMentions = orderMentionRead
        ? {
            read: orderMentionRead,
            reachOf: orderReachAtlas
                ? (target: OrderMentionTarget) => {
                    const ends = orderReachEnds(orderMentionRead, target);
                    return ends ? measureReach(orderReachAtlas, ends.from, ends.to, orderReachLevel) : null;
                }
                : null
        }
        : null;
    const arkChat: ArkChatLines | null = loop && arkReads && service && viewer.userId && ownerSpeciesId
        ? await arkChatPromptLines(service, arkReads, {
            userId: viewer.userId,
            speciesProfileId: ownerSpeciesId,
            captureId: subject.captureId ?? null,
            greeting: isGreeting,
            call: isCall && !callSaysOrder,
            // A hello the model writes: another animal sent them, or the day's free hello was taken.
            speaks: Boolean(referral || greetingTaken === true),
            focusSensitive: (loop.state?.focus as {sensitive?: boolean} | null | undefined)?.sensitive === true,
            read: turnRead
                ? {...(turnRead.ark ? {ark: true as const} : {}), safety: turnRead.safety, ...(turnRead.order ? {order: turnRead.order} : {}), ...(turnRead.coax ? {coax: turnRead.coax} : {}), ...(turnRead.plan ? {plan: turnRead.plan} : {}), depth: turnRead.depth ?? null}
                : null,
            now: askedAt,
            visuals: body.supported_visuals,
            // Orders (`ark-orders/`): only with the gate on for this account, in the owner's own card thread.
            ...(ordersGate && orderVocabulary
                ? {orders: {vocabulary: orderVocabulary, message: question ?? "", language: languageName, names: [card?.nickname, basePacket.species?.name], requestId: rate?.requestId ?? resolveAskRequestId(body.requestId) ?? crypto.randomUUID(), ...(isCall ? {callRead: callOrderReadPending} : {}), ...(typedOrderRead && (!smallTalk || typedYes) ? {typedRead: typedOrderRead} : {}), ...(chipAct ? {chipAct} : {}), ...(orderBefriend ? {befriend: true} : {}), ...(orderMentions ? {mentions: orderMentions} : {}), ...(awarePrep ? {aware: {prep: awarePrep, atlas: orderReachAtlas, level: orderReachLevel}} : {}), ...(survival ? {survival: {talk: survival, planRead}} : {})}}
                : {})
        }).catch(() => null)
        : null;

    // Its nature, its day, and the moment they met.
    const species = basePacket.species
        ? {
            ...basePacket.species,
            ...(extras ? {...(oldLessonHidden ? {} : {trials: extras.trials, qualities: extras.qualities}), bestTimeOfDay: extras.bestTimeOfDay} : {})
        }
        : null;
    const nature = speaksAsAnimal && species
        ? askAnimalNatureFor({
            animalName: species.name,
            taxonomy: extras?.taxonomy ?? null,
            stats: companion?.stats ?? null,
            fieldGuide: {
                species_spotlight: species.summary,
                signature_traits: species.identification,
                interesting_facts: species.interestingFacts,
                typical_habitat: species.habitat,
                sleep_pattern: species.sleepPattern,
                predators_summary: species.predators,
                lifespan_estimate: species.lifespan,
                best_time_of_day: species.bestTimeOfDay ?? null,
                diet_summary: species.diet
            },
            intellect: askPersonaDials({stats: companion?.stats ?? null, dynamics: null, voice: null, quantiles}).intellect,
            card: companion?.voice.nature ?? null
        })
        : null;
    const rightNow = nature
        ? askRightNowLine({nature, utcOffsetMinutes: resolveUtcOffset(body.utc_offset_minutes), latitude: card?.latitude ?? null})
        : null;
    const howYouMet = card ? askHowYouMetLine(card.moment, {forVisitor: isVisit, utcOffsetMinutes: resolveUtcOffset(body.utc_offset_minutes)}) : null;

    // The stats and System Dynamics rhythm as conversational dials: how hard
    // it thinks, who steers, how fast it types.
    const persona = speaksAsAnimal && companion
        ? askPersonaDials({
            stats: companion.stats,
            dynamics: species?.systemDynamics?.frequency ?? null,
            voice: companion.voice,
            quantiles
        })
        : null;
    // How long this reply should be, and whether a story is the animal's to
    // tell: from its character, the relationship and what it has told. The
    // animal matches the size of what was said; a short reply has no room
    // for a story.
    const orderOnly = arkChat?.orderOnly === true;
    // Orders: what the turn's timing line keeps (the order, its decision, how big the read's order question was).
    const orderTimingNotes: Record<string, unknown> = {
        ...(arkChat?.orderNotes ?? {}),
        ...(typedOrderNote ? {typed_order: typedOrderNote} : {}),
        ...(orderVocabulary && turnRead ? {order_prompt: {acts: orderVocabulary.ids.length, chars: askOrderPromptLines(orderAskFor(orderVocabulary)!).join("\n").length}} : {}),
        ...(talk ? {talk: {story_untold: talk.lesson?.story === false, wild: talkWild.length}} : {}),
        ...(warmupMissed.length > 0 ? {warmup_missed: warmupMissed.length} : {}),
        ...(help.said !== "none" ? {help: {kind: help.call?.kind ?? null, said: help.said}} : {}),
        ...(pageSummary ? {page_summary: true} : {})
    };
    const orderTimingFields = Object.keys(orderTimingNotes).length > 0 ? {notes: orderTimingNotes} : {};
    const talkPrompt: TalkPrompt | null = talk ? {trialWord: trialWord(languageName), storyUntold: talk.lesson?.story === false} : null;
    const lengthTier = askReplyLengthFor({message: question ?? "", mode, history, turnKind, depth: turnDepth, ...(orderOnly ? {orderOnly: true} : {})});
    const thisReply = isGreeting
        ? null
        : isCall
        ? [talk ? TALK_CALL_REPLY_LINE : CALL_REPLY_LINE]
        // (A summary has its own lines, the last ones of its message.)
        : !nature || pageSummary
        ? null
        : [
            askReplyLengthLine(lengthTier),
            ...(talkPrompt?.storyUntold ? [TALK_STORY_ROOM_LINE] : []),
            askStorytellingLine({
                tells: nature.tells,
                stories: ownStories,
                blocked: aboutTrial || ASK_CRISIS_PATTERN.test(question ?? "") || !askRoomForAStory(lengthTier)
            })
        ];

    // A signed-in reader's Wild Profile personalises the answer, and what the
    // animals already remember about them rides along. A signed-out reader
    // has neither, so the packet says nothing about them either way.
    const groundedPacket = viewer.signedIn
        ? {
            ...basePacket,
            species,
            // As the apps do, personalisation off also keeps the Wild Profile out.
            wildProfile: {summary: personalise ? wildProfile.summary : null},
            memory: promptMemory,
            memorySpeciesProfileId: speciesId
        }
        : {...basePacket, species};
    // VOICE-PARITY: the Warmup by voice (the apps' edge, voice-parity.ts). An answer (spoken, or a tapped choice) is matched to its
    // question and the next one is read, or the whole set is graded by the same quiz call as the reader; a reply that may offer the
    // Warmup knows its first question. The quiz is read as the reader (get_species_training: never the answers).
    let warmupVoiceDone: WarmupVoiceDone | null = null;
    let voiceQuiz: VoiceQuiz | null = null;
    const voiceLines: string[] = [];
    if (callCards && loop && ownerSpeciesId && viewer.client && !oldLessonHidden) {
        const reader = viewer.client;
        const warmupVoice = parseWarmupVoice(body.warmup_voice);
        if (warmupVoice || mayOfferWarmup()) {
            const read = await readVoiceQuiz(reader, ownerSpeciesId);
            voiceQuiz = read && !read.error ? parseVoiceQuiz(read.data) : null;
        }
        if (warmupVoice && voiceQuiz) {
            const step = await voiceWarmupTurn(voiceQuiz, warmupVoice, question ?? "", {
                ask: (prompt) => askFastJSON({prompt, feature: "warmup_voice_match", timeoutMs: 2_500, maxTokens: 60}),
                submit: async (answers) => {
                    const graded = await reader.rpc("submit_species_training", {p_species_profile_id: ownerSpeciesId, p_answers: answers});
                    if (graded.error) {
                        console.warn("[ask] warmup_voice submit_species_training failed", askFailureLine({status: graded.status}));
                        return null;
                    }
                    return graded.data && typeof graded.data === "object" ? graded.data as Record<string, unknown> : null;
                }
            });
            voiceLines.push(...step.lines);
            warmupVoiceDone = step.done;
        } else if (warmupVoice) {
            // Passed already, or no quiz now: the page closes its Warmup card.
            warmupVoiceDone = {state: "stopped"};
        } else if (voiceQuiz) {
            voiceLines.push(...warmupFirstQuestionLines(voiceQuiz));
        }
    }
    const packet = {
        ...groundedPacket,
        // The words of the page they read go with a written answer. A call and a passing "thanks" do without them.
        ...(groundedPacket.pageContext && (isCall || smallTalk && !pageSummary) ? {pageContext: {...groundedPacket.pageContext, text: null}} : {}),
        ...(groundedPacket.scope === "species"
            ? {
                mode,
                stats: companion?.stats ?? null,
                howYouMet,
                rightNow,
                ownLife: ownStories.length > 0 ? askOwnLifePromptSection(ownStories) : null,
                thisReply,
                shortWords: persona ? shortWordsFor(persona.wordBudget) : null,
                invitedFollowUp: dueFollowUp ? {topic: dueFollowUp.topic, invitedAt: dueFollowUp.invitedAt} : null,
                visitorNotes: visitorNotes.length > 0 ? askVisitorNotesPromptSection(visitorNotes) : null,
                // Life sim (section 7): only what a visitor may know of the owner, by name;
                // their diary, problems, steps and stats never, approved public summaries
                // only while the diary is public (the apps' visitorOwnerContext).
                ownerContext: visitorOwnerContext(visitorContext)
            }
            : {}),
        ...(subject.trialContext ? {trialContext: subject.trialContext} : {}),
        ...(owner?.bond?.stage
            ? {relationship: {stage: owner.bond.stage, counted: owner.bond.counted ?? {}}}
            : {}),
        // The loop as it stands; the Warmup's standing in this conversation
        // (offered once, on the first day talking, while not passed); and,
        // when this message is their report on the open step, that it is.
        ...(loop
            ? {
                // Then the revisions it may mention once in this reply (marked once it is
                // answered), and on a hard problem, that nothing the app counts is said.
                companionLines: [...companionPromptLines({
                    state: loop.state,
                    roster: loop.roster,
                    powerJustEarned: loop.powerJustEarned,
                    powerEarned: owner?.powerEarned ?? false,
                    warmup: companionWarmup({
                        ownerProgress: oldLessonHidden ? {} : owner?.progress ?? {},
                        daysTalked: Number(owner?.bond?.counted?.days ?? 0) || 0,
                        offeredInConversation: conversationOffersWarmup(sentHistory)
                    }),
                    stepReport: loop.stepReport ? {media: loop.stepReport.media, proof: loop.stepReport.proof ?? null} : null,
                    debateOffer: debate.offer,
                    secondOpinion,
                    asksForOther: !isGreeting && asksForOtherTrial(question ?? ""),
                    // On a call: whether a yes may hand the debate over now.
                    ...(callDebates ? {debateHandOver: debate.handOver} : {})
                }), ...(talk ? [...talkLessonLines(talk.lesson), ...talkWildLines(talkWild), ...(cards && !isGreeting && settings.suggestSteps !== false ? talkTrialCardLines(species?.trials ?? []) : [])] : []), ...warmupMissedLines(warmupMissed), ...arkRevisionPromptLines({revisions: arkRevisions, focus: loop.state?.focus ?? null}), ...(arkChat?.lines ?? []), ...(arkChat?.orderTurn || help.advice ? [] : helpCallLines(help.call)), ...voiceLines]
            }
            : {})
    };

    /**
     * Everything an answered turn leaves behind, after the answer has gone
     * out so the reply is never slowed by it: what it taught about the
     * person (and, for the owner, the journey and a check-in they asked for),
     * the visit's gist for its owner, the visits passed on, the bond's day,
     * the check-in raised, and that they talked to this animal today.
     */
    // Life sim (docs/life-sim/CONTRACT.md, the apps' edge 5a1ff095): what this
    // reply settled (for the lazy tag and the detection after it), the
    // revisions to mark mentioned, and who writes a step's story and reaction:
    // this animal, in its own voice and their language.
    let companionResult: Record<string, unknown> | null = null;
    let arkMentionMarked = false;
    let arkKinClaim = isGreeting ? null : arkChat?.afterReply ?? null;
    const markArkMentioned = () => {
        // A question about the Ark spends the day's one Ark reference, if nothing has yet (the edge's afterResponse).
        if (arkKinClaim) {
            const claim = arkKinClaim;
            arkKinClaim = null;
            void claim().catch(() => undefined);
        }
        if (arkMentionMarked || arkRevisions.length === 0 || !service || !viewer.userId) return;
        arkMentionMarked = true;
        void markRevisionsMentioned(service, {userId: viewer.userId, ids: arkRevisions.map((revision) => revision.id)});
    };
    const stepTagAnimal = (): StepTagAnimal => ({
        animalName: packet.scope === "species" && packet.species ? packet.species.name : "",
        nickname: isVisit ? null : card?.nickname ?? null,
        powerName: packet.scope === "species" && packet.species ? packet.species.power?.principleName ?? null : null,
        lesson: packet.scope === "species" && packet.species ? packet.species.power?.coreLesson ?? null : null,
        languageName,
        stance: companion?.voice?.stance ?? null,
        speechHabits: companion?.voice?.speech_habits ?? null
    });
    const afterAnswer = (shown: string) => {
        // The notice is the route's line, not part of what the animal said.
        const answer = visitorNotice ? shown.replace(visitorNotice, "").trim() : shown;
        if (!answer.trim() || packet.scope !== "species" || !packet.species) return;
        const userId = viewer.userId;
        if (isGreeting) {
            if (userId && visitorNotes.length > 0) void markAskVisitorNotesDelivered(userId, visitorNotes, answer);
            // Only a hello the model wrote was told about them.
            markArkMentioned();
            return;
        }
        if (!userId) return;
        const work: Promise<unknown>[] = [];
        // Life sim: the revisions it was told about are mentioned now (section 4),
        // and an open step set without a chat turn (a Trials card, a debate way)
        // is tagged once, while its reveal is still to come (section 5).
        markArkMentioned();
        const settled = (companionResult?.companion ?? null) as Record<string, unknown> | null;
        const doneStep = settled?.trial_done as Record<string, unknown> | undefined;
        const openTrial = loop?.state?.open_trial ?? null;
        if (openTrial && ownerSpeciesId && service && (!isCall || callCards) && !settled?.trial_set && !doneStep) {
            work.push(tagStepForSim(service, {userId, stepId: openTrial.id, animal: stepTagAnimal(), fresh: false}, {fastJSON: askFastJSON}));
        }
        // The problem the memory call checks for a hard turn: this animal's, as it
        // stood, unless this reply moved to a new one (checked next turn).
        const stateFocus = ownerSpeciesId ? loop?.state?.focus ?? null : null;
        const focusMoved = Boolean(stateFocus && settled && settled.focus !== stateFocus.focus);
        // "Your answers": on their own card, whether this message may answer its lesson's question (the memory call below says if it does).
        const power = packet.species.power;
        const asked = lessonAsk({
            captureId: ownsCapture ? subject.captureId : null,
            historySync: settings.historySync,
            other: isCall || aboutTrial || Boolean(stepReportId || arkChat?.orderTurn || orderOnly || help.advice) || wordsWereTapped(body)
                || mentionsFromRequest(body.mentions, question ?? "").length > 0 || ASK_CRISIS_PATTERN.test(question ?? ""),
            read: turnRead,
            sensitive: sensitiveFocus,
            history: sentHistory.map((turn) => ({role: String(turn.role ?? ""), content: turn.content ?? ""})),
            message: question ?? "",
            lesson: power ? {principle_name: power.principleName, principle_expression: power.principleExpression, core_lesson: power.coreLesson, reflection_questions: power.reflectionQuestions} : null
        });
        if (personalise) {
            const animalName = packet.species.name;
            work.push(chatMessageRefPending.then((chatMessageRef) => rememberAskTurn({
                userId,
                existing: memory,
                animalName,
                speciesProfileId: speciesId,
                userMessage: question ?? "",
                answer,
                journey: ownerSpeciesId ? {speciesProfileId: ownerSpeciesId} : null,
                allowFollowUp: Boolean(ownerSpeciesId) && followUpsOn,
                teen,
                ...(arkChat?.bondProfile && subject.captureId ? {bondTone: {captureId: subject.captureId.toLowerCase()}} : {}),
                // CHAT-MIND: the same call notes how they like to talk (their own profile), while chat_mind is on for them.
                ...(mind ? {personStyle: {teen}} : {}),
                lifeSim: {
                    focus: stateFocus && !focusMoved ? stateFocus : null,
                    exclude: [stepReportId, typeof doneStep?.id === "string" ? doneStep.id : null]
                        .filter((id): id is string => typeof id === "string"),
                    chatMessageRef
                },
                lessonAsk: asked
            })));
            // The angle this take was built on, so the next one is new (`angle.ts`).
            if (chosenAngle && speciesId && service) {
                work.push(recordAngleHeard(service, {userId, speciesProfileId: speciesId, angle: chosenAngle}));
            }
        }
        if (relayThisTurn && card && speciesId) {
            work.push(saveAskVisitorNote({
                visitorId: userId,
                ownerId: card.ownerId,
                ownerName,
                speciesProfileId: speciesId,
                captureId: subject.captureId,
                animalName: packet.species.name,
                visitorMessage: question ?? "",
                answer
            }));
        }
        if (visitorNotes.length > 0) work.push(markAskVisitorNotesDelivered(userId, visitorNotes, answer));
        if (ownerSpeciesId) work.push(recordAskCompanionDay(userId, ownerSpeciesId, question ?? ""));
        if (speciesId) work.push(recordAskTalkDay(userId, speciesId));
        if (dueFollowUp) work.push(markAskFollowUpRaised(userId, dueFollowUp.id));
        void Promise.allSettled(work).then(async () => {
            if (!asked?.answered || !service || !requestId) return;
            // Copied from the message their chat keeps, so after that one is stored.
            await transcriptKept;
            await keepLessonAnswer(service as unknown as Parameters<typeof keepLessonAnswer>[0], userId, await chatMessageId(requestId), asked);
        }).catch(() => undefined);
    };
    /**
     * The turn in their history (docs/chat-sync/SPEC.md, section 2): the
     * message and `shown`, the reply as the reader received it.
     */
    const requestId = isGreeting ? null : resolveAskRequestId(body.requestId) ?? globalThis.crypto.randomUUID();
    // Life sim (section 4): the message a revision card sits under, the id this
    // message is stored by (chat-history.ts), else its time.
    const chatMessageRefPending: Promise<string> = (requestId ? chatMessageId(requestId).catch(() => null) : Promise.resolve(null))
        .then((id) => chatMessageRefFor(id, askedAt));
    let transcriptKept: Promise<void> = Promise.resolve();
    const recordTranscript = (shown: string) => {
        if (!viewer.userId || !speaksAsAnimal) return;
        transcriptKept = recordAskChatTranscript({
            userId: viewer.userId,
            captureId: subject.captureId,
            speciesProfileId: speciesId,
            aboutTrial,
            greeting: isGreeting,
            requestId,
            question: question ?? "",
            answer: shown,
            askedAt,
            stepReport: stepReportId && loop?.stepReport ? {stepId: stepReportId, media: loop.stepReport.media ?? null} : null,
            followUpId: dueFollowUp?.id ?? null,
            origin
        });
    };
    /** A story of its own life it told in this reply: kept with the owner's animal of this species. */
    const rememberStory = (story: string | null) => {
        if (!story || !speciesId || !animalOwnerId || !packet.species) return;
        void saveAskOwnStory({ownerId: animalOwnerId, speciesProfileId: speciesId, animalName: packet.species.name, story});
    };

    const personaFrame: {persona?: AskPersonaFrame} = persona && companion
        ? {persona: askPersonaFrame(companion.voice, persona)}
        : {};
    // The model and the effort for this kind of turn (`chat-routing.ts`, the
    // apps' routing): a hello and small talk on Haiku, a real turn on the deep
    // model at medium or more whatever the animal's stats. A call keeps its own
    // model and the animal's capped effort; the site-wide assistant is unrouted.
    const sensitiveFocus = (loop?.state?.focus as {sensitive?: boolean} | null | undefined)?.sensitive === true;
    const route = speaksAsAnimal && !isCall && service
        ? routeChatTurn({
            depth: turnDepth,
            greeting: isGreeting,
            call: false,
            forceDeep: Boolean(stepReportId || aboutTrial),
            // Ark snaps: a turn with the live snap block goes to the deep model (tester-only for now).
            liveMedia: Boolean(await arkSnapPending.catch(() => null)) && turnRead?.safety !== true && !ASK_CRISIS_PATTERN.test(question ?? "") && !orderOnly,
            // Orders: a command already judged by the animal's rules is a short reply from the small model.
            ...(orderOnly ? {orderOnly: true} : {}),
            isPro: (rate?.deepPro ?? rate?.isPro) === true,
            personaEffort: persona?.effort ?? "low",
            maxEffort: askChatMaxEffort(),
            quick: !isGreeting && await quickSensitive((name) => process.env[name], turnRead, sensitiveFocus, (setting) => settingIncludes(service, viewer.userId, setting)),
            config: await (routingConfigPending ?? loadChatRoutingConfig(service)),
            chatModel: resolveClaudeAskModel(),
            callModel: resolveClaudeAskModel()
        })
        : null;
    const effort: AskChatEffort = route?.effort ?? (isGreeting ? "low" : capAskEffort(persona?.effort ?? "low", askChatMaxEffort()));
    const call = isCall
        ? askCallTurn({
            viewer,
            speciesProfileId: companion?.speciesProfileId ?? null,
            animalName: packet.species?.name ?? "",
            stats: companion?.stats ?? null,
            dials: persona,
            pace: companion?.voice.pace ?? null,
            locale: typeof body.locale === "string" ? body.locale : null,
            signal: request.signal,
            ...(shelf && service && companion?.speciesProfileId
                ? {rows: () => reads("voice", () => loadCallVoiceRows(service, {speciesProfileId: companion.speciesProfileId!, animalName: packet.species?.name ?? "", stats: companion.stats ?? null}))}
                : {})
        })
        : null;

    const supportedVisuals: AskVisualMedium[] = [
        ...askSupportedVisuals(packet.hasReaderPhoto),
        // The animal's Trial loop and its pictures (2026-11-07): only for a chat that says it draws them, never on a call.
        ...(speaksAsAnimal && !isCall ? askChatBlockVisuals(advertised) : []),
        ...(cards ? ["card" as const] : []),
        ...(debateCards ? ["debate" as const] : [])
    ];
    // The one next chip (`next.ts`): this turn's options, built from the person's state, never a route.
    // (A summary of the page ends on its own three suggestions, so no other chip is offered in their place.)
    const drawsNext = nextAsked && Boolean(speciesId) && !pageSummary;
    // SHOWCASE (owner 2026-12-19, `data-chart.ts`, `ark-mention-bare.ts`): a build that says "showcase" draws real charts (animaldex-datachart),
    // the feature chips (lesson, domain, chart) and the choices under a bare @mention. Typed chat only.
    const drawsShowcase = showcaseAsked && Boolean(speciesId);
    // The new Talk: a typed turn that touches something sensitive is answered in words alone (`talk-chat.ts`).
    const wordsOnly = Boolean(talkPrompt) && !isGreeting && !isCall && (turnRead?.sensitive === true || turnRead?.safety === true || sensitiveFocus);
    const drawable = wordsOnly ? withoutDrawings(supportedVisuals) : supportedVisuals;
    const promptOptions = {
        scope: packet.scope,
        // A build that draws real charts is no longer told how to sketch a made-up one (animaldex-chart): its charts come only from
        // its record (`chart_options`, data-chart.ts).
        // (AWARE-FIX: an order turn's reply is the animal saying it will (or won't) and the order card: no block of any kind.)
        // (Nor does a summary of the page: it is told in words.)
        supportedVisuals: arkChat?.orderTurn || pageSummary ? [] : drawsShowcase ? drawable.filter((name) => name !== "chart") : drawable,
        languageName,
        languageScript,
        languageFromMessage,
        aboutTrial,
        voice: companion?.voice ?? null,
        animalName: packet.species?.name ?? null,
        mode,
        speakingTo: isVisit ? "visitor" as const : "owner" as const,
        publicChat,
        publicSteps,
        visitorRelay: relayOn,
        nature,
        nickname: card?.nickname ?? null,
        stories: speaksAsAnimal,
        suggestSteps: viewer.signedIn ? settings.suggestSteps : true,
        // Species scope: the character's dials, and the record at the end of
        // the system prompt where it is cached turn after turn.
        persona,
        species: speaksAsAnimal ? packet.species : null,
        stats: companion?.stats ?? null,
        // On a call the loop is context only: no step rules, no hidden lines.
        // VOICE-PARITY: a call that draws cards runs the loop too (its spoken rules: prompt.ts).
        companionLoop: loop && (!isCall || callCards) ? {offersSteps: settings.suggestSteps, debates: debateCards} : null,
        call: isCall,
        rich: wordsOnly || pageSummary ? null : rich,
        // The build draws the one "what's next" chip (`next.ts`): its rule and the hidden NEXT line.
        next: drawsNext,
        // A call that takes debates: the spoken offer and the hand-over (SPEC section 6).
        callDebates: isCall && callDebates && Boolean(loop) && settings.suggestSteps !== false,
        ...(talkPrompt ? {talk: talkPrompt} : {})
    };
    // The animal sees the conversation as real turns (its own replies as its
    // own), as in the apps; the site-wide assistant keeps it in the text.
    const historyTurns: AskConversationTurn[] | undefined = speaksAsAnimal ? askHistoryAsTurns(history) : undefined;
    const arkStory = await arkStoryPending;
    const arkSelfFacts = arkReads ? await arkReads.self : null;
    // Asked about itself on the Ark, or told to do something there: the Ark, and nothing of their life or its lesson (`ark-chat-self.ts`
    // arkOnlyTurn, the apps' rule). What asks for more is left out below: its kind of question, a chart of its lesson, any other chip.
    // (Advice for its call for help is about the animal itself too: `help-advice.ts`.)
    const arkOnly = Boolean(help.advice) || arkOnlyTurn({greeting: isGreeting, self: arkChat?.noted.self === "self", ordered: arkChat?.orderTurn === true, read: turnRead});
    // (An order's answer and a refusal being talked over keep their question; a call's is spoken as it comes.)
    const cutsQuestion = arkOnly && !isCall && !arkChat?.orderTurn && !arkChat?.awareDone && !pageSummary;
    // The chat's cards (`ask-animaldex/cards.ts`): which of them they have opened, and the button a summary's question leads to.
    const seenCards = Array.isArray(body.shown_cards) ? body.shown_cards.filter((id): id is string => typeof id === "string").slice(-30) : [];
    const cardDeck = speaksAsAnimal && !isCall && subject.slug && (pageSummary || seenCards.length > 0)
        ? await loadCardDeck(subject.slug, subject.path)
        : NO_CARDS;
    const summaryButton = pageSummary && body.locale === "en" ? nextSteps(cardDeck, []).buttons[0]?.label ?? null : null;
    // In the days after its card's animal died, that thread's hello carries no Ark news.
    const arkQuietAfterDeath = arkChat?.noted.self === "kin_after_death" && diedRecently(arkSelfFacts, askedAt);
    // SHOWCASE (owner 2026-12-19): the choices under the reply to a bare @mention (`done.mention_choices`, `ark-mention-bare.ts`): the animal's own
    // take on that animal, how far it is, and what should it do about it. They are the reply's one offer (no next chip, no first-hello chips).
    const mentionRead = await mentionReadPending.catch(() => null);
    const bareMention = mentionRead && service && viewer.userId
        ? await bareMentionChoices({
            read: mentionRead,
            question: question ?? "",
            drawsShowcase,
            eligible: arkChat?.noted.self === "self" && arkSelfFacts?.status === "alive" && !isGreeting && !aboutTrial &&
                turnRead?.safety !== true && (loop?.state?.focus as {sensitive?: boolean} | null | undefined)?.sensitive !== true,
            actorAnimalId: arkSelfFacts?.animalId ?? null,
            orderMade: Boolean(arkChat?.orderNotes?.order),
            befriend: orderBefriend,
            userId: viewer.userId,
            admin: service as unknown as BareMentionInput["admin"],
            atlas: reachAtlasPending,
            level: reachLevelPending
        }).catch(() => null)
        : null;
    const mentionChoicesNow: MentionChoices | null = bareMention?.choices ?? null;
    // SHOWCASE: the real charts this animal has now (`data-chart.ts`): its lesson's stored chart, its modes, its stats beside the middle
    // animal, its kind on the Ark. None on a call, a Trial turn or a quiet one.
    const chartWords = drawsShowcase && !aboutTrial && turnRead?.safety !== true ? await chartWordsForLocale(service as unknown as Parameters<typeof chartWordsForLocale>[0], body.locale) : null;
    const animalCharts: AnimalCharts | null = drawsShowcase && !aboutTrial && turnRead?.safety !== true && !arkChat?.orderTurn
        ? await lessonChartDataPending.catch(() => ({visualization: null, dynamics: null})).then((lesson) => buildAnimalCharts({
            visualization: lesson.visualization,
            dynamics: lesson.dynamics,
            stats: (companion?.stats ?? null) as unknown as Record<string, unknown> | null,
            quantiles: quantiles as unknown as Record<string, unknown> | null,
            arkSelf: arkChat?.noted.self === "self" ? arkSelfFacts : null,
            ...(chartWords ? {words: chartWords} : {})
        }))
        : null;
    const nextSeen = await nextEventsPending;
    let nextOptions: NextOption[] = drawsNext
        ? buildNextOptions({
            audience: isVisit ? "visitor" : publicChat ? "public" : "owner",
            holdsSpecies: holdsSpecies === true,
            greeting: isGreeting,
            call: false,
            aboutTrial,
            safety: turnRead?.safety === true || ASK_CRISIS_PATTERN.test(question ?? ""),
            openToAction: turnRead?.open_to_action === true || Boolean(stepReportId),
            sensitive: turnRead?.sensitive === true || (loop?.state?.focus as {sensitive?: boolean} | null | undefined)?.sensitive === true,
            teen,
            offersSteps: settings.suggestSteps !== false,
            warmup: oldLessonHidden ? null : ownerWarmup(owner?.progress),
            readyTrials: species?.trials?.length ?? 0,
            // Owner 12-18: no "See my place on the Ark" chip (the island pill opens the Ark), so the `ark` kind is never offered.
            letPass: nextSeen.letPass,
            // SNAP-ROBUST: its picture is offered (a chip), not sent unasked, when the Ark can show it.
            canShow: Boolean(await arkSnapPending.catch(() => null)),
            arkDanger: await arkDangerPending.catch(() => null),
            // SHOWCASE: its lesson, the real areas of life its lesson is worked out in, its real charts; a few a day at most.
            ...(drawsShowcase
                ? {
                    showcase: {
                        lesson: Boolean(species?.power?.principleName),
                        domains: crossDomainTitles(await lessonChartDataPending.catch(() => ({visualization: null, dynamics: null})).then((lesson) => lesson.dynamics)),
                        charts: chartMenu(animalCharts ?? {}),
                        capped: nextSeen.capped === true,
                        // CHAT-TUNE: one real order is the best offer when they ask how it is (never beside a bond chip: one offer a reply).
                        ...((arkChat?.orderChoices.length ?? 0) > 0 && (arkChat?.intents.length ?? 0) === 0 && Array.isArray(body.supported_visuals) && body.supported_visuals.includes(ORDER_CHIP_VISUAL) ? {orders: arkChat!.orderChoices} : {})
                    }
                }
                : {})
        })
        : [];
    // SHOWCASE: a bare @mention's choices are this reply's one offer (no next chip, no first-hello chips).
    // (AWARE-FIX: an order turn offers nothing either: the order card is the reply's one thing.)
    if (mentionChoicesNow || arkChat?.orderTurn) nextOptions = [];
    if (arkOnly) nextOptions = nextOptions.filter((option) => option.type === "see" || option.type === "order");
    // Today's Ark story (a hello may pick it up) is for every build; the options are only for a build that draws the chip.
    const arkStoryLines = arkStory && !arkQuietAfterDeath ? arkStoryTodayLines(arkStory, {greeting: isGreeting}) : [];
    // Ark snaps: the live lines (in this user turn, after the cached system blocks and history), never on a quiet turn
    // (a hard focus, a read that says someone is hurting them, the days after its card's animal died); the stream lets
    // only this turn's ids through (`sourceFor`).
    const arkSnap = await arkSnapPending.catch(() => null);
    const arkSnapQuiet = arkQuietAfterDeath || (loop?.state?.focus as {sensitive?: boolean} | null | undefined)?.sensitive === true ||
        turnRead?.safety === true || ASK_CRISIS_PATTERN.test(question ?? "") || orderOnly || arkChat?.orderTurn === true;
    // SHOWCASE: did a photo of it go out in this chat in the last 3 hours, and is their message a hello?
    const arkThread = arkSnap ? await arkThreadPending.catch(() => null) : null;
    const arkSentLately = arkSnap ? arkSnapSentLately(arkThread, arkSentHistory, settings.historySync) : false;
    const arkHelloRead = arkSnap && !arkSnapQuiet ? await arkHelloPending.catch(() => null) : null;
    const showcase = arkShowcaseTurn({appHello: isGreeting, read: arkHelloRead, sentLately: arkSentLately});
    const arkSnapTurn = arkSnapPrompt(arkSnapQuiet ? null : arkSnap, {
        greeting: isGreeting,
        sent: arkSentLately,
        requestId: crypto.randomUUID(),
        povId: crypto.randomUUID(),
        clipId: crypto.randomUUID(),
        // The conversation's opening: the hello, or the first reply (a greeting there usually gets a photo).
        opening: isGreeting || sentHistory.filter((turn) => turn.role === "assistant").length <= 1,
        // A hello always carries the photo (the stream puts it in when the words leave it out); a read that says it is no hello leaves the hello rules out.
        selfie: showcase.selfie,
        notGreeting: showcase.hello === false,
        // A call: the block is shown on the call screen, never spoken (the speaker skips fences).
        call: isCall,
        // SNAP-ROBUST (owner 2026-12-19): a picture they did not ask for is offered first (the "see" chip), never sent
        // unasked; no offers after 3 let pass in a day; one who often taps them may get the latest photo unasked.
        offerChip: nextOptions.some((option) => option.type === "see"),
        offersMuted: drawsNext && nextSeen.letPass.includes("see"),
        likesPictures: nextSeen.seeLikes
    });
    const arkSnapLines = arkSnapTurn.lines;
    const arkSnapAllowed = arkSnapTurn.allowed;
    const arkSnapEnsure = arkSnapTurn.ensure;
    // A "show me" fence that went out: the request is written, so the client's poll finds it.
    const arkSnapOnRequest = (request: string, kind: "self" | "pov" | "clip", event?: string) => {
        if (service && viewer.userId && subject.captureId) void requestArkSnap(service, {userId: viewer.userId, captureId: subject.captureId, request, source: "fence", kind, event: event ?? null});
    };
    // SHOWCASE: the first hello of their day (or the first time they talk): what this animal can show, as its follow-up chips.
    // Each chip is only offered because it works for this animal now (its own moves, a best friend, its own view).
    const arkFirst = arkFirstness({
        thread: arkThread,
        history: sentHistory.map((turn) => ({role: String(turn.role ?? "")})),
        historySync: settings.historySync,
        now: askedAt,
        utcOffsetMinutes: resolveUtcOffset(body.utc_offset_minutes) ?? 0
    });
    const showcaseSpeciesId = await speciesIdPending;
    const showcaseChips = !mentionChoicesNow && arkSnapLines.length > 0 && followUpsOn && arkChat?.noted.self === "self" && arkSelfFacts?.status === "alive" &&
            ((showcase.hello === true && arkFirst.firstOfDay) || arkFirst.firstEver) && service && viewer.userId
        ? planShowcaseChips({
            name: card?.nickname?.trim() || verdictSpecies?.name || "it",
            ordersReady: await ordersAllowed(service, viewer.userId),
            speciesSlug: showcaseSpeciesId ? await loadOrderSpeciesSlug(service as unknown as OrderSlugAdmin, showcaseSpeciesId, verdictSpecies?.slug ?? null) : verdictSpecies?.slug ?? null,
            home: arkSelfFacts?.place.area,
            zone: arkSelfFacts?.place.zone,
            bestFriend: arkSelfFacts?.bestFriend ?? null,
            viewPossible: Boolean(arkSnapAllowed.pov),
            seedKey: `${subject.captureId}:${new Date(askedAt.getTime() + (resolveUtcOffset(body.utc_offset_minutes) ?? 0) * 60_000).toISOString().slice(0, 10)}`
        })
        : [];
    // (The one NEXT chip would hide the follow-ups on the apps: not this turn.)
    if (showcaseChips.length > 0) nextOptions = [];
    const showcaseLines = showcaseChipLines(showcaseChips);
    const nextGuide = drawsNext ? nextOptionsLines(nextOptions) : [];
    const showcaseFollowUps = showcaseChips.length > 0 ? showcaseFallbackFollowUps(showcaseChips) : undefined;
    // (A bare mention's choices carry their own lines: the animal's take, how far it is, and what should it do about it.)
    const mentionLines = bareMention ? bareMention.lines : await mentionLinesPending.catch(() => [] as string[]);
    // SHOWCASE: the real charts it may draw (the stream fills in the numbers), and AROUND-ME: who is around it and its day, drawn by the
    // chat from the Ark's own read when they ask (no extra read or model call here).
    const chartLines = animalCharts && !isGreeting && !wordsOnly && !arkOnly ? chartPromptLines(animalCharts) : [];
    const aroundLines = arkAroundOffered({
        supportedVisuals: advertised.filter((name): name is string => typeof name === "string"),
        ownerCardChat: speaksAsAnimal && ownsCapture && !isVisit && Boolean(subject.captureId) && !aboutTrial,
        aboard: arkChat?.noted.self === "self" && (arkSelfFacts?.status === "alive" || arkSelfFacts?.status === "recovering"),
        call: isCall,
        quiet: arkSnapQuiet,
        streaming: true
    })
        ? arkAroundLines()
        : [];
    // CHAT-MIND: this animal's own voice (its card's signature; on the owner's own card, the Ark individual it is) and how this person likes to
    // talk, ahead of the offer lines so the one offer fits them. Off for this account: nothing. (The visitor gets only how they talk.)
    const mind = await mindPending.catch(() => null);
    const mindLines = mind
        ? [
            ...individualVoiceLines({voice: companion?.voice ?? null, arkSelf: arkChat?.noted.self === "self" ? arkSelfFacts : null, noQuestion: arkOnly}),
            ...personMindLines(mind, {audience: isVisit ? "visitor" : publicChat ? "public" : "owner", teen})
        ]
        : [];
    // GUIDE-MERGE (`ark-guided.ts`, the app's _shared twin): its person is guiding it on the Ark right now (the page's guide mode), so it
    // knows and answers as one being led; only in the owner's own card thread with its animal alive aboard. Old pages never send it.
    const guidedNow = !isGreeting && speaksAsAnimal && ownsCapture && !isVisit && Boolean(subject.captureId) && arkChat?.noted.self === "self" && arkSelfFacts?.status === "alive"
        ? guidedFromRequest((body as {guided?: unknown}).guided)
        : null;
    const guidedLines = guidedNow ? guidedPromptLines(guidedNow) : [];
    // What an animal keeps to with this person (`under-18.ts`): the last lines of the turn's guide, whoever they are talking with.
    const safetyLines = safetyPromptLines(safety, {teenMode: isGreeting || !speaksAsAnimal});
    const arkOnlyGuide = arkOnly ? arkOnlyLines(arkSelfFacts, askedAt, arkChat?.orderTurn === true, arkSnapLines.length > 0) : [];
    const userPromptWith = (withNext: boolean) => {
        const extra = [...mindLines, ...arkStoryLines, ...guidedLines, ...(withNext ? nextGuide : []), ...arkSnapLines, ...showcaseLines, ...shownCardLines(cardDeck, seenCards), ...chartLines, ...aroundLines, ...mentionLines, ...(help.advice ? helpAdviceLines(help.advice.part, arkChat?.orderTurn === true) : arkOnlyGuide), ...safetyLines];
        return isGreeting
            ? buildAskGreetingUserPrompt({packet, recordInSystem: true, referral: Boolean(referral), turnGuide: extra.length > 0 ? extra : null})
            : buildAskUserPrompt({
                userQuestion: question ?? "",
                packet,
                conversationHistory: history,
                recordInSystem: speaksAsAnimal,
                historyAsTurns: speaksAsAnimal,
                kindVerdict: verdictForPrompt,
                // The turn's own guide (`reply-guards.ts`): its kind, their shorthand,
                // the pictures and shape of the last replies, how they like answers,
                // the app's facts for an app question, teen mode.
                turnGuide: speaksAsAnimal
                    ? [...turnGuideLines({
                        kind: turnKind,
                        hasTake: Boolean(verdictForPrompt),
                        needs: turnRead?.needs ?? null,
                        // (A summary goes to the small model, and is no small talk: its own lines follow.)
                        depth: pageSummary ? null : turnDepth,
                        message: question ?? "",
                        replies: recentAnimalReplies(history),
                        vocabulary: recordVocabulary([JSON.stringify(species ?? {})]),
                        memory: personalise ? promptMemory : [],
                        // The model's read decides; with no read, no guess from a word list.
                        appQuestion: turnRead?.app === true,
                        appFacts: rate
                            ? {
                                remaining: rate.remaining,
                                limit: rate.limit,
                                isPro: rate.isPro,
                                resetsAt: rate.resetsAt ?? null,
                                creditBalance: rate.creditBalance ?? null,
                                creditsCanPay: rate.creditOverflow?.available ?? null,
                                creditCost: rate.creditCost ?? null
                            }
                            : null,
                        teenLines: teen ? TEEN_MODE_LINES : null,
                        // Drawn rich: an idea may be sketched (as the apps' function).
                        rich: Boolean(rich) && !wordsOnly,
                        // A sensitive topic: the sketch line asks the animal to check they are calm first. Their width, so its lines fit.
                        sensitive: turnRead?.sensitive === true || (loop?.state?.focus as {sensitive?: boolean} | null | undefined)?.sensitive === true,
                        columns: rich?.columns
                    }), ...(wordsOnly ? [TALK_WORDS_ONLY_LINE] : []), ...extra]
                    : safetyLines.length > 0 ? safetyLines : null,
                closing: pageSummary ? pageSummaryLines(summaryButton) : null
            });
    };
    const userPrompt = userPromptWith(true);
    const providers = availableAskProviders({animalVoice: speaksAsAnimal});

    // The owner's bond, as the apps get it on every turn.
    const bondFrame: {bond?: Record<string, unknown>} = owner?.bond?.stage ? {bond: bondForClient(owner.bond)} : {};
    const closing = isGreeting
        ? {
            greeting: true,
            conversation_mode: mode,
            signed_in: viewer.signedIn,
            has_wild_profile: wildProfile.hasWildProfile,
            ...personaFrame,
            ...bondFrame
        }
        : {
            remaining: rate?.remaining,
            limit: rate?.limit,
            signed_in: viewer.signedIn,
            is_pro: rate?.isPro,
            // Pro past the day's window on the Pro model: the footer says which answers now.
            ...(rate?.isPro && rate.deepPro === false ? {everyday_model: true} : {}),
            has_wild_profile: wildProfile.hasWildProfile,
            conversation_mode: mode,
            ...(rate?.resetsAt ? {resets_at: rate.resetsAt} : {}),
            ...(rate?.paidWith
                ? {paid_with: rate.paidWith, credit_cost: rate.creditCost, credit_balance: rate.creditBalance}
                : {}),
            // Lets the client offer credits as soon as the last free message is
            // spent, instead of after a refused one. (Under 18: nothing to buy.)
            ...(young ? {can_buy: false} : rate?.creditOverflow ? {credit_overflow: rate.creditOverflow} : {}),
            // The check-in this reply raised, for its Done / Not now / Stop asking.
            ...(dueFollowUp ? {follow_up: {id: dueFollowUp.id, topic: dueFollowUp.topic}} : {}),
            ...personaFrame,
            ...bondFrame,
            // What the turn was, and the behaviour its take was built on (SPEC 3.3).
            ...(speaksAsAnimal ? {turn_kind: turnKind, angle: clientAngle} : {}),
            // What the two buttons under it may follow (CONTRACT-TALK v2.0).
            ...(arkOnly ? {about: "ark"} : {}),
            // Answered in words alone: the page draws no ideas under it.
            ...(wordsOnly ? {talk_quiet: true} : {}),
            // VOICE-PARITY: where the Warmup by voice stands after this answer (the next question, the grade, or stopped).
            ...(warmupVoiceDone ? {warmup_voice: warmupVoiceDone} : {})
        };

    // Our own line, that the replies are AI, when it is due: it goes out just before the first visible word, and it is not the animal's:
    // never spoken, kept in their history or remembered.
    const aiLine = planAiLine({admin: service, userId: viewer.userId ?? null, chat: safetyChat, safety, languageName: askLanguageName(body.locale)});

    // Ark cards v1 (`ark-cards/turn.ts`, CONTRACT-CARDS §1.1): only a build that lists `ark_card`, only the owner's own turn (never a visitor,
    // a call or a hello). The database is asked ONCE, at `done`, for the cards the turn created: the order it wrote, the needs strip after an
    // order or an Ark question, the Circle link after an Ark question. `{}` without the capability: `done` is exactly what it was.
    const arkCardsOn = arkCardsWanted({advertised, ownerTurn: speaksAsAnimal && ownsCapture && !isVisit, call: isCall && !callCards, greeting: isGreeting, captureId: subject.captureId});
    const arkCardsAsked = turnRead?.ark === true && !turnRead.safety;
    const arkTurnCards = async (): Promise<Record<string, unknown>> => {
        if (!arkCardsOn || !service || !viewer.userId || !subject.captureId || arkChat?.noted.self !== "self") return {};
        const judged = arkChat?.orderRequestId ?? null;
        const rpc: TurnCardsRpc = (name, args) => (service as unknown as {rpc: TurnCardsRpc}).rpc(name, args);
        const cards = await loadTurnCards(rpc, {
            userId: viewer.userId,
            captureId: subject.captureId,
            orderRequestId: judged,
            turnRequestId: resolveAskRequestId(body.requestId) ?? null,
            languageName,
            wantNeeds: judged !== null || arkCardsAsked,
            wantCircleLink: judged === null && arkCardsAsked
        });
        return cardsExtras(cards);
    };

    // Animal Bond (bond_chat_intents, `ark-bond-intent.ts`): the intents this turn offered; an INTENT line naming one
    // is taken out of the reply and sent as `intent_chip`. None offered (every Bond switch off): nothing is looked for.
    const bondIntents: BondIntentName[] = arkChat?.intents ?? [];
    const bondCaptureId = subject.captureId ? subject.captureId.toLowerCase() : null;
    const bondChipFor = (intent: BondIntentName | null): BondIntentChip | null =>
        intent && bondCaptureId ? bondIntentChip({captureId: bondCaptureId, intent, languageName}) : null;
    // Animal Bond's post-filter (`ark-bond-guard.ts`): whenever any Bond switch is on (bond_guard or another), in the
    // owner's card thread. All off: no guard, the stream is as it was.
    // In every chat where more is left out for this person (`under-18.ts`).
    const ownGuard = safetyGuard(safety);
    const bondGuard = ownGuard ?? (arkChat?.bondGuard ? new BondReplyGuard(talk ? {offeredWords: true} : {}) : null);
    /** The one-piece answer with its INTENT line taken out and the guard applied (unchanged when Bond is off). */
    const withBondIntent = <T extends {answer: string; followUps: string[]} | null>(whole: T): T & {intentChip?: BondIntentChip | null} => {
        if (!whole || (bondIntents.length === 0 && !bondGuard)) return whole as T & {intentChip?: BondIntentChip | null};
        const got = bondIntents.length > 0 ? extractIntentLine(whole.answer, bondIntents) : {raw: whole.answer, intent: null};
        const answer = bondGuard ? bondGuard.whole(got.raw).text : got.raw;
        return {
            ...whole,
            answer: answer.trim(),
            followUps: bondGuard ? bondGuard.followUps(whole.followUps) : whole.followUps,
            intentChip: bondChipFor(got.intent)
        };
    };
    const sketchColumns = askRichColumns(body.text_columns);
    const oneShot = async () => {
        const whole = withBondIntent(await oneShotAnswer());
        if (!whole) return whole;
        const shaped = ownShape(whole.answer, ASK_FOLLOW_UP_SENTINEL).split(ASK_FOLLOW_UP_SENTINEL)[0].trim();
        return {...whole, answer: fitSketches(cutsQuestion ? cutClosingQuestion(shaped, true) : shaped, sketchColumns)};
    };
    const oneShotAnswer = async () => requestAskAnswerJSON({
        systemPrompt: buildAskSystemPrompt(promptOptions),
        // The one-piece answer draws no chip: its prompt carries no next options.
        userPrompt: userPromptWith(false),
        history: historyTurns,
        animalVoice: speaksAsAnimal,
        effort,
        // The deep model for this reader, as the stream's real turns: the best
        // one for verified Pro only (DECISIONS 618).
        model: speaksAsAnimal && service ? deepModelFor(await (routingConfigPending ?? loadChatRoutingConfig(service)), (rate?.deepPro ?? rate?.isPro) === true) : undefined,
        signal: request.signal
    });
    /** A one-piece answer, with the notice the stream would have led with. */
    // (SHOWCASE: its chart fences are filled with the real data first; data-chart.ts.)
    const shownWhole = (answer: string) => {
        const charted = animalCharts && !isCall ? filterChartFences(answer, animalCharts, true) : answer;
        return visitorNotice ? answerWithAskVisitorNotice(charted, visitorNotice, "lead") : charted;
    };
    // SHOWCASE: the choices under the reply to a bare @mention (the chat draws them; a tap sends the words with the mention).
    // ARK-AWARE: which animal on screen, "lead me closer", a counter-offer (`done.aware`; the chat draws them as chips).
    // On a call, the reminder of a long talk, for the call's own screen (`done.ai_line`).
    const showcaseDone: Record<string, unknown> = {...(mentionChoicesNow ? {mention_choices: mentionChoicesNow} : {}), ...(arkChat?.awareDone ? {aware: arkChat.awareDone} : {}), ...(aiLine.onCall ? {ai_line: aiLine.onCall} : {})};

    // The one-piece answer, asked for by a client whose stream was cut off
    // mid-answer. A different request shape, which often survives what killed
    // the stream — a buffering proxy, an SSE-hostile network — and returns the
    // whole answer or nothing, so the reader is never left with half of one.
    if (body.mode === "complete" && !isGreeting) {
        try {
            const whole = await oneShot();
            if (whole?.answer.trim()) {
                ended(true);
                dropShelf();
                aiLine.answered();
                afterAnswer(whole.answer);
                recordTranscript(shownWhole(whole.answer));
                rememberStory(cleanAskOwnStory(whole.ownStory));
                return askJson({answer: aiLine.above(shownWhole(whole.answer)), follow_up_prompts: whole.followUps, ...closing, ...showcaseDone, ...(whole.intentChip ? {intent_chip: whole.intentChip} : {}), ...(arkCardsOn ? await arkTurnCards() : {}), ...await adviceDone()});
            }
        } catch (error) {
            console.error("[ask-animaldex] one-piece answer failed", askFailureLine(error));
        }
        await refund();
        return askJson({error: "unavailable"}, 503);
    }

    // Opened from a referral that has been taken up already: nothing to open with.
    const referralId = typeof body.referral_id === "string" && UUID_PATTERN.test(body.referral_id.trim())
        ? body.referral_id.trim()
        : null;
    const staleReferral = isGreeting && Boolean(referralId) && !referral;
    // Free but capped: past the cap (or with no model answering) the animal
    // opens with its card's own question, in the streamed shape. Sent here by
    // another animal, it always opens with the problem.
    const greetingFromModel = isGreeting && !staleReferral
        ? Boolean(referral) || (greetingTaken ?? await takeAskGreeting(request, viewer))
        : false;
    const fixedGreeting = isGreeting && packet.species && !staleReferral
        ? fallbackAskGreeting({
            animalName: packet.species.name,
            voice: companion?.voice ?? null,
            nickname: isVisit ? null : card?.nickname ?? null,
            ownerName: isVisit ? ownerName || null : null
        })
        : null;
    // The loop's hidden lines, written before `done`; what comes back is merged
    // into it. Nothing is set or done on a call; a call that takes debates
    // only hands a yes to the chat.
    const ownerUserId = viewer.userId;
    const applyLoop = loop && owner && ownerSpeciesId && ownerUserId
        ? async (lines: CompanionLines, answer: string) => {
            const result = await applyCompanionLines({
                service: owner.service,
                userId: ownerUserId,
                speciesProfileId: ownerSpeciesId,
                state: loop.state,
                roster: loop.roster,
                lines,
                userMessage: question ?? "",
                chatMessageRef: await chatMessageRefPending,
                wild: talkWild,
                // Life sim (section 5): a step set in this reply is tagged now, after the
                // reply, so its reveal can carry its story.
                onStepSet: (step) => {
                    // A step set from a debate's chosen way is tagged with that way (looked up
                    // from the step, AnimalDex e9d0e246); any other new step has none.
                    const debateWay = loop.state?.chosen_way ? undefined : null;
                    void tagStepForSim(owner.service, {userId: ownerUserId, stepId: step.id, animal: stepTagAnimal(), fresh: true, debateWay}, {fastJSON: askFastJSON});
                }
            });
            companionResult = result;
            // The offer, in the animal's own words, ends with the debate marker:
            // noted so it is made once, and, when it was allowed, what the chat
            // needs for its quick replies and setup band (the marker is never drawn).
            const marker = debateCards ? parseDebateMarker(answer) : null;
            if (marker) {
                await noteDebateOffer(owner.service, {userId: ownerUserId, speciesProfileId: ownerSpeciesId, via: "chat"});
                if (debate.offer && result.companion && typeof result.companion === "object") {
                    const animals = debateOfferAnimals(marker.keys, loop.roster);
                    (result.companion as Record<string, unknown>).debate_offer = {
                        // The main problem: the animal's focus with them, when it has one.
                        problem: debateOfferProblem(loop.state, lines, marker.problem),
                        // A second opinion names two (SPEC 3.3); the free one a day is counted here.
                        with: secondOpinion ? animals.slice(0, 2) : animals,
                        ...(secondOpinion
                            ? secondOpinionFields({isPro: rate?.isPro === true, privateDebatesToday: await privateDebatesToday(owner.service, ownerUserId)})
                            : {})
                    };
                }
            }
            return result;
        }
        : null;
    // A call's debate hand-over: on its own, or beside the loop on a call that runs it.
    const callDebateHandOver = loop && owner && ownerSpeciesId && ownerUserId && callDebates
        ? async (lines: CompanionLines): Promise<Record<string, unknown>> => {
            // A call never runs a debate and never starts a public one: a yes is
            // handed to the chat, which opens its setup with this problem.
            if (lines.debate && debate.handOver) {
                await noteDebateOffer(owner.service, {userId: ownerUserId, speciesProfileId: ownerSpeciesId, via: "call", accepted: true});
                return {
                    debate_request: {
                        problem: debateOfferProblem(loop.state, lines, lines.debate.problem),
                        with: debateOfferAnimals(lines.debate.keys, loop.roster)
                    }
                };
            }
            if (lines.debateOffered || lines.debate) {
                await noteDebateOffer(owner.service, {userId: ownerUserId, speciesProfileId: ownerSpeciesId, via: "call"});
            }
            return {};
        }
        : null;
    const onCompanion = applyLoop && !isCall
        ? applyLoop
        : applyLoop && callCards
        ? async (lines: CompanionLines, answer: string): Promise<Record<string, unknown>> => {
            // VOICE-PARITY: the loop exactly as in the chat, the debate hand-over a call may make, and the Warmup's first question
            // when this reply sent its card.
            const [result, handed] = await Promise.all([applyLoop(lines, answer), callDebateHandOver ? callDebateHandOver(lines) : Promise.resolve({})]);
            const started = !warmupVoiceDone && voiceQuiz && replySendsWarmup(answer) ? warmupStarted(voiceQuiz) : null;
            return {...result, ...handed, ...(started ? {warmup_voice: started} : {})};
        }
        // A public chat's step: drawn under the reply, with the app as the way to take it on.
        : publicSteps
        ? async (lines: CompanionLines) => (lines.trial ? {companion: {trial_preview: {step: lines.trial.step}}} : {})
        : callDebateHandOver;
    /** The story counts once a kind, on their own card, never in a hello or an order's few words. */
    const tellStory = async (answer: string): Promise<Record<string, unknown>> =>
        talkPrompt?.storyUntold && service && viewer.userId && subject.captureId && !isGreeting && !arkChat?.orderTurn
            ? tellLesson(service, {userId: viewer.userId, captureId: subject.captureId, answer})
            : {};
    // The shared rules first, then the animal's own block: each cached on its own.
    const streamingSystemBlocks = buildAskStreamingSystemBlocks(promptOptions);
    const modelSource = (provider: AskProviderName, signal: AbortSignal, prompt = userPrompt): AnswerDeltaSource | null => {
        const params = {systemPrompt: streamingSystemBlocks, userPrompt: prompt, history: historyTurns, effort, signal, route};
        if (call) return call.source(provider, {...params, systemPrompt: streamingSystemBlocks.join("\n\n")});
        // (A sketch's line too wide for a small phone is broken at its arrows: `sketch-lines.ts`.)
        const answering = askAnswerSource(provider, params);
        // (Whatever model answers, and in whatever shape it hangs on its questions: `reply-shape.ts`.)
        return answering ? sketchFittedSource(ownShapeSource(answering, ASK_FOLLOW_UP_SENTINEL), sketchColumns) : null;
    };
    const sourceFor = (provider: AskProviderName, signal: AbortSignal = request.signal): AnswerDeltaSource | null => {
        const source = modelSource(provider, signal);
        if (!source) return source;
        // The visitor is told once: at the end of a hello, at the start of a reply.
        // (SHOWCASE: its chart fences are filled with the real data first; data-chart.ts.)
        const drawn = chartFilteredSource(source, animalCharts && !isCall ? animalCharts : null);
        const charted = cutsQuestion ? withoutClosingQuestion(drawn, ASK_FOLLOW_UP_SENTINEL) : drawn;
        const told = visitorNotice ? withAskVisitorNotice(charted, visitorNotice, isGreeting ? "tail" : "lead") : charted;
        // Ark snaps: one snap fence passes, only with an id offered this turn; any other is taken out.
        // (A new photo or film goes last, before the follow-ups line.)
        return arkSnapFilteredSource(told, arkSnapAllowed, arkSnapOnRequest, ASK_FOLLOW_UP_SENTINEL, arkSnapEnsure);
    };

    /** A finished reply taken apart: the lines the page never shows, the answer and its follow-ups. */
    const takenApart = (raw: string) => {
        // The story line and the companion lines come out before the
        // follow-ups are read, so they are never shown and never
        // become chips.
        // (VOICE-CONTROL: a marker the model wrote almost right is read as the marker, so nothing after it is shown or spoken.)
        const told = extractAskOwnStory(normalizeFollowUpSentinel(raw));
        // Animal Bond: the INTENT line, only when this turn offered intents.
        const intented = bondIntents.length > 0 ? extractIntentLine(told.raw, bondIntents) : {raw: told.raw, intent: null};
        // The NEXT line (`next.ts`) is taken out wherever it landed, and kept only when it is one of this
        // turn's options with a label that speaks of no points.
        const nexted: {raw: string; next: NextOffer | null} = drawsNext
            ? extractNextLine(intented.raw, nextOptions)
            : {raw: intented.raw, next: null};
        const hidden = extractCompanionLines(nexted.raw, Boolean(talk));
        // (The reason of a referral is shown to them: what the filter leaves out of an answer it leaves out of it too.)
        for (const refer of hidden.lines.refers ?? []) {
            if (refer.reason && bondGuard && bondGuard.followUps([refer.reason]).length === 0) refer.reason = null;
        }
        // (One Trial in a reply: with one of its ready-made ones on a card, none of their own is set.)
        if (talk && hidden.lines.trial && showsTrialCard(hidden.raw)) hidden.lines.trial = null;
        return {story: told.story, intent: intented.intent, next: nexted.next, lines: hidden.lines, split: splitStreamedReply(hidden.raw)};
    };
    // Nothing of the animal's own words may be shown to this person: it is asked for once more, and only the new words count then.
    const nothingLeft = (guarded: string) => !(visitorNotice ? guarded.replace(visitorNotice, "") : guarded).trim();
    const sayAgain = async (): Promise<string> => {
        const second = providers[0] ? modelSource(providers[0], request.signal, `${userPrompt}\n\n${SAFETY_RETRY}`) : null;
        let raw = "";
        await second?.((delta) => {
            raw += delta;
        });
        const said = safetyGuard(safety)?.whole(takenApart(raw).split.answer).text.trim() ?? "";
        if (!said) throw new Error("nothing_left_to_say");
        return visitorNotice ? answerWithAskVisitorNotice(said, visitorNotice, isGreeting ? "tail" : "lead") : said;
    };

    // Small talk: the reply's model starts now, beside the crisis check, and
    // nothing is sent before the check says no; an emergency stops it and
    // gets the fixed reply, as on every turn (`answer-prestart.ts`).
    const early = deferCrisis ? new AbortController() : null;
    // The reader leaving stops it too.
    if (early) {
        if (request.signal.aborted) early.abort();
        else request.signal.addEventListener("abort", () => early.abort(), {once: true});
    }
    const earlyProvider = early ? providers[0] ?? null : null;
    const earlySource = early && earlyProvider ? sourceFor(earlyProvider, early.signal) : null;
    const prestarted = earlySource ? prestartAnswerSource(earlySource) : null;
    if (early) {
        const crisis = await crisisFor();
        if (crisis.crisis) {
            early.abort();
            return await crisisResponse(crisis);
        }
    }

    const encoder = new TextEncoder();
    const responseStream = new ReadableStream<Uint8Array>({
        async start(controller) {
            let closed = false;
            let firstFrameMs: number | null = null;
            const send = (event: Record<string, unknown>) => {
                if (closed) return;
                if (firstFrameMs === null && typeof event.delta === "string" && event.delta) firstFrameMs = performance.now() - startedMs;
                try {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
                } catch {
                    closed = true;
                }
            };

            // The animal's pace comes first, so the drawer can type the very
            // first word at it.
            if (personaFrame.persona) send(personaFrame);
            // A call speaks the answer as it arrives, in this stream.
            const speaker = call?.speaker(send) ?? null;

            let full = "";
            // Everything up to the sentinel is answer text; once it appears,
            // the rest is follow-ups and must not be shown as part of the answer.
            let emitted = 0;
            let lead = aiLine.lead;
            const show = (words: string) => {
                if (lead && words) {
                    const {text, onSent} = lead;
                    lead = null;
                    send({delta: `${text}\n\n`});
                    onSent();
                }
                send({delta: words});
                speaker?.hear(words);
            };

            const pump = (source: AnswerDeltaSource) => source((delta) => {
                if (!delta) return;
                full += delta;
                const unguarded = visibleAnswerSoFar(full);
                const visible = bondGuard ? bondGuard.visible(unguarded) : unguarded;
                if (visible.length > emitted) {
                    show(visible.slice(emitted));
                    emitted = visible.length;
                }
            });

            const finish = async () => {
                const reply = takenApart(full);
                const split = withFallbackFollowUps(reply.split, showcaseFollowUps);
                // Animal Bond's post-filter on the finished answer and its follow-ups (absent: as it was).
                const guarded = bondGuard ? bondGuard.whole(split.answer).text : split.answer;
                const again = ownGuard && split.answer.trim() && nothingLeft(guarded) && !arkChat?.orderEmptyAnswer ? await sayAgain() : null;
                // AWARE-FIX: an order turn whose words were all taken out still answers (its few words), never an empty bubble.
                const answer = again ?? (guarded.trim() || !arkChat?.orderEmptyAnswer ? guarded : arkChat.orderEmptyAnswer);
                const followUps = again !== null ? [] : bondGuard ? bondGuard.followUps(split.followUps) : split.followUps;
                if (answer.length > emitted) show(answer.slice(emitted));
                // Ark cards v1: the turn's cards ride in `done` beside the companion's fields (nothing added, byte for byte, when there are none).
                const companionFields = {
                    ...(answer.trim() && onCompanion ? await onCompanion(again === null ? reply.lines : extractCompanionLines("").lines, answer).catch(() => ({})) : {}),
                    ...(answer.trim() && arkCardsOn ? await arkTurnCards().catch(() => ({})) : {})
                };
                // On a call, `done` waits until all of it has been spoken.
                await speaker?.finish();
                // The new Talk: this reply brought the animal's story to its end, and all of it went out (on a call: was spoken).
                const lessonDone = reply.lines.lessonTold && again === null && !closed && !request.signal.aborted ? await tellStory(answer).catch(() => ({})) : {};
                const paidAdvice = answer.trim() && !closed && !request.signal.aborted ? await adviceDone() : {};
                const offered = answer.trim() && again === null ? reply.next : null;
                // (One button for one thing: what the reply's own card already does is not offered a second time under it.)
                const next = offered && offerOnCard(offered.type, {answer, ownTrial: reply.lines.trial !== null}) ? null : offered;
                const intentChip = answer.trim() && again === null ? bondChipFor(reply.intent) : null;
                send({done: true, follow_up_prompts: followUps, ...closing, ...companionFields, ...lessonDone, ...paidAdvice, ...(next ? {next} : {}), ...showcaseDone, ...(intentChip ? {intent_chip: intentChip} : {})});
                ended(Boolean(answer.trim()));
                if (answer.trim()) dropShelf();
                // What was shown is kept, so an offer they let pass is not made again (never fails the turn).
                if (next && viewer.userId && speciesId && service) {
                    void recordNextShown(service, {
                        userId: viewer.userId,
                        speciesProfileId: speciesId,
                        captureId: subject.captureId ?? null,
                        type: next.type,
                        surface: "web"
                    });
                }
                // What it drew, by its fence markers only, like the apps' timing line.
                console.info(askTimingLine({answer: answer, totalMs: performance.now() - startedMs, firstFrameMs, smallTalk, ...orderTimingFields}));
                if (answer.trim()) {
                    aiLine.answered();
                    afterAnswer(answer);
                    recordTranscript(answer);
                    rememberStory(again === null ? reply.story : null);
                    // The animal it was sent to has now taken the problem up.
                    if (isGreeting && referral && owner && viewer.userId) {
                        void takeAnimalReferral(owner.service, viewer.userId, referral.id);
                    }
                }
            };

            // A referral already taken up: an empty greeting, which the
            // client takes as no hello.
            if (staleReferral) {
                send({done: true, follow_up_prompts: [], ...closing});
                controller.close();
                return;
            }

            const failures: string[] = [];
            const modelProviders = isGreeting && !greetingFromModel ? [] : providers;
            for (const provider of modelProviders) {
                const source = prestarted && provider === earlyProvider ? prestarted : sourceFor(provider);
                if (!source) continue;
                try {
                    await pump(source);
                    await finish();
                    controller.close();
                    return;
                } catch (error) {
                    if (request.signal.aborted) {
                        // The reader pressed stop. Whatever arrived is already
                        // on their screen and is theirs to keep.
                        ended(emitted > 0);
                        controller.close();
                        return;
                    }
                    // (The status and our word for it, in the log and in the error event: never the other side's text.)
                    failures.push(askFailureLine(error));
                    // A provider that already wrote half an answer cannot be
                    // retried with a second one: the reader would watch the
                    // answer restart mid-sentence.
                    if (emitted > 0) {
                        await finish();
                        controller.close();
                        return;
                    }
                }
            }

            if (fixedGreeting) {
                if (failures.length > 0) console.warn("[ask-animaldex] greeting fell back to the card", failures.join(" | "));
                const hello = visitorNotice ? answerWithAskVisitorNotice(fixedGreeting.text, visitorNotice, "tail") : fixedGreeting.text;
                full = `${hello}\n${ASK_FOLLOW_UP_SENTINEL}\n${fixedGreeting.followUps.join("\n")}`;
                await finish();
                controller.close();
                return;
            }

            // Every stream failed before producing a word. The one-piece path
            // is a different request shape and often survives what killed the
            // stream — a buffering proxy, an SSE-hostile network.
            try {
                const whole = await oneShot();
                if (whole && !(ownGuard && !whole.answer.trim())) {
                    show(shownWhole(whole.answer));
                    await speaker?.finish();
                    send({done: true, follow_up_prompts: whole.followUps, ...closing, ...showcaseDone, ...(whole.intentChip ? {intent_chip: whole.intentChip} : {}), ...(arkCardsOn ? await arkTurnCards().catch(() => ({})) : {}), ...await adviceDone()});
                    ended(Boolean(whole.answer.trim()));
                    if (whole.answer.trim()) dropShelf();
                    console.info(askTimingLine({answer: shownWhole(whole.answer), totalMs: performance.now() - startedMs, firstFrameMs, smallTalk, ...orderTimingFields}));
                    aiLine.answered();
                    afterAnswer(whole.answer);
                    recordTranscript(shownWhole(whole.answer));
                    rememberStory(cleanAskOwnStory(whole.ownStory));
                    controller.close();
                    return;
                }
            } catch {
                // Falls through to the error event below.
            }

            console.error("[ask-animaldex] every provider failed", failures.join(" | "));
            // Nothing was produced, so the message goes back to the budget.
            await refund();
            speaker?.stop();
            send({error: "stream_failed", detail: failures[0] ?? "unknown"});
            controller.close();
        }
    });

    return new Response(responseStream, {status: 200, headers: STREAM_HEADERS});
}
