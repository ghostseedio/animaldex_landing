"use client";

import {usePathname, useRouter, useSearchParams} from "next/navigation";
import CollectionCatalog, {type CatalogSpecies, type CollectionCatalogWords, type ContentMode} from "@/app/[locale]/(authenticated)/app/collection/collection-catalog";
import CollectionBindersPanel from "@/app/[locale]/(authenticated)/app/collection/collection-binders-panel";
import type {BinderIndexSummary, BinderProgress} from "@/data/collection-binder-types";
import type {CollectionDiscoveryStats} from "@/lib/collection-discovery";
import CollectionMyAnimals, {type MyAnimal} from "@/app/[locale]/(authenticated)/app/collection/collection-my-animals";
import {useArkLifeWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";

/**
 * The Collection: the Catalog, with the binders folded into it as a filter
 * (docs/companion-loop/SPEC.md, phase 4) instead of a Catalog | Binders
 * switch. `?segment=binders` still opens on the binders.
 *
 * 3.4 round 3 R3: the tab opens on "My animals" (every card, alive in the Ark first: `collection-my-animals.tsx`); the
 * species catalog (with its binders) is the other half of one segmented toggle. `?segment=species` (or `binders`)
 * opens on the catalog.
 */
export default function CollectionPageClient({
    species,
    discoveryStats,
    binders,
    binderSummary,
    catalogWords,
    myAnimals
}: {
    species: CatalogSpecies[];
    discoveryStats: CollectionDiscoveryStats;
    binders: BinderProgress[];
    binderSummary: BinderIndexSummary;
    catalogWords?: CollectionCatalogWords;
    myAnimals: MyAnimal[];
}) {
    const lifeWords = useArkLifeWords();
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const segmentParam = searchParams.get("segment");
    const initialMode: ContentMode = segmentParam === "binders" ? "binders" : "animals";
    const half: "mine" | "species" = segmentParam === "species" || segmentParam === "binders" ? "species" : "mine";

    function showHalf(next: "mine" | "species") {
        const params = new URLSearchParams(searchParams.toString());
        if (next === "species") params.set("segment", "species");
        else params.delete("segment");
        const query = params.toString();
        router.replace(query ? `${pathname}?${query}` : pathname, {scroll: false});
    }

    function rememberMode(mode: ContentMode) {
        const params = new URLSearchParams(searchParams.toString());
        params.set("segment", mode === "binders" ? "binders" : "species");
        const query = params.toString();
        router.replace(query ? `${pathname}?${query}` : pathname);
    }

    return (
        <div className="space-y-6">
            <div role="tablist" aria-label={lifeWords.collectionMine} className="grid grid-cols-2 border border-white/12 bg-white/[0.03] p-1" data-testid="collection-halves">
                {(["mine", "species"] as const).map((id) => (
                    <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={half === id}
                        onClick={() => showHalf(id)}
                        className={`min-h-10 px-3 text-sm font-bold transition-colors ${half === id ? "bg-white text-black" : "text-white/70 hover:text-white"}`}
                        data-testid={`collection-half-${id}`}
                    >
                        {id === "mine" ? lifeWords.collectionMine : lifeWords.collectionSpecies}
                    </button>
                ))}
            </div>
            {half === "mine" ? <CollectionMyAnimals animals={myAnimals} /> : (
            <CollectionCatalog
                species={species}
                discoveryStats={discoveryStats}
                bindersPanel={<CollectionBindersPanel binders={binders} summary={binderSummary} />}
                initialContentMode={initialMode}
                onContentModeChange={rememberMode}
                words={catalogWords}
            />
            )}
        </div>
    );
}
