"use client";

import {useOldArkRests} from "@/components/ark/use-old-ark-rests";
import {type ReactNode, type TouchEvent, useCallback, useEffect, useMemo, useRef, useState} from "react";
import CardTierChip from "@/components/animal-detail/card-tier-chip";
import {SHOWS_BATTLE_TIER} from "@/lib/battle-visibility";
import {ARK_SIMPLE_ENGLISH} from "@/lib/ark-words";
import {AskSubjectBridge, useAskAnimalDex} from "@/components/ask-animaldex/ask-animaldex-provider";
import {useAppFeatureFlag} from "@/components/use-app-feature-flag";
import Image from "next/image";
import {useParams, useRouter, useSearchParams} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import ArkLifeTag, {useArkCaptureLife} from "@/components/ark/ark-life-tag";
import ArkPlaceLine from "@/components/ark/ark-place-line";
import {useZooWait, useZooWaitWords} from "@/components/ark/use-zoo-wait";
import {useArkLifeWords, useArkPhase2Words} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import AppIcon from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import CaptureGiftsPanel from "@/app/[locale]/(authenticated)/app/_components/capture-gifts-panel";
import {MediaCarousel} from "@/app/[locale]/(authenticated)/app/discover-timeline-cards";
import AnimalDetailTabBar, {type AnimalDetailTab} from "@/components/animal-detail/animal-detail-tab-bar";
import AnimalStoryCard, {type AnimalStoryPrinciple} from "@/components/animal-detail/animal-story-card";
import AnimalStatsPanel from "@/components/animal-detail/animal-stats-panel";
import SystemDynamicsSection from "@/components/animal-detail/system-dynamics/system-dynamics-section";
import AnimalPowerBand, {useLearnMoreExpanded} from "@/components/animal-detail/animal-powers/animal-power-band";
import LevelChip from "@/components/card-level/level-chip";
import PrimaryStepButton, {PrimaryStepNote} from "@/components/card-level/primary-step-button";
import {useMentionFlow} from "@/components/ask-animaldex/mention-flow";
import {MentionBarButton} from "@/components/card-level/mention-bar-button";
import {mentionToken} from "@/lib/ark-mention";
import {useArkAboardAnimal} from "@/components/ark/ark-aboard-chip";
import CardLessonCheck from "@/components/card-level/card-lesson-check";
import CardLessonCheckBand from "@/components/card-level/card-lesson-check-band";
import {TRAINING_COPY} from "@/lib/species-training";
import {useCardLevelRead, useCardXp} from "@/components/card-level/use-card-level";
import {useLessonXp, useVisibleDwell} from "@/components/card-level/use-lesson-xp";
import {readCardLevel} from "@/lib/card-level-client";
import {cardDoneNote, cardNextStep} from "@/lib/card-level";
import BondPanel from "@/components/companions/bond-panel";
import {noteOpenStep, useOpenStepUpdates} from "@/components/companions/use-steps";
import type {AnimalStep} from "@/lib/your-step";
import {trialPickedMessage} from "@/lib/your-step-words";
import {useAnimalBond, useCompanionLevel} from "@/components/companions/use-companions";
import {useFusedPowers} from "@/components/animal-detail/fused-powers/use-fused-powers";
import {FusedPowersContext, type FusedPowersContextValue} from "@/components/animal-detail/fused-powers/fused-powers-context";
import {useAnimalPower} from "@/components/animal-detail/animal-powers/use-animal-power";
import HeartsBand from "@/components/debates/hearts-band";
import {useMyDebates} from "@/components/debates/use-debates";
import CaptureMediaManager, {Pill} from "@/components/animal-detail/capture-media/capture-media-manager";
import {CaptureRevealFlow, NewSpeciesCard, RewardShowcase} from "@/components/animal-detail/capture-reveal/capture-reveal";
import SeasonPlace from "@/components/season/season-gate";
import {CaptureCardOptions, CaptureModerationMenu, CaptureShareButton, shareCaptureCard} from "@/components/animal-detail/capture-card-actions";
import {AppearsInBinders, CaptureValidityBand} from "@/components/animal-detail/capture-card-bands";
import type {SpeciesBinderLink} from "@/data/collection-binder-types";
import {captureValidityNotice} from "@/lib/capture-validity-notice";
import {CAPTURE_WORDS_EN, type CaptureWords} from "@/lib/capture-words";
import CaptureMetadataBand from "@/components/animal-detail/capture-metadata-band";
import ArkCaptureBand from "@/components/animal-detail/ark-capture-band";
import SurvivalPanel from "@/components/survival/survival-panel";
import {useSurvivalCard} from "@/components/survival/use-survival-card";
import MomentsStrip from "@/components/capture-videos/moments-strip";
import type {ArkWords} from "@/lib/ark-words";
import type {AppCaptureDetail} from "@/data/authenticated-app";
import type {DiscoverCaptureItem, DiscoverCollectorRef, DiscoverMediaAsset} from "@/data/discover-timeline";
import type {EnhancedAnimalPowerProfile} from "@/data/species-animal-power";
import {resolveReferralId} from "@/lib/ask-animaldex/companion-loop";
import {isPersonRow} from "@/lib/home-photo-wall";
import {COMPANION_WORDS_EN, bondStageText, type CompanionWords} from "@/lib/companion-bond";
import {companionDisplayName} from "@/lib/ask-animaldex/companion-loop";
import {CAPTURE_NICKNAME_EVENT, type CaptureNicknameDetail} from "@/lib/capture-nickname";
import AnimalNameSheet from "@/components/companions/name-sheet";
import {getSpeciesImageRoute} from "@/lib/species-image-public";
import {entryHidden} from "@/lib/hidden-entry-points";
import {isEligibleToMarkAsPet} from "@/lib/capture-media-management";
import {type CaptureReveal, captureRewardBreakdown, captureRewardShowcase, claimCaptureReveal} from "@/lib/capture-reveal";

export type CaptureDetailViewer = {
    userId: string | null;
    isOwner: boolean;
};

type CaptureDetailClientProps = {
    capture: AppCaptureDetail;
    viewer: CaptureDetailViewer;
    /** Community photographer when the card is not the viewer's (iOS `AnimalDetailRoute.spotter`). */
    spotter: DiscoverCollectorRef | null;
    mediaAssets: DiscoverMediaAsset[];
    /** Whether the owner has marked this capture as one of their pets. Always false on somebody else's card. */
    isMarkedAsPet?: boolean;
    /** Ranking cohort used for left/right paging across sibling captures. */
    cohort: {speciesProfileId: string | null; normalizedIdentityKey: string | null};
    /**
     * The species the Power, the Trials and System Dynamics are keyed by. Kept
     * apart from the paging cohort, which only a public card carries — an owned
     * card still has a species to learn from and earn against.
     */
    speciesProfileId: string | null;
    /** What the Animal Power band is built from. Null when the species has no Power. */
    powerProfile?: EnhancedAnimalPowerProfile | null;
    speciesSlug?: string | null;
    speciesName: string;
    descriptor?: string | null;
    story?: string | null;
    principle?: AnimalStoryPrinciple | null;
    rankings?: ReactNode;
    nativeRange?: ReactNode;
    /** Fusion, for the Stats tab (3.2: the old Battle tab). */
    play?: ReactNode;
    /** The bond's words (the Bond tab, the level chip, Talk to it), in the reader's language. */
    companionWords?: CompanionWords;
    /** The card's, the reveal's and the Stats tab's words, in the reader's language. */
    captureWords?: CaptureWords;
    /** The species' AnimalDex number, when it has one. */
    animalDexNumber?: number | null;
    /** The binders the species sits in ("Appears in"; "Added to" on a first capture). */
    binders?: SpeciesBinderLink[];
    /** The Ark band's words: whether this species is aboard the shared Ark. */
    arkWords?: ArkWords;
    /** The catalog's `battleTier.unrated`, in the reader's language. */
    unratedLabel?: string;
};

