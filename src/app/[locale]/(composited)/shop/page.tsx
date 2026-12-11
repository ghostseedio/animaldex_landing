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

const LIME = "#B6F23C";

/**
 * /shop — Dex Entry tees made from explorers' best captures (grade 8–10). Visual page: a short header, filters and an
 * edge-to-edge grid of mockups. The words for search live on their own page (owner rule 2026-11-27), not here.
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

function Chip({href, active, children}: {href: string; active: boolean; children: React.ReactNode}) {
    return (
        <Link
            href={href}
            scroll={false}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${active ? "border-transparent text-[#0C2A16]" : "border-white/15 text-white/75 hover:border-white/40 hover:text-white"}`}
            style={active ? {backgroundColor: LIME} : undefined}
        >
            {children}
        </Link>
    );
}

function Tile({item, locale, supabaseUrl, t}: {item: ShopItem; locale: string; supabaseUrl: string; t: (k: string, v?: Record<string, string | number>) => string}) {
    const src = mockupUrl(supabaseUrl, item.mockups.black ?? item.mockups.forest ?? item.mockups.white);
    const price = lowestPrice(item.price_minor);
    return (
        <Link href={shopProductPath(item.capture_id)} className="group relative block aspect-square overflow-hidden bg-[#E8E9E4]">
            {src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt={item.species_name ?? ""} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
            ) : null}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-4 pb-3.5 pt-12">
                <div className="flex items-end justify-between gap-3">
                    <div className="min-w-0">
                        <p className="truncate font-display text-lg font-bold italic leading-tight text-white">{item.species_name}</p>
                        {item.username ? <p className="truncate text-xs text-white/65">{t("photoBy", {username: item.username})}</p> : null}
                    </div>
                    <div className="shrink-0 text-right">
                        {price !== null ? <p className="text-sm font-bold text-white">{formatMoney(price, item.currency_code, locale)}</p> : null}
                        {item.grade ? <p className="text-[11px] font-semibold" style={{color: LIME}}>{t("grade", {grade: item.grade})}</p> : null}
                    </div>
                </div>
            </div>
        </Link>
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
    const species = all.species.slice(0, 16);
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

    return (
        <div className="w-full bg-[#0B0D0C] pb-0 pt-20 text-white md:pt-24">
            {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(jsonLd)}} /> : null}
            <header className="border-b border-white/10 px-[18px] pb-7 pt-6 md:px-10 md:pb-10 md:pt-10">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.16em]" style={{color: LIME}}>{t("eyebrow")}</p>
                <h1 className="mt-2 font-display text-5xl font-bold italic leading-[0.95] md:text-7xl">{t("title")}</h1>
                <p className="mt-4 max-w-xl text-base leading-7 text-white/65">{hasGrid && shop.orders_enabled ? t("lead") : t("comingSoonDetail")}</p>
            </header>

            <SellTeesPrompt
                words={{title: t("sellTitle"), detail: t("sellDetail", {percent: "{percent}"}), on: t("sellOn"), notNow: t("sellNotNow"), isOn: t("sellIsOn")}}
            />

            {visible && all.items.length > 0 ? (
                <nav className="flex gap-2 overflow-x-auto border-b border-white/10 bg-[#111312] px-[18px] py-3.5 md:px-10" aria-label={t("animals")}>
                    <Chip href={shopHref(null, null)} active={!animal && !grade}>{t("all")}</Chip>
                    <Chip href={shopHref(animal, 9)} active={grade === 9}>{t("grade9")}</Chip>
                    <Chip href={shopHref(animal, 10)} active={grade === 10}>{t("grade10")}</Chip>
                    <span className="mx-1 w-px shrink-0 bg-white/10" aria-hidden />
                    {species.map((s) => (
                        <Chip key={s.slug} href={shopHref(animal === s.slug ? null : s.slug, grade)} active={animal === s.slug}>
                            {s.name}
                        </Chip>
                    ))}
                </nav>
            ) : null}

            {hasGrid && !shop.orders_enabled ? (
                <section className="border-b border-white/10 bg-[#111312] px-[18px] py-5 md:px-10">
                    <p className="mb-3 font-display text-2xl font-bold italic" style={{color: LIME}}>{t("comingSoonTitle")}</p>
                    <div className="max-w-xl">
                        <MerchNotifyForm words={notifyWords} locale={params.locale} />
                    </div>
                </section>
            ) : null}

            {hasGrid ? (
                <div className="grid grid-cols-2 gap-px bg-white/10 md:grid-cols-3 xl:grid-cols-4">
                    {shop.items.map((item) => (
                        <Tile key={item.product_id} item={item} locale={params.locale} supabaseUrl={supabaseUrl} t={t} />
                    ))}
                </div>
            ) : (
                <section className="flex min-h-[46vh] flex-col items-center justify-center border-b border-white/10 bg-[#111312] px-6 py-20 text-center">
                    {visible && all.items.length > 0 ? (
                        <>
                            <p className="font-display text-4xl font-bold italic" style={{color: LIME}}>{t("noMatchTitle")}</p>
                            <p className="mt-3 max-w-md text-sm leading-6 text-white/60">{t("noMatchDetail")}</p>
                        </>
                    ) : (
                        <>
                            <p className="mb-6 max-w-md font-display text-4xl font-bold italic leading-tight" style={{color: LIME}}>{t("comingSoonTitle")}</p>
                            <MerchNotifyForm words={notifyWords} locale={params.locale} align="center" />
                        </>
                    )}
                </section>
            )}
        </div>
    );
}
