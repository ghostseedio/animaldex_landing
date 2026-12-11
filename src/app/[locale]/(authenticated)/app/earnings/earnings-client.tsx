"use client";

import {useEffect, useState} from "react";
import {
    eligibilityTitle,
    formatEarningsMinor,
    hasAnyEarningsBalance,
    payoutChecklist,
    scrubConsumerPayoutCopy,
    type CreatorRewardPeriodProgress,
    type EarningActivityItem,
    type CreatorRewardReceiptSummary,
    type EarningEntry,
    type EarningsCurrencyBalance,
} from "@/lib/earnings";
import {fillAppMarketWords, type AppMarketWords} from "@/lib/app-market-words";
import {APP_GUIDES_WORDS_EN, fillGuideWords, type AppGuidesWords} from "@/lib/app-guides-words";
import {GroupSection, HeroNumber, PRIMARY_CAPSULE} from "@/components/ui/grouped-list";
import StatInfo from "@/components/ui/stat-info";
import {withdrawState} from "@/lib/shop-34";

type PayoutCorridor = {
    id?: string;
    countryCode: string;
    currencyCode?: string;
    displayName?: string;
    recipientType?: string;
    currencies: string[];
    enabledForSetup?: boolean;
    comingSoon?: boolean;
    minimumPayoutAmountMinor?: number | null;
};

type PayoutFieldOption = {
    label: string;
    value: string;
};

type PayoutField = {
    key: string;
    label: string;
    type: string;
    required: boolean;
    minLength?: number | null;
    maxLength?: number | null;
    pattern?: string | null;
    options?: PayoutFieldOption[] | null;
    sensitive?: boolean;
    group?: string | null;
    defaultValue?: string | null;
    readOnly?: boolean;
};

const SEARCHABLE_SELECT_OPTION_THRESHOLD = 12;

function normalizeFieldOptions(raw: unknown): PayoutFieldOption[] | null {
    if (!Array.isArray(raw) || raw.length === 0) return null;
    const out: PayoutFieldOption[] = [];
    for (const item of raw) {
        if (item == null) continue;
        if (typeof item === "string" || typeof item === "number") {
            const value = String(item);
            out.push({label: value, value});
            continue;
        }
        if (typeof item === "object") {
            const row = item as Record<string, unknown>;
            const value = String(row.value ?? row.key ?? "");
            if (!value) continue;
            const label = String(row.label ?? row.name ?? row.title ?? value).trim() || value;
            out.push({label, value});
        }
    }
    return out.length > 0 ? out : null;
}

function fieldUsesSearchableSelect(field: PayoutField): boolean {
    return field.type === "select" && (field.options?.length ?? 0) >= SEARCHABLE_SELECT_OPTION_THRESHOLD;
}

function fieldPresentationSection(field: PayoutField): "bank" | "address" {
    return field.group === "address" || field.key.startsWith("address.") ? "address" : "bank";
}

function optionLabel(field: PayoutField, value: string): string {
    if (!value) return "";
    return field.options?.find((o) => o.value === value)?.label ?? value;
}

type PayoutSetup = {
    setupComplete?: boolean;
    payoutsEnabled?: boolean;
    canWithdraw?: boolean;
    eligible?: boolean;
    maskedDestination?: string | null;
    setupProviderReady?: boolean;
    contactEmail?: string | null;
    destinationCountry?: string | null;
    destinationCurrency?: string | null;
    reasonCodes?: string[];
    payoutSlaDays?: number;
    availableAmountMinor?: number;
    targetPayBy?: string | null;
    blockerTitle?: string | null;
    blockerDetail?: string | null;
    nextStep?: string | null;
    corridors?: PayoutCorridor[];
};

type Payload = {
    balances: EarningsCurrencyBalance[];
    activity?: EarningActivityItem[];
    entries: EarningEntry[];
    creatorRewardReceipts: CreatorRewardReceiptSummary[];
    periodProgress?: CreatorRewardPeriodProgress | null;
    payoutSetup?: PayoutSetup | null;
};

function activitySourceLabel(sourceType: string, words: AppMarketWords): string {
    switch (sourceType) {
        case "creator_reward":
            return words.earningsSourceCreatorRewards;
        case "guide_settlement":
            return words.earningsSourceGuide;
        case "campaign_reward":
            return words.earningsSourceCampaign;
        case "merch_commission":
            return words.earningsSourceMerch;
        case "payout":
            return words.earningsSourcePayout;
        case "adjustment":
            return words.earningsSourceAdjustment;
        default:
            return words.earningsSourceDefault;
    }
}

function activityStatusLabel(status: string, words: AppMarketWords): string {
    switch (status.toLowerCase()) {
        case "pending":
            return words.earningsStatusPending;
        case "available":
            return words.earningsStatusAvailable;
        case "held":
            return words.earningsStatusHeld;
        case "paid":
            return words.earningsStatusPaid;
        case "adjustment":
            return words.earningsStatusAdjustment;
        case "reversed":
        case "reversal":
            return words.earningsStatusReversal;
        default:
            return status.replaceAll("_", " ");
    }
}

