"use client";

/**
 * The "Try asking" ideas by the message bar of the person's own Ark animal (lane ORDER-HINTS, 2026-12-19; iOS `AnimalChatOrderHints`;
 * model and rules `ark-order-hints.ts`). Two or three quiet chips, each an order this very animal could be given today, in the reader's
 * language, under the same small heading the @mention ideas use. A tap sends the words as a normal message; the chat's own flow does the rest.
 */

import type {ArkOrderIdea} from "@/lib/ark-order-hints";

export default function OrderHintsRow({title, hints, onPick}: {title: string; hints: readonly ArkOrderIdea[]; onPick: (hint: ArkOrderIdea) => void}) {
    return (
        <div className="mb-2 px-2" data-testid="order-hints">
            <p role="heading" aria-level={3} className="mb-1.5 text-[11px] font-semibold leading-4 text-white/45">{title}</p>
            <div className="flex flex-wrap gap-2">
                {hints.map((hint) => (
                    <button
                        key={hint.id}
                        type="button"
                        onClick={() => onPick(hint)}
                        className="min-h-8 rounded-full bg-white/[0.05] px-2.5 py-1 text-left text-[12px] font-semibold leading-4 text-white transition-colors hover:bg-white/10 active:bg-white/[0.14]"
                        data-testid={`order-hint-${hint.id}`}
                    >
                        {hint.words}
                    </button>
                ))}
            </div>
        </div>
    );
}
