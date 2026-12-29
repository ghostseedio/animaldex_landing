"use client";

import type {ComponentType} from "react";
import Image from "next/image";
import IdentityKindChip from "@/app/[locale]/(composited)/animals/identity-kind-chip";
import IntentCtaCard from "@/app/[locale]/(composited)/_components/intent-cta-card";
import RelatedSpeciesSection from "@/app/[locale]/(composited)/animals/[slug]/related-species-section";
import NativeRangeMapView from "@/app/[locale]/(composited)/animals/[slug]/native-range-map-view";
import SpeciesAnimalPowerGuide from "@/app/[locale]/(composited)/animals/[slug]/species-animal-power-guide";
import SpeciesArkAlone from "@/app/[locale]/(composited)/animals/[slug]/species-ark-alone";
import SpeciesArkCount from "@/app/[locale]/(composited)/animals/[slug]/species-ark-count";
import SpeciesArkLost from "@/app/[locale]/(composited)/animals/[slug]/species-ark-lost";
import SpeciesAskAnimalDex from "@/app/[locale]/(composited)/animals/[slug]/species-ask-animaldex";
import SpeciesAtAGlanceCard from "@/app/[locale]/(composited)/animals/[slug]/species-at-a-glance";
import SpeciesCardRow from "@/app/[locale]/(composited)/animals/[slug]/species-card-row";
import SpeciesCompareCards from "@/app/[locale]/(composited)/animals/[slug]/species-compare-cards";
import SpeciesDetailTabs from "@/app/[locale]/(composited)/animals/[slug]/species-detail-tabs";
import SpeciesEncyclopediaAnalytics from "@/app/[locale]/(composited)/animals/[slug]/species-encyclopedia-analytics";
import SpeciesEncyclopediaNav from "@/app/[locale]/(composited)/animals/[slug]/species-encyclopedia-nav";
import SpeciesPlaces from "@/app/[locale]/(composited)/animals/[slug]/species-places";
import SpeciesQuickFacts from "@/app/[locale]/(composited)/animals/[slug]/species-quick-facts";
import SpeciesRankingsSection from "@/app/[locale]/(composited)/animals/[slug]/species-rankings-section";
import SpeciesStoryMediaSection, {StoryPlayer, StoryVideo} from "@/app/[locale]/(composited)/animals/[slug]/species-story-media";
import SpeciesTalkOnArrival from "@/app/[locale]/(composited)/animals/[slug]/species-talk-on-arrival";
import SpeciesUnderstandGuide from "@/app/[locale]/(composited)/animals/[slug]/species-understand-guide";
import AnimalStatsPanel from "@/components/animal-detail/animal-stats-panel";
import AnimalStoryCard from "@/components/animal-detail/animal-story-card";
import SpeciesPlayPower from "@/components/animal-detail/species-play/species-play-power";
import SpeciesPowerOwnership from "@/components/animal-detail/species-play/species-power-ownership";
import SpeciesStatMeters from "@/components/animal-detail/species-stat-meters";
import SystemDynamicsSection from "@/components/animal-detail/system-dynamics/system-dynamics-section";
import {AskSubjectBridge} from "@/components/ask-animaldex/ask-animaldex-provider";
import {AppDownloadLink} from "@/components/store/store-link";

/**
 * Every part of the species page that the browser draws, behind one module.
 *
 * Two things made the page heavy. Each client module a server component names costs it one more line, about 1.3 KB on
 * the live site (the module's number and the name of every script file of the page), and this page named twenty-one.
 * And whatever markup a server component writes is in the page twice, as HTML and as React's own copy, while of a part
 * drawn here only its props are repeated. So the page names this one module and hands each part its words.
 *
 * All of it is still server-rendered: every word is in the HTML. Server files use the parts through
 * species-client-parts.tsx, never from here.
 */
const PARTS = {
    AnimalStatsPanel,
    AnimalStoryCard,
    AppDownloadLink,
    AskSubjectBridge,
    IdentityKindChip,
    Image,
    IntentCtaCard,
    NativeRangeMapView,
    RelatedSpeciesSection,
    SpeciesAnimalPowerGuide,
    SpeciesArkAlone,
    SpeciesArkCount,
    SpeciesArkLost,
    SpeciesAskAnimalDex,
    SpeciesAtAGlanceCard,
    SpeciesCardRow,
    SpeciesCompareCards,
    SpeciesDetailTabs,
    SpeciesEncyclopediaAnalytics,
    SpeciesEncyclopediaNav,
    SpeciesPlaces,
    SpeciesPlayPower,
    SpeciesPowerOwnership,
    SpeciesQuickFacts,
    SpeciesRankingsSection,
    SpeciesStatMeters,
    SpeciesStoryMediaSection,
    SpeciesTalkOnArrival,
    SpeciesUnderstandGuide,
    StoryPlayer,
    StoryVideo,
    SystemDynamicsSection
};

export type SpeciesParts = typeof PARTS;

export default function SpeciesIsland({is, ...props}: {is: keyof SpeciesParts} & Record<string, unknown>) {
    const Part = PARTS[is] as ComponentType<Record<string, unknown>>;
    return <Part {...props} />;
}
