import Link from "@/app/[locale]/_components/link";

export type SpeciesLink = {
    href: string;
    title: string;
    text?: string;
    /** The address of a picture, with its words; "" when the title beside it says the same. */
    picture?: string;
    alt?: string;
};

/** What a list with a fold shows before it: two rows of three on a wide screen. */
const SHOWN_FIRST = 6;

type SpeciesLinkListProps = {
    title: string;
    items: SpeciesLink[];
    more?: SpeciesLink;
    /** Where a link of the page jumps to. */
    id?: string;
    /** One of two lists side by side. */
    small?: boolean;
    /** The words on the fold of a long list, "{count} more …". Without them the whole list is shown. */
    rest?: string;
};

/**
 * Pages of our own that go on from this animal: the animals beside it, its comparisons, articles, tier lists. One title
 * and a list, with the pictures where there are any. Drawn through species-islands: only the words cross to the browser.
 */
export default function SpeciesLinkList({title, items, more, id, small, rest}: SpeciesLinkListProps) {
    if (items.length === 0) return null;
    const pictures = items.some((item) => item.picture);
    const shown = rest ? items.slice(0, SHOWN_FIRST) : items;
    const folded = items.slice(shown.length);
    const listClass = pictures ? "picks" : `rows ${small ? "" : "max-w-[44rem]"}`;
    const row = (item: SpeciesLink) => (
        <li key={item.href}>
            <Link href={item.href} className={pictures ? undefined : "row"}>
                {/* eslint-disable-next-line @next/next/no-img-element -- The drawing's own address, small and lazy. */}
                {item.picture ? <img src={item.picture} alt={item.alt ?? ""} width={64} height={64} loading="lazy" decoding="async" /> : null}
                <div className="min-w-0">
                    <h3 className={pictures ? undefined : "font-sans text-[1.0625rem] font-semibold leading-snug text-ink-100"}>{item.title}</h3>
                    {item.text ? <p className={pictures ? "line-clamp-2" : "mt-0.5 line-clamp-2 text-[0.9375rem] leading-snug text-ink-300"}>{item.text}</p> : null}
                </div>
            </Link>
        </li>
    );

    return (
        <section id={id} className={id && "scroll-mt-24"}>
            <h2 className={small ? "part-title-sm" : "part-title"}>{title}</h2>
            <ul className={`mt-4 ${listClass}`}>{shown.map(row)}</ul>
            {folded.length > 0 && rest ? (
                <details className="fold border-t border-white/10">
                    <summary>{rest.replace("{count}", String(folded.length))}</summary>
                    <ul className={`${listClass} !max-w-none`}>{folded.map(row)}</ul>
                </details>
            ) : null}
            {more ? <p className="mt-4"><Link href={more.href} className="link">{more.title}</Link></p> : null}
        </section>
    );
}
