"use client";

/** The visitor chat over the whole screen: phones, small windows and Ark Lite. */
export default function ArkTalkSheet({children, label}: {children: React.ReactNode; label: string}) {
    return (
        <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-[70] flex h-[100dvh] flex-col bg-canvas-950" data-testid="ark-talk-sheet">
            {children}
        </div>
    );
}
