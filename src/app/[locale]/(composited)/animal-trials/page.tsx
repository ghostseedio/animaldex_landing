import type {Metadata} from "next";
import {loadLocaleMessages} from "@/loaders/locale";
import {pageTrialsWords} from "@/lib/page-trials-words";
import AnimalTrialsView, {buildAnimalTrialsMetadata} from "./animal-trials-view";

export const revalidate = 86400;

export function generateStaticParams() {
    return [];
}

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const words = pageTrialsWords((await loadLocaleMessages(params.locale)).pageTrials);
    return buildAnimalTrialsMetadata(params.locale, 1, words);
}

export default async function AnimalTrialsPage({params}: {params: {locale: string}}) {
    const words = pageTrialsWords((await loadLocaleMessages(params.locale)).pageTrials);
    return <AnimalTrialsView locale={params.locale} page={1} words={words} />;
}
