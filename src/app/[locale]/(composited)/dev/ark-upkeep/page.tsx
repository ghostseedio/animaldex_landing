import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {loadLocaleMessages} from "@/loaders/locale";
import ArkUpkeepPreview from "./preview-client";

/**
 * DEV ONLY: zoo upkeep said where it matters (C34-UPKEEPUI), the real components on mocked reads (S1 + S7 answered inside
 * the page, no session, no network): the reveal's line and "Release to the wild", the card's and the chat header's line
 * with its date, the My animals tiles, and Profile's "In the Ark" row, for a free user and for Pro, in English and
 * Indonesian (`?lang=id`). 404s in production.
 */

export const metadata: Metadata = {title: "Zoo upkeep preview", robots: {index: false, follow: false}};

export default async function ArkUpkeepPreviewPage({searchParams}: {searchParams: {lang?: string}}) {
    if (process.env.NODE_ENV === "production") notFound();
    const lang = searchParams.lang === "id" ? "id" : "en";
    const messages = await loadLocaleMessages(lang) as {companions?: {ark?: {lives?: unknown; profileInfo?: unknown}}} | null;
    return <ArkUpkeepPreview lang={lang} life={messages?.companions?.ark?.lives ?? null} profile={messages?.companions?.ark?.profileInfo ?? null} />;
}
