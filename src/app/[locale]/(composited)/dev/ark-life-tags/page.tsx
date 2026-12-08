import type {Metadata} from "next";
import {notFound} from "next/navigation";
import ArkLifeTagsPreview from "./preview-client";

/**
 * DEV ONLY: the Ark's alive tag (3.4 Companions D3) on the owner's Profile History grid, the real grid cell with the
 * read mocked (`/api/app/ark/lives`), without a signed-in session. 404s in production.
 */

export const metadata: Metadata = {title: "Ark alive tags preview", robots: {index: false, follow: false}};

export default function ArkLifeTagsPreviewPage() {
    if (process.env.NODE_ENV === "production") notFound();
    return <ArkLifeTagsPreview />;
}
