import Link from "@/app/[locale]/_components/link";

export type SpeciesCard = {href: string; title: string; text: string; kicker?: string};

/** The look of every card, said once on the grid around them. */
const CARDS_CLASS = [
    "grid grid-cols-1 gap-4 md:grid-cols-3",
    "[&>article]:flex [&>article]:flex-col [&>article]:gap-3 [&>article]:border [&>article]:border-line-300 [&>article]:bg-surface-900/80 [&>article]:p-5 [&>article]:backdrop-blur",
    "[&_h3]:font-display [&_h3]:text-2xl [&_h3]:font-bold [&_h3]:text-white [&_h3>a]:transition-colors [&_h3>a:hover]:text-primary-100",
    "[&_p]:text-base [&_p]:text-ink-200",
    "[&_small]:text-sm [&_small]:font-semibold [&_small]:uppercase [&_small]:tracking-[0.18em] [&_small]:text-primary-200 md:[&_small]:text-base"
].join(" ");

/**
 * Up to a handful of the site's own pages about this animal: guides, comparisons, tier lists. Drawn through
 * species-islands: only the cards' words cross to the browser.
 */
export default function SpeciesCardRow({title, description, cta, titleLinks = false, chips, cards}: {
    title: string;
    description: string;
    /** The link at the foot of every card. */
    cta: string;
    /** The card's title is a link too. */
    titleLinks?: boolean;
    /** A line of short links above the cards ("Compare with"). */
    chips?: {title: string; links: {href: string; label: string}[]};
    cards: SpeciesCard[];
}) {
    return (
        <section className="flex flex-col gap-4">
            <h2 className="font-display text-4xl font-bold text-white">{title}</h2>
            <p className="text-lg text-ink-200 md:text-xl">{description}</p>
            {chips && chips.links.length > 0 ? (
                <div className="flex flex-wrap items-center gap-3 [&>a]:rounded-full [&>a]:border [&>a]:border-primary-500/30 [&>a]:px-3 [&>a]:py-1 [&>a]:text-sm [&>a]:text-primary-200 md:[&>a]:text-base [&>a:hover]:text-primary-100">
                    <span className="text-sm font-semibold uppercase tracking-[0.22em] text-white md:text-base">{chips.title}</span>
                    {chips.links.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}
                </div>
            ) : null}
            <div className={CARDS_CLASS}>
                {cards.map((card) => (
                    <article key={card.href}>
                        {card.kicker ? <small>{card.kicker}</small> : null}
                        <h3>{titleLinks ? <Link href={card.href}>{card.title}</Link> : card.title}</h3>
                        <p>{card.text}</p>
                        <Link href={card.href} className="mt-auto text-primary-200 transition-colors hover:text-primary-100" underline>{cta}</Link>
                    </article>
                ))}
            </div>
        </section>
    );
}
