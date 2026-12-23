import type {Metadata} from "next";
import {notFound} from "next/navigation";
import SurvivalGallery from "./gallery-client";

/**
 * DEV ONLY: the Survival panel on the server's sample cards (`cards.json`, the real function's output), and the Ark
 * explainer. 404s in production.
 *
 *   /dev/survival?look=wild|home|farm|zoo|boarding|dead|explainer[&variant=ark][&locale=id]
 */

export const metadata: Metadata = {title: "Survival", robots: {index: false, follow: false}};

export default function SurvivalGalleryPage() {
    if (process.env.NODE_ENV === "production") notFound();
    return <SurvivalGallery />;
}
