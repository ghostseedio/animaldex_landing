import {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import {EarnTrackLink} from "@/app/[locale]/(composited)/_components/earn/earn-chrome";
import ContactRouteCard from "@/app/[locale]/(composited)/contact/_components/contact-route-card";
import type {ContactRouteId} from "@/app/[locale]/(composited)/contact/_components/contact-visuals";
import {contactSupportEmail, getContactContent} from "@/data/contact-content";
import {localeConfig} from "@/i18n";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {withOgCard} from "@/lib/og/og-image";
import {templateSafeTitle} from "@/lib/brand-title";

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

const contactPath = "/contact";

/** Each way in: its drawing, its name, what it is for and its button. Said once on the list. */
const routesLook = [
    "grid grid-cols-1 gap-x-12 md:grid-cols-2 [&>li]:flex [&>li]:scroll-mt-24 [&>li]:gap-4 [&>li]:border-t [&>li]:border-white/10 [&>li]:py-6",
    "[&_svg]:mt-0.5 [&_svg]:shrink-0 [&_svg]:text-primary-200 [&_h2]:font-sans [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:leading-7 [&_h2]:text-white",
    "[&_p]:mt-1.5 [&_p]:max-w-[34rem] [&_p]:text-base [&_p]:leading-7 [&_p]:text-ink-200 [&_h2+p]:mt-0 [&_h2+p]:font-semibold [&_h2+p]:text-ink-100 [&_.btn]:mt-4"
].join(" ");
/** The three notes under them. */
const notesLook = "grid grid-cols-1 gap-10 [overflow-wrap:anywhere] md:grid-cols-3 md:gap-12 [&_h2]:mb-2 [&_p]:text-base [&_p]:leading-7 [&_p]:text-ink-200 [&_p+p]:mt-2";

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const locale = params.locale;
    const content = getContactContent(locale);

    return withOgCard({
        title: templateSafeTitle(content.metaTitle),
        description: content.metaDescription,
        alternates: {
            canonical: getLocalePath(locale, contactPath),
            languages: localeConfig.locales.reduce((languages, item) => {
                languages[item] = getLocalePath(item, contactPath);
                return languages;
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, contactPath)} as Record<string, string>)
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: content.metaTitle,
            description: content.metaDescription,
            url: getLocalePath(locale, contactPath)
        },
        twitter: {
            card: "summary_large_image",
            title: content.metaTitle,
            description: content.metaDescription
        }
    }, "Contact AnimalDex", "page", "contact");
}

export default async function ContactPage({params}: {params: {locale: string}}) {
    const locale = params.locale;
    const content = getContactContent(locale);
    const schema = {
        "@context": "https://schema.org",
        "@type": "ContactPage",
        name: content.title,
        description: content.description,
        url: getAbsoluteUrl(locale, contactPath),
        inLanguage: locale,
        mainEntity: {
            "@type": "Organization",
            name: "AnimalDex",
            email: contactSupportEmail,
            contactPoint: {
                "@type": "ContactPoint",
                contactType: "customer support",
                email: contactSupportEmail,
                availableLanguage: ["English", "Indonesian"]
            }
        }
    };

    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <header className="page-head">
                <div className="mb-2"><p className="label">{content.eyebrow}</p></div>
                <h1>{content.title}</h1>
                <p>{content.description}</p>
            </header>

            <section aria-label="Contact routes">
                <ul className={routesLook}>
                    {content.routes.map((route) => <ContactRouteCard key={route.id} {...route} routeId={route.id as ContactRouteId} />)}
                </ul>
            </section>

            <div className={notesLook}>
                <section aria-labelledby="direct-contact-title">
                    <h2 id="direct-contact-title" className="part-title-sm">{content.directContactTitle}</h2>
                    <p>{content.directContactLead} <a href={`mailto:${contactSupportEmail}`} className="link inline-block py-1">{contactSupportEmail}</a></p>
                    <p>{content.directContactNote}</p>
                </section>

                <section aria-labelledby="support-callout-title">
                    <h2 id="support-callout-title" className="part-title-sm">{content.supportCalloutEyebrow}</h2>
                    <p>{content.supportCalloutTitle}</p>
                    <p>{content.supportCalloutDescription}</p>
                    <p><Link href="/support" className="link inline-block py-1">{content.supportCalloutCta}</Link></p>
                </section>

                <section aria-labelledby="earn-contact-title">
                    <h2 id="earn-contact-title" className="part-title-sm">{content.earnTitle}</h2>
                    <p>{content.earnNote}</p>
                    <ul className="mt-1 [&_a]:inline-block [&_a]:py-1.5 [&_a]:text-base">
                        <li><EarnTrackLink href="/earn-on-animaldex" event="earn_path_clicked" label="contact_earn" className="link">{content.earnLinks.ways}</EarnTrackLink></li>
                        <li><EarnTrackLink href="/wildlife-guides" event="guide_cta_clicked" label="contact_guide" className="link">{content.earnLinks.guides}</EarnTrackLink></li>
                        <li><EarnTrackLink href="/creator-rewards" event="creator_rewards_cta_clicked" label="contact_creator" className="link">{content.earnLinks.creators}</EarnTrackLink></li>
                        <li><EarnTrackLink href="/sponsor-a-challenge" event="sponsor_cta_clicked" label="contact_sponsor" className="link">{content.earnLinks.sponsor}</EarnTrackLink></li>
                    </ul>
                </section>
            </div>
        </div>
    );
}
