"use client";

import {useMatchWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {AtIcon} from "@/components/ask-animaldex/mention-flow";

/** The card's second bottom button: quiet, so Talk stays the one that leads (half the width each). */
export function MentionBarButton({onClick, className = ""}: {onClick: () => void; className?: string}) {
    const words = useMatchWords();
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={words.mention}
            className={`inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-control border border-white/12 bg-white/[0.06] px-4 text-[15px] font-black leading-none text-primary-300 transition-colors hover:bg-white/10 active:bg-white/[0.14] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 ${className}`}
            data-testid="card-mention"
        >
            <AtIcon />
            <span className="min-w-0 truncate">{words.mention}</span>
        </button>
    );
}
