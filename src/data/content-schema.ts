import type {PhotoCredit} from "@/lib/sourced-content";

export type ContentImage = {
    src: string;
    alt: string;
    width: number;
    height: number;
    caption?: string;
    /** Who made it and under which licence, shown as links under the caption. */
    credit?: PhotoCredit;
};

export type ContentImageBlock = {
    type: "image";
    image: ContentImage;
    /** "prose" keeps a photo to the text's column: one as tall as it is wide would fill more than a screen. */
    width?: "prose" | "wide";
};

export type ContentGalleryBlock = {
    type: "gallery";
    title?: string;
    images: ContentImage[];
};

export type ContentVideoBlock = {
    type: "video";
    title?: string;
    embedUrl: string;
    watchUrl: string;
    caption?: string;
};

export type BlogMediaBlock = ContentImageBlock | ContentGalleryBlock | ContentVideoBlock;

export type SystemsIntelligenceEntry = {
    roleTitle: string;
    specializedHardware: string;
    systemsScript: string;
    strategicInsight: string;
};

export type CanonicalContentMetadata = {
    title: string;
    description: string;
    publishedAt: string;
    updatedAt?: string;
    featuredImage: ContentImage;
};
