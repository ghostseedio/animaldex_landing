"use client";

import {Suspense, useCallback, useEffect, useMemo, useRef, useState} from "react";
import {usePathname, useSearchParams} from "next/navigation";
import {AppEmpty, AppPage, AppPageHeader, AppPrimaryLink, AppProgress, AppSurface} from "@/app/[locale]/(authenticated)/app/_components/app-ui";
import AppIcon from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import {trackEvent} from "@/lib/analytics";
import StoreLink from "@/components/store/store-link";
import {
    canImportSelection,
    candidateNeedsRescreen,
    IMPORT_SETTING_TAGS,
    indexNumber,
    isGenuinelyUnknown,
    isSelectableForImport,
    INSTAGRAM_IMPORT_PATH,
    isActiveInstagramConnection,
    isGroupLevel,
    isVideoMedia,
    mediaPreviewUrl,
    parseConnectQuery,
    primaryReviewAction,
    requiresReauthorization,
    requiresReauthorizationStatus,
    reviewCandidates,
    selectedRows,
    speciesChoices,
    type ScreeningBillingSummary,
    type ExternalImportCandidateRow,
    type ExternalImportConnectionRow,
    type ExternalImportOperation,
    type ImportSettingTag,
    type InstagramImportQuote,
    type InstagramMaterializationQuote
} from "@/lib/instagram-import";
import {
    fillImportWords,
    importCatalogStatusLine,
    importChargeHintText,
    importConnectMessage,
    importConnectionStatus,
    importCreditsLabel,
    importDisplayName,
    importErrorText,
    importIndexStatusLine,
    importIndexedTitle,
    importLocationButtonTitle,
    importLocationSummary,
    importMaterializationCostLabel,
    importPrimaryButtonTitle,
    importReviewHint,
    importScreeningCostLabel,
    importScreeningSummary,
    importSelectionBlocker,
    importSettingLabel,
    importSeveralNote,
    importSummaryHeadline,
    importTitleText,
    importUnscreenedBanner,
    type AppImportWords
} from "@/lib/app-import-words";
import {useAppCredits} from "@/app/[locale]/(authenticated)/app/_components/app-credits";
import {PurchaseChoice} from "@/app/[locale]/(authenticated)/app/_components/purchase-choice";
import {billingStatusIsServerFulfilled, parseBillingQuery} from "@/lib/web-store-catalog";
import {
    ESCALATION_FRAME_POSITIONS,
    extractInstagramReelFrames,
    INITIAL_FRAME_POSITIONS,
    shouldEscalateFrames,
    type InstagramReelFramePayload
} from "@/lib/instagram-reel-frames";

type Phase = "connecting" | "disconnected" | "finding" | "reviewing" | "importing" | "finished";
type Sheet = "location" | "species" | "accuracy" | null;
type Failure = {name: string; reason: string};
/** The notices the page can show, as the words key they say (so the empty state can tell which one is up). */
type NoticeKey = "noticeVideosSkipped" | "noticeNoNew" | "noticePaused";

type StatusPayload = {
    connection: ExternalImportConnectionRow | null;
    operation: ExternalImportOperation | null;
    candidates: ExternalImportCandidateRow[];
};

const SELECTION_STORAGE_KEY = "animaldex.instagramImport.selectedIds";

function readStoredSelection() {
    if (typeof window === "undefined") return [] as string[];
    try {
        const parsed = JSON.parse(window.sessionStorage.getItem(SELECTION_STORAGE_KEY) || "[]");
        return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
    } catch {
        return [];
    }
}

function writeStoredSelection(ids: Iterable<string>) {
    if (typeof window === "undefined") return;
    window.sessionStorage.setItem(SELECTION_STORAGE_KEY, JSON.stringify(Array.from(ids)));
}

async function importRequest<T = any>(action: string, extra: Record<string, unknown> = {}): Promise<T> {
    const maxBusyRetries = 8;
    for (let attempt = 0; ; attempt += 1) {
        const response = await fetch("/api/app/import", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({action, ...extra})
        });
        const payload = await response.json().catch(() => ({error: "Import failed."}));
        if (response.status === 429 && payload.retryable !== false && attempt < maxBusyRetries) {
            const wait = Math.min(30_000, Math.max(1000, Number(payload.retry_after_ms) || 4000));
            await new Promise((resolve) => setTimeout(resolve, wait));
            continue;
        }
        if (!response.ok) throw new Error(payload.error || "Import failed.");
        return payload as T;
    }
}

async function loadStatus(): Promise<StatusPayload> {
    const response = await fetch("/api/app/import", {cache: "no-store"});
    const payload = await response.json().catch(() => ({error: "Could not load Instagram status."}));
    if (!response.ok) throw new Error(payload.error || "Could not load Instagram status.");
    return payload as StatusPayload;
}

function proxiedMediaUrl(url: string | null | undefined) {
    if (!url) return null;
    return `/api/app/import/media?url=${encodeURIComponent(url)}`;
}

