import {generateCollectorMetadata} from "@/app/[locale]/(composited)/(positioning)/_shared";
import CollectorLandingPage from "@/app/[locale]/(composited)/(positioning)/_shared";

/** Nothing here belongs to one visitor: the page is made once per language, not once per visit. */
export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

export async function generateMetadata({params}: {params: {locale: string}}) {
    return generateCollectorMetadata("collect-real-animals-app", params.locale);
}

export default async function CollectRealAnimalsAppPage({params}: {params: {locale: string}}) {
    return CollectorLandingPage({slug: "collect-real-animals-app", locale: params.locale});
}
