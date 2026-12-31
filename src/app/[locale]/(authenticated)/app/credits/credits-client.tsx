"use client";

import {useOldArkRests} from "@/components/ark/use-old-ark-rests";
import {useCallback, useEffect, useState} from "react";
import {AppPage, AppPageHeader, AppSurface} from "@/app/[locale]/(authenticated)/app/_components/app-ui";
import {useUserFacingError} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {AppRequestError} from "@/lib/user-facing-error";
import {creditBalanceLine, proBenefitLines, proBenefitsWithUpkeepCharged, proPlanDetail, type CreditsWords} from "@/lib/credits-words";
import {useAppLocale} from "@/components/ark/ark-life-tag";
import {useSurvivalOn} from "@/components/survival/survival-config";
import {survival36Words} from "@/lib/survival-36-words";
import {PRO_MONTHLY_CREDITS} from "@/lib/web-store-catalog";
import {useAppCredits} from "@/app/[locale]/(authenticated)/app/_components/app-credits";
import {startWebCheckout} from "@/app/[locale]/(authenticated)/app/_components/purchase-choice";
import {useWebStoreAvailability} from "@/app/[locale]/(authenticated)/app/_components/web-store-availability";
import {annualSavingPercent, type ProPlanCode, type ProPlanPrice} from "@/lib/paddle-prices";
import {WEB_STORE_PRO_PLANS, WEB_STORE_PRODUCTS, webStoreProBenefits, type WebStoreProductCode} from "@/lib/web-store-catalog";
import {GroupRow, GroupRows, GroupSection, PRIMARY_CAPSULE, SECONDARY_CAPSULE} from "@/components/ui/grouped-list";

type BillingStatus = {
    balance?: number;
    is_pro?: boolean;
    pro_provider?: string;
};

export type CreditsAccount = {email: string; provider: string | null} | null;

const CREDIT_PACKS = ["purchase_25", "purchase_100"] as const;

/** 3.4 (C34-FRESHEN): the small sentence-case title over a group. */
function BandHeader({title}: {title: string}) {
    return <h2 className="mb-2 px-1 text-[14px] font-semibold leading-5 text-white/60">{title}</h2>;
}

/** A small secondary label (was an uppercase eyebrow). */
const LABEL = "text-[14px] font-semibold leading-5 text-white/60";
/** A quiet lime tag (Recommended, Membership active, Save n%). */
const TAG = "rounded-full bg-primary-400/15 px-2 py-0.5 text-[12px] font-semibold text-primary-300";

/**
 * Credits and Pro on the web, in the order the iOS store uses: Pro first and
 * recommended, then the Credit packs for someone who only needs a few. Pro
 * shows the yearly plan first and pre-selected, with its free trial when
 * Paddle's price has one; monthly second. With no yearly Price ID set, it is
 * monthly only, as before.
 */
