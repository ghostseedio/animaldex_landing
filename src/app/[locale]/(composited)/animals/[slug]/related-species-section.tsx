import Link from "@/app/[locale]/_components/link";
import SpeciesArtworkImage from "@/app/[locale]/(composited)/animals/species-artwork-image";

/** One animal as its tile needs it: the page makes these on the server, so no whole species entry reaches the browser. */
export type RelatedSpeciesCard = {slug: string; name: string; picture: string; alt: string; line: string};

/** The look of every tile, said once on the grid around them. */
const TILES_CLASS = [
    "grid grid-cols-1 gap-px overflow-hidden bg-line-300 sm:grid-cols-2 xl:grid-cols-3",
    "[&>a]:relative [&>a]:flex [&>a]:h-full [&>a]:flex-col [&>a]:overflow-hidden [&>a]:bg-surface-900 [&>a]:transition-colors [&>a]:duration-300 [&>a:hover]:bg-surface-800/70",
    "[&>a:focus-visible]:z-10 [&>a:focus-visible]:outline [&>a:focus-visible]:outline-2 [&>a:focus-visible]:-outline-offset-2 [&>a:focus-visible]:outline-primary-200",
    "[&_figure]:m-0 [&_figure]:flex [&_figure]:aspect-square [&_figure]:items-center [&_figure]:justify-center [&_figure]:bg-[radial-gradient(58%_54%_at_50%_44%,rgba(167,244,50,0.10),transparent_70%)]",
    "[&_figure>div]:transition [&_figure>div]:duration-300 [&>a:hover_figure>div]:scale-[1.04] motion-reduce:[&_figure>div]:!transform-none",
    "[&>a>div]:flex [&>a>div]:flex-1 [&>a>div]:flex-col [&>a>div]:gap-1.5 [&>a>div]:border-t [&>a>div]:border-line-300 [&>a>div]:px-4 [&>a>div]:pb-4 [&>a>div]:pt-3.5",
    "[&_h3]:flex [&_h3]:items-start [&_h3]:justify-between [&_h3]:gap-3 [&_h3]:font-display [&_h3]:text-base [&_h3]:font-bold [&_h3]:leading-tight [&_h3]:tracking-tight [&_h3]:text-white sm:[&_h3]:text-lg",
    // The arrow is drawn by the style, so the heading's own text stays the animal's name.
    "[&_i]:mt-0.5 [&_i]:shrink-0 [&_i]:font-sans [&_i]:text-sm [&_i]:not-italic [&_i]:text-ink-400 [&_i]:transition-all [&_i]:duration-300 [&_i]:after:content-['→'] [&>a:hover_i]:translate-x-0.5 [&>a:hover_i]:text-primary-200",
    "[&_p]:line-clamp-2 [&_p]:text-xs [&_p]:leading-relaxed [&_p]:text-ink-300 sm:[&_p]:text-sm"
].join(" ");

/** Drawn through species-islands: only the cards' words and slugs cross to the browser. */
export default function RelatedSpeciesSection({
    title,
    hubHref,
    hubLabel,
    openLabel,
    items
}: {
    title: string;
    hubHref?: string;
    hubLabel?: string;
    openLabel: string;
    items: RelatedSpeciesCard[];
}) {
    if (items.length === 0) return null;

    return (
        <section className="flex flex-col gap-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
                <div className="flex flex-col gap-3">
                    <span aria-hidden="true" className="h-[3px] w-10 rounded-full bg-gradient-to-r from-primary-400 to-primary-500/20" />
                    <h2 className="font-display text-2xl font-bold tracking-tight text-white md:text-3xl">{title}</h2>
                </div>
                {hubHref && hubLabel ? (
                    <Link
                        href={hubHref}
                        className="shrink-0 text-sm font-semibold text-primary-200 transition-colors hover:text-primary-100"
                        underline
                    >
                        {hubLabel}
                    </Link>
                ) : null}
            </div>
            <div className={TILES_CLASS}>
                {items.map((item) => (
                    <Link key={item.slug} href={`/animals/${item.slug}`}>
                        <figure>
                            <SpeciesArtworkImage
                                slug={item.slug}
                                src={item.picture}
                                alt={item.alt}
                                className="h-[78%] w-[78%] !bg-transparent"
                                sizes="(min-width: 1280px) 16vw, (min-width: 640px) 28vw, 70vw"
                                fit="contain"
                            />
                        </figure>
                        <div>
                            <h3>{item.name}<i aria-hidden="true" /></h3>
                            <p>{item.line}</p>
                            <span className="sr-only">{openLabel}</span>
                        </div>
                    </Link>
                ))}
            </div>
        </section>
    );
}
