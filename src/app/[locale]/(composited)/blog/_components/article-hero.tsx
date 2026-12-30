import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import type {ContentImage} from "@/data/content-schema";
import {figureAspect, hasImage, imageFit, isProductRender} from "@/app/[locale]/(composited)/blog/_components/article-media";
import FactsLine from "@/app/[locale]/(composited)/blog/_components/facts-line";
import {SAY} from "@/app/[locale]/(composited)/blog/_components/article-narration";

/** "Published" and its day, in words and as the calendar's own. */
type ArticleDate = {label: string; date: string; day: string};

type ArticleHeroProps = {
    title: string;
    description: string;
    image: ContentImage;
    tags: string[];
    author?: string;
    published: ArticleDate;
    updated?: ArticleDate;
    readingLabel: string;
    backLabel: string;
    originalPublication?: {href: string; label: string} | null;
};

/** An article's head: the way back, its name, one sentence, who wrote it and when; its picture below, or beside it on a wide screen. */
export default function ArticleHero({
    title,
    description,
    image,
    tags,
    author,
    published,
    updated,
    readingLabel,
    backLabel,
    originalPublication
}: ArticleHeroProps) {
    return (
        <header className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] lg:gap-x-12">
            <div className="page-head min-w-0">
                <div className="mb-4">
                    <Link href="/blog" className="link text-[0.9375rem]">{backLabel}</Link>
                </div>
                <h1 {...SAY} className="break-words">{title}</h1>
                {description ? <p {...SAY}>{description}</p> : null}
                <div className="mt-4 space-y-1 text-[0.9375rem] leading-6 text-ink-300">
                    <FactsLine
                        facts={[
                            author ? <b className="font-semibold text-white">{author}</b> : null,
                            <>{published.label} <time dateTime={published.day}>{published.date}</time></>,
                            readingLabel,
                            updated ? <>{updated.label} <time dateTime={updated.day}>{updated.date}</time></> : null
                        ].filter(Boolean)}
                    />
                    {tags.length ? <FactsLine facts={tags.slice(0, 3)} /> : null}
                    {originalPublication ? (
                        <p>
                            Originally published on{" "}
                            <a href={originalPublication.href} target="_blank" rel="noopener noreferrer" className="link">
                                {originalPublication.label}
                            </a>
                        </p>
                    ) : null}
                </div>
            </div>

            {hasImage(image) ? (
                <figure>
                    {/* A photo keeps its own shape; one of the site's own drawings is shown whole and without a frame. */}
                    <div className={`relative overflow-hidden rounded-control ${isProductRender(image) ? "" : "bg-white/[0.06]"}`} style={{aspectRatio: figureAspect(image)}}>
                        <Image src={image.src} alt={image.alt} fill priority sizes="(min-width: 1024px) 34rem, 100vw" className={imageFit(image)} />
                    </div>
                    {image.caption ? <figcaption className="label-sm mt-2">{image.caption}</figcaption> : null}
                </figure>
            ) : null}
        </header>
    );
}
