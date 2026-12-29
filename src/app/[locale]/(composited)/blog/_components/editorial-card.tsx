import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import type {ContentImage} from "@/data/content-schema";
import {hasImage, imageFit} from "@/app/[locale]/(composited)/blog/_components/article-media";

export type EditorialCardProps = {
    href: string;
    title: string;
    description?: string;
    kicker?: string;
    meta?: string;
    image?: ContentImage | null;
};

/**
 * The lead recommendation.
 *
 * The whole card is the link — the old markup put a "Read article →" anchor at
 * the bottom of a static box, which gave a large clickable-looking object a
 * small click target. Hover moves the image and the arrow, not the surface, so
 * a page of these stays calm while still responding.
 *
 * With no image at all the card becomes typographic, so a catalogue entry that
 * has none still looks deliberate.
 */
export default function EditorialCard({href, title, description, kicker, meta, image}: EditorialCardProps) {
    return (
        <Link href={href} className="group flex h-full flex-col gap-4">
            {hasImage(image) ? (
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-sm bg-[color:var(--paper-850)]">
                    <Image
                        src={image.src}
                        alt={image.alt ?? ""}
                        fill
                        loading="lazy"
                        sizes="(min-width: 1024px) 40rem, 100vw"
                        className={`editorial-zoom ${imageFit(image)}`}
                    />
                </div>
            ) : (
                // A rule instead of a picture: still a card, no filler graphic.
                <div aria-hidden="true" className="h-px w-full bg-[color:var(--rule-strong)] transition-colors group-hover:bg-[color:var(--lime)]" />
            )}
            <div className="flex flex-col gap-2">
                {kicker ? (
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[color:var(--lime)]">{kicker}</p>
                ) : null}
                <h3 className="font-display text-2xl font-bold leading-[1.12] tracking-[-0.015em] text-[color:var(--text-100)] [text-wrap:balance] md:text-[2rem]">
                    {title}
                </h3>
                {description ? (
                    <p className="line-clamp-3 text-[15px] leading-relaxed text-[color:var(--text-300)] [text-wrap:pretty] md:text-base">
                        {description}
                    </p>
                ) : null}
                {meta ? (
                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[color:var(--text-400)]">{meta}</p>
                ) : null}
            </div>
            <span
                aria-hidden="true"
                className="mt-auto inline-flex items-center gap-1.5 pt-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[color:var(--text-400)] transition-colors group-hover:text-[color:var(--lime)]"
            >
                Read
                <span className="transition-transform group-hover:translate-x-0.5">→</span>
            </span>
        </Link>
    );
}

// The rows' look, said once on their list (see blog-index.tsx).
const rowLook = [
    "[&>a]:flex [&>a]:items-center [&>a]:gap-4 [&>a]:border-b [&>a]:border-[color:var(--rule)] [&>a]:py-4 [&>a]:transition-colors [&>a:last-child]:border-b-0 [&>a:hover]:border-[color:var(--rule-strong)]",
    "[&_img]:h-14 [&_img]:w-14 [&_img]:max-w-none",
    "[&_i]:h-14 [&_i]:w-14 [&_i]:shrink-0 [&_i]:overflow-hidden [&_i]:rounded-sm [&_i]:bg-[color:var(--paper-850)]",
    "[&>a>div]:flex [&>a>div]:min-w-0 [&>a>div]:flex-1 [&>a>div]:flex-col [&>a>div]:gap-1.5",
    "[&_h3]:font-display [&_h3]:text-base [&_h3]:font-bold [&_h3]:leading-snug [&_h3]:tracking-[-0.015em] [&_h3]:text-[color:var(--text-100)] [&_h3]:[text-wrap:balance]",
    "[&_h3+p]:line-clamp-2 [&_h3+p]:text-[13px] [&_h3+p]:leading-relaxed [&_h3+p]:text-[color:var(--text-300)] [&_h3+p]:[text-wrap:pretty]",
    "[&_p+p]:mt-0.5 [&_p+p]:font-mono [&_p+p]:text-[11px] [&_p+p]:tabular-nums [&_p+p]:text-[color:var(--text-400)]",
    "[&>a>span]:shrink-0 [&>a>span]:text-[color:var(--text-400)] [&>a>span]:transition-transform [&>a:hover>span]:translate-x-0.5 [&>a:hover>span]:text-[color:var(--lime)]"
].join(" ");

/** The recommendations beside the lead, and every list without one: a line each, with a small picture where there is one. */
export function EditorialRows({items, className}: {items: Array<Omit<EditorialCardProps, "kicker">>; className: string}) {
    return (
        <div className={`${className} ${rowLook}`}>
            {items.map(({href, title, description, meta, image}) => (
                <Link key={href} href={href} className="group">
                    {hasImage(image) ? (
                        // (Asked for at one and a half times its 56 px, for a phone's screen, which draws three dots to each.)
                        <i><Image src={image.src} alt="" width={84} height={84} className={`editorial-zoom ${imageFit(image)}`} /></i>
                    ) : null}
                    <div>
                        <h3>{title}</h3>
                        {description ? <p>{description}</p> : null}
                        {meta ? <p>{meta}</p> : null}
                    </div>
                    <span aria-hidden="true">→</span>
                </Link>
            ))}
        </div>
    );
}

/** Section heading used across every recirculation block. */
export function EditorialSectionHeading({title, description}: {title: string; description?: string}) {
    return (
        <div className="flex flex-col gap-2">
            <div className="flex items-center gap-4">
                <h2 className="font-display text-xl font-bold tracking-[-0.015em] text-[color:var(--text-100)] md:text-2xl">
                    {title}
                </h2>
                <span aria-hidden="true" className="h-px flex-1 bg-[color:var(--rule)]" />
            </div>
            {description ? (
                <p className="max-w-[56ch] text-[14px] leading-relaxed text-[color:var(--text-300)]">{description}</p>
            ) : null}
        </div>
    );
}
