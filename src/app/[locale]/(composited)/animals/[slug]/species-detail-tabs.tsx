"use client";

import {type ReactNode, useState} from "react";
import {useKept} from "@/app/[locale]/(composited)/_components/use-kept";
import AnimalDetailTabBar, {type AnimalDetailTab} from "@/components/animal-detail/animal-detail-tab-bar";

type SpeciesDetailTabsProps = {
    title: string;
    labels: {story: string; progress: string; play: string};
    learn: ReactNode;
    /**
     * Drawn when its tab is first opened: a radar and a ruler, 16 KB of HTML in every page for a closed tab. Its five
     * numbers are words in the field guide ("Abilities"), so nothing is said only here.
     */
    stats: ReactNode;
    /** Null where the animal has no Trials: the tab is left out. */
    play: ReactNode;
};

const PANEL_ID = "species-panel";

/** The field guide, the numbers and the Trials of the animal: the app's own three views of it. */
export default function SpeciesDetailTabs({title, labels, learn, stats, play}: SpeciesDetailTabsProps) {
    const [picked, pick] = useKept("tab", "learn");
    const [statsOpened, setStatsOpened] = useState(false);
    if (picked === "stats" && !statsOpened) setStatsOpened(true);
    const panels: Partial<Record<AnimalDetailTab, ReactNode>> = {learn, stats: statsOpened ? stats : null, ...(play ? {play} : null)};
    const tabs = Object.keys(panels) as AnimalDetailTab[];
    const activeTab = tabs.find((tab) => tab === picked) ?? "learn";

    return (
        <section id="understand" className="scroll-mt-24">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
                <h2 className="part-title min-w-0 break-words">{title}</h2>
                <AnimalDetailTabBar
                    value={activeTab}
                    onChange={pick}
                    layout="wide"
                    tabs={tabs}
                    labels={{learn: labels.story, stats: labels.progress, play: labels.play}}
                    panelId={PANEL_ID}
                />
            </div>

            {tabs.map((tab) => (
                <div
                    key={tab}
                    id={`${PANEL_ID}-${tab}`}
                    role="tabpanel"
                    aria-labelledby={`${PANEL_ID}-${tab}-tab`}
                    hidden={activeTab !== tab}
                    className="mt-6 min-w-0"
                >
                    {panels[tab]}
                </div>
            ))}
        </section>
    );
}
