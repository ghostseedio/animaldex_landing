import type {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import {MerchNotifyForm} from "@/components/merch/merch-notify-form";
import {SellTeesPrompt} from "@/components/merch/sell-tees-prompt";
import {getMerchShop} from "@/data/merch-shop";
import {formatMoney, lowestPrice, mockupUrl, shopProductPath, type ShopItem} from "@/lib/merch/shop";
import {withOgCard} from "@/lib/og/og-image";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {getSupabaseUrl} from "@/lib/supabase-http";
import {getScopedTranslator} from "@/loaders/translation";

export const revalidate = 300;

type Props = {params: {locale: string}; searchParams?: {animal?: string; grade?: string}};

/** The tees: a square picture, the animal's name, then its price and who took the photo. Two beside each other on a phone. */
const teesLook = "tiles [grid-template-columns:repeat(auto-fill,minmax(min(46%,17rem),1fr))] [&_img]:object-cover [&_img]:p-0 [&_p+p]:mt-0.5 [&_a>:first-child+p]:text-[1.0625rem] [&_a>:first-child+p]:font-semibold [&_a>:first-child+p]:text-white";

/**
 * /shop — Dex Entry tees made from explorers' best captures (grade 8–10). Visual page: a short header, filters and a
 * grid of mockups. The words for search live on their own page (owner rule 2026-11-27), not here.
 * Buying stays "Coming soon — join the list" while merch_orders is off (an email "Notify me" form, no Buy); the grid
 * shows only while merch_shop is on. Without a grid the page is the one-line promise plus that form.
 */
export async function generateMetadata({params, searchParams}: Props): Promise<Metadata> {
    const t = await getScopedTranslator(params.locale, "shop");
    const shop = await getMerchShop();
    const filtered = Boolean(searchParams?.animal || searchParams?.grade);
    return withOgCard({
        title: `${t("title")} · AnimalDex`,
        description: t("lead"),
        robots: shop.shop_enabled && shop.items.length > 0 && !filtered ? {index: true, follow: true} : {index: false, follow: true},
        alternates: {canonical: getLocalePath(params.locale, "/shop")},
        openGraph: {title: t("title"), description: t("lead"), url: getLocalePath(params.locale, "/shop"), locale: getMetadataLocale(params.locale)}
    }, "AnimalDex shop", "page", "shop");
}

function gradeParam(value: string | undefined) {
    const n = Number(value);
    return n === 9 || n === 10 ? n : null;
}

function shopHref(animal: string | null, grade: number | null) {
    const q = new URLSearchParams();
    if (animal) q.set("animal", animal);
    if (grade) q.set("grade", String(grade));
    const s = q.toString();
    return s ? `/shop?${s}` : "/shop";
}

function Tile({item, locale, supabaseUrl, t}: {item: ShopItem; locale: string; supabaseUrl: string; t: (k: string, v?: Record<string, string | number>) => string}) {
    const src = mockupUrl(supabaseUrl, item.mockups.black ?? item.mockups.forest ?? item.mockups.white);
    const price = lowestPrice(item.price_minor);
    const facts = [price !== null ? formatMoney(price, item.currency_code, locale) : null, item.grade ? t("grade", {grade: item.grade}) : null].filter(Boolean).join(" · ");
    return (
        <li>
            <Link href={shopProductPath(item.capture_id)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {src ? <img src={src} alt={item.species_name ?? ""} loading="lazy" /> : <span className="block aspect-square rounded-control bg-white/[0.06]" />}
                <p>{item.species_name}</p>
                {facts ? <p>{facts}</p> : null}
                {item.username ? <p>{t("photoBy", {username: item.username})}</p> : null}
            </Link>
        </li>
    );
}

export default async function ShopPage({params, searchParams}: Props) {
    const t = await getScopedTranslator(params.locale, "shop");
    const animal = searchParams?.animal?.trim() || null;
    const grade = gradeParam(searchParams?.grade);
    const [shop, all] = await Promise.all([getMerchShop({species: animal, minGrade: grade}), getMerchShop()]);
    const supabaseUrl = getSupabaseUrl() ?? "";
    const visible = shop.shop_enabled;
    const hasGrid = visible && shop.items.length > 0;
    const notifyWords = {
        cta: t("notifyCta"),
        placeholder: t("notifyPlaceholder"),
        busy: t("notifyBusy"),
        privacy: t("notifyPrivacy"),
        success: t("notifySuccess"),
        error: t("notifyError"),
        invalid: t("notifyInvalid")
    };
    const chips = [
        {href: shopHref(null, null), active: !animal && !grade, name: t("all")},
        {href: shopHref(animal, 9), active: grade === 9, name: t("grade9")},
        {href: shopHref(animal, 10), active: grade === 10, name: t("grade10")},
        ...all.species.slice(0, 16).map((s) => ({href: shopHref(animal === s.slug ? null : s.slug, grade), active: animal === s.slug, name: s.name}))
    ];
    const pageUrl = getAbsoluteUrl(params.locale, "/shop");
    const jsonLd = visible && shop.items.length > 0 ? {
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: t("title"),
        url: pageUrl,
        itemListElement: shop.items.slice(0, 30).map((item, i) => ({
            "@type": "ListItem",
            position: i + 1,
            url: getAbsoluteUrl(params.locale, shopProductPath(item.capture_id)),
            name: `${item.species_name} Dex Entry tee`
        }))
    } : null;

    const joinTheList = (
        <section aria-labelledby="notify-title">
            <h2 id="notify-title" className="part-title mb-4">{t("comingSoonTitle")}</h2>
            <MerchNotifyForm words={notifyWords} locale={params.locale} />
        </section>
    );

    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(jsonLd)}} /> : null}
            <header className="page-head">
                <div className="mb-2"><p className="label">{t("eyebrow")}</p></div>
                <h1>{t("title")}</h1>
                <p>{hasGrid && shop.orders_enabled ? t("lead") : t("comingSoonDetail")}</p>
            </header>

            <SellTeesPrompt
                words={{title: t("sellTitle"), detail: t("sellDetail", {percent: "{percent}"}), on: t("sellOn"), notNow: t("sellNotNow"), isOn: t("sellIsOn")}}
            />

            {hasGrid && !shop.orders_enabled ? joinTheList : null}

            {hasGrid || (visible && all.items.length > 0) ? (
                <div className="flex flex-col gap-6">
                    <nav className="flex flex-wrap gap-2" aria-label={t("animals")}>
                        {chips.map((chip) => (
                            <Link key={chip.href + chip.name} href={chip.href} scroll={false} className="chip chip-link" aria-current={chip.active ? "true" : undefined}>{chip.name}</Link>
                        ))}
                    </nav>
                    {hasGrid ? (
                        <ul className={teesLook}>
                            {shop.items.map((item) => <Tile key={item.product_id} item={item} locale={params.locale} supabaseUrl={supabaseUrl} t={t} />)}
                        </ul>
                    ) : (
                        <div>
                            <h2 className="part-title">{t("noMatchTitle")}</h2>
                            <p className="part-intro">{t("noMatchDetail")}</p>
                        </div>
                    )}
                </div>
            ) : joinTheList}
        </div>
    );
}
