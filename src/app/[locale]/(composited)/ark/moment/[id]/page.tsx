import type {Metadata} from "next";
import ArkMoment from "@/components/survival/ark-moment";
import {arkDirection, arkLanguage} from "@/lib/ark-languages";
import {TALKING_MODELS_BASE_URL} from "@/lib/talking-models/catalog";

/**
 * /ark/moment/<event id>: one recorded event of the Ark played in the 3D Ark, for the death card's "Watch what
 * happened" (web, and the apps' web view with `?lang=<app language>`); in words and the species' icons when it can't
 * be. `?at=<ISO time>`: when it happened, so one read of the public log finds it; `?days=<n>`: the days it lived, under
 * the cause. Species only: the public record, never a person.
 */

export const metadata: Metadata = {title: "The Ark", robots: {index: false, follow: false}};

export default function ArkMomentPage({params, searchParams}: {params: {locale: string; id: string}; searchParams: {at?: string; lang?: string; days?: string; models?: string}}) {
    const language = arkLanguage(searchParams.lang) ?? arkLanguage(params.locale) ?? "en";
    // The Ark's model set, as the Ark page reads it (`?models=live`: development without local models).
    const configured = process.env.NEXT_PUBLIC_ARK_MODELS_URL?.trim().replace(/\/+$/, "");
    const local = process.env.NODE_ENV === "development" && searchParams.models !== "live";
    const modelBase = configured || (local ? "/api/dev/ark-models/v1/ark" : `${TALKING_MODELS_BASE_URL}/ark`);
    return <ArkMoment modelBase={modelBase} days={/^\d{1,4}$/.test(searchParams.days ?? "") ? Number(searchParams.days) : null} eventId={/^[\w-]{1,40}$/.test(params.id) ? params.id : ""} at={searchParams.at?.slice(0, 40) ?? null} language={language} dir={arkDirection(language)} />;
}