export default function CreditsClient({account, packDetails, proPlans, words}: {
    account: CreditsAccount;
    words: CreditsWords;
    /** Each pack's line in the reader's language; the catalog's English otherwise. */
    packDetails?: Partial<Record<WebStoreProductCode, string>>;
    /** Paddle's price and trial for each Pro plan (src/lib/paddle-prices.ts); missing ones show the catalog price. */
    proPlans?: Partial<Record<ProPlanCode, ProPlanPrice>>;
}) {
    // setBalance alone: the context value is new on every frame of the
    // balance animation, and depending on it would refetch on every frame.
    const {setBalance, displayBalance} = useAppCredits();
    const availability = useWebStoreAvailability();
    const [status, setStatus] = useState<BillingStatus | null>(null);
    const [busy, setBusy] = useState<WebStoreProductCode | "portal" | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [plan, setPlan] = useState<ProPlanCode>("pro_annual");
    // Never the server's own text (iOS UserFacingError): offline, our side, or the action's line.
    const describeError = useUserFacingError();
    const planName = (code: ProPlanCode) => (code === "pro_annual" ? words.yearly : words.monthly);

    const refresh = useCallback(async () => {
        const response = await fetch("/api/app/billing/status", {cache: "no-store"});
        const payload = await response.json() as BillingStatus & {error?: string};
        if (!response.ok) throw new AppRequestError(response.status, payload.error ?? null);
        setStatus(payload);
        if (typeof payload.balance === "number") setBalance(payload.balance);
        return payload;
    }, [setBalance]);

    useEffect(() => {
        void refresh().catch((caught) => {
            setError(describeError(caught));
        });
    }, [refresh, describeError]);

    // Back from checkout: the return page only sends people here once the purchase is on the account.
    useEffect(() => {
        const billing = new URLSearchParams(window.location.search).get("billing");
        if (billing === "success") setNotice(words.purchaseDone);
        else if (billing === "cancel") setNotice(words.purchaseCancelled);
    }, [words.purchaseDone, words.purchaseCancelled]);

    async function buy(code: WebStoreProductCode) {
        setBusy(code);
        setError(null);
        try {
            await startWebCheckout(code, "/app/credits", "credits_page");
            setBusy(null);
        } catch (caught) {
            setError(describeError(caught));
            setBusy(null);
        }
    }

    async function manageSubscription() {
        setBusy("portal");
        setError(null);
        try {
            const response = await fetch("/api/app/billing/portal", {method: "POST"});
            const payload = await response.json() as {url?: string; error?: string; code?: string};
            if (payload.code === "manage_on_apple") {
                setNotice(words.manageApple);
                setBusy(null);
                return;
            }
            if (payload.code === "manage_on_google") {
                setNotice(words.manageGoogle);
                setBusy(null);
                return;
            }
            if (!response.ok || !payload.url) throw new AppRequestError(response.status, payload.error ?? null);
            window.location.assign(payload.url);
        } catch (caught) {
            setError(describeError(caught));
            setBusy(null);
        }
    }

    const provider = status?.pro_provider ?? "none";
    const isPro = Boolean(status?.is_pro);
    const balance = status?.balance ?? displayBalance;
    const plansOnSale = WEB_STORE_PRO_PLANS.filter((code) => availability[code]);
    // Yearly is pre-selected; with only one plan on sale, that one.
    const selected: ProPlanCode = availability[plan] ? plan : plansOnSale[0] ?? "pro_upgrade";
    const pro = WEB_STORE_PRODUCTS[selected];
    const priceOf = (code: ProPlanCode) => proPlans?.[code]?.display ?? WEB_STORE_PRODUCTS[code].fallbackPrice;
    const trial = selected === "pro_annual" ? proPlans?.pro_annual?.trialLabel ?? null : null;
    const saving = annualSavingPercent(proPlans?.pro_upgrade, proPlans?.pro_annual);
    const nothingOnSale = plansOnSale.length === 0 && CREDIT_PACKS.every((code) => !availability[code]);

    const subscribedLine = provider === "paddle"
        ? words.subscribedWeb
        : provider === "apple"
            ? words.subscribedApple
            : provider === "google"
                ? words.subscribedGoogle
                : words.subscribedOther;

    // Pro's words follow `survival_pro_upkeep`: once upkeep is charged, nothing says Pro covers it.
    const oldArkRests = useOldArkRests();
    const upkeepCharged = useSurvivalOn(true, "proUpkeep") && !oldArkRests;
    const locale = useAppLocale();
    const benefitLines = upkeepCharged ? proBenefitsWithUpkeepCharged(proBenefitLines(webStoreProBenefits(selected), words), locale) : proBenefitLines(webStoreProBenefits(selected), words);
    const planDetail = upkeepCharged
        ? survival36Words(locale)[selected === "pro_annual" ? "proDetailYearly" : "proDetailMonthly"].replace("{credits}", String(PRO_MONTHLY_CREDITS))
        : proPlanDetail(selected, words, pro.detail);

    return (
        <AppPage>
            {/* iOS hero: ANIMALDEX MEMBERSHIP, then what this page is for you. */}
            <AppPageHeader eyebrow={words.eyebrow} title={isPro ? words.titlePro : words.titleFree} description={isPro ? words.bodyPro : words.bodyFree} />
            <AppSurface>
                <p className={LABEL}>{words.yourAnimalDex}</p>
                <p className="mt-2 font-display text-3xl font-bold text-white" aria-live="polite">{creditBalanceLine(words, balance)}</p>
                <p className="mt-2 text-sm text-white/45">{words.creditsNote}</p>
                <div className="mt-5 flex flex-wrap gap-3">
                    <button
                        type="button"
                        className={SECONDARY_CAPSULE}
                        onClick={() => void refresh().then(() => setNotice(words.refreshed)).catch((caught) => setError(describeError(caught)))}
                    >
                        {words.refresh}
                    </button>
                </div>
            </AppSurface>

            {notice ? <p className="rounded-card bg-white/[0.06] px-4 py-3 text-sm text-white/70" role="status">{notice}</p> : null}
            {error ? <p className="rounded-card bg-red-400/10 px-4 py-3 text-sm text-red-200" role="alert">{error}</p> : null}

            {account ? (
                <div className="px-1">
                    <p className="text-sm font-bold text-white">
                        {words.signedInAs.replace("{email}", account.email)}
                        {account.provider ? <span className="font-medium text-white/45"> · {account.provider}</span> : null}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-white/45">{words.purchasesGoHere}</p>
                </div>
            ) : null}
            {nothingOnSale && !isPro ? <p className="text-sm leading-6 text-white/55">{words.nothingOnSale}</p> : null}

            {isPro ? (
                // iOS `proActiveSection`: Your membership · AnimalDex Pro · MEMBERSHIP ACTIVE · benefits · Manage.
                <section id="pro" className="scroll-mt-24">
                    <BandHeader title={words.yourMembership} />
                    <AppSurface>
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-display text-2xl font-bold text-white">AnimalDex Pro</h2>
                            <span className={TAG}>{words.membershipActive}</span>
                        </div>
                        <p className="mt-2 text-sm text-white/55">{subscribedLine}</p>
                        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                            {benefitLines.map((benefit) => (
                                <li key={benefit.title}>
                                    <p className="text-sm font-bold text-white/85">{benefit.title}</p>
                                    {benefit.detail ? <p className="mt-0.5 text-xs leading-5 text-white/45">{benefit.detail}</p> : null}
                                </li>
                            ))}
                        </ul>
                        {provider === "paddle" ? (
                            <div className="mt-6">
                                <button
                                    type="button"
                                    disabled={busy === "portal"}
                                    className={SECONDARY_CAPSULE}
                                    onClick={() => void manageSubscription()}
                                >
                                    {busy === "portal" ? words.opening : words.manage}
                                </button>
                                <p className="mt-2 text-xs leading-5 text-white/45">{words.manageWeb}</p>
                            </div>
                        ) : (
                            <p className="mt-6 text-xs leading-5 text-white/45">{provider === "apple" ? words.manageApple : provider === "google" ? words.manageGoogle : words.manageWeb}</p>
                        )}
                    </AppSurface>
                </section>
            ) : (
                <section id="pro" className="scroll-mt-24">
                    <AppSurface>
                        <div className="flex flex-wrap items-center gap-2">
                            <p className={LABEL}>{words.membership}</p>
                            <span className={TAG}>{words.recommended}</span>
                        </div>
                        <h2 className="mt-2 font-display text-3xl font-bold text-white">{WEB_STORE_PRODUCTS.pro_upgrade.label}</h2>
                        <p className="mt-2 text-sm leading-6 text-white/55">{planDetail}</p>
                        {plansOnSale.length > 1 ? (
                            <div role="radiogroup" aria-label={words.choosePlan} className="mt-5 grid gap-3 sm:grid-cols-2">
                                {plansOnSale.map((code) => {
                                    const active = code === selected;
                                    const planTrial = code === "pro_annual" ? proPlans?.pro_annual?.trialLabel ?? null : null;
                                    return (
                                        <button
                                            key={code}
                                            type="button"
                                            role="radio"
                                            aria-checked={active}
                                            onClick={() => setPlan(code)}
                                            className={`flex flex-col items-start gap-1 rounded-card border px-4 py-3 text-left transition ${active ? "border-primary-400 bg-white/[0.04]" : "border-white/10 hover:border-white/25"}`}
                                        >
                                            <span className="flex flex-wrap items-center gap-2 text-sm font-black text-white">
                                                {planName(code)}
                                                {code === "pro_annual" && saving ? (
                                                    <span className={TAG}>{words.save.replace("{percent}", String(saving))}</span>
                                                ) : null}
                                            </span>
                                            <span className="text-sm text-white/80">{priceOf(code)}</span>
                                            {planTrial ? <span className="text-xs font-bold text-primary-200">{planTrial}</span> : null}
                                        </button>
                                    );
                                })}
                            </div>
                        ) : (
                            <p className="mt-3 text-sm font-bold text-white/80">{priceOf(selected)}{trial ? ` · ${trial}` : ""}</p>
                        )}
                        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                            {benefitLines.map((benefit) => (
                                <li key={benefit.title}>
                                    <p className="text-sm font-bold text-white/85">{benefit.title}</p>
                                    {benefit.detail ? <p className="mt-0.5 text-xs leading-5 text-white/45">{benefit.detail}</p> : null}
                                </li>
                            ))}
                        </ul>
                        <button
                            type="button"
                            disabled={Boolean(busy) || !availability[selected]}
                            onClick={() => void buy(selected)}
                            className={`mt-6 ${PRIMARY_CAPSULE}`}
                        >
                            {!availability[selected]
                                ? words.unavailable
                                : busy === selected
                                    ? words.openingCheckout
                                    : trial
                                        ? words.startTrial
                                        : words.goPro}
                        </button>
                        {trial && availability[selected] ? (
                            <p className="mt-3 text-xs leading-5 text-white/45">
                                {words.trialTerms.replace("{trial}", trial).replace("{price}", priceOf("pro_annual"))}
                            </p>
                        ) : null}
                    </AppSurface>
                </section>
            )}

            <section id="credits" className="scroll-mt-24 -mx-4 md:mx-0">
                {/* 3.4: the packs as one grouped list, each with its own quiet buy capsule. */}
                <GroupSection title={words.packsTitle}>
                    <GroupRows>
                        {CREDIT_PACKS.map((code) => {
                            const product = WEB_STORE_PRODUCTS[code];
                            const onSale = availability[code];
                            return (
                                <div key={code} className="flex min-h-[52px] items-center gap-3 px-4 py-3">
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[16px] font-medium leading-5 text-white">{product.label} · <span className="tabular-nums">{product.fallbackPrice}</span></span>
                                        <span className="mt-0.5 block text-[13px] leading-[18px] text-white/60">{packDetails?.[code] ?? product.detail}</span>
                                    </span>
                                    <button
                                        type="button"
                                        disabled={Boolean(busy) || !onSale}
                                        onClick={() => void buy(code)}
                                        className={`${SECONDARY_CAPSULE} shrink-0`}
                                    >
                                        {!onSale ? words.unavailable : busy === code ? words.openingCheckout : words.buy.replace("{label}", product.label)}
                                    </button>
                                </div>
                            );
                        })}
                    </GroupRows>
                </GroupSection>
            </section>

            {/* iOS `accountSection`: Your account · Credit history. */}
            <div className="-mx-4 md:mx-0">
                <GroupSection title={words.yourAccount}>
                    <GroupRow href="/app/credits/history" title={words.history} detail={words.historyDetail} chevron />
                </GroupSection>
            </div>
        </AppPage>
    );
}
