import type {Metadata} from "next";
import ArkMoment from "@/components/survival/ark-moment";
import {arkDirection, arkLanguage} from "@/lib/ark-languages";

/**
 * /ark/moment/<event id>: one recorded event of the Ark, in words and the species' icons, for the death card's "Watch
 * what happened" (web, and the apps' web view with `?lang=<app language>`). `?at=<ISO time>`: when it happened, so one
 * read of the public log finds it. Species only: the public record, never a person.
 */

export const metadata: Metadata = {title: "The Ark", robots: {index: false, follow: false}};

export default function ArkMomentPage({params, searchParams}: {params: {locale: string; id: string}; searchParams: {at?: string; lang?: string}}) {
    const language = arkLanguage(searchParams.lang) ?? arkLanguage(params.locale) ?? "en";
    return <ArkMoment eventId={/^[\w-]{1,40}$/.test(params.id) ? params.id : ""} at={searchParams.at?.slice(0, 40) ?? null} language={language} dir={arkDirection(language)} />;
}
