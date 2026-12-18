"use client";

/**
 * The generic, server-laid-out card (lane WEB-CARDS; D-replays §6.5): a label, a title, a few lines, a still, actions
 * and a deep link. A friend made, a recap, a legend, a warning that is over all arrive as this, so later variants ship
 * from the server with no web deploy. Every word is the server's (already in the reader's language); the card adds only
 * a shape beside the label (a ring for a friend, a claw for danger), never colour alone. A warning is drawn in the chat
 * and the notifications page only (the web has no push). Unknown shapes draw nothing.
 */

import React, {type CSSProperties} from "react";
import {ArkIcon} from "@/components/ark/ark-card-icons";
import type {ArkStoryCard} from "@/lib/ark-cards/types";

const PANEL: CSSProperties = {borderRadius: "var(--r-panel)", backgroundColor: "var(--ask-panel)", padding: 14};

type LinkLike = React.ComponentType<{href: string; className?: string; children: React.ReactNode; "aria-label"?: string}>;

function PlainLink({href, className, children, ...rest}: {href: string; className?: string; children: React.ReactNode; "aria-label"?: string}) {
    return <a href={href} className={className} {...rest}>{children}</a>;
}

const MARK_ICON = {friend: ArkIcon.friend, danger: ArkIcon.danger, recap: ArkIcon.done, legend: ArkIcon.flag} as const;

export default function ArkStoryCardView({card, label, onSend, link: LinkTag = PlainLink}: {
    card: ArkStoryCard;
    /** The variant's own label from the server ("New friend", "Recap"); null: none. */
    label?: string | null;
    onSend?: ((say: string) => void) | null;
    link?: LinkLike;
}) {
    if (!card.title && card.lines.length === 0 && !card.media) return null;
    const Icon = card.mark ? MARK_ICON[card.mark] : null;
    return (
        <section role="group" aria-label={[label, card.title, ...card.lines].filter(Boolean).join(". ")} className="flex w-full flex-col gap-2" style={PANEL} data-testid="ark-story-card" data-variant={card.variant}>
            {label || Icon ? (
                <p className="m-0 flex items-center gap-1.5 text-[11px] font-bold uppercase leading-4 tracking-[0.1em] text-primary-text-400">
                    {Icon ? <span aria-hidden="true"><Icon size={14} /></span> : null}
                    {label ? <span>{label}</span> : null}
                </p>
            ) : null}
            {card.title ? <p className="m-0 font-display text-[20px] font-extrabold uppercase leading-6 tracking-wide text-white">{card.title}</p> : null}
            {card.media ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={card.media.url} alt="" width={card.media.width} height={card.media.height} loading="lazy" decoding="async" className="block w-full max-w-[360px] object-cover" style={{borderRadius: "var(--r-panel)", aspectRatio: "16 / 10"}} />
            ) : null}
            {card.lines.map((line) => <p key={line} className="m-0 text-[13px] leading-5 text-ink-200">{line}</p>)}
            {card.actions.length ? (
                <div className="flex flex-wrap items-center gap-3">
                    {card.actions.map((action) => (action.say && onSend ? (
                        <button key={action.label} type="button" onClick={() => onSend(action.say!)} className="inline-flex min-h-[44px] items-center rounded-full border border-[rgb(var(--c-primary-text-400))] px-4 text-[13px] font-bold text-primary-text-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">{action.label}</button>
                    ) : action.href ? (
                        <LinkTag key={action.label} href={action.href} className="inline-flex min-h-[44px] items-center gap-1 text-[13px] font-bold text-primary-text-400">{action.label}<ArkIcon.chevron size={12} /></LinkTag>
                    ) : null))}
                </div>
            ) : null}
        </section>
    );
}
