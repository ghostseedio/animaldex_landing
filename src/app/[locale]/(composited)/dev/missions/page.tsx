import {Suspense} from "react";
import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {getCompanionWords} from "@/loaders/companion-words";
import MissionsPreview from "./preview-client";

/**
 * DEV ONLY: the Missions screen (C34-MISSIONS), the real board on a mocked `missions_v2` (answered inside the page, no session,
 * no network): `?s=board` (default: a toast for a mission just paid), `?s=alldone`, `?s=error` (no cache: the quiet line and
 * Try again), `?s=skeleton` (the call never answers), `?s=cached` (a cached board shows at once while the call is slow), in any
 * language (`/id/dev/missions`). 404s in production.
 */

export const metadata: Metadata = {title: "Missions preview", robots: {index: false, follow: false}};

export default async function MissionsPreviewPage({params}: {params: {locale: string}}) {
    if (process.env.NODE_ENV === "production") notFound();
    const companionWords = await getCompanionWords(params.locale);
    return (
        <Suspense fallback={null}>
            <MissionsPreview locale={params.locale} companionWords={companionWords} />
        </Suspense>
    );
}
