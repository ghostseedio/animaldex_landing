import {Metadata} from "next";
import {languageAlternates} from "@/lib/seo/page-metadata";
import policy from "@/data/ai-and-safety.md";
import LegalPage from "@/app/legal/legal-page";
import {safetyPageText} from "@/lib/safety-report";
import {getSiteUrl} from "@/lib/site";
import {withOgCard} from "@/lib/og/og-image";

// The yearly number comes from the database (`safety-report.ts`).
export const revalidate = 3600;

const description = "The animals on AnimalDex are AI. How conversations work, what happens to what you write, how we handle a crisis, and what is different under 18.";

export const metadata: Metadata = withOgCard({
    title: "AnimalDex AI and Safety",
    description,
    alternates: {
        canonical: "/legal/ai-and-safety",
        // Written in English only: en and x-default (SEO lane S3).
        languages: languageAlternates("/legal/ai-and-safety", {englishOnly: true})
    },
    openGraph: {
        type: "website",
        title: "AnimalDex AI and Safety",
        description,
        url: `${getSiteUrl()}/legal/ai-and-safety`
    },
    twitter: {
        card: "summary_large_image",
        title: "AnimalDex AI and Safety",
        description
    },
    robots: {
        index: true,
        follow: true
    }
}, "AnimalDex AI and Safety", "page", "legal", "ai-and-safety");

export default async function PublicAiAndSafety() {
    return <LegalPage content={await safetyPageText(policy)} />;
}