function ProgressRing({fraction, elapsedLabel}: {fraction: number; elapsedLabel: string}) {
    const clamped = Math.min(1, Math.max(0, fraction));
    const r = 36;
    const c = 2 * Math.PI * r;
    const offset = c * (1 - clamped);
    return (
        <div className="relative h-24 w-24 shrink-0">
            <svg viewBox="0 0 88 88" className="h-full w-full -rotate-90">
                <circle cx="44" cy="44" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
                <circle
                    cx="44"
                    cy="44"
                    r={r}
                    fill="none"
                    stroke="#9AFF4A"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={c}
                    strokeDashoffset={offset}
                    className="transition-[stroke-dashoffset] duration-700 ease-out"
                />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-bold tabular-nums">{Math.round(clamped * 100)}%</span>
                <span className="text-[10px] uppercase tracking-wide text-white/40">{elapsedLabel}</span>
            </div>
        </div>
    );
}

function SignalBar({
    title,
    subtitle,
    count,
    target,
    fraction,
    active,
}: {
    title: string;
    subtitle: string;
    count: number;
    target: number;
    fraction: number;
    active: boolean;
}) {
    const fill = Math.min(100, Math.max(0, fraction * 100));
    return (
        <div className="space-y-2">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="font-semibold text-white">{title}</p>
                    <p className="text-xs text-white/40">{subtitle}</p>
                </div>
                <p className={`shrink-0 text-sm font-bold tabular-nums ${active ? "text-white" : "text-white/40"}`}>
                    {count}/{target}
                </p>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <div
                    className={`h-full rounded-full transition-all duration-700 ease-out ${
                        active ? "bg-primary-500" : "bg-white/25"
                    }`}
                    style={{width: `${Math.max(fill, fill > 0 ? 4 : 0)}%`}}
                />
            </div>
        </div>
    );
}

