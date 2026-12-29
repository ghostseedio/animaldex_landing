import type {Metadata} from "next";
import {notFound, redirect} from "next/navigation";
import {animalFrequenciesPagination, parsePageParam} from "@/data/hub-pagination";
import {getLocalePath} from "@/lib/site";
import {loadLocaleMessages} from "@/loaders/locale";
import {pageTrialsWords} from "@/lib/page-trials-words";
import {pageHubPaginationWords} from "@/lib/page-hub-pagination-words";
import AnimalFrequenciesView, {animalFrequenciesPageCount, buildAnimalFrequenciesMetadata, loadAnimalFrequenciesIcons} from "@/app/[locale]/(composited)/animal-frequencies/animal-frequencies-view";

export const revalidate = 86400;

type Params = {locale: string; page: string};

export function generateStaticParams() {
    return [];
}

function resolvePage(value: string) {
    const page = parsePageParam(value);
    if (!page || page > animalFrequenciesPageCount) notFound();
    return page;
}

export async function generateMetadata({params}: {params: Params}): Promise<Metadata> {
    const page = resolvePage(params.page);
    const words = pageTrialsWords((await loadLocaleMessages(params.locale)).pageTrials);
    return buildAnimalFrequenciesMetadata(params.locale, page, words);
}

export default async function AnimalFrequenciesPagedPage({params}: {params: Params}) {
    const page = resolvePage(params.page);
    // Page 1 has exactly one URL: the hub. next.config.js 308s it before this
    // runs; this is the fallback if that rule is ever bypassed.
    if (page === 1) redirect(getLocalePath(params.locale, animalFrequenciesPagination.pagePath(1)));
    const messages = await loadLocaleMessages(params.locale);
    const words = pageTrialsWords(messages.pageTrials);
    return <AnimalFrequenciesView locale={params.locale} page={page} icons={await loadAnimalFrequenciesIcons(page)} words={words} pagingWords={pageHubPaginationWords(messages.pageHubPagination)} />;
}
