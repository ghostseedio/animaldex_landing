import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {getCompanionWords} from "@/loaders/companion-words";
import CardLevelsPreview from "./preview-client";

/**
 * DEV ONLY: the card levels (C34-LEVELS), the real components on mocked reads (capture_level_v1, card_xp_weights_v1, S1, S7
 * answered inside the page, no session, no network): the card's level chip, alive tag and ONE primary button (Learn its
 * lesson, Try its Trial, Talk to it), the chat header, the Discover meta row, the My animals tiles, the Level sheet (own
 * card, another's card) and the tag's zoo choices, in any language (`/id/dev/card-levels`). 404s in production.
 */

export const metadata: Metadata = {title: "Card levels preview", robots: {index: false, follow: false}};

export default async function CardLevelsPreviewPage({params}: {params: {locale: string}}) {
    if (process.env.NODE_ENV === "production") notFound();
    const companionWords = await getCompanionWords(params.locale);
    return <CardLevelsPreview locale={params.locale} companionWords={companionWords} />;
}
