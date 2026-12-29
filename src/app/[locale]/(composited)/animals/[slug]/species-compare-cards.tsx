import Image from "next/image";
import Link from "@/app/[locale]/_components/link";

export type SpeciesCompareCard = {
    href: string;
    slug: string;
    name: string;
    /** The picture's address. */
    picture: string;
    /** "Compare with the Tiger" */
    label: string;
    /** A finished comparison page. The others open the on-demand generator. */
    published: boolean;
};

/** The look of every card, said once on the grid around them. */
const CARDS_CLASS = [
    "grid grid-cols-1 gap-3 sm:grid-cols-3",
    "[&>a]:flex [&>a]:items-center [&>a]:gap-4 [&>a]:border [&>a]:border-white/10 [&>a]:bg-surface-900/55 [&>a]:p-5 [&>a]:transition [&>a:hover]:-translate-y-0.5 [&>a:hover]:border-primary-300/40",
    "[&_figure]:relative [&_figure]:m-0 [&_figure]:h-16 [&_figure]:w-16 [&_figure]:shrink-0 [&_figure]:overflow-hidden [&_figure]:border [&_figure]:border-white/10 [&_figure]:bg-white/[0.04]",
    "[&_img]:object-contain [&_img]:p-1.5 [&_img]:transition [&_img]:duration-300 [&>a:hover_img]:scale-105",
    "[&>a>span]:flex [&>a>span]:min-w-0 [&>a>span]:flex-col [&>a>span]:gap-1 [&>a>span]:text-sm [&>a>span]:text-ink-300",
    "[&_small]:text-xs [&_small]:font-semibold [&_small]:uppercase [&_small]:tracking-[0.16em] [&_small]:text-primary-200",
    "[&_b]:font-display [&_b]:text-2xl [&_b]:text-white"
].join(" ");

/** Drawn through species-islands: only slugs and words cross to the browser. */
export default function SpeciesCompareCards({eyebrow, cards}: {eyebrow: string; cards: SpeciesCompareCard[]}) {
    return (
        <div className={CARDS_CLASS}>
            {cards.map((card) => (
                // Unpublished pairs open the on-demand generator; keep crawlers off it.
                <Link key={card.href} href={card.href} rel={card.published ? undefined : "nofollow"}>
                    <figure>
                        <Image src={card.picture} alt="" fill unoptimized sizes="64px" />
                    </figure>
                    <span>
                        <small>{eyebrow}</small>
                        <b>{card.name}</b>
                        <span>{card.label}</span>
                    </span>
                </Link>
            ))}
        </div>
    );
}
