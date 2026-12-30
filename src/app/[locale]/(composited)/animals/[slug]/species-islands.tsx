"use client";

import type {ComponentType} from "react";
import Image from "next/image";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import NativeRangeMapView from "@/app/[locale]/(composited)/animals/[slug]/native-range-map-view";
import SpeciesAnimalPowerGuide from "@/app/[locale]/(composited)/animals/[slug]/species-animal-power-guide";
import SpeciesArkAlone from "@/app/[locale]/(composited)/animals/[slug]/species-ark-alone";
import SpeciesArkCount from "@/app/[locale]/(composited)/animals/[slug]/species-ark-count";
import SpeciesArkLost from "@/app/[locale]/(composited)/animals/[slug]/species-ark-lost";
import SpeciesAskAnimalDex from "@/app/[locale]/(composited)/animals/[slug]/species-ask-animaldex";
import SpeciesAtAGlanceCard from "@/app/[locale]/(composited)/animals/[slug]/species-at-a-glance";
import SpeciesDetailTabs from "@/app/[locale]/(composited)/animals/[slug]/species-detail-tabs";
import SpeciesEncyclopediaAnalytics from "@/app/[locale]/(composited)/animals/[slug]/species-encyclopedia-analytics";
import SpeciesEncyclopediaNav from "@/app/[locale]/(composited)/animals/[slug]/species-encyclopedia-nav";
import SpeciesLinkList from "@/app/[locale]/(composited)/animals/[slug]/species-link-list";
import SpeciesPlaces from "@/app/[locale]/(composited)/animals/[slug]/species-places";
import SpeciesRankingsSection from "@/app/[locale]/(composited)/animals/[slug]/species-rankings-section";
import SpeciesStory from "@/app/[locale]/(composited)/animals/[slug]/species-story";
import SpeciesTrialScene, {StoryPlayer, StoryVideo} from "@/app/[locale]/(composited)/animals/[slug]/species-story-media";
import SpeciesTalkOnArrival from "@/app/[locale]/(composited)/animals/[slug]/species-talk-on-arrival";
import SpeciesUnderstandGuide from "@/app/[locale]/(composited)/animals/[slug]/species-understand-guide";
import AnimalStatsPanel from "@/components/animal-detail/animal-stats-panel";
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
    AppDownloadLink,
    AskSubjectBridge,
    Image,
    NativeRangeMapView,
    SpeciesAnimalPowerGuide,
    SpeciesArkAlone,
    SpeciesArkCount,
    SpeciesArkLost,
    SpeciesAskAnimalDex,
    SpeciesAtAGlanceCard,
    SpeciesDetailTabs,
    SpeciesEncyclopediaAnalytics,
    SpeciesEncyclopediaNav,
    SpeciesLinkList,
    SpeciesPlaces,
    SpeciesPlayPower,
    SpeciesPowerOwnership,
    SpeciesRankingsSection,
    SpeciesStatMeters,
    SpeciesStory,
    SpeciesTrialScene,
    SpeciesTalkOnArrival,
    SpeciesUnderstandGuide,
    StoreLinks,
    StoryPlayer,
    StoryVideo,
    SystemDynamicsSection
};

export type SpeciesParts = typeof PARTS;

export default function SpeciesIsland({is, ...props}: {is: keyof SpeciesParts} & Record<string, unknown>) {
    const Part = PARTS[is] as ComponentType<Record<string, unknown>>;
    return <Part {...props} />;
}
