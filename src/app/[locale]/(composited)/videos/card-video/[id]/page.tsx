import type {Metadata} from "next";
import {publicVideoMetadata, renderPublicVideoPage} from "@/components/video-page/public-video-page";

// One video of a public card (a lesson video, an upload, a moment clip) on its own page, for sharing (3.4 P3c). A
// lesson video or an upload is a file in a private bucket, signed for each request, so this page is never cached and
// is not in the video sitemap.

export const dynamic = "force-dynamic";

type Props = {params: {locale: string; id: string}};

export function generateMetadata({params}: Props): Promise<Metadata> {
    return publicVideoMetadata("card-video", params);
}

export default async function CardVideoPage({params}: Props) {
    return renderPublicVideoPage({route: "card-video", params});
}
