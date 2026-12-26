"use client";

import React, {useEffect, useState} from "react";
import ArkExplainerBody from "@/components/survival/ark-explainer-body";
import SurvivalPanel from "@/components/survival/survival-panel";
import {decodeSurvivalCard} from "@/lib/survival";
import cards from "./cards.json";

export default function SurvivalGallery() {
    const [query, setQuery] = useState<URLSearchParams | null>(null);
    useEffect(() => setQuery(new URLSearchParams(window.location.search)), []);
    if (!query) return null;
    const look = query.get("look") ?? "wild";
    const locale = query.get("locale") ?? "en";
    const variant = query.get("variant") === "ark" ? "ark" : "card";
    if (look === "explainer") return <ArkExplainerBody locale={locale} onClose={() => undefined} />;
    const card = decodeSurvivalCard((cards as Record<string, unknown>)[look]);
    if (!card) return <p>No such look</p>;
    return (
        <div className="fixed inset-0 z-[90] overflow-y-auto bg-[#090909]">
            <div className={variant === "ark" ? "fixed inset-x-0 bottom-0 max-h-[60svh] overflow-y-auto border-t border-white/10 bg-canvas-950 px-4 py-3 md:px-8" : "mx-auto max-w-2xl pb-28"}>
                <SurvivalPanel card={card} captureId={String((cards as Record<string, {capture_id?: string}>)[look]?.capture_id)} animalId="00000005-0000-0000-0000-000000000001" name="Red Fox" slug="red-fox" locale={locale} variant={variant} onTalk={() => undefined} onChanged={() => undefined} onTrial={() => undefined} onHeart={() => undefined} economy={query.get("economy") !== "0"} />
            </div>
        </div>
    );
}
