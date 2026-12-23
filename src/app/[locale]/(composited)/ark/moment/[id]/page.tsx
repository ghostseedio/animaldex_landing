import type {Metadata} from "next";
import ArkMoment from "@/components/survival/ark-moment";
import {arkDirection, arkLanguage} from "@/lib/ark-languages";
import {getSupabaseUrl} from "@/lib/supabase-http";
import {deathFilm, type DeathFilm} from "@/lib/survival-moment";

/**
 * /ark/moment/<event id>: the short film of one recorded event of the Ark, for the death card's "Watch what happened"
 * (web, and the apps with `?lang=<app language>`); its words and the species' icons while there is no film yet.
 * `?at=<ISO time>`: when it happened, so one read of the public log finds it; `?days=<n>`: the days it lived, under
 * the cause. Species only: the public record, never a person.
 */

export const metadata: Metadata = {title: "The Ark", robots: {index: false, follow: false}};

/** Whether it is filmed, so the first answer already holds the right one. Not known in time: the film is tried, and the page falls back. */
async function filmed(film: DeathFilm | null): Promise<boolean> {
    if (!film) return false;
    try {
        return (await fetch(film.video, {method: "HEAD", next: {revalidate: 10}, signal: AbortSignal.timeout(800)})).ok;
    } catch {
        return true;
    }
}

export default async function ArkMomentPage({params, searchParams}: {params: {locale: string; id: string}; searchParams: {at?: string; lang?: string; days?: string}}) {
    const language = arkLanguage(searchParams.lang) ?? arkLanguage(params.locale) ?? "en";
    const eventId = /^[\w-]{1,40}$/.test(params.id) ? params.id : "";
    const film = deathFilm(getSupabaseUrl(), eventId);
    return <ArkMoment film={film} ready={await filmed(film)} days={/^\d{1,4}$/.test(searchParams.days ?? "") ? Number(searchParams.days) : null} eventId={eventId} at={searchParams.at?.slice(0, 40) ?? null} language={language} dir={arkDirection(language)} />;
}
