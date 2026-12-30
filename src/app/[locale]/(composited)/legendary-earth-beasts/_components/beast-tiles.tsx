import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import {SHOWS_BATTLE_TIER} from "@/lib/battle-visibility";
import type {LegendaryBeastCard} from "@/lib/legendary-beast-filters";
import {fillTopics, type PageTopicsWords} from "@/lib/page-topics-words";

/** The few words a tile needs: the hub's filter runs in the browser, and takes no more than these along. */
export type BeastTileWords = Pick<PageTopicsWords, "legendaryGridPower" | "legendaryRespectful" | "legendaryTypeTier">;

/** Beasts, each with a photo and, right under it, whose photo it is. */
export default function BeastTiles({beasts, words, className = "", firstScreen = 0}: {
    beasts: LegendaryBeastCard[];
    words: BeastTileWords;
    className?: string;
    /** How many photos the first screen shows: these are not left for later. */
    firstScreen?: number;
}) {
    return (
        <ul className={`tiles tiles-photo [&_b]:font-semibold [&_b]:text-ink-100 [&_p+p]:mt-0.5 [&_p:last-child]:mt-1 [&_p:last-child]:hidden sm:[&_p:last-child]:block [&_p:last-child]:text-[0.8125rem] [&_p:last-child]:leading-[1.125rem] [&_small]:mt-1 [&_small]:block [&_small]:text-[0.8125rem] [&_small]:leading-[1.125rem] [&_small]:text-ink-300 ${className}`}>
            {beasts.map((beast, index) => {
                const {src, alt, caption} = beast.featuredImage;
                return (
                    <li key={beast.slug}>
                        <Link href={`/legendary-earth-beasts/${beast.slug}`}>
                            {/* A tile's width, so the photo comes in two sizes (one, and one for sharp screens), not in eight. */}
                            <Image src={src} alt={alt} width={256} height={192} priority={index < firstScreen} />
                            {caption ? <small>{caption}</small> : null}
                            <h3>{beast.legendaryFormName}</h3>
                            <p>{beast.displayName}</p>
                            <p>{beast.place}</p>
                            <p>{words.legendaryGridPower} <b>{beast.power}</b></p>
                            <p>
                                <i>{beast.scientificName}</i>{" · "}
                                {SHOWS_BATTLE_TIER ? fillTopics(words.legendaryTypeTier, {type: beast.legendaryType, tier: beast.tier}) : beast.legendaryType}
                                {beast.respectful ? ` · ${words.legendaryRespectful}` : null}
                            </p>
                        </Link>
                    </li>
                );
            })}
        </ul>
    );
}
