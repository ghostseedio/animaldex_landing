import type {ComponentProps} from "react";
import SpeciesIsland, {type SpeciesParts} from "@/app/[locale]/(composited)/animals/[slug]/species-islands";

/**
 * The parts of the species page that the browser draws, as the page's server files use them. Each one is the part of
 * the same name in species-islands.tsx; that file says why they all go through one module.
 */
function part<Name extends keyof SpeciesParts>(name: Name) {
    return function SpeciesPart(props: ComponentProps<SpeciesParts[Name]>) {
        return <SpeciesIsland {...(props as Record<string, unknown>)} is={name} />;
    };
}

export const AnimalStatsPanel = part("AnimalStatsPanel");
export const AnimalStoryCard = part("AnimalStoryCard");
export const AppDownloadLink = part("AppDownloadLink");
export const AskSubjectBridge = part("AskSubjectBridge");
export const IdentityKindChip = part("IdentityKindChip");
export const Image = part("Image");
export const IntentCtaCard = part("IntentCtaCard");
export const NativeRangeMapView = part("NativeRangeMapView");
export const RelatedSpeciesSection = part("RelatedSpeciesSection");
export const SpeciesAnimalPowerGuide = part("SpeciesAnimalPowerGuide");
export const SpeciesArkAlone = part("SpeciesArkAlone");
export const SpeciesArkCount = part("SpeciesArkCount");
export const SpeciesArkLost = part("SpeciesArkLost");
export const SpeciesAskAnimalDex = part("SpeciesAskAnimalDex");
export const SpeciesAtAGlanceCard = part("SpeciesAtAGlanceCard");
export const SpeciesCardRow = part("SpeciesCardRow");
export const SpeciesCompareCards = part("SpeciesCompareCards");
export const SpeciesDetailTabs = part("SpeciesDetailTabs");
export const SpeciesEncyclopediaAnalytics = part("SpeciesEncyclopediaAnalytics");
export const SpeciesEncyclopediaNav = part("SpeciesEncyclopediaNav");
export const SpeciesPlaces = part("SpeciesPlaces");
export const SpeciesPlayPower = part("SpeciesPlayPower");
export const SpeciesPowerOwnership = part("SpeciesPowerOwnership");
export const SpeciesQuickFacts = part("SpeciesQuickFacts");
export const SpeciesRankingsSection = part("SpeciesRankingsSection");
export const SpeciesStatMeters = part("SpeciesStatMeters");
export const SpeciesStoryMediaSection = part("SpeciesStoryMediaSection");
export const SpeciesTalkOnArrival = part("SpeciesTalkOnArrival");
export const SpeciesUnderstandGuide = part("SpeciesUnderstandGuide");
export const StoryPlayer = part("StoryPlayer");
export const StoryVideo = part("StoryVideo");
export const SystemDynamicsSection = part("SystemDynamicsSection");
