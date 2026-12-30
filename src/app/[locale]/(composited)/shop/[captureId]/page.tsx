import type {Metadata} from "next";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import {ShopProductClient} from "@/components/merch/shop-product-client";
import {getMerchProduct} from "@/data/merch-shop";
import {formatMoney, lowestPrice, mockupUrl, shopProductPath, SHOP_COLORS} from "@/lib/merch/shop";
import {withOgCard} from "@/lib/og/og-image";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {getSupabaseUrl} from "@/lib/supabase-http";
import {getScopedTranslator} from "@/loaders/translation";

// Cached like /shop; the owner's "Your price" is fetched in the browser (ShopProductClient).
export const revalidate = 300;

type Props = {params: {locale: string; captureId: string}};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({params}: Props): Promise<Metadata> {
    if (!UUID.test(params.captureId)) return {};
    const product = await getMerchProduct(params.captureId);
    if (!product) return {robots: {index: false, follow: true}};
    const t = await getScopedTranslator(params.locale, "shop");
    const title = `${product.species_name} Dex Entry tee`;
    const description = [product.lesson_name && product.lesson_line ? `${product.lesson_name}: “${product.lesson_line}”` : null, product.username ? t("photoBy", {username: product.username}) : null]
        .filter(Boolean)
        .join(" · ");
    const image = mockupUrl(getSupabaseUrl() ?? "", product.mockups.black ?? product.mockups.forest ?? product.mockups.white);
    return withOgCard({
        title: `${title} · AnimalDex`,
        description,
        robots: product.shop_enabled ? {index: true, follow: true} : {index: false, follow: true},
        alternates: {canonical: getLocalePath(params.locale, shopProductPath(product.capture_id))},
        openGraph: {
            title,
            description,
            url: getLocalePath(params.locale, shopProductPath(product.capture_id)),
            locale: getMetadataLocale(params.locale),
            ...(image ? {images: [{url: image, width: 1400, height: 1400}]} : {})
        }
    }, title, "page", "shop");
}

export default async function ShopProductPage({params}: Props) {
    if (!UUID.test(params.captureId)) notFound();
    const product = await getMerchProduct(params.captureId);
    if (!product) notFound();
    const t = await getScopedTranslator(params.locale, "shop");
    const supabaseUrl = getSupabaseUrl() ?? "";
    const colors = SHOP_COLORS.filter((c) => product.colors.includes(c) && product.mockups[c]);
    const mockups = Object.fromEntries(colors.map((c) => [c, mockupUrl(supabaseUrl, product.mockups[c]) ?? ""]));
    const price = lowestPrice(product.price_minor);
    const jsonLd = price !== null ? {
        "@context": "https://schema.org",
        "@type": "Product",
        name: `${product.species_name} Dex Entry tee`,
        image: Object.values(mockups),
        description: product.lesson_line ?? undefined,
        brand: {"@type": "Brand", name: "AnimalDex"},
        offers: {
            "@type": "Offer",
            priceCurrency: product.currency_code,
            price: (price / 100).toFixed(2),
            availability: product.orders_enabled ? "https://schema.org/InStock" : "https://schema.org/PreOrder",
            url: getAbsoluteUrl(params.locale, shopProductPath(product.capture_id))
        }
    } : null;

    const words = {
        color: t("color"),
        colorNames: {black: t("color_black"), white: t("color_white"), forest: t("color_forest")},
        size: t("size"),
        buy: t("buy"),
        comingSoonTitle: t("comingSoonTitle"),
        notifyChoice: t("notifyChoice", {choice: "{choice}"}),
        notify: {
            cta: t("notifyCta"),
            placeholder: t("notifyPlaceholder"),
            busy: t("notifyBusy"),
            privacy: t("notifyPrivacy"),
            success: t("notifySuccess"),
            error: t("notifyError"),
            invalid: t("notifyInvalid")
        },
        yourPrice: t("yourPrice"),
        ownNote: t("ownNote"),
        shippingFlat: t("shippingFlat", {price: formatMoney(product.shipping_flat_minor, product.currency_code, params.locale)}),
        shipTo: t("shipTo"),
        fullName: t("fullName"),
        line1: t("line1"),
        line2: t("line2"),
        city: t("city"),
        region: t("region"),
        postcode: t("postcode"),
        country: t("country"),
        phone: t("phone"),
        email: t("email"),
        pay: t("pay", {price: "{price}"}),
        paying: t("paying"),
        orderError: t("orderError"),
        total: t("total"),
        subtotal: t("subtotal"),
        discount: t("discount"),
        shipping: t("shipping")
    };

    return (
        <div className="page">
            {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(jsonLd)}} /> : null}
            <nav className="mb-3 text-sm text-ink-300">
                <Link href="/shop" className="inline-block py-1 hover:text-white">{t("backToShop")}</Link>
            </nav>
            <ShopProductClient
                locale={params.locale}
                product={product}
                colors={colors}
                mockups={mockups}
                words={words}
                header={
                    <header>
                        <p className="label mb-2">
                            {product.dex_number ? t("dexNumber", {number: product.dex_number}) : "Dex Entry"}
                            {product.grade ? ` · ${t("grade", {grade: product.grade})}` : ""}
                        </p>
                        <h1 className="page-title break-words">{product.species_name}</h1>
                        {product.username ? (
                            <p className="mt-3 text-base text-ink-300">
                                <Link href={`/u/${encodeURIComponent(product.username)}`} className="link">{t("photoBy", {username: product.username})}</Link>
                                {" · "}
                                <Link href={`/p/${product.capture_id}`} className="link">{t("seeCapture")}</Link>
                            </p>
                        ) : null}
                    </header>
                }
                lesson={
                    product.lesson_name || product.lesson_line ? (
                        <div>
                            <p className="label">{[t("lesson"), product.lesson_name].filter(Boolean).join(" · ")}</p>
                            {product.lesson_line ? <p className="part-title-sm mt-1.5">“{product.lesson_line}”</p> : null}
                        </div>
                    ) : null
                }
                footer={
                    <div className="border-t border-white/10 pt-5 text-base text-ink-300">
                        <p>{t("printNote")}</p>
                        {product.username && !product.is_own ? <p className="mt-1">{t("earnNote", {username: product.username})}</p> : null}
                    </div>
                }
            />
        </div>
    );
}