function InstagramImportClientInner({words}: {words: AppImportWords}) {
    const wordsRef = useRef(words);
    wordsRef.current = words;
    const pathname = usePathname() || INSTAGRAM_IMPORT_PATH;
    const searchParams = useSearchParams();
    const [phase, setPhase] = useState<Phase>("connecting");
    const [connection, setConnection] = useState<ExternalImportConnectionRow | null>(null);
    const [candidates, setCandidates] = useState<ExternalImportCandidateRow[]>([]);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [error, setError] = useState<string | null>(importConnectMessage(parseConnectQuery(searchParams.get("connect")), words));
    const [busy, setBusy] = useState(false);
    const [isSearching, setIsSearching] = useState(false);
    const [progressHeadline, setProgressHeadline] = useState(words.progressInitial);
    const [progressDetail, setProgressDetail] = useState<string | null>(null);
    const [importHeadline, setImportHeadline] = useState("");
    const [importFraction, setImportFraction] = useState(0);
    const [imported, setImported] = useState(0);
    const [failures, setFailures] = useState<Failure[]>([]);
    const [sheet, setSheet] = useState<Sheet>(null);
    const [speciesCandidate, setSpeciesCandidate] = useState<ExternalImportCandidateRow | null>(null);
    const [notice, setNotice] = useState<NoticeKey | null>(null);
    const [billingNotice, setBillingNotice] = useState<string | null>(null);
    const jobIdRef = useRef<string | null>(null);
    const searchingRef = useRef(false);
    const cancelledRef = useRef(false);
    const quoteResolverRef = useRef<((accepted: boolean) => void) | null>(null);
    const [quote, setQuote] = useState<InstagramImportQuote | null>(null);
    const [materializationQuote, setMaterializationQuote] = useState<InstagramMaterializationQuote | null>(null);
    const [lastScreeningBillingSummary, setLastScreeningBillingSummary] = useState<ScreeningBillingSummary | null>(null);
    const credits = useAppCredits();

    const connected = isActiveInstagramConnection(connection);
    const visibleCandidates = useMemo(() => reviewCandidates(candidates), [candidates]);
    const selectedList = useMemo(() => selectedRows(visibleCandidates, selected), [visibleCandidates, selected]);
    const action = primaryReviewAction(selectedList);
    const blocker = importSelectionBlocker(selectedList, words);
    const unscreenedCount = useMemo(
        () => visibleCandidates.filter(candidateNeedsRescreen).length,
        [visibleCandidates],
    );
    const importChargeHint = importChargeHintText(action, materializationQuote, words);

    useEffect(() => {
        writeStoredSelection(selected);
    }, [selected]);

    useEffect(() => {
        if (action !== "importPosts" || selectedList.length === 0) return;
        void importRequest<InstagramMaterializationQuote>("quote-materialization", {
            candidateIds: selectedList.map((row) => row.candidate_id),
        }).then((quoted) => setMaterializationQuote(quoted)).catch(() => undefined);
    }, [action, selectedList]);

    const quoteRef = useRef(quote);
    const materializationQuoteRef = useRef(materializationQuote);
    quoteRef.current = quote;
    materializationQuoteRef.current = materializationQuote;

    useEffect(() => {
        const billing = parseBillingQuery(searchParams.get("billing"));
        if (!billing) return;
        const w = wordsRef.current;
        if (billing === "cancel") {
            setBillingNotice(w.billingCancelled);
            return;
        }
        if (billing === "pending") {
            setBillingNotice(w.billingPending);
            return;
        }
        const purchaseId = searchParams.get("purchase_id");
        if (!purchaseId) {
            setBillingNotice(w.billingNoPurchase);
            return;
        }
        setBillingNotice(w.billingReceived);
        let stopped = false;
        (async () => {
            for (let attempt = 0; attempt < 8 && !stopped; attempt += 1) {
                try {
                    const statusUrl = `/api/app/billing/status?purchase_id=${encodeURIComponent(purchaseId)}`;
                    const response = await fetch(statusUrl);
                    const payload = await response.json() as {balance?: number; is_pro?: boolean; fulfilled?: boolean};
                    if (typeof payload.balance === "number") credits.setBalance(payload.balance);
                    if (billingStatusIsServerFulfilled(payload)) {
                        if (payload.is_pro) trackEvent("pro_activated", {source: "import_page"});
                        setBillingNotice(payload.is_pro ? w.billingProRefreshing : w.billingCreditsRefreshing);
                        trackEvent("web_checkout_completed_server_confirmed", {
                            source: "import_page",
                            pro: Boolean(payload.is_pro),
                            provider: "paddle"
                        });
                        const screening = quoteRef.current;
                        if (screening?.operation_id) {
                            try {
                                const quoted = await importRequest<InstagramImportQuote>("quote-operation", {jobId: screening.operation_id});
                                setQuote(quoted);
                            } catch {
                                // Keep the existing quote; the user can tap Refresh.
                            }
                        }
                        const materialization = materializationQuoteRef.current;
                        if (materialization) {
                            try {
                                const quoted = await importRequest<InstagramMaterializationQuote>("quote-materialization", {
                                    candidateIds: Array.from(readStoredSelection())
                                });
                                setMaterializationQuote(quoted);
                            } catch {
                                // Keep the existing quote; the user can tap Refresh.
                            }
                        }
                        setBillingNotice(payload.is_pro ? w.billingProDone : w.billingCreditsDone);
                        return;
                    }
                } catch {
                    // keep polling
                }
                await new Promise((resolve) => window.setTimeout(resolve, 700 * (attempt + 1)));
            }
            if (!stopped) setBillingNotice(w.billingStillUpdating);
        })();
        return () => {
            stopped = true;
        };
    }, [credits, searchParams]);

    const applyStatus = useCallback((payload: StatusPayload, nextPhase?: Phase) => {
        setConnection(payload.connection);
        const nextCandidates = Array.isArray(payload.candidates) ? payload.candidates : [];
        setCandidates(nextCandidates);
        setSelected((current) => {
            const stored = readStoredSelection();
            const merged = new Set([...Array.from(current), ...stored]);
            return new Set(Array.from(merged).filter((id) => {
                const row = nextCandidates.find((candidate) => candidate.candidate_id === id);
                return row != null && isSelectableForImport(row);
            }));
        });
        if (nextPhase) {
            setPhase(nextPhase);
            return;
        }
        if (!isActiveInstagramConnection(payload.connection)) {
            setPhase("disconnected");
            return;
        }
        setPhase(reviewCandidates(nextCandidates).length ? "reviewing" : "disconnected");
    }, []);

    const reload = useCallback(async () => {
        const payload = await loadStatus();
        applyStatus(payload, connected || isActiveInstagramConnection(payload.connection)
            ? (reviewCandidates(payload.candidates).length ? "reviewing" : "disconnected")
            : "disconnected");
        setError(null);
        return payload;
    }, [applyStatus, connected]);

    const confirmQuote = useCallback(async (jobId: string): Promise<boolean> => {
        const quoted = await importRequest<InstagramImportQuote>("quote-operation", {jobId});
        setQuote(quoted);
        if (quoted.accepted || quoted.posts_requiring_processing === 0) {
            setLastScreeningBillingSummary(importScreeningSummary(quoted, wordsRef.current));
            if (quoted.accepted) setQuote(null);
            return true;
        }
        trackEvent("instagram_import_quote_viewed", {
            credit_cost: quoted.credit_cost,
            post_count_bucket: quoted.posts_requiring_processing >= 500 ? "500+" : quoted.posts_requiring_processing >= 100 ? "100+" : "under_100",
            pro: quoted.pro_included,
            source: "import_page"
        });
        return new Promise<boolean>((resolve) => {
            quoteResolverRef.current = resolve;
        });
    }, []);

    const continueScreening = useCallback(async (jobId: string, connectionId: string, includeThumbnails: boolean, recheck: boolean) => {
        if (includeThumbnails) {
            setProgressHeadline(wordsRef.current.progressSpotting);
            let screened = 0;
            while (!cancelledRef.current) {
                const batch = await importRequest<{processed: number; remaining: number}>("screen", {
                    connectionId,
                    jobId,
                    limit: 8
                });
                screened += batch.processed ?? 0;
                const total = screened + (batch.remaining ?? 0);
                setProgressDetail(total > 0 ? fillImportWords(wordsRef.current.detailScreened, {screened, total}) : null);
                if (!batch.remaining || !batch.processed) break;
            }
        }

        setProgressHeadline(recheck ? wordsRef.current.progressRecheckVideos : wordsRef.current.progressCloserVideos);
        let done = 0;
        let skippedVideos = 0;
        let cursor: string | null = null;
        type FrameTargetsPage = {targets: Array<{candidate_id: string; media_url: string | null}>; next_cursor: string | null};
        do {
            const page: FrameTargetsPage = await importRequest<FrameTargetsPage>("frame-targets", {
                connectionId,
                jobId,
                cursor,
                limit: 5
            });
            for (const target of page.targets ?? []) {
                if (cancelledRef.current) throw new Error("frame_extraction_interrupted");
                done += 1;
                setProgressDetail(fillImportWords(done === 1 ? wordsRef.current.detailVideosOne : wordsRef.current.detailVideosOther, {count: done}));
                const source = proxiedMediaUrl(target.media_url);
                if (!source) {
                    skippedVideos += 1;
                    continue;
                }
                let videoSrc = source;
                let frames: InstagramReelFramePayload[] = [];
                let extractionMeta = {path: "remote" as const, bytesTransferred: 0, durationMs: 0};
                try {
                    try {
                        const initial = await extractInstagramReelFrames({
                            src: videoSrc,
                            positions: INITIAL_FRAME_POSITIONS
                        });
                        frames = initial.frames;
                        extractionMeta = initial;
                    } catch {
                        const refreshed = await importRequest<{
                            media?: Array<{playable_media_reference?: string | null; has_playable_source?: boolean | null}>;
                        }>("media-refresh", {candidateId: target.candidate_id});
                        const playable = refreshed.media?.find((item) => item.has_playable_source && item.playable_media_reference);
                        const retrySource = proxiedMediaUrl(playable?.playable_media_reference);
                        if (!retrySource) throw new Error("frame_extraction_interrupted");
                        videoSrc = retrySource;
                        const initial = await extractInstagramReelFrames({
                            src: videoSrc,
                            positions: INITIAL_FRAME_POSITIONS
                        });
                        frames = initial.frames;
                        extractionMeta = initial;
                    }
                    let result = await importRequest<{escalate?: boolean}>("frame-screen", {
                        candidateId: target.candidate_id,
                        jobId,
                        frames,
                        extraction: {path: extractionMeta.path, bytes_transferred: extractionMeta.bytesTransferred, duration_ms: extractionMeta.durationMs}
                    });
                    if (shouldEscalateFrames(result, frames.length)) {
                        const more = await extractInstagramReelFrames({
                            src: videoSrc,
                            positions: ESCALATION_FRAME_POSITIONS,
                            startIndex: frames.length
                        });
                        frames = frames.concat(more.frames);
                        result = await importRequest("frame-screen", {
                            candidateId: target.candidate_id,
                            jobId,
                            frames,
                            extraction: {path: more.path, bytes_transferred: more.bytesTransferred, duration_ms: more.durationMs}
                        });
                    }
                } catch {
                    if (cancelledRef.current) throw new Error("frame_extraction_interrupted");
                    skippedVideos += 1;
                }
            }
            cursor = page.next_cursor ?? null;
        } while (cursor && !cancelledRef.current);
        return skippedVideos;
    }, []);

    const runSearch = useCallback(async (resume?: ExternalImportOperation | null, connectionId = connection?.connection_id) => {
        if (!connectionId || searchingRef.current) return;
        if (!resume) {
            try {
                const activePayload = await importRequest<{operation: ExternalImportOperation | null}>("active-operation", {connectionId});
                if (activePayload.operation) {
                    resume = activePayload.operation;
                }
            } catch {
                // Start a fresh scan when active-operation cannot be read.
            }
        }
        searchingRef.current = true;
        setIsSearching(true);
        setPhase("finding");
        setError(null);
        cancelledRef.current = false;
        const recheck = resume?.operation_kind === "recheck";
        const thumbnailRescreen = resume?.operation_kind === "recheck"
            && resume.stage === "thumbnail_screening";
        try {
            trackEvent("instagram_scan_started", {source: "import_page"});
            setProgressHeadline(thumbnailRescreen
                ? wordsRef.current.progressCheckingAgain
                : recheck ? wordsRef.current.progressAnotherLook : wordsRef.current.progressLookingNew);
            setProgressDetail(null);
            let jobId = resume?.id ?? null;
            if (resume?.stage === "discovery" || !resume) {
                let scan = await importRequest<{job_id: string; complete: boolean; next_cursor: string | null; source_records_seen: number}>("scan", {
                    ...(resume?.id ? {jobId: resume.id, cursor: resume.discovery_cursor} : {})
                });
                jobId = scan.job_id;
                jobIdRef.current = jobId;
                let seen = scan.source_records_seen ?? 0;
                setProgressDetail(fillImportWords(wordsRef.current.detailPosts, {count: seen}));
                while (!scan.complete && scan.next_cursor && !cancelledRef.current) {
                    scan = await importRequest("scan", {jobId: scan.job_id, cursor: scan.next_cursor});
                    seen += scan.source_records_seen ?? 0;
                    setProgressDetail(fillImportWords(wordsRef.current.detailPosts, {count: seen}));
                }
            }
            if (!jobId) throw new Error("missing_operation");
            jobIdRef.current = jobId;
            const accepted = await confirmQuote(jobId);
            if (!accepted) {
                await importRequest("pause-operation", {jobId}).catch(() => undefined);
                setQuote(null);
                setPhase("reviewing");
                return;
            }
            setQuote(null);
            const includeThumbnails = !resume
                || (resume.operation_kind === "scan" && resume.stage !== "frame_screening")
                || thumbnailRescreen;
            const skippedVideos = await continueScreening(jobId, connectionId, includeThumbnails, recheck);
            await importRequest("complete-operation", {jobId});
            const after = await reload();
            setPhase("reviewing");
            if (skippedVideos > 0) {
                setNotice("noticeVideosSkipped");
            } else if (recheck && reviewCandidates(after.candidates).length === 0) {
                setNotice("noticeNoNew");
            } else {
                setNotice(null);
            }
            trackEvent("instagram_scan_completed", {source: "import_page"});
            trackEvent("instagram_candidate_review_started", {source: "import_page"});
        } catch (caught) {
            const message = importErrorText(caught, wordsRef.current);
            setError(message);
            if (jobIdRef.current) {
                try { await importRequest("pause-operation", {jobId: jobIdRef.current}); } catch { /* keep the grid */ }
            }
            const payload = await loadStatus().catch(() => null);
            if (payload) applyStatus(payload);
            else setPhase(visibleCandidates.length ? "reviewing" : "disconnected");
        } finally {
            searchingRef.current = false;
            setIsSearching(false);
        }
    }, [applyStatus, confirmQuote, connection?.connection_id, continueScreening, reload, visibleCandidates.length]);

    const runRefresh = useCallback(async () => {
        const connectionId = connection?.connection_id;
        if (!connectionId || searchingRef.current) return;
        try {
            const activePayload = await importRequest<{operation: ExternalImportOperation | null}>("active-operation", {connectionId});
            if (activePayload.operation) {
                await runSearch(activePayload.operation, connectionId);
                return;
            }
        } catch {
            // Fall through to rescreen / new-post scan.
        }
        if (visibleCandidates.some(candidateNeedsRescreen)) {
            searchingRef.current = true;
            setIsSearching(true);
            setPhase("finding");
            setError(null);
            cancelledRef.current = false;
            try {
                setProgressHeadline(wordsRef.current.progressCheckingAgain);
                setProgressDetail(null);
                const {jobId} = await importRequest<{jobId: string}>("rescreen-job", {connectionId});
                jobIdRef.current = jobId;
                const accepted = await confirmQuote(jobId);
                if (!accepted) {
                    await importRequest("pause-operation", {jobId}).catch(() => undefined);
                    setQuote(null);
                    setPhase("reviewing");
                    return;
                }
                setQuote(null);
                await continueScreening(jobId, connectionId, true, true);
                await importRequest("complete-operation", {jobId});
                await reload();
            } catch (caught) {
                setError(importErrorText(caught, wordsRef.current));
                if (jobIdRef.current) {
                    try { await importRequest("pause-operation", {jobId: jobIdRef.current}); } catch { /* keep grid */ }
                }
                await reload().catch(() => undefined);
                setPhase("reviewing");
                return;
            } finally {
                searchingRef.current = false;
                setIsSearching(false);
            }
        }
        await runSearch(undefined, connectionId);
    }, [confirmQuote, connection?.connection_id, continueScreening, reload, runSearch, visibleCandidates]);

    useEffect(() => {
        let active = true;
        trackEvent("instagram_import_page_view", {source: "import_page"});
        const connectStatus = parseConnectQuery(searchParams.get("connect"));
        if (connectStatus === "ok") trackEvent("instagram_connect_succeeded", {source: "import_page"});
        if (connectStatus === "failed") trackEvent("instagram_connect_failed", {source: "oauth_return"});
        if (connectStatus === "cancelled") trackEvent("instagram_connect_failed", {source: "oauth_cancelled"});
        (async () => {
            try {
                const payload = await loadStatus();
                if (!active) return;
                applyStatus(payload);
                const activeConnection = payload.connection;
                const stage = payload.operation?.stage;
                const shouldResumeScreening = stage === "discovery"
                    || stage === "thumbnail_screening"
                    || stage === "frame_screening";
                if (payload.operation && activeConnection && isActiveInstagramConnection(activeConnection) && shouldResumeScreening) {
                    await runSearch(payload.operation, activeConnection.connection_id);
                }
            } catch (caught) {
                if (!active) return;
                setError(importErrorText(caught, wordsRef.current));
                setPhase("disconnected");
            }
        })();
        return () => {
            active = false;
            cancelledRef.current = true;
            if (jobIdRef.current) {
                void importRequest("pause-operation", {jobId: jobIdRef.current}).catch(() => undefined);
            }
        };
        // Intentionally run once on mount so a durable job can resume.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const onVisibility = () => {
            if (document.hidden && jobIdRef.current && searchingRef.current) {
                cancelledRef.current = true;
                void importRequest("pause-operation", {jobId: jobIdRef.current}).catch(() => undefined);
                searchingRef.current = false;
                setIsSearching(false);
                setNotice("noticePaused");
                return;
            }
            if (!document.hidden && connection?.connection_id && !searchingRef.current) {
                void loadStatus().then((payload) => {
                    if (payload.operation && isActiveInstagramConnection(payload.connection)) {
                        cancelledRef.current = false;
                        return runSearch(payload.operation, payload.connection?.connection_id);
                    }
                    return undefined;
                }).catch(() => undefined);
            }
        };
        document.addEventListener("visibilitychange", onVisibility);
        return () => document.removeEventListener("visibilitychange", onVisibility);
    }, [connection?.connection_id, runSearch]);

    async function connect() {
        setError(null);
        trackEvent("instagram_connect_started", {source: "import_page"});
        try {
            const origin = window.location.origin;
            const returnTo = `${origin}${pathname.startsWith("http") ? "" : pathname}`;
            const result = await importRequest<{authorize_url: string}>("oauth-start", {
                forceReauth: true,
                returnTo
            });
            window.location.assign(result.authorize_url);
        } catch (caught) {
            setError(importErrorText(caught, words));
            trackEvent("instagram_connect_failed", {source: "import_page"});
        }
    }

    async function confirmLocation(place: {latitude: number; longitude: number; label: string | null; countryCode: string | null}) {
        setBusy(true);
        try {
            await importRequest("confirm-location", {
                candidateIds: Array.from(selected),
                latitude: place.latitude,
                longitude: place.longitude,
                label: place.label,
                countryCode: place.countryCode
            });
            await reload();
            setSheet(null);
        } catch (caught) {
            setError(importErrorText(caught, words));
        } finally {
            setBusy(false);
        }
    }

    async function skipLocation() {
        setBusy(true);
        try {
            await importRequest("skip-location", {candidateIds: Array.from(selected)});
            await reload();
            setSheet(null);
        } catch (caught) {
            setError(importErrorText(caught, words));
        } finally {
            setBusy(false);
        }
    }

    async function confirmSpecies(candidateId: string, speciesId: string) {
        setBusy(true);
        try {
            await importRequest("set-species", {candidateId, speciesId});
            await reload();
            setSheet(null);
            setSpeciesCandidate(null);
        } catch (caught) {
            setError(importErrorText(caught, words));
        } finally {
            setBusy(false);
        }
    }

    async function importSelected(settingTag: ImportSettingTag) {
        if (!canImportSelection(selectedList)) return;
        setBusy(true);
        let acceptedQuoteId: string | null = null;
        try {
            let priced = materializationQuote ?? await importRequest<InstagramMaterializationQuote>("quote-materialization", {
                candidateIds: selectedList.map((row) => row.candidate_id)
            });
            setMaterializationQuote(priced);
            if (!priced.pro_included && priced.credit_cost > 0 && !priced.sufficient_credits) {
                setBusy(false);
                return;
            }
            priced = await importRequest<InstagramMaterializationQuote>("accept-materialization", {quoteId: priced.quote_id});
            setMaterializationQuote(priced);
            acceptedQuoteId = priced.quote_id;
            credits.setBalance(priced.balance ?? credits.balance ?? 0);
            await importRequest("attest", {candidateIds: selectedList.map((row) => row.candidate_id), settingTag});
        } catch (caught) {
            setBusy(false);
            setError(importErrorText(caught, words));
            return;
        }
        setBusy(false);
        setSheet(null);
        setPhase("importing");
        setImportFraction(0);
        let nextImported = 0;
        const nextFailures: Failure[] = [];
        for (let index = 0; index < selectedList.length; index += 1) {
            const row = selectedList[index];
            setImportHeadline(selectedList.length === 1
                ? fillImportWords(words.addingOne, {name: importDisplayName(row, words)})
                : fillImportWords(words.addingMany, {name: importDisplayName(row, words), index: index + 1, total: selectedList.length}));
            try {
                await importRequest("materialize", {candidateId: row.candidate_id});
                nextImported += 1;
            } catch (caught) {
                nextFailures.push({name: importDisplayName(row, words), reason: importErrorText(caught, words)});
            }
            setImportFraction((index + 1) / selectedList.length);
        }
        if (acceptedQuoteId) {
            await importRequest("settle-materialization", {quoteId: acceptedQuoteId}).catch(() => undefined);
        }
        setMaterializationQuote(null);
        setImported(nextImported);
        setFailures(nextFailures);
        setSelected(new Set());
        await reload().catch(() => undefined);
        setPhase("finished");
        trackEvent(nextFailures.length && nextImported ? "instagram_import_partial_failure" : nextImported ? "instagram_import_completed" : "instagram_import_partial_failure", {
            source: "import_page"
        });
    }

    const connectScreen = (
        <AppSurface className="flex min-h-[28rem] flex-col items-center justify-center px-6 py-16 text-center">
            <span className="flex h-16 w-16 items-center justify-center bg-primary-400/10 text-primary-200 ring-1 ring-primary-400/20">
                <AppIcon name="camera" className="h-7 w-7" />
            </span>
            <h2 className="mt-6 max-w-md font-display text-3xl font-bold text-white">{words.connectTitle}</h2>
            <p className="mt-3 max-w-lg text-sm leading-7 text-white/55 md:text-base">
                {words.connectBody}
            </p>
            {connected ? (
                <>
                    <p className="mt-5 text-sm font-bold text-primary-200">{importConnectionStatus(connection, words)}</p>
                    <button type="button" onClick={() => void runRefresh()} disabled={isSearching} className="mt-6 inline-flex min-h-11 items-center justify-center bg-primary-400 px-5 py-3 text-sm font-black text-black">
                        {words.checkForNewPosts}
                    </button>
                    <button type="button" onClick={() => void connect()} className="mt-3 text-sm font-bold text-white/45 hover:text-white">
                        {words.useDifferentAccount}
                    </button>
                </>
            ) : (
                <button type="button" onClick={() => void connect()} className="mt-8 inline-flex min-h-11 items-center justify-center bg-primary-400 px-5 py-3 text-sm font-black text-black">
                    {words.connectInstagram}
                </button>
            )}
            {requiresReauthorization(error) || requiresReauthorizationStatus(connection) ? (
                <p className="mt-4 text-sm text-amber-200">{words.signInAgain}</p>
            ) : null}
            {error ? <p className="mt-4 max-w-md text-sm text-red-300">{error}</p> : null}
            <p className="mt-8 max-w-md text-xs leading-6 text-white/35">
                {words.compatibleNote}
            </p>
        </AppSurface>
    );

    return (
        <AppPage>
            <AppPageHeader
                eyebrow={words.eyebrow}
                title={words.title}
                description={words.description}
                action={phase === "reviewing" ? (
                    <button type="button" onClick={() => void runRefresh()} disabled={isSearching || busy} className="inline-flex min-h-11 items-center justify-center border border-white/10 bg-white/[0.04] px-4 py-3 text-sm font-bold text-white/80">
                        {words.checkForNewPosts}
                    </button>
                ) : null}
            />
            {billingNotice ? (
                <p className="mb-4 border border-primary-400/20 bg-primary-400/10 px-4 py-3 text-sm text-primary-100" role="status" aria-live="polite">
                    {billingNotice}
                </p>
            ) : null}

            {phase === "connecting" ? (
                <AppSurface className="flex min-h-[22rem] items-center justify-center">
                    <p className="text-sm font-bold text-white/45">{words.checkingInstagram}</p>
                </AppSurface>
            ) : null}
            {phase === "disconnected" ? connectScreen : null}
            {phase === "finding" ? (
                <AppSurface className="flex min-h-[28rem] flex-col items-center justify-center px-6 py-16 text-center">
                    <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/15 border-t-primary-400" />
                    <h2 className="mt-6 font-display text-3xl font-bold text-white">{progressHeadline}</h2>
                    {progressDetail ? <p className="mt-2 text-sm text-white/45">{progressDetail}</p> : null}
                    <p className="mt-5 max-w-md text-xs leading-6 text-white/35">
                        {words.batchNote}
                    </p>
                    {progressDetail && /\d{3,}/.test(progressDetail) ? (
                        <p className="mt-2 max-w-md text-xs leading-6 text-white/30">
                            {words.largeArchive}
                        </p>
                    ) : null}
                    <button
                        type="button"
                        onClick={() => {
                            cancelledRef.current = true;
                            if (jobIdRef.current) {
                                void importRequest("pause-operation", {jobId: jobIdRef.current}).catch(() => undefined);
                            }
                        }}
                        className="mt-6 inline-flex min-h-11 items-center justify-center border border-white/10 px-5 py-3 text-sm font-bold text-white/70"
                    >
                        {words.pause}
                    </button>
                </AppSurface>
            ) : null}
            {phase === "reviewing" ? (
                visibleCandidates.length === 0 ? (
                    <div className="space-y-4">
                        {notice === "noticeVideosSkipped" ? (
                            <p className="border border-amber-400/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">{words[notice]}</p>
                        ) : null}
                    <AppEmpty
                        icon="search"
                        title={notice === "noticeNoNew" ? words.emptyNoNewTitle : words.emptyNoneTitle}
                        detail={notice === "noticeNoNew"
                            ? words.emptyNoNewDetail
                            : notice === "noticeVideosSkipped"
                                ? words.emptySkippedDetail
                            : words.emptyNoneDetail}
                        action={<button type="button" onClick={() => void runRefresh()} className="inline-flex min-h-11 items-center justify-center border border-white/10 px-5 py-3 text-sm font-bold text-white">{words.checkForNewPosts}</button>}
                    />
                    </div>
                ) : (
                    <div className="space-y-4">
                        {error ? <p className="border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</p> : null}
                        {notice ? <p className="border border-amber-400/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">{words[notice]}</p> : null}
                        {importUnscreenedBanner(unscreenedCount, words) ? (
                            <div className="flex items-center gap-3 border border-primary-400/20 bg-primary-400/10 px-4 py-3">
                                <AppIcon name="refresh" className="h-4 w-4 shrink-0 text-primary-200" />
                                <p className="flex-1 text-sm text-primary-100">{importUnscreenedBanner(unscreenedCount, words)}</p>
                                <button
                                    type="button"
                                    onClick={() => void runRefresh()}
                                    disabled={isSearching || busy}
                                    className="shrink-0 text-sm font-bold text-primary-200"
                                >
                                    {words.checkNow}
                                </button>
                            </div>
                        ) : null}
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                            {visibleCandidates.map((candidate) => {
                                const isSelected = selected.has(candidate.candidate_id);
                                const selectable = isSelectableForImport(candidate);
                                const media = candidate.media[0];
                                const preview = proxiedMediaUrl(mediaPreviewUrl(media));
                                const catalog = importCatalogStatusLine(candidate, words);
                                const indexLine = importIndexStatusLine(candidate, words);
                                const note = importSeveralNote(candidate, words);
                                return (
                                    <button
                                        key={candidate.candidate_id}
                                        type="button"
                                        disabled={!selectable}
                                        onClick={() => {
                                            if (!selectable) return;
                                            setSelected((current) => {
                                                const next = new Set(current);
                                                if (next.has(candidate.candidate_id)) next.delete(candidate.candidate_id);
                                                else next.add(candidate.candidate_id);
                                                return next;
                                            });
                                        }}
                                        className={`overflow-hidden border text-left transition ${!selectable ? "cursor-not-allowed opacity-55" : ""} ${isSelected ? "border-primary-400 bg-primary-400/10" : "border-white/10 bg-[#121212]"}`}
                                    >
                                        <div className="relative aspect-square bg-white/5">
                                            {preview ? <img src={preview} alt="" className="h-full w-full object-cover" /> : null}
                                            {isVideoMedia(media) ? (
                                                <span className="absolute bottom-2 right-2 rounded-full bg-black/70 px-2 py-1 text-[0.62rem] font-black text-white">{words.videoBadge}</span>
                                            ) : null}
                                            {isSelected ? (
                                                <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-primary-400 text-black">
                                                    <AppIcon name="check" className="h-3.5 w-3.5" />
                                                </span>
                                            ) : null}
                                        </div>
                                        <div className="space-y-1 p-3">
                                            <p className="truncate text-sm font-bold text-white">{importTitleText(candidate, words)}</p>
                                            {catalog ? <p className="truncate text-[0.7rem] font-bold text-amber-200">{catalog}</p> : null}
                                            {!catalog && indexLine ? (
                                                <p className={`truncate text-[0.7rem] font-bold ${isGenuinelyUnknown(candidate) ? "text-amber-200" : indexNumber(candidate) != null ? "text-primary-200" : "text-white/45"}`}>
                                                    {indexLine}
                                                </p>
                                            ) : null}
                                            {note ? <p className="truncate text-[0.7rem] font-bold text-amber-200">{note}</p> : null}
                                            {!catalog && !indexLine && !note ? <p className="truncate text-[0.7rem] text-white/40">{importLocationSummary(candidate, words)}</p> : null}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                        <div className="sticky bottom-20 z-20 space-y-3 border border-white/10 bg-[#101010]/95 p-4 backdrop-blur md:bottom-6">
                            {blocker ? <p className={`text-xs font-bold ${blocker.tone === "warn" ? "text-amber-200" : "text-white/45"}`}>{blocker.message}</p> : null}
                            {lastScreeningBillingSummary ? (
                                <div className="space-y-0.5">
                                    <p className="text-xs text-white/55">{lastScreeningBillingSummary.headline}</p>
                                    {lastScreeningBillingSummary.detail ? (
                                        <p className="text-[0.7rem] text-white/35">{lastScreeningBillingSummary.detail}</p>
                                    ) : null}
                                </div>
                            ) : null}
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <button
                                    type="button"
                                    disabled={selected.size === 0 || busy}
                                    onClick={() => setSheet("location")}
                                    className="inline-flex min-h-11 items-center justify-center border border-white/10 bg-white/[0.05] px-4 py-3 text-sm font-bold text-white"
                                >
                                    {importLocationButtonTitle(selected.size, words)}
                                </button>
                                <button
                                    type="button"
                                    disabled={action === "disabled" || busy}
                                    onClick={() => {
                                        if (action === "confirmSpecies") {
                                            const next = selectedList.find((row) => !row.species_profile_id) ?? null;
                                            setSpeciesCandidate(next);
                                            setSheet("species");
                                            return;
                                        }
                                        if (action === "importPosts") {
                                            setError(null);
                                            setSheet("accuracy");
                                            void importRequest<InstagramMaterializationQuote>("quote-materialization", {
                                                candidateIds: selectedList.map((row) => row.candidate_id)
                                            }).then((quoted) => setMaterializationQuote(quoted)).catch((caught) => {
                                                setError(importErrorText(caught, words));
                                            });
                                        }
                                    }}
                                    className={`inline-flex min-h-11 items-center justify-center px-4 py-3 text-sm font-black ${action === "disabled" ? "bg-white/10 text-white/35" : "bg-primary-400 text-black"}`}
                                >
                                    {importPrimaryButtonTitle(action, selected.size, words)}
                                </button>
                            </div>
                            <p className={`text-[0.7rem] ${importChargeHint ? "text-white/55" : "text-white/35"}`}>
                                {importChargeHint ?? importReviewHint(action, selectedList, words)}
                            </p>
                            <p className="text-[0.7rem] text-white/30">{words.reviewBillingExplainer}</p>
                        </div>
                    </div>
                )
            ) : null}
            {phase === "importing" ? (
                <AppSurface className="flex min-h-[28rem] flex-col items-center justify-center px-6 py-16 text-center">
                    <div className="w-full max-w-md"><AppProgress value={importFraction * 100} /></div>
                    <h2 className="mt-6 font-display text-3xl font-bold text-white">{importHeadline}</h2>
                    <p className="mt-3 max-w-md text-xs text-white/35">
                        {words.importingNote}
                    </p>
                </AppSurface>
            ) : null}
            {phase === "finished" ? (
                <AppSurface className="flex min-h-[28rem] flex-col items-center justify-center px-6 py-16 text-center">
                    <h2 className="font-display text-3xl font-bold text-white">{importSummaryHeadline(imported, failures.length, words)}</h2>
                    {failures.length ? (
                        <ul className="mt-6 w-full max-w-md space-y-3 text-left">
                            {failures.map((failure) => (
                                <li key={`${failure.name}-${failure.reason}`} className="border border-white/10 bg-white/[0.03] p-4">
                                    <p className="font-bold text-white">{failure.name}</p>
                                    <p className="mt-1 text-sm text-white/45">{failure.reason}</p>
                                </li>
                            ))}
                        </ul>
                    ) : null}
                    {imported > 0 ? (
                        <p className="mt-4 max-w-md text-sm leading-6 text-white/55">
                            {imported === 1 ? words.addedNoteOne : fillImportWords(words.addedNoteOther, {count: imported})}
                        </p>
                    ) : null}
                    <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                        {imported > 0 ? <AppPrimaryLink href="/app/collection">{words.viewMyAnimalDex}</AppPrimaryLink> : null}
                        <button type="button" onClick={() => void reload()} className="inline-flex min-h-11 items-center justify-center border border-white/10 px-5 py-3 text-sm font-bold text-white/70">
                            {imported > 0 ? words.importMore : words.backToPosts}
                        </button>
                    </div>
                    {imported > 0 ? (
                        <p className="mt-8 max-w-md text-sm leading-6 text-white/45">
                            {words.getTheApp}{" "}
                            <StoreLink store="app_store" placement="import_result" className="font-bold text-primary-200" onClick={() => trackEvent("mobile_download_clicked", {store: "app_store", source: "import_result"})}>App Store</StoreLink>
                            {" · "}
                            <StoreLink store="google_play" placement="import_result" className="font-bold text-primary-200" onClick={() => trackEvent("mobile_download_clicked", {store: "google_play", source: "import_result"})}>Google Play</StoreLink>
                        </p>
                    ) : null}
                </AppSurface>
            ) : null}

            {quote && !quote.accepted ? (
                <QuoteSheet
                    words={words}
                    quote={quote}
                    busy={busy}
                    onCancel={() => {
                        quoteResolverRef.current?.(false);
                        quoteResolverRef.current = null;
                        setQuote(null);
                    }}
                    onRefreshQuote={async () => {
                        const jobId = quote.operation_id;
                        setBusy(true);
                        try {
                            const quoted = await importRequest<InstagramImportQuote>("quote-operation", {jobId});
                            setQuote(quoted);
                        } catch (caught) {
                            setError(importErrorText(caught, words));
                        } finally {
                            setBusy(false);
                        }
                    }}
                    onAccept={async () => {
                        if (!quote.sufficient_credits && !quote.pro_included && quote.credit_cost > 0) {
                            trackEvent("instagram_import_insufficient_credits", {
                                credit_cost: quote.credit_cost,
                                pro: false,
                                source: "import_page"
                            });
                            return;
                        }
                        setBusy(true);
                        try {
                            const accepted = await importRequest<InstagramImportQuote>("accept-quote", {
                                jobId: quote.operation_id,
                                quoteId: quote.quote_id
                            });
                            credits.setBalance(accepted.balance ?? quote.balance - quote.credit_cost);
                            trackEvent("instagram_import_charge_confirmed", {
                                credit_cost: accepted.credit_cost ?? quote.credit_cost,
                                pro: accepted.pro_included ?? quote.pro_included,
                                source: "import_page"
                            });
                            trackEvent("instagram_import_quote_accepted", {
                                credit_cost: accepted.credit_cost ?? quote.credit_cost,
                                pro: accepted.pro_included ?? quote.pro_included,
                                source: "import_page"
                            });
                            setLastScreeningBillingSummary(
                                importScreeningSummary({...quote, ...accepted}, words),
                            );
                            quoteResolverRef.current?.(true);
                            quoteResolverRef.current = null;
                            setQuote(null);
                        } catch (caught) {
                            setError(importErrorText(caught, words));
                            trackEvent("instagram_import_charge_failed", {
                                credit_cost: quote.credit_cost,
                                source: "import_page"
                            });
                            if (String(caught).includes("insufficient_credits")) {
                                trackEvent("instagram_import_insufficient_credits", {
                                    credit_cost: quote.credit_cost,
                                    pro: false,
                                    source: "import_page"
                                });
                            }
                        } finally {
                            setBusy(false);
                        }
                    }}
                />
            ) : null}
            {sheet === "location" ? (
                <LocationSheet
                    words={words}
                    count={selected.size}
                    busy={busy}
                    onCancel={() => setSheet(null)}
                    onConfirm={(place) => void confirmLocation(place)}
                    onSkip={() => void skipLocation()}
                />
            ) : null}
            {sheet === "species" && speciesCandidate ? (
                <SpeciesSheet
                    words={words}
                    candidate={speciesCandidate}
                    busy={busy}
                    onCancel={() => { setSheet(null); setSpeciesCandidate(null); }}
                    onConfirm={(speciesId) => void confirmSpecies(speciesCandidate.candidate_id, speciesId)}
                />
            ) : null}
            {sheet === "accuracy" ? (
                <AccuracySheet
                    words={words}
                    candidates={selectedList}
                    quote={materializationQuote}
                    error={error}
                    busy={busy}
                    onCancel={() => { setSheet(null); setMaterializationQuote(null); }}
                    onRefreshQuote={async () => {
                        setBusy(true);
                        try {
                            const quoted = await importRequest<InstagramMaterializationQuote>("quote-materialization", {
                                candidateIds: selectedList.map((row) => row.candidate_id)
                            });
                            setMaterializationQuote(quoted);
                        } catch (caught) {
                            setError(importErrorText(caught, words));
                        } finally {
                            setBusy(false);
                        }
                    }}
                    onConfirm={(setting) => void importSelected(setting)}
                />
            ) : null}
        </AppPage>
    );
}

function QuoteSheet({
    words,
    quote,
    busy,
    onCancel,
    onAccept,
    onRefreshQuote
}: {
    words: AppImportWords;
    quote: InstagramImportQuote;
    busy: boolean;
    onCancel: () => void;
    onAccept: () => void;
    onRefreshQuote: () => void;
}) {
    const insufficient = !quote.pro_included && quote.credit_cost > 0 && !quote.sufficient_credits;
    const costLabel = importScreeningCostLabel(quote, words);
    const balanceLabel = importCreditsLabel(quote.balance, words);
    return (
        <SheetFrame words={words} title={words.quoteTitle} onCancel={onCancel}>
            <p className="text-sm text-white/60">
                {fillImportWords(words.quotePostsFound, {count: quote.total_posts_seen})}
                <br />
                {fillImportWords(words.quoteNeedScreening, {count: quote.posts_requiring_processing})}
                {(quote.posts_remaining_after_batch ?? 0) > 0
                    ? ` · ${fillImportWords(words.quoteMoreLater, {count: quote.posts_remaining_after_batch ?? 0})}`
                    : ""}
            </p>
            <p className="mt-3 text-xs leading-5 text-white/40">{words.screeningQuoteExplainer}</p>
            <div className="mt-5 border border-white/10 bg-white/[0.04] p-4">
                <p className="text-[0.62rem] font-black uppercase tracking-[0.16em] text-white/35">{words.screeningCost}</p>
                <p className="mt-2 font-display text-3xl font-bold text-white">{costLabel}</p>
                <p className="mt-2 text-xs leading-5 text-white/45">{quote.pricing_explanation}</p>
                <p className="mt-3 text-xs text-white/35">
                    {quote.pro_included ? null : fillImportWords(words.balanceLine, {balance: balanceLabel})}
                    {!quote.pro_included && insufficient ? ` · ${fillImportWords(words.neededSuffix, {cost: importCreditsLabel(quote.credit_cost, words)})}` : ""}
                </p>
            </div>
            <p className="mt-4 text-[0.7rem] leading-5 text-white/30">
                {words.creditsNote}
            </p>
            <div className="mt-6 flex flex-col gap-3">
                {insufficient ? (
                    <PurchaseChoice
                        needed={quote.credit_cost}
                        balance={quote.balance}
                        returnPath={INSTAGRAM_IMPORT_PATH}
                        source="import_screening"
                        onRefresh={onRefreshQuote}
                    />
                ) : (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onAccept}
                        className="inline-flex min-h-11 items-center justify-center bg-primary-400 px-5 py-3 text-sm font-black text-black"
                    >
                        {quote.pro_included
                            ? words.continueIncluded
                            : quote.credit_cost === 0
                                ? words.continueFree
                                : fillImportWords(words.continueFor, {cost: costLabel})}
                    </button>
                )}
                <button type="button" onClick={onCancel} className="text-sm font-bold text-white/45">{words.cancel}</button>
            </div>
        </SheetFrame>
    );
}

function SheetFrame({words, title, children, onCancel}: {words: AppImportWords; title: string; children: React.ReactNode; onCancel: () => void}) {
    return (
        <div className="fixed inset-0 z-50">
            <button type="button" aria-label={words.close} className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onCancel} />
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="import-sheet-title"
                className="absolute inset-x-0 bottom-0 max-h-[92vh] overflow-y-auto border border-white/10 bg-[#101010] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl md:inset-auto md:bottom-auto md:left-1/2 md:top-1/2 md:w-full md:max-w-lg md:-translate-x-1/2 md:-translate-y-1/2"
            >
                <div className="mb-4 flex items-center justify-between gap-4">
                    <h3 id="import-sheet-title" className="font-display text-2xl font-bold text-white">{title}</h3>
                    <button type="button" aria-label={words.close} onClick={onCancel} className="grid h-10 w-10 place-items-center rounded-full border border-white/10 text-white/60">
                        <AppIcon name="close" />
                    </button>
                </div>
                {children}
            </div>
        </div>
    );
}

function LocationSheet({
    words,
    count,
    busy,
    onCancel,
    onConfirm,
    onSkip
}: {
    words: AppImportWords;
    count: number;
    busy: boolean;
    onCancel: () => void;
    onConfirm: (place: {latitude: number; longitude: number; label: string | null; countryCode: string | null}) => void;
    onSkip: () => void;
}) {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<Array<{label: string; latitude: number; longitude: number; countryCode: string | null}>>([]);
    const [selected, setSelected] = useState<{label: string; latitude: number; longitude: number; countryCode: string | null} | null>(null);
    const [searching, setSearching] = useState(false);

    useEffect(() => {
        const trimmed = query.trim();
        if (trimmed.length < 3) {
            setResults([]);
            return;
        }
        const timer = window.setTimeout(async () => {
            setSearching(true);
            try {
                const response = await fetch(`/api/locations/geocode?q=${encodeURIComponent(trimmed)}`);
                const payload = await response.json() as {places?: Array<{label: string; latitude: number; longitude: number; countryCode: string | null}>};
                setResults(payload.places ?? []);
            } catch {
                setResults([]);
            } finally {
                setSearching(false);
            }
        }, 350);
        return () => window.clearTimeout(timer);
    }, [query]);

    return (
        <SheetFrame words={words} title={count === 1 ? words.locTitleOne : words.locTitleOther} onCancel={onCancel}>
            <p className="text-sm text-white/45">
                {count === 1 ? words.locNoteOne : fillImportWords(words.locNoteOther, {count})}
            </p>
            <label className="mt-4 block">
                <span className="sr-only">{words.searchPlace}</span>
                <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={words.searchPlace}
                    enterKeyHint="search"
                    autoComplete="off"
                    className="w-full border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white outline-none focus:border-primary-400/50"
                    onFocus={(event) => event.currentTarget.scrollIntoView({block: "center", behavior: "smooth"})}
                />
            </label>
            {searching ? <p className="mt-3 text-xs text-white/35">{words.searching}</p> : null}
            <div className="mt-3 space-y-2">
                {results.map((place) => (
                    <button
                        key={`${place.latitude}-${place.longitude}-${place.label}`}
                        type="button"
                        onClick={() => setSelected(place)}
                        className={`w-full border px-4 py-3 text-left text-sm ${selected?.label === place.label ? "border-primary-400 bg-primary-400/10 text-white" : "border-white/10 text-white/75"}`}
                    >
                        {place.label}
                    </button>
                ))}
            </div>
            <button
                type="button"
                disabled={!selected || busy}
                onClick={() => selected && onConfirm(selected)}
                className="mt-5 inline-flex min-h-11 w-full items-center justify-center bg-primary-400 px-4 py-3 text-sm font-black text-black disabled:bg-white/10 disabled:text-white/35"
            >
                {count === 1 ? words.confirmLocationOne : fillImportWords(words.confirmLocationOther, {count})}
            </button>
            <button type="button" disabled={busy} onClick={onSkip} className="mt-3 w-full text-center text-sm font-bold text-white/45">
                {count === 1 ? words.dontKnowOne : fillImportWords(words.dontKnowOther, {count})}
            </button>
            <p className="mt-2 text-xs leading-5 text-amber-200/80">
                {words.locRequiredNote}
            </p>
        </SheetFrame>
    );
}

function SpeciesSheet({
    words,
    candidate,
    busy,
    onCancel,
    onConfirm
}: {
    words: AppImportWords;
    candidate: ExternalImportCandidateRow;
    busy: boolean;
    onCancel: () => void;
    onConfirm: (speciesId: string) => void;
}) {
    const choices = speciesChoices(candidate);
    const [selectedId, setSelectedId] = useState(choices[0]?.species_profile_id ?? "");
    const emptyDetail = candidate.catalog_state === "pending"
        ? words.speciesPendingDetail
        : candidate.catalog_state === "broad"
            ? words.speciesBroadDetail
            : candidate.catalog_state === "needs_review"
                ? words.speciesNeedsReviewDetail
                : words.speciesNoneDetail;

    return (
        <SheetFrame words={words} title={words.speciesTitle} onCancel={onCancel}>
            <p className="text-sm font-bold text-white">{importTitleText(candidate, words)}</p>
            {importSeveralNote(candidate, words) ? <p className="mt-1 text-xs font-bold text-amber-200">{importSeveralNote(candidate, words)}</p> : null}
            {choices.length === 0 ? (
                <p className="mt-6 text-sm leading-6 text-white/55">{emptyDetail}</p>
            ) : (
                <>
                    <p className="mt-3 text-sm text-white/45">{words.speciesTap}</p>
                    <div className="mt-4 space-y-2">
                        {choices.map((match, index) => (
                            <button
                                key={match.species_profile_id}
                                type="button"
                                onClick={() => setSelectedId(match.species_profile_id)}
                                className={`w-full border px-4 py-3 text-left ${selectedId === match.species_profile_id ? "border-primary-400 bg-primary-400/10" : "border-white/10"}`}
                            >
                                {index === 0 && choices.length > 1 ? <p className="text-[0.65rem] font-black uppercase tracking-[0.14em] text-primary-200">{words.bestMatch}</p> : null}
                                <p className="font-bold text-white">{importIndexedTitle(match, words)}</p>
                                {match.scientific_name ? <p className="text-xs italic text-white/40">{match.scientific_name}</p> : null}
                                {isGroupLevel(match) ? <p className="mt-1 text-[0.65rem] font-black uppercase tracking-[0.12em] text-white/40">{words.groupBadge}</p> : null}
                            </button>
                        ))}
                    </div>
                    <button
                        type="button"
                        disabled={!selectedId || busy}
                        onClick={() => onConfirm(selectedId)}
                        className="mt-5 inline-flex min-h-11 w-full items-center justify-center bg-primary-400 px-4 py-3 text-sm font-black text-black disabled:bg-white/10 disabled:text-white/35"
                    >
                        {words.confirmSpecies}
                    </button>
                </>
            )}
        </SheetFrame>
    );
}

function AccuracySheet({
    words,
    candidates,
    quote,
    error,
    busy,
    onCancel,
    onConfirm,
    onRefreshQuote
}: {
    words: AppImportWords;
    candidates: ExternalImportCandidateRow[];
    quote: InstagramMaterializationQuote | null;
    error: string | null;
    busy: boolean;
    onCancel: () => void;
    onConfirm: (setting: ImportSettingTag) => void;
    onRefreshQuote: () => void;
}) {
    const [setting, setSetting] = useState<ImportSettingTag>("Wild");
    const [attested, setAttested] = useState(false);
    const insufficient = Boolean(quote && !quote.pro_included && quote.credit_cost > 0 && !quote.sufficient_credits);
    const costLabel = quote ? importMaterializationCostLabel(quote, words) : "";
    const balanceLabel = importCreditsLabel(quote?.balance ?? 0, words);
    return (
        <SheetFrame words={words} title={words.accTitle} onCancel={onCancel}>
            <p className="text-sm leading-6 text-white/55">{words.accNote}</p>
            <div className="mt-4 space-y-2 border border-white/10 bg-white/[0.03] p-4">
                {candidates.map((candidate) => (
                    <div key={candidate.candidate_id}>
                        <p className="font-bold text-white">{importTitleText(candidate, words)}</p>
                        <p className="text-xs text-white/40">{importLocationSummary(candidate, words)}</p>
                    </div>
                ))}
            </div>
            {quote ? (
                <div className="mt-5 border border-white/10 bg-white/[0.04] p-4">
                    <p className="text-[0.62rem] font-black uppercase tracking-[0.16em] text-white/35">{words.importCost}</p>
                    <p className="mt-2 font-display text-3xl font-bold text-white">{costLabel}</p>
                    <p className="mt-2 text-xs leading-5 text-white/45">{quote.pricing_explanation}</p>
                    {quote.pro_included ? null : <p className="mt-3 text-xs text-white/35">{fillImportWords(words.balanceLine, {balance: balanceLabel})}</p>}
                    {insufficient ? <p className="mt-2 text-sm text-red-300">{words.notEnoughCredits}</p> : null}
                </div>
            ) : null}
            <p className="mt-5 text-sm font-bold text-white">{words.settingLabel}</p>
            <div className="mt-2 flex flex-wrap gap-2">
                {IMPORT_SETTING_TAGS.map((tag) => (
                    <button
                        key={tag}
                        type="button"
                        onClick={() => setSetting(tag)}
                        className={`rounded-full px-3 py-2 text-sm font-bold ${setting === tag ? "bg-primary-400 text-black" : "bg-white/10 text-white/70"}`}
                    >
                        {importSettingLabel(tag, words)}
                    </button>
                ))}
            </div>
            <label className="mt-5 flex items-start gap-3 text-sm text-white/80">
                <input type="checkbox" checked={attested} onChange={(event) => setAttested(event.target.checked)} className="mt-1" />
                {words.attest}
            </label>
            <p className="mt-3 text-xs leading-5 text-amber-200">{words.strikeWarning}</p>
            {error ? <p className="mt-3 text-sm text-red-300">{error}</p> : null}
            {insufficient && quote ? (
                <PurchaseChoice
                    needed={quote.credit_cost}
                    balance={quote.balance}
                    returnPath={INSTAGRAM_IMPORT_PATH}
                    source="import_materialization"
                    onRefresh={onRefreshQuote}
                />
            ) : (
            <button
                type="button"
                disabled={!attested || busy}
                onClick={() => onConfirm(setting)}
                className="mt-5 inline-flex min-h-11 w-full items-center justify-center bg-primary-400 px-4 py-3 text-sm font-black text-black disabled:bg-white/10 disabled:text-white/35"
            >
                {words.confirmAndImport}
            </button>
            )}
        </SheetFrame>
    );
}

export default function InstagramImportClient({words}: {words: AppImportWords}) {
    return (
        <Suspense fallback={<AppPage><AppSurface className="flex min-h-[22rem] items-center justify-center"><p className="text-sm text-white/45">{words.loadingImport}</p></AppSurface></AppPage>}>
            <InstagramImportClientInner words={words} />
        </Suspense>
    );
}
