import type {Metadata} from "next";
import {loadLocaleMessages} from "@/loaders/locale";
import {pageTrialsWords} from "@/lib/page-trials-words";
import {pageHubPaginationWords} from "@/lib/page-hub-pagination-words";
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
    const messages = await loadLocaleMessages(params.locale);
    const words = pageTrialsWords(messages.pageTrials);
    return <AnimalFrequenciesView locale={params.locale} page={1} icons={await loadAnimalFrequenciesIcons(1)} words={words} pagingWords={pageHubPaginationWords(messages.pageHubPagination)} />;
}
