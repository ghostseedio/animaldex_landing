"use client";

/**
 * The one-time Ark explainer on the web's Ark (the apps draw their own): three pictures, few words, once per account,
 * only while `survival_flow` is on for a signed-in reader. Its body and words are loaded only then, so /ark's first
 * JavaScript stays as it was.
 */

import React, {lazy, Suspense, useEffect, useState} from "react";
import {readSurvivalConfig} from "@/components/survival/survival-config";

const Body = lazy(() => import("@/components/survival/ark-explainer-body"));

export default function ArkExplainer({locale}: {locale: string}) {
    const [show, setShow] = useState(false);
    useEffect(() => {
        let off = false;
        void readSurvivalConfig().then((config) => {
            if (!off && config.flow && !config.explainerSeen) setShow(true);
        });
        return () => {
            off = true;
        };
    }, []);
    if (!show) return null;
    return (
        <Suspense fallback={null}>
            <Body
                locale={locale}
                onClose={() => {
                    setShow(false);
                    void fetch("/api/survival/config", {method: "POST"}).catch(() => undefined);
                }}
            />
        </Suspense>
    );
}
