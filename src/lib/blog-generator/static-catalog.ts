import {ANIMAL_HYBRID_CANONICAL_BASE_PATH, animalHybridEntries} from "@/data/animal-hybrids";
import {blogPosts} from "@/data/blog";
import {challengeEntries} from "@/data/challenges";
import {locationPages} from "@/data/locations";
import publishedComparisons from "@/data/published-seo-comparison-pages.json";
import {RANKING_CANONICAL_BASE_PATH, rankingPages} from "@/data/rankings";
import {speciesEntries} from "@/data/species";
import type {CoveragePage} from "@/lib/blog-generator/coverage";

// The part of the generator's catalog that ships in the code (catalog.ts adds
// the database's species and Content Studio posts).

export type CatalogKind = CoveragePage["kind"];

export type CatalogItem = CoveragePage;

export const HUBS: CatalogItem[] = [
    {kind: "hub", title: "Talk: take any idea to an animal", href: "/talk", slug: "talk"},
    {kind: "hub", title: "Animal encyclopedia (every species)", href: "/animals", slug: "animals"},
    {kind: "hub", title: "Animal comparisons: who would win", href: "/comparisons", slug: "comparisons"},
    {kind: "hub", title: "Animal Hybrid Lab and fusions", href: "/animal-hybrids", slug: "animal-hybrids"},
    {kind: "hub", title: "Animal tier lists and rankings", href: "/tier-list", slug: "tier-list"},
    {kind: "hub", title: "Where to see animals: location guides", href: "/locations", slug: "locations"},
    {kind: "hub", title: "Animal lessons: what each species can teach", href: "/animal-powers", slug: "animal-powers"},
    {kind: "hub", title: "Animal qualities library", href: "/qualities", slug: "qualities"},
    {kind: "hub", title: "Animal frequencies", href: "/animal-frequencies", slug: "animal-frequencies"},
    {kind: "hub", title: "Animal trials: biomimicry challenges from real behaviour", href: "/animal-trials", slug: "animal-trials"},
    {kind: "hub", title: "Legendary Earth beasts", href: "/legendary-earth-beasts", slug: "legendary-earth-beasts"},
    {kind: "hub", title: "Pokémon and their real animal matches", href: "/pokemon-animals", slug: "pokemon-animals"},
    {kind: "hub", title: "Animal challenges", href: "/challenges", slug: "challenges"},
    {kind: "hub", title: "Capture animals app (AnimalDex)", href: "/capture-animals-app", slug: "capture-animals-app"},
    {kind: "hub", title: "Virtual Wildlife Guides", href: "/wildlife-guides", slug: "wildlife-guides"},
    {kind: "hub", title: "AnimalDex blog", href: "/blog", slug: "blog"}
];

type ComparisonFile = {entries: Array<{slug: string; title: string}>};

export function buildStaticCatalog(): CatalogItem[] {
    return [
        ...HUBS,
        ...speciesEntries.map((entry) => ({kind: "species" as const, title: entry.name, href: `/animals/${entry.slug}`, slug: entry.slug})),
        // The hand-written matchups (jaguar vs leopard, honey badger vs snake…) live apart from the published snapshot.
        ...challengeEntries.map((entry) => ({kind: "comparison" as const, title: entry.title, href: `/comparisons/${entry.slug}`, slug: entry.slug})),
        ...(publishedComparisons as ComparisonFile).entries.map((entry) => ({kind: "comparison" as const, title: entry.title, href: `/comparisons/${entry.slug}`, slug: entry.slug})),
        ...animalHybridEntries.map((entry) => ({kind: "hybrid" as const, title: `${entry.title} (${entry.hybridName})`, href: `${ANIMAL_HYBRID_CANONICAL_BASE_PATH}/${entry.slug}`, slug: entry.slug})),
        ...rankingPages.map((page) => ({kind: "ranking" as const, title: page.headline || page.title, href: `${RANKING_CANONICAL_BASE_PATH}/${page.slug}`, slug: page.slug, searches: page.searchIntents})),
        ...locationPages.map((page) => ({kind: "location" as const, title: `Animals in ${page.name}`, href: `/locations/${page.slug}`, slug: page.slug})),
        ...blogPosts.map((post) => ({kind: "blog" as const, title: post.title, href: `/blog/${post.slug}`, slug: post.slug}))
    ];
}
