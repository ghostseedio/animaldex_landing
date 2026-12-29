import {generateCollectorMetadata} from "@/app/[locale]/(composited)/(positioning)/_shared";
import CollectorLandingPage from "@/app/[locale]/(composited)/(positioning)/_shared";

/** Nothing here belongs to one visitor: the page is made once per language, not once per visit. */
export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

export async function generateMetadata({params}: {params: {locale: string}}) {
    return generateCollectorMetadata("pokemon-like-animal-game", params.locale);
}

export default async function PokemonLikeAnimalGamePage({params}: {params: {locale: string}}) {
    return CollectorLandingPage({slug: "pokemon-like-animal-game", locale: params.locale});
}
