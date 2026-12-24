"use client";

import {useCallback, useEffect, useRef, useState, type ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import TranslatedUserText from "@/components/translated-user-text";
import {
    GUIDE_BAND,
    GUIDE_NEON,
    GuideBandHeader,
    GuideGlyph,
    GuidePhoto,
    RarityLabel
} from "@/components/wildlife-guides/guide-ui";
import {openPaddleTransactionCheckout, type PaddleRuntimeEnvironment} from "@/lib/paddle-checkout";
import {trackEcommerceEvent} from "@/lib/analytics";
import {
    GUIDE_BUYER_TERMS_PATH,
    formatGuideDate,
    formatGuideDateTime,
    formatGuidePrice,
    guidePath,
    isValidBuyerEmail,
    purchaseIsActive,
    purchaseIsRefunded,
    type GuideDetail,
    type GuidePurchase
} from "@/lib/virtual-wildlife-guides";
import {APP_GUIDES_WORDS_EN, fillGuideWords, guideRarityWord, guideWordsAround, type AppGuidesWords} from "@/lib/app-guides-words";
import {PRIMARY_CAPSULE, SECONDARY_CAPSULE} from "@/components/ui/grouped-list";
import {useAppFeatureFlag} from "@/components/use-app-feature-flag";

/**
 * The part of a guide page that depends on who is looking (iOS
 * WildlifeGuideDetailView): the animals with the author's notes once bought,
 * the local contacts, and What you get with buying, the bought state or the
 * author's own note. The page renders the public guide; with a session this
 * swaps in the viewer's version (their purchase, the unlocked notes).
 */

type Viewer = {id: string; email: string | null} | null;

type CheckoutReply = {
    ok?: boolean;
    error?: string;
    code?: string;
    alreadyBought?: boolean;
    alreadyPaid?: boolean;
    environment?: PaddleRuntimeEnvironment;
    clientToken?: string;
    transactionId?: string;
    /** Our purchase row's id: GA4's `transaction_id`. */
    purchaseId?: string;
    customerEmail?: string;
    /** With code `price_changed`: the guide's price now, which this page did not show. */
    price?: Pick<GuideDetail, "amountMinor" | "currencyCode" | "creditsPrice">;
};

/** What buying sends. The price on the button goes with it: if that is not the price any more, the server charges nothing and says the new one. */
export const creditsPurchase = (guide: GuideDetail, idempotencyKey: string) =>
    ({idempotencyKey, buyerTermsVersion: guide.buyerTermsVersion, shownCreditsPrice: guide.creditsPrice});
export const cardPurchase = (guide: GuideDetail, idempotencyKey: string | undefined, email: string | undefined) =>
    ({email, idempotencyKey, buyerTermsVersion: guide.buyerTermsVersion, shownAmountMinor: guide.amountMinor});

/** GA4 `begin_checkout` / `purchase` for a Wildlife Guide: one item, in the guide's own price (USD cards only). */
function guideEcommerce(guide: {id: string; amountMinor: number; currencyCode: string}, orderId?: string) {
    const value = Math.round(guide.amountMinor) / 100;
    return {
        ...(orderId ? {transaction_id: orderId} : {}),
        value,
        currency: (guide.currencyCode || "USD").toUpperCase(),
        guide_id: guide.id,
        items: [{item_id: "guide", item_name: "Wildlife Guide", price: value, quantity: 1}]
    };
}

function newKey() {
    try {
        return crypto.randomUUID();
    } catch {
        return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    }
}

async function fetchViewerGuide(id: string): Promise<GuideDetail | null> {
    const response = await fetch(`/api/app/wildlife-guides/${encodeURIComponent(id)}`, {cache: "no-store"});
    if (!response.ok) return null;
    const payload = await response.json().catch(() => null) as {guide?: GuideDetail} | null;
    return payload?.guide ?? null;
}

const primaryButton = "inline-flex min-h-11 items-center justify-center rounded-full px-5 py-2.5 text-sm font-extrabold text-black transition hover:opacity-90 disabled:opacity-50";
const secondaryButton = "inline-flex min-h-11 items-center justify-center rounded-full border border-white/20 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-white/[0.06] disabled:opacity-50";

export default function GuideBuyerSections({initial, locale = "en", viewerLoaded = false, words = APP_GUIDES_WORDS_EN, guideSales: guideSalesAtRender = true, lead = null, trust = null, about = null, middle = null}: {
    initial: GuideDetail;
    /** C34-PROFILE §9: `guide_sales` off, there is no Buy: one quiet line says buying opens soon. */
    guideSales?: boolean;
    /** C34-PROFILE §5, in this order: the video (or banner) with the title, place and three reasons; then the ONE
     * primary action and the refund line (here, as it depends on the viewer); the author's trust row; About, folded;
     * then the rest of the page (highlights, animals, photos, best time). */
    lead?: ReactNode;
    trust?: ReactNode;
    about?: ReactNode;
    middle?: ReactNode;
    locale?: string;
    /** The guide is already the signed-in viewer's version (the bought-guides page). */
    viewerLoaded?: boolean;
    /** The reader's words; English on the public pages, which don't pass them. */
    words?: AppGuidesWords;
}) {
    const [guide, setGuide] = useState(initial);
    const [viewer, setViewer] = useState<Viewer | undefined>(undefined);
    // The page is cached for a day: the live switch replaces the one it was drawn with.
    const guideSales = useAppFeatureFlag("guide_sales", guideSalesAtRender);

    useEffect(() => {
        let cancelled = false;
        fetch("/api/auth/session", {cache: "no-store"})
            .then((response) => response.json())
            .then(async (payload: {user?: {id: string; email: string | null} | null}) => {
                if (cancelled) return;
                const user = payload?.user ?? null;
                setViewer(user);
                if (user && !viewerLoaded) {
                    const mine = await fetchViewerGuide(initial.id);
                    if (!cancelled && mine) setGuide(mine);
                }
            })
            .catch(() => {
                if (!cancelled) setViewer(null);
            });
        return () => {
            cancelled = true;
        };
    }, [initial.id, viewerLoaded]);

    const species = guide.species.filter((animal) => !animal.hidden);
    const privateLayer = guide.hasPrivateAccess ? guide.private : undefined;
    const hasPrivate = Boolean(privateLayer && ((privateLayer.contacts?.length ?? 0) > 0 || privateLayer.notes?.trim()));
    const isAuthor = Boolean(viewer && guide.seller?.userId === viewer.id);
    const included = [words.included1, words.included2, words.included3, words.included4];
    const bought = Boolean(guide.purchase && purchaseIsActive(guide.purchase));
    const buyable = !isAuthor && !bought && guideSales && guide.forSale !== false;
    const authorLabel = guide.seller?.username ? `@${guide.seller.username.replace(/^@/, "")}` : guide.seller?.displayName || words.theAuthor;

    return (
        <>
            {lead}
            <div id="buy" className="scroll-mt-4 px-4 pb-2 pt-4" data-testid="guide-cta">
                {isAuthor ? (
                    <Link href={`/app/guides/${guide.id}`} className={`${SECONDARY_CAPSULE} w-full`} data-testid="guide-edit">{words.s34Edit}</Link>
                ) : bought ? (
                    <div className="grid gap-2.5">
                        <a href="#species" className={PRIMARY_CAPSULE} data-testid="guide-read-notes">{words.s34ReadNotes}</a>
                        {guide.seller?.userId ? (
                            <Link href={`/app/messages/${guide.seller.userId}`} className={`${SECONDARY_CAPSULE} w-full`} data-testid="guide-chat-author">
                                {fillGuideWords(words.s34ChatWith, {author: authorLabel})}
                            </Link>
                        ) : null}
                    </div>
                ) : !guideSales ? (
                    <p className="rounded-card bg-white/[0.06] px-4 py-4 text-center text-[15px] text-white/70" data-testid="guide-buying-soon">{words.s34BuyingSoon}</p>
                ) : guide.forSale === false ? (
                    <div>
                        <p className="font-display text-2xl font-bold text-white">{formatGuidePrice(guide.amountMinor, guide.currencyCode, locale)}</p>
                        <p className="mt-1 text-xs text-white/60">{words.notForSale}</p>
                    </div>
                ) : viewer === undefined ? (
                    <PriceLine guide={guide} locale={locale} words={words} />
                ) : (
                    <BuyState guide={guide} viewer={viewer} locale={locale} onChange={setGuide} words={words} />
                )}
                {buyable ? <p className="mt-3 text-center text-[13px] leading-5 text-white/55" data-testid="guide-refund-line">{words.s34RefundLine}</p> : null}
            </div>
            {trust}
            {about}
            {middle}
            <GuideBandHeader
                id="species"
                title={guide.hasPrivateAccess ? words.authorsNotes : words.authorFound}
                trailing={guide.hasPrivateAccess ? null : (
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white/45">
                        <GuideGlyph name="lock" className="h-3 w-3" />
                        {words.notesUnlock}
                    </span>
                )}
            />
            {species.map((animal) => {
                const name = animal.landingPageSlug ? (
                    <Link href={`/animals/${animal.landingPageSlug}`} className="hover:underline">{animal.name}</Link>
                ) : animal.name;
                return (
                    <div key={animal.speciesProfileId} className={`${GUIDE_BAND} px-[18px] py-3`}>
                        <div className="flex items-center gap-3">
                            <span className="h-[52px] w-[52px] shrink-0 overflow-hidden bg-[#2A2A2A]">
                                {animal.photo ? <GuidePhoto media={animal.photo} size="thumb" alt="" className="h-full w-full" /> : (
                                    <span className="grid h-full w-full place-items-center text-white/35"><GuideGlyph name="paw" className="h-5 w-5" /></span>
                                )}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-white">{name}</span>
                                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <RarityLabel rarity={animal.rarity} label={guideRarityWord(words, animal.rarity)} />
                                    {animal.threatened && animal.conservationTier ? (
                                        <span className="text-[10px] font-semibold text-[#FF9F0A]">{animal.conservationTier}</span>
                                    ) : null}
                                    {animal.captureCount > 1 ? <span className="text-[10px] text-white/45">{fillGuideWords(words.seen, {count: animal.captureCount})}</span> : null}
                                </span>
                            </span>
                        </div>
                        {guide.hasPrivateAccess && animal.note ? (
                            <TranslatedUserText contentKey={`guide-note#${animal.speciesProfileId.toLowerCase()}`} text={animal.note}>
                                {(shown) => <p className="mt-2 whitespace-pre-line pl-16 text-xs leading-5 text-white/65">{shown}</p>}
                            </TranslatedUserText>
                        ) : null}
                    </div>
                );
            })}

            {hasPrivate && privateLayer ? (
                <>
                    <GuideBandHeader title={words.localContacts} />
                    <div className={`${GUIDE_BAND} grid gap-3 px-[18px] py-4`}>
                        {(privateLayer.contacts ?? []).map((contact, index) => (
                            <div key={`${contact.name}-${index}`}>
                                <p className="text-sm font-semibold text-white">{[contact.name, contact.role].filter(Boolean).join(" · ")}</p>
                                {contact.contact ? <p className="mt-0.5 select-all text-xs text-white/65">{contact.contact}</p> : null}
                                {contact.note ? <p className="mt-0.5 text-xs text-white/45">{contact.note}</p> : null}
                            </div>
                        ))}
                        {privateLayer.notes?.trim() ? <p className="whitespace-pre-line text-xs leading-5 text-white/65">{privateLayer.notes}</p> : null}
                    </div>
                </>
            ) : null}

            <GuideBandHeader id="included" title={words.whatYouGet} />
            <div className={`${GUIDE_BAND} px-[18px] py-4`}>
                <ul className="grid gap-3">
                    {included.map((line, index) => (
                        <li key={index} className="flex items-start gap-3 text-sm leading-6 text-white">
                            <span className="mt-0.5 shrink-0" style={{color: GUIDE_NEON}}>
                                <GuideGlyph name={(["people", "pin", "chat", "note"] as const)[index]} className="h-5 w-5" />
                            </span>
                            {line}
                        </li>
                    ))}
                </ul>
                {/* C34-PROFILE §5: buying moved to the top (#buy); a bought guide's reply and refund state stays here. */}
                {isAuthor ? (
                    <div className="mt-4"><AuthorState guide={guide} locale={locale} words={words} /></div>
                ) : bought && guide.purchase ? (
                    <div className="mt-4"><BoughtState guide={guide} purchase={guide.purchase} locale={locale} onChange={setGuide} words={words} /></div>
                ) : null}
            </div>
            <p className={`${GUIDE_BAND} px-[18px] py-4 text-[11px] leading-5 text-white/45`} style={{backgroundColor: "rgba(31,31,31,0.5)"}}>
                {words.disclaimer}
            </p>
            {buyable ? <StickyBuyBar guide={guide} locale={locale} words={words} /> : null}
        </>
    );
}

/**
 * Pinned to the bottom of the screen until What you get (where buying
 * happens) scrolls into view; tapping it goes there.
 */
function StickyBuyBar({guide, locale, words}: {guide: GuideDetail; locale: string; words: AppGuidesWords}) {
    const [hidden, setHidden] = useState(false);
    useEffect(() => {
        const target = document.getElementById("buy");
        if (!target || typeof IntersectionObserver === "undefined") return;
        const observer = new IntersectionObserver(([entry]) => setHidden(entry.isIntersecting || entry.boundingClientRect.top < 0), {threshold: 0});
        observer.observe(target);
        return () => observer.disconnect();
    }, []);
    const dollars = formatGuidePrice(guide.amountMinor, guide.currencyCode, locale);
    return (
        <div
            className={`fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#121212]/90 backdrop-blur transition-transform duration-200 ${hidden ? "translate-y-full" : "translate-y-0"}`}
            aria-hidden={hidden}
        >
            {/* Buy sits on the left: the site's Ask AnimalDex button floats bottom right. */}
            <div className="mx-auto flex max-w-3xl items-center gap-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[18px] pr-[150px] sm:pr-[200px]">
                <a
                    href="#buy"
                    tabIndex={hidden ? -1 : 0}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full px-5 py-2.5 text-sm font-extrabold text-black transition hover:opacity-90"
                    style={{backgroundColor: GUIDE_NEON}}
                >
                    {words.buyGuide}
                </a>
                <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-base font-extrabold text-white sm:text-lg">{guide.creditsPrice ? fillGuideWords(words.priceOrCredits, {price: dollars, credits: guide.creditsPrice}) : dollars}</span>
                    <span className="block truncate text-[11px] text-white/50">{words.stickyBlurb}</span>
                </span>
            </div>
        </div>
    );
}

function PriceLine({guide, locale, words}: {guide: GuideDetail; locale: string; words: AppGuidesWords}) {
    const dollars = formatGuidePrice(guide.amountMinor, guide.currencyCode, locale);
    return (
        <div>
            {guide.creditsPrice ? <p className="font-display text-2xl font-bold text-white">{fillGuideWords(words.creditsPrice, {credits: guide.creditsPrice})}</p> : null}
            <p className={guide.creditsPrice ? "mt-0.5 text-xs text-white/45" : "font-display text-2xl font-bold text-white"}>{dollars}</p>
        </div>
    );
}

function AuthorState({guide, locale, words}: {guide: GuideDetail; locale: string; words: AppGuidesWords}) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-3">
            <PriceLine guide={guide} locale={locale} words={words} />
            <span className="text-right">
                <span className="block text-xs text-white/60">{words.thisIsYours}</span>
                <Link href={`/app/guides/${guide.id}`} className="text-xs font-semibold hover:underline" style={{color: GUIDE_NEON}}>{words.editGuideLink}</Link>
            </span>
        </div>
    );
}

