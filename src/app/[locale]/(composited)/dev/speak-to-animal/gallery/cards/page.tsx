import type {Metadata} from "next";
import {notFound} from "next/navigation";
import CardsGalleryClient from "./cards-client";

/**
 * DEV ONLY: the 3.6 Ark cards (lane WEB-CARDS; `components/ask-animaldex/order-card.tsx`, `ark-circle.tsx`, `bond-needs.tsx`,
 * `ark-return-stack.tsx`, `ark-story-card.tsx`), each state, from the server's golden fixtures (CONTRACT-CARDS v1.1) with the
 * real components. Nothing is read from the network. 404s in production.
 *
 *   /dev/speak-to-animal/gallery/cards                          every page
 *   /dev/speak-to-animal/gallery/cards?page=order-done          one page
 *   /dev/speak-to-animal/gallery/cards?page=circle&theme=light&width=360
 *
 * `theme` dark (default) or light; `width` the column's width in px (360 small phone, 430 large phone, 760 the desktop column).
 */

export const metadata: Metadata = {title: "Ark cards gallery", robots: {index: false, follow: false}};

export default function CardsGalleryPageRoute({searchParams}: {searchParams: {page?: string; width?: string}}) {
    if (process.env.NODE_ENV === "production") notFound();
    return <CardsGalleryClient page={searchParams.page ?? null} width={searchParams.width ?? null} />;
}