type CohortPage = {
    ids: string[];
    hasMore: boolean;
    nextOffset: number | null;
};

const COHORT_PAGE_SIZE = 10;

function detailText(details: Record<string, any> | null, ...keys: string[]) {
    for (const key of keys) {
        const value = details?.[key];

        if (typeof value === "string" && value.trim()) {
            return value.trim();
        }
    }

    return null;
}

function detailList(details: Record<string, any> | null, ...keys: string[]) {
    for (const key of keys) {
        const value = details?.[key];

        if (Array.isArray(value)) {
            return value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()));
        }
    }

    return [];
}

/** iOS photographer row: "Spotted by" avatar · name · handle → profile. */
function SpottedByRow({spotter, label}: {spotter: DiscoverCollectorRef; label: string}) {
    const avatar = spotter.avatarUrl ? (
        <img src={spotter.avatarUrl} alt="" className="h-[34px] w-[34px] shrink-0 rounded-full object-cover ring-1 ring-white/[0.12]" />
    ) : (
        <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-white/10 text-xs font-bold text-white/70 ring-1 ring-white/[0.12]">
            {spotter.name.slice(0, 1)}
        </span>
    );
    const body = (
        <>
            {avatar}
            <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-semibold text-white/40">{label}</span>
                <span className="block truncate text-sm font-bold text-white">{spotter.name}</span>
                {spotter.username ? <span className="block truncate text-[11px] font-semibold text-white/55">@{spotter.username}</span> : null}
            </span>
            <AppIcon name="chevron" className="h-4 w-4 shrink-0 text-white/35" />
        </>
    );
    const className = "-mx-5 flex items-center gap-2.5 border-t border-white/[0.06] px-5 py-3.5";

    return spotter.href
        ? <Link href={spotter.href} className={`${className} transition hover:bg-white/[0.03]`}>{body}</Link>
        : <div className={className}>{body}</div>;
}

/** The lesson in one line: the first sentence of the core lesson. */
function firstSentence(text: string | null | undefined): string | null {
    const trimmed = text?.trim();
    if (!trimmed) return null;
    const match = /^(.+?[.!?])(\s|$)/.exec(trimmed);
    return (match ? match[1] : trimmed).trim();
}

