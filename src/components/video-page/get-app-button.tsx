"use client";

import Link from "@/app/[locale]/_components/link";
import {VIDEO_PRIMARY_ACTION} from "@/components/video-page/styles";
import {rememberStorePlacement} from "@/lib/store-links";

/**
 * "Get the app": the home page's download section (the site's one place for the store badges), remembering that the
 * reader came from a video page so the store button they press there credits it.
 */
export default function GetAppButton({label}: {label: string}) {
    return (
        <Link href="/#download" onClick={() => rememberStorePlacement("page_videos")} className={VIDEO_PRIMARY_ACTION}>
            {label}
        </Link>
    );
}
