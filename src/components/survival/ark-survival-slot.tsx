"use client";

/**
 * The Survival panel in the web Ark's animal panel, for the reader's own animal while `survival_flow` is on: it takes
 * the place of the life rows (`children`), which stay while the card is unread.
 */

import React from "react";
import SurvivalPanel from "@/components/survival/survival-panel";
import {useSurvivalCard} from "@/components/survival/use-survival-card";

export default function ArkSurvivalSlot({captureId, animalId, name, slug, locale, onTalk, children}: {captureId: string; animalId: string; name: string; slug: string | null; locale: string; onTalk: (() => void) | null; children: React.ReactNode}) {
    const {card, reload} = useSurvivalCard(captureId);
    if (!card) return <>{children}</>;
    return (
        <div className="max-h-[42svh] overflow-y-auto overscroll-contain md:max-h-none">
            <SurvivalPanel card={card} captureId={captureId} animalId={animalId} name={name} slug={slug} locale={locale} variant="ark" onTalk={onTalk} onChanged={reload} />
        </div>
    );
}
