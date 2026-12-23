"use client";

import {useEffect, useState} from "react";
import {useSurvivalOn} from "@/components/survival/survival-config";
import {arkZooUpkeepRow, type ArkZooUpkeepSummary} from "@/lib/ark-capture-place";
import type {ProfileStatsInfoWords} from "@/lib/profile-stats-info";

/**
 * Profile's "In the Ark" row (C34-UPKEEPUI): "Zoo upkeep: 3 animals · next due Dec 16", under the Alive / Gone chips: how
 * many of the owner's living zoo animals cost upkeep and the earliest date, from S7. Hidden for Pro, none, or without S7
 * (the summary is null). The date is the reader's own day: the server renders it in UTC first, then the browser says it
 * in its own time zone (so a server in another zone never moves it a day).
 */
export default function ArkZooUpkeepRow({summary, words, locale}: {summary: ArkZooUpkeepSummary; words: Pick<ProfileStatsInfoWords, "zooUpkeep" | "zooUpkeepNext">; locale: string}) {
    const [local, setLocal] = useState(false);
    useEffect(() => setLocal(true), []);
    const economy = useSurvivalOn(true, "economy");
    const text = arkZooUpkeepRow(summary, words, locale, local ? undefined : "UTC");
    if (!text || economy) return null;
    return <p className="mt-3 text-[13px] font-semibold leading-5 text-white/70" data-testid="profile-zoo-upkeep">{text}</p>;
}
