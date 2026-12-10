import {legalMarkdownForPage, withHeadingIds} from "@/lib/legal-markdown";
import {remark} from "remark";
import html from "remark-html";
import terms from "@/data/terms-of-service.md";
import Image from "next/image";
import {Metadata} from "next";
import {getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {DatabaseIcon, ShieldUserIcon} from "@/app/[locale]/_components/icons";
import {loadLocaleMessages} from "@/loaders/locale";
import {getScopedTranslator} from "@/loaders/translation";
import {withOgCard} from "@/lib/og/og-image";

export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

export default async function TermsOfService() {
    const processedContent = await remark()
        .use(html)
        .process(legalMarkdownForPage(terms));
    // Section ids, so the sign-in screen's Community Guidelines link lands on them (R14).
    const contentHtml = withHeadingIds(processedContent.toString());

    return (
        <div className="w-full text-center max-w-3xl px-4 mx-auto my-16 text-ink-200">
            <aside className="flex items-center justify-center gap-4 text-primary-500 mb-8">
                <Image src="/images/brand/mark-v2-192.webp" alt="AnimalDex" width={64} height={64} unoptimized className="h-16 w-16" />
                <ShieldUserIcon size={64} />
                <DatabaseIcon size={64} />
            </aside>
            <div
                className="prose prose-invert light:prose-stone prose-headings:font-bold prose-headings:font-display prose-headings:text-white
                prose-a:text-primary-200 prose-a:underline prose-strong:text-white marker:text-ink-200 prose-li:text-left prose-h2:scroll-mt-24
                rounded-4xl border border-line-300 bg-surface-900/80 px-6 py-8 backdrop-blur"
                dangerouslySetInnerHTML={{__html: contentHtml}}
            />
        </div>
    );
}

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const locale = params.locale;
    const t = await getScopedTranslator(locale, "meta");
    const messages = await loadLocaleMessages(locale);
    const keywords = Array.isArray(messages.meta?.keywords) ? messages.meta.keywords : [];

    return withOgCard({
        title: t("termsTitle"),
        description: t("termsDescription"),
        keywords,
        alternates: {
            canonical: getLocalePath(locale, "/legal/terms"),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, "/legal/terms");
                return acc;
            }, {
                "x-default": getLocalePath(localeConfig.defaultLocale, "/legal/terms")
            } as Record<string, string>)
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: `${t("termsTitle")} | AnimalDex`,
            description: t("termsDescription"),
            url: getLocalePath(locale, "/legal/terms")
        },
        twitter: {
            card: "summary_large_image",
            title: `${t("termsTitle")} | AnimalDex`,
            description: t("termsDescription")
        },
        robots: {
            index: true,
            follow: true
        }
    }, "AnimalDex Terms of Service", "page", "legal", "terms");
}
