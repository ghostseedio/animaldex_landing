import React from "react";
import {heartFill} from "@/lib/heart-numbers";

/** The life tag's and its sheet's small hearts (♥): whole, half, and faint for the lost ones. `held` 2.5 is two and a half. */
export function ArkHeartGlyphs({held, max, label, className = ""}: {held: number; max: number; label: string; className?: string}) {
    return (
        <span className={`tracking-[1px] text-[#ff6b7a] ${className}`.trim()} role="img" aria-label={label}>
            {Array.from({length: Math.max(max, Math.ceil(held))}, (_, i) => {
                const fill = heartFill(i, held);
                return fill === "half" ? (
                    <span key={i} className="relative inline-block text-white/25" data-heart="half">
                        ♥<span className="absolute inset-y-0 start-0 w-1/2 overflow-hidden text-[#ff6b7a]">♥</span>
                    </span>
                ) : <span key={i} className={fill === "full" ? undefined : "text-white/25"}>♥</span>;
            })}
        </span>
    );
}