export default function CaptureDetailClient({
    capture,
    viewer,
    spotter,
    mediaAssets,
    isMarkedAsPet = false,
    cohort,
    speciesProfileId,
    powerProfile,
    speciesSlug,
    speciesName,
    descriptor,
    story,
    principle,
    rankings,
    nativeRange,
    play,
    companionWords: words = COMPANION_WORDS_EN,
    captureWords = CAPTURE_WORDS_EN,
    animalDexNumber = null,
    binders = [],
    arkWords,
    unratedLabel = "Unrated"
}: CaptureDetailClientProps) {
    const cardWords = captureWords.card;
    const router = useRouter();
    const searchParams = useSearchParams();
    const locale = useParams<{locale?: string}>()?.locale ?? null;
    // About · Bond · Stats on your own card, About · Stats on anyone else's
    // (docs/companion-loop/SPEC.md, phase 3; 3.2 Debates: the Battle tab is the
    // stats, with the hearts band on your own card). Older links still land:
    // `?tab=play`, `?tab=battle` and `?tab=stats` open Stats, `?tab=learn` About.
    const requestedTab = searchParams?.get("tab");
    const cardTabs: AnimalDetailTab[] = viewer.isOwner ? ["about", "bond", "battle"] : ["about", "battle"];
    // `?referral=` is "Talk to …" from another of the owner's animals, and
    // `?talk=1` is a Companions row: this one's chat opens (with a referral,
    // it speaks first about the problem it was sent). `?talk=report` is "I've
    // done it" on a step in the profile's Diary: the chat opens on the report,
    // as the step's card in the chat does (iOS `opensStepReport`).
    const referralId = viewer.isOwner ? resolveReferralId(searchParams?.get("referral")) : null;
    const talkParam = searchParams?.get("talk");
    const opensReport = viewer.isOwner && talkParam === "report";
    // C34-LEVELS: `?talk=warmup` is the Level sheet's "Pass its Training" from another screen: the chat opens on the Warmup.
    const opensWarmup = viewer.isOwner && talkParam === "warmup";
    // `?talk=trial`: the way back with a Trial, pressed on a dead animal's sheet elsewhere.
    const opensWayBack = viewer.isOwner && talkParam === "trial";
    const opensChat = Boolean(referralId) || talkParam === "1" || opensReport || opensWarmup || opensWayBack;
    const {open: openAsk} = useAskAnimalDex();
    // A debate's page, on the step its chosen way became (iOS d2eb6fa4): `?step=report` is
    // "I've done it" (the message bar on the report), `?step=other` "A different step" (the
    // step already dropped there). Taken once, then left out of the address.
    const stepAction = viewer.isOwner ? searchParams?.get("step") : null;
    useEffect(() => {
        if (stepAction === "report" || stepAction === "other") {
            if (stepAction === "report") openAsk(undefined, {kind: "report"});
            else openAsk(words.journey.step.otherMessage);
            const rest = new URLSearchParams(searchParams?.toString() ?? "");
            rest.delete("step");
            const query = rest.toString();
            router.replace(`${window.location.pathname}${query ? `?${query}` : ""}`, {scroll: false});
            return;
        }
        // The Diary's "I've done it" (`?talk=report`): the chat, on the report.
        if (opensReport) openAsk(undefined, {kind: "report"});
        else if (opensWarmup) openAsk(undefined, {kind: "warmup"});
        else if (opensWayBack) openAsk(undefined, {kind: "wayBack"});
        else if (opensChat) openAsk();
    }, [opensChat, opensReport, opensWarmup, opensWayBack, openAsk, stepAction, searchParams, router, words.journey.step.otherMessage]);
    const [tab, setTab] = useState<AnimalDetailTab>(() => {
        if (requestedTab === "play" || requestedTab === "stats" || requestedTab === "battle") return "battle";
        if (requestedTab === "bond" && viewer.isOwner) return "bond";
        return "about";
    });
    const animalPower = useAnimalPower(speciesProfileId);
    // The bond: one level per animal on your own cards, and the Bond tab.
    const companionRow = useCompanionLevel(speciesProfileId, viewer.isOwner);
    const animalBond = useAnimalBond(viewer.isOwner ? speciesProfileId : null);
    // The stage alone on chips; the level and XP are the Bond tab's header (newcomer UX vet, P1-2).
    const bondChip = viewer.isOwner
        ? animalBond.bond
            ? bondStageText(animalBond.bond, words)
            : companionRow ? bondStageText(companionRow, words) : null
        : null;
    // The name you gave this card ("Luna"), as its header, its Bond tab and its chat say it.
    const [nickname, setNickname] = useState<string | null>(viewer.isOwner ? capture.nickname ?? null : null);
    const [showsNameSheet, setShowsNameSheet] = useState(false);
    useEffect(() => {
        setNickname(viewer.isOwner ? capture.nickname ?? null : null);
        setShowsNameSheet(false);
    }, [capture.id, capture.nickname, viewer.isOwner]);
    useEffect(() => {
        if (!viewer.isOwner) return;
        const onNamed = (event: Event) => {
            const detail = (event as CustomEvent<CaptureNicknameDetail>).detail;
            if (detail?.captureId === capture.id) setNickname(detail.nickname);
        };
        window.addEventListener(CAPTURE_NICKNAME_EVENT, onNamed);
        return () => window.removeEventListener(CAPTURE_NICKNAME_EVENT, onNamed);
    }, [capture.id, viewer.isOwner]);
    // "Luna the Gray Wolf" (iOS: the card's own nickname and the animal).
    const companionName = companionDisplayName(nickname, speciesName, words.displayName);
    // The open step, kept in step with the chat and Companions.
    const [openStep, setOpenStep] = useState<AnimalStep | null>(null);
    useEffect(() => {
        setOpenStep(animalBond.bond?.openStep ?? null);
    }, [animalBond.bond]);
    const reloadBond = animalBond.reload;
    useOpenStepUpdates(viewer.isOwner ? speciesProfileId : null, useCallback((step: AnimalStep | null) => {
        setOpenStep(step);
        // A step done or dropped in the chat moves the bond and the record.
        if (!step) void reloadBond();
    }, [reloadBond]));
    const changeStep = useCallback((step: AnimalStep | null) => {
        setOpenStep(step);
        noteOpenStep(speciesProfileId, step);
    }, [speciesProfileId]);
    // 3.2 Debates on your own card: the hearts band's debates and opt-in, and
    // "Compare with other animals" on the Bond tab once its Power is earned.
    // 3.4 R9: Debates hidden; never read, so the card offers none and its Stats tab lists none.
    const myDebates = useMyDebates({captureId: capture.id, active: viewer.isOwner && !entryHidden("debates")});
    const powerEarned = animalBond.bond?.power.earned === true || animalPower.power?.isEarned === true;
    // This card's fused Powers, for Fusion on the Stats tab. The owner's own card only.
    const fusedPowers = useFusedPowers(viewer.isOwner ? capture.id : null);
    const fusedContext = useMemo<FusedPowersContextValue>(() => ({
        state: fusedPowers,
        receiverName: speciesName,
        words: captureWords,
        // XP and stats moved: re-read the card.
        onCardChanged: () => router.refresh()
    }), [fusedPowers, router, speciesName, captureWords]);
    const talk = useCallback((message?: string) => openAsk(message), [openAsk]);
    // C34-LEVELS: the card's XP (its level chip), its steps (the one primary button) and the lesson that earns XP when read or watched.
    const cardXp = useCardXp(capture.id, capture.totalProgressionXP);
    const levelRead = useCardLevelRead(viewer.isOwner ? capture.id : null);
    useEffect(() => {
        if (viewer.isOwner) void readCardLevel(capture.id);
    }, [capture.id, viewer.isOwner]);
    // One path on the bottom button (the owner, 2026-12-18, as iOS): learn its lesson, check what you learned (its quiz, when it has one
    // that is not passed), do the Trial, then talk to it, with "Lesson learned · 40 XP to level 6" under it.
    const nextStep = viewer.isOwner ? cardNextStep(levelRead?.steps ?? null, Boolean(speciesProfileId)) : "talk";
    const levelWords = useArkPhase2Words().levels;
    const [checkingLesson, setCheckingLesson] = useState(false);
    // The Lesson check band reads the quiz again as its sheet opens and closes (a pass moves it).
    const lessonCheckToken = checkingLesson ? 1 : 0;
    const doneNote = viewer.isOwner ? cardDoneNote(nextStep, levelRead?.steps ?? null, cardXp ?? levelRead?.totalXp ?? null, levelWords) : null;
    const sendLessonXp = useLessonXp(capture.id);
    const lessonBandRef = useRef<HTMLDivElement | null>(null);
    // Read its lesson: the lesson band at least half on screen for 8 s in total, or its "Learn more" opened.
    useVisibleDwell(lessonBandRef, {enabled: viewer.isOwner && tab === "about", onReached: () => sendLessonXp("read_lesson")});
    const learnMoreOpen = useLearnMoreExpanded();
    const learnMoreWasOpen = useRef(learnMoreOpen);
    useEffect(() => {
        if (!learnMoreWasOpen.current && learnMoreOpen && viewer.isOwner && tab === "about") sendLessonXp("read_lesson");
        learnMoreWasOpen.current = learnMoreOpen;
    }, [learnMoreOpen, viewer.isOwner, tab, sendLessonXp]);
    const [lessonVideoRequest, setLessonVideoRequest] = useState(0);
    const goToLesson = useCallback(() => {
        setTab("about");
        const calm = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.setTimeout(() => document.getElementById("card-lesson-band")?.scrollIntoView({behavior: calm ? "auto" : "smooth", block: "center"}), 60);
    }, []);
    const levelActions = useMemo(() => ({
        lesson: goToLesson,
        video: () => {
            setTab("about");
            setLessonVideoRequest((count) => count + 1);
        },
        training: () => (speciesProfileId ? setCheckingLesson(true) : openAsk(undefined, {kind: "warmup"})),
        talk: () => talk()
    }), [goToLesson, openAsk, talk, speciesProfileId]);
    const runNextStep = useCallback(() => {
        if (nextStep === "lesson") goToLesson();
        else if (nextStep === "check") setCheckingLesson(true);
        else talk();
    }, [goToLesson, nextStep, talk]);
    // `?lesson=1` / `?lesson=video` is the Level sheet's row from another screen: the lesson, or its video.
    const lessonParam = viewer.isOwner ? searchParams?.get("lesson") : null;
    useEffect(() => {
        if (!lessonParam) return;
        if (lessonParam === "video") levelActions.video();
        else goToLesson();
        const rest = new URLSearchParams(searchParams?.toString() ?? "");
        rest.delete("lesson");
        const query = rest.toString();
        router.replace(`${window.location.pathname}${query ? `?${query}` : ""}`, {scroll: false});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lessonParam]);
    // C34-MISSIONS (a mission's Go): `?levels=1` opens its "How it levels up" sheet, `?arktag=1` its alive tag's sheet. Taken once, then left
    // out of the address; a card whose animal has no tag simply opens.
    const [levelsAsked, setLevelsAsked] = useState(() => viewer.isOwner && searchParams?.get("levels") === "1");
    const [arkTagAsked, setArkTagAsked] = useState(() => viewer.isOwner && searchParams?.get("arktag") === "1");
    const sheetParam = searchParams?.get("levels") || searchParams?.get("arktag") || null;
    useEffect(() => {
        if (!sheetParam) return;
        const rest = new URLSearchParams(searchParams?.toString() ?? "");
        rest.delete("levels");
        rest.delete("arktag");
        const query = rest.toString();
        router.replace(`${window.location.pathname}${query ? `?${query}` : ""}`, {scroll: false});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sheetParam]);
    // Set only when this card was opened by the capture flow that just made it.
    // Claimed once, so reopening or reloading the card plays nothing again.
    // S1 answered for the owner's own card (round 3 R5): the old hearts band and the "was aboard" band step aside.
    const ownArkLife = useArkCaptureLife(viewer.isOwner ? capture.id : null);
    // "@ Mention" (the owner, 2026-12-18, as iOS): the bottom bar splits Talk | @ Mention; a tap asks which of their animals should mention this one.
    const mentionFlow = useMentionFlow();
    const aboardAnimalId = useArkAboardAnimal(viewer.isOwner ? null : capture.id);
    const beginMention = useCallback(() => {
        mentionFlow.begin({
            displayName: companionName,
            mention: {
                token: mentionToken(nickname, speciesName),
                captureId: capture.id,
                arkAnimalId: ownArkLife?.animalId ?? aboardAnimalId ?? null,
                speciesProfileId: speciesProfileId ?? null,
                owner: viewer.isOwner ? "own" : "other"
            }
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mentionFlow.begin, companionName, nickname, speciesName, capture.id, ownArkLife?.animalId, aboardAnimalId, speciesProfileId, viewer.isOwner]);
    const arkLifeKnown = Boolean(ownArkLife);
    // In a zoo its lesson and Trials wait until its release: their buttons stay and say so.
    const zooWait = useZooWait(ownArkLife?.status === "alive" || ownArkLife?.status === "recovering" ? capture.id : null);
    const zooWords = useZooWaitWords();
    const zooAfter = zooWait ? zooWords.after : null;
    const stepNote = zooWait && nextStep !== "talk" ? zooWords.after : doneNote;
    // Survival (`survival_flow`): its card says place, hearts and the way back itself, so the older Ark rows step aside. Null when off.
    const survival = useSurvivalCard(viewer.isOwner ? capture.id : null);
    // "What helps, Heart": the card's own hearts (their price and the healing), under the panel.
    const [survivalHearts, setSurvivalHearts] = useState(false);
    const arkLifeWordsShell = useArkLifeWords();
    const [reveal, setReveal] = useState<CaptureReveal | null>(null);
    /** The reveal first (iOS `CaptureRevealFlowView`), then the card's reward cards. */
    const [revealStage, setRevealStage] = useState<"flow" | "rewards" | null>(null);

    useEffect(() => {
        if (!viewer.isOwner) return;
        let storage: Storage | null = null;
        try {
            storage = window.sessionStorage;
        } catch {
            storage = null;
        }
        const claimed = claimCaptureReveal(storage, capture.id);
        if (!claimed) return;
        setReveal(claimed);
        setRevealStage("flow");
    }, [capture.id, viewer.isOwner]);

    const rewardItems = useMemo(() => reveal ? captureRewardShowcase(
        captureRewardBreakdown({
            baseGameStats: capture.baseGameStats,
            settingTag: capture.settingTag,
            isEligibleCapture: capture.isEligibleCapture,
            hasUncertaintyFallback: capture.hasUncertaintyFallback,
            isNewSpecies: reveal.isNewSpecies
        }),
        reveal.awardedWildUniqueCredit,
        captureWords.reveal
    ) : [], [capture.baseGameStats, capture.hasUncertaintyFallback, capture.isEligibleCapture, capture.settingTag, captureWords.reveal, reveal]);
    const finishRewards = useCallback(() => setRevealStage(null), []);
    const [cohortPage, setCohortPage] = useState<CohortPage>({ids: [capture.id], hasMore: false, nextOffset: null});
    const [isLoadingCohort, setIsLoadingCohort] = useState(false);
    const heroTouchStartRef = useRef<{x: number; y: number} | null>(null);
    const fallbackStory = detailText(capture.premiumDetails, "species_subtitle_story", "speciesSubtitleStory", "summary", "overview");
    const fallbackPrincipleName = detailText(capture.premiumDetails, "principle_name", "principleName", "animal_power", "animalPower");
    const resolvedPrinciple = useMemo<AnimalStoryPrinciple | null>(() => principle ?? (fallbackPrincipleName ? {
        name: fallbackPrincipleName,
        motto: detailText(capture.premiumDetails, "short_motto", "shortMotto", "motto"),
        expression: detailText(capture.premiumDetails, "principle_expression", "principleExpression"),
        coreLesson: detailText(capture.premiumDetails, "core_lesson", "coreLesson", "lesson"),
        biologicalBasis: detailText(capture.premiumDetails, "biological_basis", "biologicalBasis"),
        applicationExample: detailText(capture.premiumDetails, "application_example", "applicationExample"),
        bestUseCases: detailList(capture.premiumDetails, "best_use_cases", "bestUseCases")
    } : null), [capture.premiumDetails, fallbackPrincipleName, principle]);
    const resolvedSpeciesSlug = speciesSlug ?? capture.speciesSlug?.replace(/_/g, "-") ?? "animal";
    const isSignedIn = Boolean(viewer.userId);
    const canInteract = isSignedIn && !viewer.isOwner;
    // Trades paused (shared SPEC section 3.2): no Offer, as iOS hides it.
    const oldArkRests = useOldArkRests();
    const tradesOn = useAppFeatureFlag("trades") && !entryHidden("trades");
    const canOffer = tradesOn && canInteract && !capture.hasUncertaintyFallback;


    // The Story card never carries the Power. There is exactly one Animal Power
    // presentation on Learn — the band directly under the Story — and it is the
    // same for everyone, Pro or not.
    const resolvedPowerProfile = useMemo<EnhancedAnimalPowerProfile | null>(() => powerProfile ?? (
        resolvedPrinciple && speciesProfileId ? {
            speciesProfileId,
            principleName: resolvedPrinciple.name,
            principleExpression: resolvedPrinciple.expression ?? null,
            coreLesson: resolvedPrinciple.coreLesson ?? null,
            shortMotto: resolvedPrinciple.motto ?? null,
            corePattern: null,
            biologicalBasis: resolvedPrinciple.biologicalBasis ?? null,
            applicationExample: resolvedPrinciple.applicationExample ?? null,
            behavioralEvidence: [],
            powerContinuum: null,
            embodimentPractices: [],
            reflectionQuestions: [],
            relatedPowers: [],
            availability: "legacy"
        } : null
    ), [powerProfile, resolvedPrinciple, speciesProfileId]);

    // iOS RankedAnimalDetailPagerView pages across the ranking cohort. The
    // sibling window is fetched after the first paint so the open stays cheap.
    const fetchCohort = useCallback(async (offset: number) => {
        const params = new URLSearchParams({
            captureId: capture.id,
            limit: String(COHORT_PAGE_SIZE),
            offset: String(offset)
        });
        if (cohort.speciesProfileId) params.set("speciesProfileId", cohort.speciesProfileId);
        if (cohort.normalizedIdentityKey) params.set("normalizedIdentityKey", cohort.normalizedIdentityKey);
        const response = await fetch(`/api/app/discover/ranking-siblings?${params.toString()}`, {headers: {Accept: "application/json"}});
        if (!response.ok) return null;
        return await response.json() as {items?: DiscoverCaptureItem[]; hasMore?: boolean; nextOffset?: number | null};
    }, [capture.id, cohort.normalizedIdentityKey, cohort.speciesProfileId]);

    useEffect(() => {
        if (viewer.isOwner || (!cohort.speciesProfileId && !cohort.normalizedIdentityKey)) return undefined;
        let cancelled = false;
        const timer = window.setTimeout(() => {
            void fetchCohort(0).then((payload) => {
                if (cancelled || !payload) return;
                const siblingIds = (payload.items ?? []).map((item) => item.captureId).filter((id) => id !== capture.id);
                if (!siblingIds.length) return;
                // Keep the visible card in slot zero, as iOS does, so the pager
                // never snaps away from what the user is already reading.
                setCohortPage({
                    ids: [capture.id, ...siblingIds],
                    hasMore: Boolean(payload.hasMore),
                    nextOffset: payload.nextOffset ?? null
                });
            });
        }, 280);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [capture.id, cohort.normalizedIdentityKey, cohort.speciesProfileId, fetchCohort, viewer.isOwner]);

    const currentIndex = Math.max(0, cohortPage.ids.indexOf(capture.id));
    const showsPager = cohortPage.ids.length > 1;

    const openSibling = useCallback((id: string) => {
        // Replace, not push: the pager is one sheet on iOS, so Back should
        // return to wherever the detail was opened from.
        router.replace(`/app/capture/${encodeURIComponent(id)}`);
    }, [router]);

    const selectPrevious = useCallback(() => {
        if (currentIndex <= 0) return;
        openSibling(cohortPage.ids[currentIndex - 1]);
    }, [cohortPage.ids, currentIndex, openSibling]);

    const selectNext = useCallback(async () => {
        if (currentIndex < cohortPage.ids.length - 1) {
            openSibling(cohortPage.ids[currentIndex + 1]);
            return;
        }
        if (!cohortPage.hasMore || cohortPage.nextOffset == null || isLoadingCohort) return;
        setIsLoadingCohort(true);
        try {
            const payload = await fetchCohort(cohortPage.nextOffset);
            const appended = (payload?.items ?? []).map((item) => item.captureId).filter((id) => !cohortPage.ids.includes(id));
            setCohortPage((current) => ({
                ids: [...current.ids, ...appended],
                hasMore: Boolean(payload?.hasMore),
                nextOffset: payload?.nextOffset ?? null
            }));
            if (appended[0]) openSibling(appended[0]);
        } finally {
            setIsLoadingCohort(false);
        }
    }, [cohortPage, currentIndex, fetchCohort, isLoadingCohort, openSibling]);

    const close = useCallback(() => {
        if (typeof window !== "undefined" && window.history.length > 1) {
            router.back();
            return;
        }
        router.push("/app");
    }, [router]);

    const handleHeroTouchStart = useCallback((event: TouchEvent<HTMLElement>) => {
        const touch = event.touches[0];
        heroTouchStartRef.current = touch ? {x: touch.clientX, y: touch.clientY} : null;
    }, []);

    const handleHeroTouchEnd = useCallback((event: TouchEvent<HTMLElement>) => {
        const start = heroTouchStartRef.current;
        heroTouchStartRef.current = null;
        const touch = event.changedTouches[0];
        if (!start || !touch) return;
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        // Pull the hero down at the top of the page to close (iOS hero band);
        // horizontal swipes page the cohort only on single-media heroes so a
        // media carousel keeps owning that axis.
        if (dy > 110 && dy > Math.abs(dx) * 1.25 && window.scrollY <= 4) {
            close();
            return;
        }
        if (mediaAssets.length > 1 || !showsPager) return;
        if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
        if (dx < 0) void selectNext();
        else selectPrevious();
    }, [close, mediaAssets.length, selectNext, selectPrevious, showsPager]);

    const nextDisabled = currentIndex >= cohortPage.ids.length - 1 && !cohortPage.hasMore;
    const [heroAsset, setHeroAsset] = useState<DiscoverMediaAsset | null>(null);
    const showsHeroCarousel = mediaAssets.length > 1 || mediaAssets.some((asset) => asset.kind !== "photo");
    // The owner's card manages its media; anybody else's only shows it.
    const canManageMedia = viewer.isOwner && mediaAssets.some((asset) => asset.mediaRowId);
    const canMarkAsPet = viewer.isOwner && isEligibleToMarkAsPet(capture);
    const isUncertain = capture.hasUncertaintyFallback || !capture.isEligibleCapture;
    // The photo's notice: Retake required, a clearer look, or an ineligible photo.
    const validityNotice = captureValidityNotice({
        isOwner: viewer.isOwner,
        captureValidity: capture.captureValidity,
        isEligibleCapture: capture.isEligibleCapture,
        hasUncertaintyFallback: capture.hasUncertaintyFallback,
        isNumbered: animalDexNumber != null,
        justRevealed: reveal !== null,
        captureGrade: capture.captureGrade,
        words: cardWords
    });
    // The card's stored stars, as the reveal pulls them (none for an uncertain capture or when none are stored).
    const revealStars = isUncertain ? null : capture.captureStars;
    const revealPowerName = resolvedPowerProfile?.principleName?.trim() || null;
    const shareCard = useCallback(() => {
        void shareCaptureCard({animalName: capture.animalName, speciesSlug: resolvedSpeciesSlug, imageSrc: capture.imageSrc, words: captureWords});
    }, [capture.animalName, capture.imageSrc, captureWords, resolvedSpeciesSlug]);

    return (
        <div className={`mx-auto w-full max-w-[88rem] ${viewer.isOwner && (resolvedPowerProfile || speciesProfileId) ? "pb-28 lg:pb-12" : "pb-12"}`}>
            {/* iOS toolbar: close and the card's options on the leading edge;
                Share, the Collection and Talk to it on the trailing one. */}
            <div className="mb-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={close}
                        aria-label={captureWords.close}
                        className="grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-white transition hover:bg-white/[0.08]"
                    >
                        <AppIcon name="close" />
                    </button>
                    {viewer.isOwner ? (
                        <CaptureCardOptions captureId={capture.id} canReanalyze words={captureWords} />
                    ) : null}
                </div>
                <div className="flex items-center gap-1">
                    {viewer.isOwner && capture.isEligibleCapture && !capture.hasUncertaintyFallback ? (
                        <CaptureShareButton animalName={capture.animalName} speciesSlug={resolvedSpeciesSlug} imageSrc={capture.imageSrc} words={captureWords} />
                    ) : null}
                    {!viewer.isOwner && spotter && isSignedIn && spotter.userId !== viewer.userId ? (
                        <CaptureModerationMenu
                            captureId={capture.id}
                            ownerUserId={spotter.userId}
                            snapshot={`${capture.animalName} ${capture.scientificName ?? ""}`.trim()}
                            words={captureWords}
                        />
                    ) : null}
                    {viewer.isOwner ? (
                        <Link href="/app/collection" className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-bold text-primary-200">
                            <AppIcon name="collection" /> {cardWords.collection}
                        </Link>
                    ) : null}
                    {/* The card's one main action: it replaces the floating Speak button. On your own card it moves on with the steps
                        (C34-LEVELS: Learn its lesson, Try its Trial, Talk to it); on a phone it sits in a bar above the tab bar (below). */}
                    {resolvedPowerProfile || speciesProfileId ? (
                        viewer.isOwner ? (
                            <span className="hidden flex-col gap-1 lg:flex">
                                <span className="flex gap-2.5">
                                    <PrimaryStepButton step={nextStep} onClick={runNextStep} className="flex flex-1" waits={zooWait !== null} />
                                    <MentionBarButton onClick={beginMention} />
                                </span>
                                <PrimaryStepNote note={stepNote} />
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => talk()}
                                    className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full bg-primary-400 px-4 text-sm font-black text-black transition-colors hover:bg-primary-300"
                                >
                                    {words.bond.talkToIt}
                                </button>
                                <MentionBarButton onClick={beginMention} className="!min-h-11 !flex-none !rounded-full" />
                            </span>
                        )
                    ) : null}
                </div>
            </div>

            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] xl:gap-8">
                {/* The reader's own photo is on screen here, which is the one
                    surface where the assistant may point into a picture. */}
                <AskSubjectBridge
                    scope="species"
                    slug={resolvedSpeciesSlug}
                    name={speciesName}
                    captureId={capture.id}
                    photoUrl={capture.imageSrc}
                    title={capture.animalName}
                    summary={descriptor ?? null}
                    // The animal's face in its chat is its icon art, never a capture photo.
                    avatarUrl={getSpeciesImageRoute(resolvedSpeciesSlug)}
                    companionSpeciesProfileId={viewer.isOwner ? speciesProfileId : null}
                    referralId={referralId}
                />

                {/* Nothing over the photo (DECISIONS section 10, iOS a4aa36db,
                    8f208a57): its media controls only; the name and the chips
                    live under it and on the Stats tab. */}
                <section
                    onTouchStart={handleHeroTouchStart}
                    onTouchEnd={handleHeroTouchEnd}
                    className="relative aspect-[4/5] max-h-[48rem] overflow-hidden border border-white/10 bg-[#090909] lg:sticky lg:top-24 lg:h-[calc(100vh-8rem)] lg:aspect-auto"
                >
                    {canManageMedia ? (
                        <CaptureMediaManager
                            captureId={capture.id}
                            animalName={capture.animalName}
                            assets={mediaAssets}
                            isUncertain={!capture.hasUsableIdentityGuess}
                            isMarkedAsPet={isMarkedAsPet}
                            canMarkAsPet={canMarkAsPet}
                            copyRecordIdLabel={cardWords.copyRecordId}
                            recordIdCopiedLabel={cardWords.recordIdCopied}
                        />
                    ) : showsHeroCarousel ? (
                        <div className="absolute inset-0">
                            <MediaCarousel assets={mediaAssets} animalName={capture.animalName} isUncertain={!capture.hasUsableIdentityGuess} layout="hero" onActiveAssetChange={setHeroAsset} />
                            {heroAsset?.addedByOwner ? (
                                <div className={`pointer-events-none absolute left-3 z-20 ${heroAsset.kind === "photo" ? "top-3" : "top-12"}`}>
                                    <Pill tone="extra">{cardWords.notAnalyzed}</Pill>
                                </div>
                            ) : null}
                        </div>
                    ) : (
                        <>
                            <Image
                                src={capture.imageSrc} unoptimized
                                alt={capture.animalName}
                                fill
                                priority
                                draggable={false}
                                sizes="(min-width: 1024px) 42vw, 100vw"
                                className="object-cover"
                            />
                            {/* Owner 12-11: a long press or right-click lands here, not on the photo. */}
                            <span aria-hidden="true" data-capture-media className="capture-media-shield" />
                        </>
                    )}
                </section>

                <section className="overflow-hidden border border-white/[0.08] bg-[#090909] font-sans">
                    {/* The header block (iOS headerTitle / headerSupportingName): its
                        name, when you gave it one, then the animal. */}
                    <header className="border-b border-white/[0.08] px-5 pb-4 pt-5">
                        <div className="flex items-end gap-2.5">
                            <h1 className="min-w-0 break-words font-display text-3xl font-bold text-white sm:text-4xl xl:text-5xl">{nickname ?? capture.animalName}</h1>
                            {viewer.isOwner ? (
                                // iOS Customize Card → Add Nickname / Edit Nickname.
                                <button
                                    type="button"
                                    onClick={() => setShowsNameSheet(true)}
                                    aria-label={nickname ? words.naming.editNickname : words.naming.addNickname}
                                    title={nickname ? words.naming.editNickname : words.naming.addNickname}
                                    className="mb-1 grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/15 bg-white/[0.04] text-white/80 transition hover:text-white sm:mb-1.5"
                                >
                                    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                        <path d="M4 16h3.5l8-8a2.1 2.1 0 0 0-3-3l-8 8V16Z" />
                                    </svg>
                                </button>
                            ) : null}
                        </div>
                        {nickname ? (
                            <p className="mt-1 text-lg font-semibold text-white/80">{capture.animalName}</p>
                        ) : null}
                        {capture.scientificName ? (
                            <p className="mt-1 text-sm italic text-white/55 sm:text-base">{capture.scientificName}</p>
                        ) : null}
                        {/* The card's level (C34-LEVELS: "Lv 12" and its ring, a tap opens "How {name} levels up"), directly beside the alive tag
                            (3.4 D3), on the owner's own card only (S1 answers nobody else's); the place, "Alive · Zoo → Wild" once released, rides in the tag. */}
                        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2" data-testid="card-chip-row">
                            {SHOWS_BATTLE_TIER && capture.battleTier && capture.isEligibleCapture ? (
                                <CardTierChip tier={capture.battleTier} stats={capture.baseGameStats} word={arkWords?.simple?.tier ?? ARK_SIMPLE_ENGLISH.tier} unratedLabel={unratedLabel} testId="card-tier-chip" />
                            ) : null}
                            <LevelChip captureId={capture.id} xp={cardXp} own={viewer.isOwner} name={nickname ?? capture.animalName} kind={speciesName} actions={viewer.isOwner ? levelActions : undefined} autoOpen={levelsAsked} onAutoOpened={() => setLevelsAsked(false)} />
                            {viewer.isOwner && !survival.card ? <ArkLifeTag captureId={capture.id} name={companionName} kind={speciesName} withPlace autoOpen={arkTagAsked} onAutoOpened={() => setArkTagAsked(false)} /> : null}
                        </div>
                        {/* Where it lives and what it costs, with its date (C34-UPKEEPUI, S7): a tap opens the tag's sheet (renew, release). */}
                        {viewer.isOwner && (!survival.card || (survival.card.place === "gone" && !survival.card.death)) ? <div className="mt-1.5 flex min-w-0"><ArkPlaceLine captureId={capture.id} variant="card" name={companionName} kind={speciesName} /></div> : null}
                        {descriptor ? (
                            <p className="mt-2 max-w-2xl text-[15px] font-medium leading-6 text-white/[0.62]">{descriptor}</p>
                        ) : null}
                        {/* Moments: the animal's videos (3.4 round 3), the owner's own card only; the newest plays free, older ones with Pro. */}
                        {viewer.isOwner ? <MomentsStrip captureId={capture.id} className="mt-4" onLessonWatched={() => sendLessonXp("watched_lesson_video")} openLessonRequest={lessonVideoRequest} /> : null}
                    </header>

                    {survival.card && !oldArkRests ? (
                        <SurvivalPanel
                            card={survival.card}
                            captureId={capture.id}
                            animalId={survival.card.animalId ?? ownArkLife?.animalId ?? null}
                            name={companionName}
                            slug={speciesSlug ? resolvedSpeciesSlug : null}
                            locale={locale ?? "en"}
                            variant="card"
                            onTalk={() => talk()}
                            onChanged={survival.reload}
                            since={capture.createdAt}
                            onTrial={() => setTab("bond")}
                            onHeart={() => setSurvivalHearts(true)}
                        />
                    ) : null}
                    {survival.card && survivalHearts ? (
                        <div className="px-5 pt-4">
                            <HeartsBand captureId={capture.id} hearts={capture.challengeHealth} powerEarned={powerEarned} name={companionName} words={words} mine={myDebates} />
                        </div>
                    ) : null}

                    {viewer.isOwner ? <SeasonPlace at="card" captureId={capture.id} /> : null}

                    <div className="px-5 pt-5">
                        <AnimalDetailTabBar value={tab} onChange={setTab} tabs={cardTabs} labels={{about: words.card.about, bond: words.card.bond, battle: words.card.stats}} />
                    </div>

                    <div
                        role="tabpanel"
                        aria-label={words.card.about}
                        hidden={tab !== "about"}
                        className={tab === "about" ? "mt-5 px-5 pb-5" : "hidden"}
                    >
                        {validityNotice ? (
                            <div className="-mx-5">
                                <CaptureValidityBand notice={validityNotice} retakeLabel={cardWords.retake} />
                            </div>
                        ) : null}
                        {/* Capture notices stay with the identity they are about. */}
                        {reveal?.isNewSpecies ? (
                            <div className="-mx-5">
                                <NewSpeciesCard animalName={capture.animalName} settingTag={capture.settingTag} words={captureWords.reveal} />
                            </div>
                        ) : null}
                        {/* The Power at a glance, its rows behind one Learn more, then
                            the story, then System Dynamics and the rest (iOS 06d80a58).
                            No form: the Power is earned with the animal, in its chat. */}
                        {resolvedPowerProfile && !capture.hasUncertaintyFallback ? (
                            <div className="-mx-5" ref={lessonBandRef} id="card-lesson-band" data-testid="card-lesson-band">
                                <AnimalPowerBand
                                    profile={resolvedPowerProfile}
                                    power={animalPower.power}
                                    speciesProfileId={speciesProfileId}
                                    words={cardWords}
                                    /* `humanContext` is "Pet", "Captive", "Free-ranging": it says nothing about a photo of a person. */
                                    qualityWords={isPersonRow({normalized_identity_key: cohort.normalizedIdentityKey, animal_name: capture.animalName, scientific_name: capture.scientificName}) ? null : words.ark}
                                    answers={viewer.isOwner ? {captureId: capture.id, words: {yourAnswers: words.ark.yourAnswers, showMore: words.ark.appNav.showMore, showLess: words.ark.cards.circle.showLess, delete: words.ark.match.delete, more: words.tab.options}} : null}
                                />
                            </div>
                        ) : null}
                        {/* The Ark: is this species aboard, and the next move (see it, or a capture that brings one). */}
                        {arkWords && !oldArkRests && !survival.card && !capture.hasUncertaintyFallback && (speciesProfileId || speciesSlug) ? (
                            <div className="-mx-5">
                                <ArkCaptureBand
                                    speciesProfileId={speciesProfileId}
                                    slug={speciesSlug ? resolvedSpeciesSlug : null}
                                    name={speciesName}
                                    words={arkWords}
                                    onTalk={() => talk()}
                                    // The reader's own capture: the band says what it did (captures + thrive); anyone else's, the species' only.
                                    captureId={viewer.isOwner ? capture.id : null}
                                    // R5: the alive tag says not-aboard / gone and its sheet holds the way back.
                                    lifeKnown={viewer.isOwner && arkLifeKnown}
                                />
                            </div>
                        ) : null}
                        <div className="-mx-5" {...(resolvedPowerProfile && !capture.hasUncertaintyFallback ? {} : {ref: lessonBandRef, id: "card-lesson-band"})}>
                            <AnimalStoryCard
                                contentKey={`${capture.id}:${resolvedSpeciesSlug}`}
                                story={story ?? fallbackStory}
                                principle={resolvedPowerProfile ? null : resolvedPrinciple}
                                settingTag={capture.settingTag}
                            />
                        </div>
                        <div className="mt-5">
                            <SystemDynamicsSection
                                speciesProfileId={speciesProfileId}
                                animalName={speciesName}
                                defersHeadlineToAnimalPower={Boolean(resolvedPowerProfile)}
                            />
                        </div>
                        {binders.length ? (
                            <div className="-mx-5 mt-5 border-t border-white/[0.08]">
                                <AppearsInBinders binders={binders} words={cardWords} />
                            </div>
                        ) : null}
                        {spotter ? <div className="mt-5"><SpottedByRow spotter={spotter} label={cardWords.spottedBy} /></div> : null}
                        <div className="mt-5">
                            <CaptureMetadataBand
                                captureId={capture.id}
                                capturedAt={capture.createdAt}
                                locationLabel={capture.locationLabel}
                                locationHref={capture.locationLat != null && capture.locationLng != null
                                    ? `https://www.google.com/maps/search/?api=1&query=${capture.locationLat},${capture.locationLng}`
                                    : null}
                                saved={viewer.isOwner}
                                savedLabel={cardWords.savedInCollection}
                            />
                            {nativeRange ? <div className="-mx-5">{nativeRange}</div> : null}
                        </div>
                        {/* 3.4 R9: gifts hidden. */}
                        {capture.isDiscoverable && !entryHidden("gifts") ? <CaptureGiftsPanel captureId={capture.id} canSend={canInteract} /> : null}
                    </div>

                    {viewer.isOwner ? (
                        <div
                            role="tabpanel"
                            aria-label={words.card.bond}
                            hidden={tab !== "bond"}
                            className={tab === "bond" ? "mt-5 pb-5" : "hidden"}
                        >
                            {/* iOS AnimalBondView on the card: no Warmup button (the
                                Warmup is the chat's), and its Power before its Trials. */}
                            <BondPanel
                                bond={animalBond.bond}
                                didLoad={animalBond.didLoad}
                                speciesProfileId={speciesProfileId}
                                slug={resolvedSpeciesSlug}
                                name={companionName}
                                powerName={resolvedPowerProfile?.principleName ?? null}
                                openStep={openStep}
                                onStepChange={changeStep}
                                onTalk={() => talk()}
                                after={zooAfter}
                                // "I did it" tells the animal, in its chat.
                                onDidIt={() => openAsk(undefined, {kind: "report"})}
                                onDropped={() => talk(words.journey.step.otherMessage)}
                                onTrialPicked={(frequency) => talk(trialPickedMessage(frequency, words) ?? undefined)}
                                // From the first problem, Power earned or not (Debates v2, iOS 059ba3df).
                                onDebate={myDebates.enabled ? () => openAsk(undefined, {kind: "debate"}) : null}
                                onBondChanged={animalBond.setBond}
                                // Owner 2026-12-19 (iOS CardLessonCheckBand): where this animal's lesson check stands, and a way in.
                                lessonCheckBand={speciesProfileId ? (
                                    <CardLessonCheckBand speciesProfileId={speciesProfileId} reloadToken={lessonCheckToken} onTake={() => setCheckingLesson(true)} after={zooAfter} />
                                ) : null}
                                locale={locale}
                                words={words}
                            />
                        </div>
                    ) : null}

                    <div
                        role="tabpanel"
                        aria-label={words.card.stats}
                        hidden={tab !== "battle"}
                        className={tab === "battle" ? "mt-5 px-5 pb-5" : "hidden"}
                    >
                        {viewer.isOwner && !arkLifeKnown ? (
                            // 3.2 Debates: the hearts band where the battle tools were, under
                            // the tab bar: hearts, healing, the roster opt-in, its debates. Round 3 R5: once S1
                            // answers for this card, the alive tag (hearts beside it) and its sheet are the one
                            // status and the one revive path; no debate/roster words, no "Restore a heart" row.
                            <div className="mb-5">
                                <HeartsBand
                                    captureId={capture.id}
                                    hearts={capture.challengeHealth}
                                    powerEarned={powerEarned}
                                    name={companionName}
                                    words={words}
                                    mine={myDebates}
                                />
                            </div>
                        ) : null}
                        {capture.isEligibleCapture && !capture.hasUncertaintyFallback ? (
                            <AnimalStatsPanel
                                speciesName={speciesName}
                                speciesSlug={resolvedSpeciesSlug}
                                baseStats={capture.baseGameStats}
                                effectiveStats={capture.effectiveGameStats}
                                totalProgressionXP={capture.totalProgressionXP}
                                recentProgressionSource={capture.recentProgressionSource}
                                captureGrade={capture.captureGrade}
                                gradeBreakdown={capture.gradeBreakdown}
                                settingTag={capture.settingTag}
                                humanContext={capture.humanContext}
                                conservationTier={capture.conservationTier}
                                bondChip={bondChip}
                                onBondLevel={viewer.isOwner ? () => setTab("bond") : null}
                                words={captureWords.stats}
                                arkGain={capture.arkStatGains ?? null}
                            />
                        ) : null}
                        {rankings ? <div className="mt-5">{rankings}</div> : null}
                        {viewer.isOwner ? (
                            // Fusion, and the Powers fused into this card.
                            <div className="mt-5">
                                <FusedPowersContext.Provider value={fusedContext}>
                                    {play}
                                </FusedPowersContext.Provider>
                            </div>
                        ) : canOffer ? (
                            // Someone else's card: an offer for it.
                            <div className="-mx-5 mt-5 flex flex-wrap gap-2 border-y border-white/[0.08] px-5 py-4">
                                <Link href={`/app/trades?theirCapture=${encodeURIComponent(capture.id)}`} className="inline-flex min-h-11 items-center gap-2 border border-white/10 bg-white/[0.04] px-4 text-sm font-bold text-white">
                                    <AppIcon name="trade" /> {cardWords.offer}
                                </Link>
                            </div>
                        ) : null}
                    </div>
                </section>
            </div>

            {reveal && revealStage === "flow" ? (
                // iOS CaptureRevealFlowView: identity, the discovery, then the animal.
                <CaptureRevealFlow
                    captureId={viewer.isOwner ? capture.id : null}
                    lifeWords={arkLifeWordsShell}
                    locale={locale ?? "en"}
                    photoSrc={capture.imageSrc}
                    slug={resolvedSpeciesSlug}
                    animalName={capture.animalName}
                    scientificName={capture.scientificName}
                    dexNumber={animalDexNumber}
                    isNewSpecies={reveal.isNewSpecies}
                    totalSightings={reveal.totalSightings}
                    isUncertain={isUncertain}
                    companion={revealPowerName ? {
                        powerName: revealPowerName,
                        lesson: resolvedPowerProfile?.shortMotto ?? firstSentence(resolvedPowerProfile?.coreLesson)
                    } : null}
                    powerEarned={powerEarned}
                    stars={revealStars}
                    binders={reveal.isNewSpecies ? binders : []}
                    awardsFreeCredit={reveal.awardedWildUniqueCredit}
                    onTalk={() => {
                        setRevealStage(null);
                        talk();
                    }}
                    onSeeCard={() => setRevealStage(rewardItems.length ? "rewards" : null)}
                    onShare={viewer.isOwner && !isUncertain ? shareCard : null}
                    words={captureWords.reveal}
                />
            ) : null}
            {reveal && revealStage === "rewards" && rewardItems.length ? (
                <RewardShowcase items={rewardItems} onFinished={finishRewards} words={captureWords.reveal} />
            ) : null}

            {showsPager ? (
                // iOS `rankedPagerChrome`: ‹ n / N ›. The web has no bottom bar,
                // so it sits on the bottom edge at every width.
                <div className="pointer-events-none fixed inset-x-0 bottom-6 z-30 flex justify-center">
                    <div className="pointer-events-auto flex items-center gap-3.5 rounded-full bg-[#090909]/60 p-1.5 backdrop-blur-md">
                        <button
                            type="button"
                            onClick={selectPrevious}
                            disabled={currentIndex <= 0}
                            aria-label={cardWords.previousCapture}
                            className="grid h-10 w-10 place-items-center rounded-full bg-[#090909]/45 text-white disabled:opacity-35"
                        >
                            <AppIcon name="back" className="h-4 w-4" />
                        </button>
                        <span className="rounded-full border border-white/[0.12] bg-[#090909]/45 px-3 py-1.5 font-mono text-[11px] font-semibold text-white/[0.92]">
                            {currentIndex + 1} / {cohortPage.ids.length}{cohortPage.hasMore ? "+" : ""}
                        </span>
                        <button
                            type="button"
                            onClick={() => void selectNext()}
                            disabled={nextDisabled || isLoadingCohort}
                            aria-label={cardWords.nextCapture}
                            className="grid h-10 w-10 place-items-center rounded-full bg-[#090909]/45 text-white disabled:opacity-35"
                        >
                            <AppIcon name="chevron" className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            ) : null}
            {/* The one primary step, on a phone: a bar above the tab bar (the toolbar carries it on a desktop). */}
            {viewer.isOwner && !survival.card && (resolvedPowerProfile || speciesProfileId) && !reveal ? (
                <div className="pointer-events-none fixed inset-x-0 bottom-[var(--app-tabbar-h,0px)] z-30 bg-gradient-to-t from-black via-black/75 to-transparent px-4 pb-3 pt-8 lg:hidden" data-testid="card-primary-bar">
                    <div className="pointer-events-auto flex gap-2.5">
                        <PrimaryStepButton step={nextStep} onClick={runNextStep} className="flex flex-1" waits={zooWait !== null} />
                        <MentionBarButton onClick={beginMention} />
                    </div>
                    <PrimaryStepNote note={stepNote} className="pointer-events-auto mt-1.5" />
                </div>
            ) : null}
            {mentionFlow.picker}
            {checkingLesson && speciesProfileId ? (
                <CardLessonCheck
                    speciesProfileId={speciesProfileId}
                    words={levelWords}
                    closeLabel={TRAINING_COPY.close}
                    tryAgainLabel={TRAINING_COPY.tryAgain}
                    onPassed={() => {
                        setCheckingLesson(false);
                        void readCardLevel(capture.id);
                    }}
                    onReadAgain={() => {
                        setCheckingLesson(false);
                        window.setTimeout(goToLesson, 350);
                    }}
                    onClose={() => setCheckingLesson(false)}
                />
            ) : null}
            {showsNameSheet && viewer.isOwner ? (
                <AnimalNameSheet
                    captureId={capture.id}
                    animalName={capture.animalName}
                    initialName={nickname}
                    mode="card"
                    words={words}
                    // The save's event names it here, in its chat and on its rows.
                    onSaved={() => undefined}
                    onClose={() => setShowsNameSheet(false)}
                />
            ) : null}
        </div>
    );
}