export function EarningsClient({words, variant = "page", shopWords}: {words: AppMarketWords; variant?: "page" | "shop"; shopWords?: AppGuidesWords}) {
    const [data, setData] = useState<Payload | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [showSetup, setShowSetup] = useState(false);
    const [setupBusy, setSetupBusy] = useState(false);
    const [setupError, setSetupError] = useState<string | null>(null);
    const [legalCapacityAttested, setLegalCapacityAttested] = useState(false);
    const [selectedCountryCode, setSelectedCountryCode] = useState("");
    const [selectedCorridorId, setSelectedCorridorId] = useState("");
    const [fieldDefs, setFieldDefs] = useState<PayoutField[]>([]);
    const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
    const [fieldsLoading, setFieldsLoading] = useState(false);
    const [showComingSoon, setShowComingSoon] = useState(false);
    const [showRequestSheet, setShowRequestSheet] = useState(false);
    const [requestBusy, setRequestBusy] = useState(false);
    const [requestError, setRequestError] = useState<string | null>(null);
    const [requestMessage, setRequestMessage] = useState<string | null>(null);
    const [estimate, setEstimate] = useState<{
        estimateAvailable?: boolean;
        targetAmountMinor?: number;
        targetCurrency?: string;
        exchangeRate?: number;
        providerFeeMinor?: number;
        note?: string;
    } | null>(null);

    async function reload() {
        const res = await fetch("/api/app/earnings", {cache: "no-store"});
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || words.earningsErrorLoad);
        setData(json);
    }

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                await reload();
            } catch (e) {
                if (!cancelled) setError(e instanceof Error ? e.message : words.earningsErrorLoad);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    const hasBalances = Boolean(data && hasAnyEarningsBalance(data.balances));
    const activity = data?.activity ?? [];
    const hasAvailable = Boolean(data?.balances.some((b) => b.availableAmountMinor > 0));
    const setup = data?.payoutSetup ?? null;
    const setupComplete = Boolean(setup?.setupComplete);
    const showPayoutCard = hasAvailable || setupComplete || showSetup;
    const progress = data?.periodProgress ?? null;
    const checklist = payoutChecklist(setup ?? {}, words);
    const checklistDone = checklist.filter((i) => i.isComplete).length;
    const accent =
        progress?.eligibility.state === "participating" || progress?.eligibility.state === "period_closing";
    const corridors = (setup?.corridors ?? []).filter((c) => c.id);
    const enabledCorridors = corridors.filter((c) => c.enabledForSetup && !c.comingSoon);
    const countries = Array.from(
        new Map(
            enabledCorridors.map((c) => [
                c.countryCode,
                {code: c.countryCode, name: c.displayName || c.countryCode},
            ])
        ).values()
    ).sort((a, b) => a.name.localeCompare(b.name));
    const currenciesForCountry = enabledCorridors.filter((c) => c.countryCode === selectedCountryCode);
    const comingSoonNames = Array.from(
        new Set(
            corridors
                .filter((c) => !c.enabledForSetup || c.comingSoon)
                .map((c) => c.displayName || c.countryCode)
                .filter((name) => !countries.some((c) => c.name === name))
        )
    ).sort();
    const selectedCorridor = enabledCorridors.find((c) => c.id === selectedCorridorId) ?? null;
    const primaryBalance = data?.balances.find((b) => b.availableAmountMinor > 0) ?? data?.balances[0];

    function applyCountry(countryCode: string) {
        setSelectedCountryCode(countryCode);
        setSelectedCorridorId("");
        setFieldDefs([]);
        setFieldValues({});
        if (!countryCode) return;
        const options = enabledCorridors.filter((c) => c.countryCode === countryCode);
        if (options.length === 1 && options[0]?.id) {
            setSelectedCorridorId(options[0].id);
            void loadCorridorFields(options[0].id);
        }
    }

    async function loadCorridorFields(corridorId: string) {
        setFieldsLoading(true);
        setSetupError(null);
        setFieldDefs([]);
        setFieldValues({});
        try {
            const res = await fetch(`/api/app/payouts/corridors?corridorId=${encodeURIComponent(corridorId)}`, {
                cache: "no-store",
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || words.earningsErrorFields);
            const fields = (Array.isArray(json.requirements?.fields) ? json.requirements.fields : []).map(
                (f: Record<string, unknown>) =>
                    ({
                        ...f,
                        options: normalizeFieldOptions(f.options),
                    }) as PayoutField
            );
            setFieldDefs(fields);
            const next: Record<string, string> = {};
            for (const f of fields) next[f.key] = String(f.defaultValue ?? "");
            setFieldValues(next);
        } catch (e) {
            setSetupError(e instanceof Error ? e.message : words.earningsErrorFields);
        } finally {
            setFieldsLoading(false);
        }
    }

    async function submitSetup(event: React.FormEvent) {
        event.preventDefault();
        if (!selectedCorridorId) {
            setSetupError(words.earningsErrorSelectCountry);
            return;
        }
        setSetupBusy(true);
        setSetupError(null);
        try {
            const res = await fetch("/api/app/payouts/setup", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({
                    corridorId: selectedCorridorId,
                    legalCapacityAttested,
                    fields: fieldValues,
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || words.earningsErrorSetup);
            setShowSetup(false);
            setFieldValues({});
            setLegalCapacityAttested(false);
            await reload();
        } catch (e) {
            setSetupError(e instanceof Error ? e.message : words.earningsErrorSetup);
        } finally {
            setSetupBusy(false);
        }
    }

    async function openRequestSheet() {
        if (!primaryBalance || primaryBalance.availableAmountMinor <= 0) return;
        setShowRequestSheet(true);
        setRequestError(null);
        setRequestMessage(null);
        setEstimate(null);
        const destCurrency = setup?.destinationCurrency || selectedCorridor?.currencyCode || primaryBalance.currencyCode;
        if (destCurrency && destCurrency !== primaryBalance.currencyCode) {
            try {
                const estRes = await fetch("/api/app/payouts/estimate", {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({
                        sourceCurrency: primaryBalance.currencyCode,
                        targetCurrency: destCurrency,
                        sourceAmountMinor: primaryBalance.availableAmountMinor,
                    }),
                });
                const est = await estRes.json();
                setEstimate(est);
            } catch {
                setEstimate({estimateAvailable: false});
            }
        }
    }

    async function requestPayout() {
        if (!primaryBalance || primaryBalance.availableAmountMinor <= 0) return;
        setRequestBusy(true);
        setRequestError(null);
        setRequestMessage(null);
        try {
            const res = await fetch("/api/app/payouts/request", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({
                    currencyCode: primaryBalance.currencyCode,
                    amountMinor: primaryBalance.availableAmountMinor,
                    idempotencyKey: `web-${primaryBalance.currencyCode}-${Date.now()}`,
                    estimateTargetAmountMinor: estimate?.targetAmountMinor ?? null,
                    estimateExchangeRate: estimate?.exchangeRate ?? null,
                    estimateProviderFeeMinor: estimate?.providerFeeMinor ?? null,
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || words.earningsErrorRequest);
            setRequestMessage(words.earningsRequestPayoutHeldNote);
            await reload();
        } catch (e) {
            setRequestError(e instanceof Error ? e.message : words.earningsErrorRequest);
        } finally {
            setRequestBusy(false);
        }
    }

    // C34-PROFILE: the page's blocks, so "Your shop & earnings" (variant "shop") can put them in its own order.
    const blocksFor = (data: Payload) => ({
        rewards: <>
                    {progress && (
                        <>
                            <section
                                className={`border p-5 ${
                                    accent
                                        ? "border-primary-500/35 bg-primary-500/10"
                                        : "border-white/10 bg-white/[0.04]"
                                }`}
                            >
                                <p className="text-xs font-bold uppercase tracking-wide text-white/40">
                                    {words.earningsCreatorRewards}
                                </p>
                                <h2 className="mt-1 text-xl font-bold">
                                    {eligibilityTitle(progress.eligibility.state, words)}
                                </h2>
                                {progress.eligibility.message && (
                                    <p className="mt-2 text-sm text-white/60">{progress.eligibility.message}</p>
                                )}
                            </section>

                            <section className="border border-white/10 bg-white/[0.04] p-5">
                                {progress.period ? (
                                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                                        <ProgressRing fraction={progress.period.timelineFraction ?? 0} elapsedLabel={words.earningsElapsed} />
                                        <div className="min-w-0 flex-1 space-y-2">
                                            <div className="flex items-start justify-between gap-3">
                                                <div>
                                                    <p className="font-semibold">{progress.period.displayName}</p>
                                                    <p className="text-xs text-white/40">{words.earningsRewardPeriod}</p>
                                                </div>
                                                {progress.period.poolAmountMinor != null &&
                                                    progress.period.poolAmountMinor > 0 && (
                                                        <div className="text-right">
                                                            <p className="font-bold text-primary-500">
                                                                {formatEarningsMinor(
                                                                    progress.period.poolAmountMinor,
                                                                    progress.period.currencyCode,
                                                                )}
                                                            </p>
                                                            <p className="text-xs text-white/40">{words.earningsPoolLabel}</p>
                                                        </div>
                                                    )}
                                            </div>
                                            <p className="text-sm text-white/55">
                                                {(progress.period.daysRemaining ?? 0) <= 0
                                                    ? words.earningsEndsSoon
                                                    : fillAppMarketWords(words.earningsDaysLeft, {days: Math.round(progress.period.daysRemaining ?? 0)})}
                                                {" · "}
                                                {fillAppMarketWords(words.earningsLiveCaptures, {count: progress.activity.liveCaptureCount})}
                                                {" · "}
                                                {fillAppMarketWords(words.earningsSpecies, {count: progress.activity.uniqueSpeciesCount})}
                                            </p>
                                        </div>
                                    </div>
                                ) : (
                                    <div>
                                        <p className="font-semibold">{words.earningsNoPeriodTitle}</p>
                                        <p className="mt-1 text-sm text-white/50">
                                            {words.earningsNoPeriodBody}
                                        </p>
                                    </div>
                                )}
                            </section>

                            {progress.period && progress.signals.length > 0 && (
                                <section className="space-y-4 border border-white/10 bg-white/[0.04] p-5">
                                    <div>
                                        <h2 className="text-lg font-bold">{words.earningsSignalsTitle}</h2>
                                        <p className="mt-1 text-xs text-white/40">
                                            {words.earningsSignalsNote}
                                        </p>
                                    </div>
                                    {progress.signals.map((s) => (
                                        <SignalBar
                                            key={s.key}
                                            title={s.title}
                                            subtitle={s.subtitle}
                                            count={s.count}
                                            target={s.target}
                                            fraction={s.fraction}
                                            active={s.active}
                                        />
                                    ))}
                                </section>
                            )}

                            <section className="border border-white/10 bg-white/[0.04] p-5">
                                <div className="flex items-center justify-between gap-3">
                                    <h2 className="text-lg font-bold">{words.earningsSetUpPayoutsHeading}</h2>
                                    <span className="text-sm font-bold text-primary-500">
                                        {checklistDone}/{checklist.length}
                                    </span>
                                </div>
                                <div className="mt-3 flex gap-1.5">
                                    {checklist.map((item) => (
                                        <div
                                            key={item.id}
                                            className={`h-1 flex-1 rounded-full ${
                                                item.isComplete ? "bg-primary-500" : "bg-white/15"
                                            }`}
                                        />
                                    ))}
                                </div>
                                <ul className="mt-4 space-y-3">
                                    {checklist.map((item) => (
                                        <li key={item.id} className="flex gap-3">
                                            <span
                                                className={`mt-0.5 text-sm font-bold ${
                                                    item.isComplete ? "text-primary-500" : "text-white/35"
                                                }`}
                                            >
                                                {item.isComplete ? "✓" : "○"}
                                            </span>
                                            <div>
                                                <p className="font-semibold">{item.title}</p>
                                                <p className="text-xs text-white/45">{item.detail}</p>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        </>
                    )}

        </>,
        balances: <>
                    {hasBalances &&
                        data.balances.map((b) => (
                            <section key={b.currencyCode} className="border border-white/10 bg-white/[0.04] p-5">
                                <p className="text-xs font-bold uppercase tracking-wide text-white/40">{b.currencyCode}</p>
                                <p className="mt-2 text-sm text-white/50">{words.earningsAvailable}</p>
                                <p className="text-3xl font-bold tabular-nums">
                                    {formatEarningsMinor(b.availableAmountMinor, b.currencyCode)}
                                </p>
                                <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
                                    <div>
                                        <p className="text-white/40">{words.earningsPending}</p>
                                        <p className="font-semibold">
                                            {formatEarningsMinor(b.pendingAmountMinor, b.currencyCode)}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-white/40">{words.earningsHeld}</p>
                                        <p className="font-semibold">
                                            {formatEarningsMinor(b.heldAmountMinor, b.currencyCode)}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-white/40">{words.earningsLifetime}</p>
                                        <p className="font-semibold">
                                            {formatEarningsMinor(b.lifetimeEarnedAmountMinor, b.currencyCode)}
                                        </p>
                                    </div>
                                </div>
                            </section>
                        ))}

        </>,
        payout: <>
                    {showPayoutCard && (
                        <section className="border border-white/10 bg-white/[0.03] p-4">
                            <p className="text-xs font-bold uppercase text-white/40">{words.earningsPayoutsTitle}</p>
                            {scrubConsumerPayoutCopy(setup?.blockerTitle) && (!setupComplete || !setup?.payoutsEnabled) && (
                                <>
                                    <p className="mt-1 font-semibold text-white">{scrubConsumerPayoutCopy(setup?.blockerTitle)}</p>
                                    {scrubConsumerPayoutCopy(setup?.blockerDetail) && (
                                        <p className="mt-1 text-sm text-white/55">{scrubConsumerPayoutCopy(setup?.blockerDetail)}</p>
                                    )}
                                </>
                            )}
                            {setupComplete ? (
                                <>
                                    <p className="mt-1 font-semibold text-white">{words.earningsPayoutsReadyTitle}</p>
                                    {setup?.maskedDestination && (
                                        <p className="mt-1 text-sm text-white/60">{setup.maskedDestination}</p>
                                    )}
                                    {setup?.destinationCountry && setup?.destinationCurrency && (
                                        <p className="mt-1 text-xs text-white/45">
                                            {setup.destinationCountry} · {setup.destinationCurrency}
                                        </p>
                                    )}
                                    {setup?.targetPayBy && (setup.availableAmountMinor ?? 0) > 0 ? (
                                        <p className="mt-2 text-sm font-semibold text-primary-400">
                                            {fillAppMarketWords(words.earningsTargetPayBy, {date: setup.targetPayBy})}
                                        </p>
                                    ) : (
                                        <p className="mt-2 text-sm text-white/45">
                                            {fillAppMarketWords(words.earningsPayWithin, {days: setup?.payoutSlaDays ?? 14, note: words.earningsPaymentModelNote})}
                                        </p>
                                    )}
                                    {setup?.payoutsEnabled &&
                                        setup?.canWithdraw &&
                                        (primaryBalance?.availableAmountMinor ?? 0) > 0 && (
                                            <div className="mt-4 space-y-2">
                                                <button
                                                    type="button"
                                                    onClick={() => void openRequestSheet()}
                                                    className="bg-primary-400 px-4 py-2.5 text-sm font-black text-canvas-950"
                                                >
                                                    {words.earningsRequestPayoutTitle}
                                                </button>
                                                {showRequestSheet && (
                                                    <div className="space-y-3 border border-white/10 bg-black/40 p-3">
                                                        <div>
                                                            <p className="text-xs text-white/45">{words.earningsRequestPayoutYouSend}</p>
                                                            <p className="font-bold">
                                                                {formatEarningsMinor(
                                                                    primaryBalance!.availableAmountMinor,
                                                                    primaryBalance!.currencyCode
                                                                )}
                                                            </p>
                                                        </div>
                                                        {estimate?.estimateAvailable &&
                                                            estimate.targetAmountMinor != null &&
                                                            estimate.targetCurrency && (
                                                                <>
                                                                    <div>
                                                                        <p className="text-xs text-white/45">{words.earningsRequestPayoutYouReceive}</p>
                                                                        <p className="font-bold">
                                                                            {formatEarningsMinor(
                                                                                estimate.targetAmountMinor,
                                                                                estimate.targetCurrency
                                                                            )}
                                                                        </p>
                                                                    </div>
                                                                    {estimate.exchangeRate != null && (
                                                                        <div>
                                                                            <p className="text-xs text-white/45">{words.earningsRequestPayoutRate}</p>
                                                                            <p className="font-semibold">{estimate.exchangeRate.toFixed(4)}</p>
                                                                        </div>
                                                                    )}
                                                                    <div>
                                                                        <p className="text-xs text-white/45">{words.earningsRequestPayoutFee}</p>
                                                                        <p className="font-semibold">{words.earningsRequestPayoutFeeCovered}</p>
                                                                    </div>
                                                                    <p className="text-xs text-white/45">{words.earningsRequestPayoutEstimateNote}</p>
                                                                </>
                                                            )}
                                                        {setup?.maskedDestination && (
                                                            <div>
                                                                <p className="text-xs text-white/45">{words.earningsRequestPayoutMethod}</p>
                                                                <p className="font-semibold">{setup.maskedDestination}</p>
                                                            </div>
                                                        )}
                                                        {requestError && <p className="text-sm text-rose-300">{requestError}</p>}
                                                        {requestMessage && <p className="text-sm text-emerald-300">{requestMessage}</p>}
                                                        <button
                                                            type="button"
                                                            disabled={requestBusy}
                                                            onClick={() => void requestPayout()}
                                                            className="bg-primary-400 px-4 py-2.5 text-sm font-black text-canvas-950 disabled:opacity-50"
                                                        >
                                                            {requestBusy ? words.earningsRequesting : words.earningsRequestPayoutCta}
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    {!setup?.payoutsEnabled && (
                                        <p className="mt-2 text-sm text-white/45">{words.earningsPayoutsNotAvailableYet}</p>
                                    )}
                                </>
                            ) : (
                                <>
                                    <p className="mt-1 font-semibold text-white">{words.earningsSetUpPayoutsTitle}</p>
                                    <p className="mt-1 text-sm text-white/55">{words.earningsSetUpPayoutsBody}</p>
                                    {!showSetup && (
                                        <button
                                            type="button"
                                            className="mt-3 bg-primary-400 px-4 py-2.5 text-sm font-black text-canvas-950"
                                            onClick={() => setShowSetup(true)}
                                            disabled={!setup?.setupProviderReady || enabledCorridors.length === 0}
                                        >
                                            {setup?.setupProviderReady && enabledCorridors.length > 0
                                                ? words.earningsSetUpPayoutsTitle
                                                : words.earningsPayoutsNotAvailableYet}
                                        </button>
                                    )}
                                    {showSetup && setup?.setupProviderReady && (
                                        <form className="mt-4 space-y-3" onSubmit={submitSetup}>
                                            <label className="block text-xs text-white/45">
                                                {words.earningsCountryLabel}
                                                <select
                                                    className="mt-1 w-full border border-white/15 bg-black px-3 py-2 text-sm text-white"
                                                    value={selectedCountryCode}
                                                    onChange={(e) => applyCountry(e.target.value)}
                                                    required
                                                >
                                                    <option value="">{words.earningsSelect}</option>
                                                    {countries.map((c) => (
                                                        <option key={c.code} value={c.code}>{c.name}</option>
                                                    ))}
                                                </select>
                                            </label>
                                            {selectedCountryCode && currenciesForCountry.length > 1 && (
                                                <label className="block text-xs text-white/45">
                                                    {words.earningsCurrencyLabel}
                                                    <select
                                                        className="mt-1 w-full border border-white/15 bg-black px-3 py-2 text-sm text-white"
                                                        value={selectedCorridorId}
                                                        onChange={(e) => {
                                                            const id = e.target.value;
                                                            setSelectedCorridorId(id);
                                                            if (id) void loadCorridorFields(id);
                                                        }}
                                                        required
                                                    >
                                                        <option value="">{words.earningsSelect}</option>
                                                        {currenciesForCountry.map((c) => (
                                                            <option key={c.id} value={c.id}>
                                                                {c.currencyCode || c.currencies[0] || "—"}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </label>
                                            )}
                                            {selectedCountryCode && currenciesForCountry.length === 1 && (
                                                <p className="text-sm text-white/60">
                                                    {words.earningsCurrencyLabel}: {currenciesForCountry[0]?.currencyCode || currenciesForCountry[0]?.currencies[0]}
                                                </p>
                                            )}
                                            <button type="button" className="text-xs text-white/45 underline-offset-2 hover:underline" onClick={() => setShowComingSoon((v) => !v)}>
                                                {words.earningsDontSeeCountry}
                                            </button>
                                            {showComingSoon && (
                                                <p className="text-xs text-white/45">
                                                    {words.earningsComingSoonBody}
                                                    {comingSoonNames.length > 0 ? ` ${comingSoonNames.slice(0, 12).join(" · ")}` : ""}
                                                </p>
                                            )}
                                            {fieldsLoading && <p className="text-sm text-white/45">{words.earningsLoadingFields}</p>}
                                            {(["bank", "address"] as const).map((section) => {
                                                const sectionFields = fieldDefs.filter((f) => fieldPresentationSection(f) === section);
                                                if (sectionFields.length === 0) return null;
                                                return (
                                                    <div key={section} className="space-y-3 border-t border-white/10 pt-4">
                                                        <p className="text-sm font-semibold text-white/80">
                                                            {section === "bank" ? words.earningsBankDetails : words.earningsAddress}
                                                        </p>
                                                        {sectionFields.map((field) => (
                                                            <label key={field.key} className="block text-xs text-white/45">
                                                                {field.label}
                                                                {field.readOnly || field.type === "readonly" ? (
                                                                    <p className="mt-1 text-sm text-white">
                                                                        {optionLabel(field, fieldValues[field.key] ?? field.defaultValue ?? "") ||
                                                                            fieldValues[field.key] ||
                                                                            field.defaultValue ||
                                                                            "—"}
                                                                    </p>
                                                                ) : field.options && field.options.length > 0 ? (
                                                                    <select
                                                                        className="mt-1 w-full border-b border-white/15 bg-transparent px-0 py-2 text-sm text-white"
                                                                        value={fieldValues[field.key] ?? ""}
                                                                        onChange={(e) => setFieldValues((v) => ({...v, [field.key]: e.target.value}))}
                                                                        required={field.required}
                                                                    >
                                                                        <option value="">{words.earningsSelect}</option>
                                                                        {field.options.map((opt) => (
                                                                            <option key={opt.value} value={opt.value}>
                                                                                {opt.label}
                                                                            </option>
                                                                        ))}
                                                                    </select>
                                                                ) : (
                                                                    <input
                                                                        className="mt-1 w-full border-b border-white/15 bg-transparent px-0 py-2 text-sm"
                                                                        type="text"
                                                                        autoComplete="off"
                                                                        value={fieldValues[field.key] ?? ""}
                                                                        onChange={(e) => setFieldValues((v) => ({...v, [field.key]: e.target.value}))}
                                                                        required={field.required}
                                                                        minLength={field.minLength ?? undefined}
                                                                        maxLength={field.maxLength ?? undefined}
                                                                        pattern={field.pattern ?? undefined}
                                                                    />
                                                                )}
                                                            </label>
                                                        ))}
                                                    </div>
                                                );
                                            })}
                                            <div className="space-y-3 border-t border-white/10 pt-4">
                                                <p className="text-sm font-semibold text-white/80">{words.earningsConfirmation}</p>
                                                <label className="flex items-start gap-2 text-sm text-white/70">
                                                    <input type="checkbox" checked={legalCapacityAttested} onChange={(e) => setLegalCapacityAttested(e.target.checked)} />
                                                    {words.earningsLegalCapacityHint}
                                                </label>
                                                <p className="text-xs text-white/40">{words.earningsPrivacyNote}</p>
                                                {setupError && <p className="text-sm text-rose-300">{setupError}</p>}
                                                <button
                                                    type="submit"
                                                    disabled={setupBusy || !legalCapacityAttested || !selectedCorridorId || fieldsLoading}
                                                    className="bg-primary-400 px-4 py-2.5 text-sm font-black text-canvas-950 disabled:opacity-50"
                                                >
                                                    {setupBusy ? words.earningsSaving : words.earningsSetUpPayoutsTitle}
                                                </button>
                                            </div>
                                        </form>
                                    )}
                                </>
                            )}
                        </section>
                    )}

        </>,
        receipts: <>
                    {data.creatorRewardReceipts.length > 0 && (
                        <section>
                            <h2 className="text-lg font-bold">{words.earningsReceiptsTitle}</h2>
                            <ul className="mt-3 space-y-2">
                                {data.creatorRewardReceipts.map((r) => (
                                    <li
                                        key={r.periodId}
                                        className="border border-white/10 bg-white/[0.04] px-4 py-3"
                                    >
                                        <p className="font-semibold">{r.periodDisplayName}</p>
                                        <p className="text-sm text-white/50">
                                            {(() => {
                                                const status = String(r.status || "").toLowerCase();
                                                const proposal =
                                                    ["calculating", "calculated", "finalized"].includes(status) &&
                                                    (r.amountMinor === 0 || status === "calculating" || status === "calculated");
                                                if (proposal) {
                                                    if (status === "finalized") return words.earningsReceiptConfirmed;
                                                    if (status === "calculated") return words.earningsReceiptCalculated;
                                                    return words.earningsReceiptFinalizing;
                                                }
                                                return `${r.status} · ${formatEarningsMinor(r.amountMinor, r.currencyCode)}`;
                                            })()}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}

        </>,
        history: <>
                    <section>
                        <h2 className="text-lg font-bold">{words.earningsHistoryTitle}</h2>
                        {activity.length === 0 ? (
                            <p className="mt-2 text-sm text-white/50">{words.earningsHistoryEmpty}</p>
                        ) : (
                            <ul className="mt-3 space-y-2">
                                {activity.slice(0, 20).map((e) => (
                                    <li
                                        key={e.id}
                                        className="flex items-start justify-between gap-3 border-b border-white/5 py-3"
                                    >
                                        <div>
                                            <p className="font-semibold">{e.displayTitle}</p>
                                            <p className="text-xs text-white/45">
                                                {activitySourceLabel(e.sourceType, words)} · {activityStatusLabel(e.currentStatus, words)}
                                            </p>
                                        </div>
                                        <p className="font-bold tabular-nums">
                                            {e.amountPrefix}{formatEarningsMinor(e.amountMinor, e.currencyCode)}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
        </>
    });

    // C34-PROFILE (CONTRACT §4): "Earnings" on "Your shop & earnings": Available and Pending as hero numbers, the
    // settle line, ONE Withdraw (opens this page's own Wise setup or request below; disabled with the server's reason),
    // then History and the creator rewards. Never behind `creator_earnings` (§9).
    function renderShop(blocks: typeof blocksFor) {
        const sw = shopWords ?? APP_GUIDES_WORDS_EN;
        const balance = primaryBalance ?? null;
        const currency = balance?.currencyCode ?? setup?.destinationCurrency ?? "USD";
        const state = withdrawState({
            availableMinor: balance?.availableAmountMinor ?? 0,
            currency,
            setup,
            words: {nothing: sw.s34WithdrawNothing, minimum: sw.s34WithdrawMinimum, notYet: words.earningsPayoutsNotAvailableYet}
        });
        const others = (data?.balances ?? []).filter((b) => b !== balance && hasAnyEarningsBalance([b]));
        const b = data ? blocks(data) : null;
        const open = showSetup || showRequestSheet;
        return (
            <section className="flex flex-col gap-6" data-testid="shop-earnings">
                <GroupSection title={sw.s34EarningsSection}>
                    <div className="px-4 pb-4 pt-5">
                        {loading ? <p className="text-[15px] text-white/50">{words.earningsLoading}</p> : error ? <p className="text-[15px] text-white/60">{error}</p> : (
                            <>
                                <div className="flex gap-4">
                                    <HeroNumber value={formatEarningsMinor(balance?.availableAmountMinor ?? 0, currency)} label={sw.s34Available} info={<StatInfo lines={[sw.s34AvailableInfo]} label={sw.s34Available} />} />
                                    <HeroNumber value={formatEarningsMinor(balance?.pendingAmountMinor ?? 0, currency)} label={sw.s34Pending} info={<StatInfo lines={[sw.s34PendingInfo, sw.s34SettleLine]} label={sw.s34Pending} />} />
                                </div>
                                <p className="mt-4 text-[13px] leading-5 text-white/60">{sw.s34SettleLine}</p>
                                {others.map((o) => (
                                    <p key={o.currencyCode} className="mt-1 text-[13px] leading-5 text-white/60">
                                        {fillGuideWords(sw.s34OtherCurrency, {currency: o.currencyCode, available: formatEarningsMinor(o.availableAmountMinor, o.currencyCode), pending: formatEarningsMinor(o.pendingAmountMinor, o.currencyCode)})}
                                    </p>
                                ))}
                                <button
                                    type="button"
                                    disabled={!state.action || open}
                                    onClick={() => {
                                        if (state.action === "request") void openRequestSheet();
                                        else if (state.action === "setup") setShowSetup(true);
                                    }}
                                    className={`mt-5 ${PRIMARY_CAPSULE}`}
                                    data-testid="shop-withdraw"
                                    data-action={state.action ?? "none"}
                                >
                                    {sw.s34Withdraw}
                                </button>
                                {state.reason ? <p className="mt-2 text-center text-[13px] leading-5 text-white/55" data-testid="shop-withdraw-reason">{state.reason}</p> : null}
                            </>
                        )}
                    </div>
                </GroupSection>
                {b && open ? <div className="px-4 [&>section]:rounded-card [&>section]:border-0 [&>section]:bg-white/[0.06]">{b.payout}</div> : null}
                {b ? <div className="flex flex-col gap-6 px-4 [&_section]:rounded-card">{b.history}{b.receipts}{b.rewards}</div> : null}
            </section>
        );
    }

    if (variant === "shop") return renderShop(blocksFor);

    return (
        <main className="mx-auto min-h-screen max-w-3xl bg-black px-4 py-8 text-white">
            <h1 className="font-display text-3xl font-bold">{words.earningsTitle}</h1>
            <p className="mt-2 text-sm text-white/60">{words.earningsHomeSupporting}</p>

            {loading && <p className="mt-10 text-white/50">{words.earningsLoading}</p>}
            {error && <p className="mt-10 text-sm text-white/60">{error}</p>}

            {!loading && !error && data && (() => {
                const b = blocksFor(data);
                return (
                    <div className="mt-8 space-y-6">
                        {b.rewards}
                        {b.balances}
                        {b.payout}
                        {b.receipts}
                        {b.history}
                    </div>
                );
            })()}

            <section className="mt-10 border border-white/10 bg-white/[0.03] p-4">
                <p className="font-bold">{words.earningsCreditsSeparateTitle}</p>
                <p className="mt-1 text-sm text-white/55">{words.earningsCreditsSeparateBody}</p>
                <p className="mt-3 text-sm text-white/45">{words.earningsGiftsSignal}</p>
                <p className="mt-2 text-sm text-white/45">{words.earningsScoreNote}</p>
                <p className="mt-2 text-sm text-white/45">{words.earningsPoolNote}</p>
            </section>
        </main>
    );
}
