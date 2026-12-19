"use client";

/**
 * ARK-PERIL P4 (CONTRACT-PERIL.md section 12; lane PERIL-2): "Danger and home" in the Ark focus panel, for the reader's own animal
 * (iOS `ArkFocusPerilSection`): its self-reliance meter (from their lesson practice), danger now, the food where it lives, and the homes
 * it fled and went back to. Every word is the server's (`ark_peril_focus_v1`); nothing is drawn while perils are off for this person
 * or the read fails.
 */

import {useEffect, useState} from "react";
import {FocusRow, FocusSection, FOCUS_NEON} from "@/components/ark/ark-focus-parts";
import {browserCardRpc} from "@/lib/ark-cards/reads";
import {decodeArkPerilFocus, type ArkPerilFocus} from "@/lib/ark-peril-focus";

const TINT = {alert: "#FFD27A", good: FOCUS_NEON, neutral: undefined} as const;

export default function ArkFocusPeril({captureId, locale}: {captureId: string; locale: string}) {
    const [focus, setFocus] = useState<ArkPerilFocus | null>(null);
    useEffect(() => {
        let cancelled = false;
        setFocus(null);
        void (async () => {
            try {
                const rpc = await browserCardRpc();
                if (!rpc) return;
                const {data, error} = await rpc("ark_peril_focus_v1", {p_capture: captureId.toLowerCase(), p_locale: locale});
                if (!cancelled && !error) setFocus(decodeArkPerilFocus(data));
            } catch {
                // (A nicety: nothing drawn.)
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [captureId, locale]);
    if (!focus) return null;
    return (
        <FocusSection title={focus.title} testId="ark-focus-peril">
            <div className="flex flex-col gap-1.5" role="group" aria-label={`${focus.meter.label}. ${focus.meter.hint}`}>
                <p className="text-[15px] font-semibold leading-5 text-white">{focus.meter.label}</p>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                    <div className="h-full rounded-full" style={{width: `${focus.meter.value}%`, backgroundColor: FOCUS_NEON}} />
                </div>
                {focus.meter.hint ? <p className="text-[13px] leading-[18px] text-white/65">{focus.meter.hint}</p> : null}
            </div>
            {focus.rows.map((row) => <FocusRow key={`${row.icon}|${row.text}`} icon={row.icon} text={row.text} tint={TINT[row.tone]} />)}
        </FocusSection>
    );
}
