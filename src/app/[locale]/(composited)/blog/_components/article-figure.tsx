import Image from "next/image";
import type {ContentImage} from "@/data/content-schema";
import {PhotoCreditLine} from "@/app/[locale]/(composited)/_components/sourced-blocks";
import {figureAspect, hasImage, imageFit} from "@/app/[locale]/(composited)/blog/_components/article-media";

/** The room under a picture. (The room over it is the text's own, globals.css.) */
const figureLook = "mb-8 md:mb-10";

function Picture({image, aspectRatio, maxWidth, sizes}: {image: ContentImage; aspectRatio: string; maxWidth?: string; sizes: string}) {
    return (
        <div className="relative overflow-hidden rounded-control bg-white/[0.06]" style={{aspectRatio, maxWidth}}>
            <Image src={image.src} alt={image.alt} fill loading="lazy" sizes={sizes} className={imageFit(image)} />
        </div>
    );
}

const Caption = ({image}: {image: ContentImage}) => image.caption || image.credit ? (
    <figcaption className="editorial-caption mt-2 max-w-[44rem]">
        {image.caption}
        {image.credit ? <>{" "}<PhotoCreditLine credit={image.credit} /></> : null}
    </figcaption>
) : null;

/** A picture in an article: wider than the text where the screen has room for it, unless it is to keep to the text's column. */
export default function ArticleFigure({image, width = "wide"}: {image: ContentImage; width?: "prose" | "wide"}) {
    if (!hasImage(image)) return null;
    const shape = figureAspect(image, "3 / 2");

    return (
        <figure className={width === "wide" ? `wide ${figureLook}` : figureLook}>
            {/* (36rem high at most: a tall photo would fill more than a screen.) */}
            <Picture image={image} aspectRatio={shape} maxWidth={`calc(36rem * ${shape})`} sizes="(min-width: 1280px) 56rem, 100vw" />
            <Caption image={image} />
        </figure>
    );
}

/** Two pictures side by side, each with its own words and credit; one alone is a picture as above. */
export function ArticleFigurePair({images}: {images: ContentImage[]}) {
    const usable = images.filter(hasImage);
    if (!usable.length) return null;
    if (usable.length === 1) return <ArticleFigure image={usable[0]} />;

    return (
        <div className={`wide ${figureLook} grid grid-cols-2 gap-3`}>
            {usable.slice(0, 2).map((image) => (
                <figure key={image.src}>
                    <Picture image={image} aspectRatio="4 / 5" sizes="(min-width: 1280px) 28rem, 50vw" />
                    <Caption image={image} />
                </figure>
            ))}
        </div>
    );
}
