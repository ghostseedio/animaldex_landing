import type {Metadata} from "next";
import {publicVideoMetadata, renderPublicVideoPage} from "@/components/video-page/public-video-page";

// One published public Ark moment clip as the main content of its own page (3.4 P3c): the vertical player, the
// moment's words, the species' Power line, a link into the Ark and the app. Listed in /video-sitemap.xml. Rendered on
// request and cached for ten minutes; its words are in the reader's language, the canonical page is the English one.

export const revalidate = 600;
export const dynamicParams = true;

export function generateStaticParams() {
    return [];
}

type Props = {params: {locale: string; id: string}};

export function generateMetadata({params}: Props): Promise<Metadata> {
    return publicVideoMetadata("ark-moment", params);
}

export default async function ArkMomentVideoPage({params}: Props) {
    return renderPublicVideoPage({route: "ark-moment", params});
}