function BoughtState({guide, purchase, locale, onChange, words}: {
    guide: GuideDetail;
    purchase: GuidePurchase;
    locale: string;
    onChange: (guide: GuideDetail) => void;
    words: AppGuidesWords;
}) {
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const replyDue = !purchase.sellerRepliedAt ? formatGuideDateTime(purchase.replyDueAt, locale) : null;
    const refundEnds = formatGuideDate(purchase.refundWindowEndsAt, locale);
    const paidByCard = purchase.channel === "web_card";

    async function refund() {
        setBusy(true);
        setError("");
        try {
            const response = await fetch(`/api/app/wildlife-guides/${encodeURIComponent(guide.id)}/refund`, {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({purchaseId: purchase.id})
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok || !payload.guide) throw new Error(payload.error || words.refundFailed);
            onChange(payload.guide as GuideDetail);
            setConfirming(false);
        } catch (caught) {
            setError(caught instanceof Error ? caught.message : words.refundFailed);
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="grid gap-3">
            <p className="flex items-center gap-2 text-sm font-semibold" style={{color: GUIDE_NEON}}>
                <GuideGlyph name="check" className="h-5 w-5" />
                {words.youBought}
            </p>
            {replyDue ? (
                <p className="text-xs leading-5 text-white/60">
                    {fillGuideWords(paidByCard ? words.replyDueCard : words.replyDueCredits, {date: replyDue})}
                </p>
            ) : null}
            {purchase.refundStatus === "review" ? (
                <p className="text-xs leading-5 text-[#FFCC00]">{words.refundRequested}</p>
            ) : purchase.canRequestRefund ? (
                confirming ? (
                    <div className="border-t border-white/10 pt-3">
                        <p className="text-sm font-semibold text-white">{words.refundQuestion}</p>
                        <p className="mt-1 text-xs leading-5 text-white/60">{words.refundNote}</p>
                        <div className="mt-3 flex flex-wrap gap-2.5">
                            <button type="button" disabled={busy} onClick={() => void refund()} className="inline-flex min-h-10 items-center rounded-full bg-red-500 px-4 py-2 text-xs font-extrabold text-white hover:bg-red-400 disabled:opacity-50">
                                {busy ? words.refundAsking : words.refundAsk}
                            </button>
                            <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="inline-flex min-h-10 items-center rounded-full border border-white/20 px-4 py-2 text-xs font-bold text-white hover:bg-white/[0.06]">
                                {words.cancel}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div>
                        <button type="button" onClick={() => setConfirming(true)} className="text-xs font-semibold text-white/60 hover:text-white hover:underline">
                            {words.refundAsk}
                        </button>
                        {refundEnds ? <p className="mt-0.5 text-[11px] text-white/40">{fillGuideWords(words.refundsOpenUntil, {date: refundEnds})}</p> : null}
                    </div>
                )
            ) : null}
            {error ? <p role="alert" className="text-xs text-red-300">{error}</p> : null}
        </div>
    );
}

type CardState = "idle" | "starting" | "open" | "unlocking" | "emailSent";

function BuyState({guide, viewer, locale, onChange, words}: {
    guide: GuideDetail;
    viewer: Viewer;
    locale: string;
    onChange: (guide: GuideDetail) => void;
    words: AppGuidesWords;
}) {
    // The Credits that "Buy this guide for 42 Credits?" was asked about. With a new price, whichever way it came, the question is gone and
    // the button is back: buying at that one is a choice of its own.
    const [askedCredits, setAskedCredits] = useState<number | null>(null);
    const confirmCredits = askedCredits !== null && askedCredits === guide.creditsPrice;
    const [buying, setBuying] = useState(false);
    const [shortOfCredits, setShortOfCredits] = useState(false);
    const [card, setCard] = useState<CardState>("idle");
    const [email, setEmail] = useState("");
    const [error, setError] = useState("");
    const [linkSent, setLinkSent] = useState(false);
    // Agreeing to the Buyer Terms (and to access straight away) comes before either way to pay.
    const [agreed, setAgreed] = useState(false);
    const creditsKey = useRef(newKey());
    // One card checkout per page and email: a retried tap reopens the same Paddle transaction.
    const cardKeys = useRef(new Map<string, string>());
    const dollars = formatGuidePrice(guide.amountMinor, guide.currencyCode, locale);
    const canPayByCard = (guide.currencyCode || "USD").toUpperCase() === "USD";
    const signInHref = `/account?next=${encodeURIComponent(guidePath(guide))}`;
    const [agreeBefore, agreeAfter] = guideWordsAround(words.agreeTerms, "{terms}");
    const [creditsBefore, creditsAfter] = guideWordsAround(canPayByCard ? words.notEnoughCreditsCard : words.notEnoughCredits, "{link}");
    const [accountBefore, accountAfter] = guideWordsAround(
        fillGuideWords(guide.creditsPrice ? words.haveAccountCredits : words.haveAccount, {credits: guide.creditsPrice ?? ""}),
        "{link}"
    );
    const [boughtBefore, boughtAfter] = guideWordsAround(words.boughtAlready, "{link}");

    const unlockAfterPayment = useCallback(async () => {
        setCard("unlocking");
        for (let attempt = 0; attempt < 20; attempt += 1) {
            await new Promise((resolve) => setTimeout(resolve, 2000));
            const mine = await fetchViewerGuide(guide.id);
            if (mine && purchaseIsActive(mine.purchase)) {
                onChange(mine);
                return;
            }
        }
        window.location.reload();
    }, [guide.id, onChange]);

    async function buyWithCredits() {
        setBuying(true);
        setError("");
        setShortOfCredits(false);
        try {
            const response = await fetch(`/api/app/wildlife-guides/${encodeURIComponent(guide.id)}/purchase`, {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify(creditsPurchase(guide, creditsKey.current))
            });
            const payload = await response.json().catch(() => ({}));
            if (payload.code === "insufficient_credits") {
                setShortOfCredits(true);
                setAskedCredits(null);
                return;
            }
            if (payload.price) onChange({...guide, ...payload.price});
            if (!response.ok || !payload.guide) throw new Error(payload.error || words.buyFailed);
            creditsKey.current = newKey();
            setAskedCredits(null);
            onChange(payload.guide as GuideDetail);
        } catch (caught) {
            setError(caught instanceof Error ? caught.message : words.buyFailed);
        } finally {
            setBuying(false);
        }
    }

    function requireAgreement() {
        if (agreed) return true;
        setError(words.agreeFirst);
        return false;
    }

    async function payByCard() {
        if (!requireAgreement()) return;
        const buyerEmail = viewer ? viewer.email ?? "" : email.trim().toLowerCase();
        if (!viewer && !isValidBuyerEmail(buyerEmail)) {
            setError(words.enterEmailSend);
            return;
        }
        setError("");
        setCard("starting");
        const keyFor = buyerEmail || "account";
        if (!cardKeys.current.has(keyFor)) cardKeys.current.set(keyFor, newKey());
        try {
            const response = await fetch(`/api/wildlife-guides/${encodeURIComponent(guide.id)}/checkout`, {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify(cardPurchase(guide, cardKeys.current.get(keyFor), viewer ? undefined : buyerEmail))
            });
            const payload = await response.json().catch(() => ({})) as CheckoutReply;
            if (payload.code === "checkout_closed" || payload.code === "price_changed") cardKeys.current.delete(keyFor);
            if (payload.price) onChange({...guide, ...payload.price});
            if (!response.ok || !payload.ok) throw new Error(payload.error || words.cardFailed);
            if (payload.alreadyBought || payload.alreadyPaid) {
                if (viewer) await unlockAfterPayment();
                else setCard("emailSent");
                return;
            }
            if (!payload.environment || !payload.clientToken || !payload.transactionId) throw new Error(words.cardFailed);
            setCard("open");
            let completed = false;
            const orderId = payload.purchaseId ?? payload.transactionId;
            trackEcommerceEvent("begin_checkout", guideEcommerce(guide, undefined));
            await openPaddleTransactionCheckout({
                environment: payload.environment,
                clientToken: payload.clientToken,
                transactionId: payload.transactionId,
                customerEmail: payload.customerEmail,
                locale,
                onCompleted() {
                    completed = true;
                    // Paddle's own "checkout.completed": the card was charged. Once per order (GA4 also drops a repeated transaction_id).
                    trackEcommerceEvent("purchase", guideEcommerce(guide, orderId));
                    if (viewer) void unlockAfterPayment();
                    else setCard("emailSent");
                },
                onClosed() {
                    if (!completed) setCard("idle");
                }
            });
        } catch (caught) {
            setCard("idle");
            setError(caught instanceof Error ? caught.message : words.cardFailed);
        }
    }

    async function sendNewLink() {
        const buyerEmail = email.trim().toLowerCase();
        if (!isValidBuyerEmail(buyerEmail)) {
            setError(words.enterEmailPaid);
            return;
        }
        setError("");
        await fetch(`/api/wildlife-guides/${encodeURIComponent(guide.id)}/access-link`, {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({email: buyerEmail})
        }).catch(() => undefined);
        setLinkSent(true);
    }

    if (card === "emailSent") {
        return (
            <div className="grid gap-1.5">
                <p className="flex items-center gap-2 text-sm font-semibold" style={{color: GUIDE_NEON}}>
                    <GuideGlyph name="check" className="h-5 w-5" />
                    {words.paymentReceived}
                </p>
                <p className="text-sm leading-6 text-white">{words.checkEmail}</p>
                <p className="text-xs leading-5 text-white/50">{fillGuideWords(words.linkSentTo, {email: email.trim() || words.yourEmailFallback})}</p>
            </div>
        );
    }
    if (card === "unlocking") {
        return <p className="text-sm text-white/70" aria-live="polite">{words.unlocking}</p>;
    }

    const cardBusy = card === "starting" || card === "open";
    return (
        <div className="grid gap-3">
            {purchaseIsRefunded(guide.purchase) ? (
                <p className="text-xs leading-5 text-white/60">{words.refundedBuyAgain}</p>
            ) : null}
            <PriceLine guide={guide} locale={locale} words={words} />
            <label className="flex cursor-pointer items-start gap-3">
                <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(event) => {
                        setAgreed(event.target.checked);
                        setError("");
                    }}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-[#A7F432]"
                />
                <span className="text-xs leading-5 text-white/70">
                    {agreeBefore}
                    <a href={GUIDE_BUYER_TERMS_PATH} target="_blank" rel="noopener noreferrer" className="font-semibold hover:underline" style={{color: GUIDE_NEON}}>
                        {words.agreeTermsLink}
                    </a>
                    {agreeAfter}
                </span>
            </label>

            {viewer ? (
                <>
                    {confirmCredits ? (
                        <div className="border-t border-white/10 pt-3">
                            <p className="text-sm font-semibold text-white">
                                {guide.creditsPrice ? fillGuideWords(words.buyConfirmCredits, {credits: guide.creditsPrice}) : words.buyConfirm}
                            </p>
                            <p className="mt-1 text-xs leading-5 text-white/60">{words.buyConfirmNote}</p>
                            <div className="mt-3 flex flex-wrap gap-2.5">
                                <button type="button" disabled={buying} onClick={() => void buyWithCredits()} className={primaryButton} style={{backgroundColor: GUIDE_NEON}}>
                                    {buying ? words.buying : words.buyGuide}
                                </button>
                                <button type="button" disabled={buying} onClick={() => setAskedCredits(null)} className={secondaryButton}>{words.cancel}</button>
                            </div>
                        </div>
                    ) : (
                        <div className="grid gap-2.5">
                            {guide.creditsPrice ? (
                                <button type="button" disabled={buying || cardBusy} onClick={() => { if (requireAgreement()) setAskedCredits(guide.creditsPrice ?? null); }} className={PRIMARY_CAPSULE} data-testid="guide-buy">
                                    {fillGuideWords(words.buyForCredits, {credits: guide.creditsPrice})}
                                </button>
                            ) : null}
                            {canPayByCard ? (
                                <button type="button" disabled={buying || cardBusy} onClick={() => void payByCard()} className={guide.creditsPrice ? `${SECONDARY_CAPSULE} w-full` : PRIMARY_CAPSULE}>
                                    {cardBusy ? words.openingCheckout : fillGuideWords(words.payByCard, {price: dollars})}
                                </button>
                            ) : null}
                        </div>
                    )}
                    {shortOfCredits ? (
                        <p className="text-xs leading-5 text-white/70">
                            {creditsBefore}
                            <Link href="/app/credits" className="font-semibold hover:underline" style={{color: GUIDE_NEON}}>{words.getCredits}</Link>
                            {creditsAfter}
                        </p>
                    ) : null}
                </>
            ) : (
                <>
                    <label className="grid gap-1.5">
                        <span className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-white/45">{words.yourEmail}</span>
                        <input
                            type="email"
                            inputMode="email"
                            autoComplete="email"
                            value={email}
                            onChange={(event) => {
                                setEmail(event.target.value);
                                setError("");
                                setLinkSent(false);
                            }}
                            placeholder="you@example.com"
                            className="w-full border border-white/15 bg-black/30 px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none"
                        />
                        <span className="text-[11px] leading-4 text-white/40">{words.emailHint}</span>
                    </label>
                    {canPayByCard ? (
                        <button type="button" disabled={cardBusy} onClick={() => void payByCard()} className={PRIMARY_CAPSULE} data-testid="guide-buy-card">
                            {cardBusy ? words.openingCheckout : fillGuideWords(words.payByCard, {price: dollars})}
                        </button>
                    ) : null}
                    <p className="text-xs leading-5 text-white/50">
                        {accountBefore}
                        <Link href={signInHref} className="font-semibold hover:underline" style={{color: GUIDE_NEON}}>{words.signIn}</Link>
                        {accountAfter}
                    </p>
                    <p className="text-xs leading-5 text-white/50">
                        {boughtBefore}
                        <button type="button" onClick={() => void sendNewLink()} className="font-semibold hover:underline" style={{color: GUIDE_NEON}}>{words.emailNewLink}</button>
                        {boughtAfter}
                    </p>
                    {linkSent ? <p className="text-xs leading-5 text-white/70" aria-live="polite">{words.newLinkSent}</p> : null}
                </>
            )}
            {error ? <p role="alert" className="text-xs text-red-300">{error}</p> : null}
        </div>
    );
}
