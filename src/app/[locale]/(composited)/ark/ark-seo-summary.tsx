import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import {ARK_ENDANGERED_PATH} from "@/lib/ark-crises";
import {ABOUT_PATH, ARK_FOOD_CHAIN_PATH, ARK_HOW_IT_WORKS_PATH} from "@/lib/seo/ark-pages";
import {getPageWords, word} from "@/loaders/page-words";

/**
 * Beside /ark's words (SEO lane S3): the way into the pages that explain the world (how it works, who eats whom, who is
 * endangered now, the research world). Server-rendered, so crawlers and readers without WebGL get it.
 */
export default async function ArkSeoSummary({locale, endangered}: {locale: string; /** The endangered page's title, in the Ark's language. */ endangered: string}) {
    const seo = await getPageWords(locale, "seo");
    return (
        <NextLinks
            className="min-w-0 lg:max-w-none"
            title={word(seo, "arkSummary.title")}
            intro={word(seo, "arkSummary.intro")}
            links={[
                {href: ARK_HOW_IT_WORKS_PATH, label: word(seo, "arkSummary.howTitle"), note: word(seo, "arkSummary.howBody")},
                {href: ARK_FOOD_CHAIN_PATH, label: word(seo, "arkSummary.foodTitle"), note: word(seo, "arkSummary.foodBody")},
                {href: ARK_ENDANGERED_PATH, label: endangered},
                {href: ABOUT_PATH, label: word(seo, "arkSummary.aboutTitle"), note: word(seo, "arkSummary.aboutBody")}
            ]}
        />
    );
}
