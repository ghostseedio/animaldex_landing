import type {Metadata} from "next";
import {loadLocaleMessages} from "@/loaders/locale";
import {pageTrialsWords} from "@/lib/page-trials-words";
import AnimalFrequenciesView, {buildAnimalFrequenciesMetadata, loadAnimalFrequenciesIcons} from "./animal-frequencies-view";

export const revalidate = 86400;

export function generateStaticParams() {
    return [];
}

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const words = pageTrialsWords((await loadLocaleMessages(params.locale)).pageTrials);
    return buildAnimalFrequenciesMetadata(params.locale, 1, words);
}

export default async function AnimalFrequenciesPage({params}: {params: {locale: string}}) {
    const words = pageTrialsWords((await loadLocaleMessages(params.locale)).pageTrials);
    return <AnimalFrequenciesView locale={params.locale} page={1} icons={await loadAnimalFrequenciesIcons(1)} words={words} />;
}
