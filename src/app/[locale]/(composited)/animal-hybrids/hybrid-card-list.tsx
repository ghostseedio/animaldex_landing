import type {AnimalHybridCard} from "@/data/animal-hybrid-cards";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import Link from "@/app/[locale]/_components/link";
import {hybridsStatLabel, type PageHybridsWords} from "@/lib/page-hybrids-words";

/** A card is one link: both animals' pictures and the words. Said once here, on the list. */
const LOOK = [
    "mt-3 grid grid-cols-1 gap-x-8 md:grid-cols-2 xl:grid-cols-3 [&>li]:border-t [&>li]:border-white/10 [&>li]:py-3",
    "[&>li>a]:flex [&>li>a]:gap-3 [&>li>a>div]:min-w-0 [&>li>a>span]:flex [&>li>a>span]:shrink-0 [&>li>a>span]:gap-1",
    "[&_img]:h-[64px] [&_img]:w-[64px] [&_img]:rounded-control [&_img]:bg-white/[0.06] [&_img]:object-contain [&_img]:p-1",
    "[&_h3]:font-sans [&_h3]:text-[1.0625rem] [&_h3]:font-semibold [&_h3]:leading-[1.375rem] [&_h3]:text-white",
    "[&_p]:mt-0.5 [&_p]:text-[0.9375rem] [&_p]:leading-[1.3125rem] [&_p]:text-ink-300 [&_h3+p]:text-ink-100",
    // The links to the two animals, under the card's words
    "[&>li>div]:mt-1 [&>li>div]:flex [&>li>div]:flex-wrap [&>li>div]:gap-x-4 [&>li>div]:text-sm [&>li>div]:text-ink-300 md:[&>li>div]:pl-[144px] [&>li>div>a:hover]:text-white [&>li>div>a]:py-1.5"
].join(" ");

/** The longer words wait for a screen with room for them. */
const LONG_WORDS_WIDE = "[&_h3+p~p]:hidden md:[&_h3+p~p]:mt-1.5 md:[&_h3+p~p]:block";

/**
 * A card's ability label in the reader's words. The label comes from src/data/animal-hybrid-cards.ts:
 * "Ultimate ability" on a hybrid, "Learned lesson" (then " · +1 Speed" boosts) on a fusion.
 */
function abilityLabelWords(label: string, words: PageHybridsWords) {
    if (label === "Ultimate ability") return words.ultimateAbility;
    if (!label.startsWith("Learned lesson")) return label;
    return words.learnedPower + label.slice("Learned lesson".length).replace(/\b(Speed|Intelligence|Rarity|Dominance|Size)\b/g, (stat) => hybridsStatLabel(words, stat.toLowerCase()));
}

/** Hybrids and fusions as a list: in the lab, and as the related ones on a hybrid's or a fusion's own page. */
export default function HybridCardList({cards, words, long, animalLinks = false}: {
    cards: AnimalHybridCard[];
    words: PageHybridsWords;
    /** What the pair does, in full: on every screen, or on a wide one. Without it, only the ability's name. */
    long?: "always" | "wide";
    animalLinks?: boolean;
}) {
    return (
        <ul className={long === "wide" ? `${LOOK} ${LONG_WORDS_WIDE}` : LOOK}>
            {cards.map((card) => (
                <li key={card.slug}>
                    <Link href={card.href}>
                        <span>
                            {card.parents.map((parent) => (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img key={parent.slug} src={parent.picture ?? getSpeciesArtworkRoute(parent.slug)} alt="" width={64} height={64} loading="lazy" decoding="async" />
                            ))}
                        </span>
                        <div>
                            <h3>{card.title}</h3>
                            <p>{card.kind === "fusion" ? `${words.fusionBadge}: ${card.label}` : card.label}</p>
                            {long ? (
                                <>
                                    <p>{card.summary}</p>
                                    <p><b>{abilityLabelWords(card.abilityLabel, words)}</b> {card.abilityName === card.label ? "" : `${card.abilityName}. `}{card.abilityDescription}</p>
                                </>
                            ) : card.abilityName === card.label ? null : <p>{card.abilityName}</p>}
                        </div>
                    </Link>
                    {animalLinks ? (
                        <div>
                            {card.parents.map((parent) => <Link key={parent.slug} href={`/animals/${parent.slug}`}>{parent.name}</Link>)}
                        </div>
                    ) : null}
                </li>
            ))}
        </ul>
    );
}
