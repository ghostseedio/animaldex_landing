import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {notificationWords} from "@/lib/notification-words";
import UpkeepNoticeGallery from "./gallery-client";

/**
 * DEV ONLY: the Ark upkeep notices (AnimalDex migration 20270111100000) in the real notifications list, from fixture
 * answers, since `/app/notifications` needs a session: a warning (Keep it / Let it go), a "left the Ark" notice and
 * the one-time catch-up (Restore, with the restore sheet). 404s in production.
 *
 *   /dev/ark/upkeep-notice
 */

export const metadata: Metadata = {title: "Ark upkeep notices", robots: {index: false, follow: false}};

export default function UpkeepNoticeGalleryPage({params}: {params: {locale: string}}) {
    if (process.env.NODE_ENV === "production") notFound();
    return <UpkeepNoticeGallery locale={params.locale} words={notificationWords(null)} />;
}
