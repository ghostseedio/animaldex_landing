"use client";

import {ProfileGridCell} from "@/app/[locale]/(composited)/u/[handle]/profile-content";
import type {PublicProfileCapture} from "@/data/public-profiles";
import {PAGE_PROFILE_WORDS_EN} from "@/lib/page-profile-words";
import {PROFILE_STATS_INFO_EN} from "@/lib/profile-stats-info";
import type {ProfileGridItem} from "@/lib/profile-capture-grid";
import CollectionMyAnimals from "@/app/[locale]/(authenticated)/app/collection/collection-my-animals";

const IMAGES = [
    ["Gray Wolf", "/images/blog/wolf-symbolism/what-is-a-wolf.webp"],
    ["Red Fox", "/images/blog/fox-symbolism/fox-adaptability-symbolism.webp"],
    ["Red Fox", "/images/blog/fox-symbolism/what-is-a-fox.webp"],
    ["Red Fox", "/images/blog/fox-symbolism/fox-symbolism-hero.webp"],
    ["Red Fox", "/images/blog/fox-symbolism/fox-symbolism-lesson.webp"],
    ["Gray Wolf", "/images/blog/wolf-symbolism/wolf-biology-symbolism.webp"]
] as const;

/** Capture ids 00000000-0000-4000-8000-0000000000c1 … c6: the shot script's mock answers each. */
function item(index: number): ProfileGridItem<PublicProfileCapture> {
    const [animalName, imageSrc] = IMAGES[index];
    const id = `00000000-0000-4000-8000-0000000000c${index + 1}`;
    const representative = {
        id, animalName, speciesSlug: null, score: 0, capturedAt: "2026-11-20T09:00:00Z", contextLabel: null, href: "#",
        imageSrc, dominance: 0, speed: 0, size: 0, intelligence: 0, rarity: 0, isIndexed: false, identityKind: null,
        animalDexNumber: null, isMovingMedia: false, xp: [31, 0, 2450][index % 3]
    } as unknown as PublicProfileCapture;
    return {id, representative, animalDexNumber: null, captureCount: index === 0 ? 2 : 1, level: 1, isMovingMedia: false};
}

export default function ArkLifeTagsPreview() {
    return (
        <main className="mx-auto max-w-[640px] px-0 py-6">
            {/* Round 3 R3/R4: Collection's "My animals" (the real component; tap a tag for its sheet; ?mine=1 shows it first). */}
            <h2 className="px-4 pb-3 font-display text-xl font-bold text-white">My animals (dev preview)</h2>
            <div className="px-4 pb-8" data-testid="preview-my-animals">
                <CollectionMyAnimals animals={IMAGES.map(([name, imageSrc], index) => ({captureId: `00000000-0000-4000-8000-0000000000c${index + 1}`, name: index === 0 ? "Luna" : name, kind: name, imageSrc, href: "#"}))} />
            </div>
            <h1 className="px-4 pb-3 font-display text-xl font-bold text-white">History (dev preview: the Ark tag)</h1>
            <div className="grid grid-cols-3 gap-[2px]">
                {IMAGES.map((_, index) => <ProfileGridCell key={index} item={item(index)} isOwn arkLife words={PAGE_PROFILE_WORDS_EN} tileWords={PROFILE_STATS_INFO_EN} />)}
            </div>
        </main>
    );
}
