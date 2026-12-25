"use client";

/**
 * The head of the new Talk's chat with one's own animal, as on the phones: back, its name with its lesson under it, New conversation, the
 * three dots. One head for the tab, the Talk page, the Ark's panel and the drawer, at every width. Its hearts and the Ark are reached with
 * "See its card" and the status line in the chat, reading aloud from the menu's Settings.
 */

import type {ReactNode} from "react";
import {AskMenu, MoreIcon, type AskMenuItem} from "@/components/ask-animaldex/ask-messenger";

export const TALK_HEAD_BUTTON = "relative grid h-9 w-9 shrink-0 place-items-center rounded-full text-white transition-colors hover:bg-white/10 active:bg-white/15";

export type TalkHeadBack = {
    label: string;
    onClick: () => void;
    /** `close`: the chat lies over something (the drawer, the Ark's panel) and goes away. */
    icon: "back" | "close";
    /** Another of their animals has written. */
    unread?: boolean;
    /** Not from 1024 px, where the list of chats stands beside the chat. */
    narrowOnly?: boolean;
    /** Set where it opens a menu over the chat. */
    expanded?: boolean;
};

export default function TalkHead({back, name, lesson, tag = null, sign = null, extra = null, fresh, menu, sheet = false}: {
    back: TalkHeadBack;
    name: string;
    lesson: string | null;
    /** The AI tag, where this chat's head carries it. */
    tag?: ReactNode;
    /** The broken heart of an animal that is gone. */
    sign?: ReactNode;
    /** What has no other place in this chat. */
    extra?: ReactNode;
    fresh: {label: string; onClick: () => void; disabled: boolean; icon: ReactNode};
    menu: {label: string; items: AskMenuItem[]};
    /** The drawer: its grabber on a phone. */
    sheet?: boolean;
}) {
    return (
        <header className={`relative flex shrink-0 items-center gap-1 border-b border-white/10 px-2 pb-2 sm:px-3 ${sheet ? "pt-4 lg:pt-2" : "pt-2"}`} data-testid="talk-head">
            {sheet ? <span aria-hidden="true" className="absolute inset-x-0 top-1.5 mx-auto h-1 w-10 rounded-full bg-white/20 lg:hidden" /> : null}
            <button
                type="button"
                onClick={back.onClick}
                aria-label={back.label}
                title={back.label}
                aria-haspopup={back.expanded === undefined ? undefined : "dialog"}
                aria-expanded={back.expanded}
                className={`${TALK_HEAD_BUTTON} ${back.narrowOnly ? "lg:hidden" : ""}`}
                data-testid="talk-head-back"
            >
                <svg viewBox="0 0 20 20" className={`h-[19px] w-[19px] ${back.icon === "back" ? "rtl:-scale-x-100" : ""}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={back.icon === "back" ? "M12.5 4 6.5 10l6 6" : "m5 5 10 10M15 5 5 15"} />
                </svg>
                {back.unread ? <span aria-hidden="true" className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-primary-400 ring-2 ring-canvas-950" data-testid="talk-menu-unread" /> : null}
            </button>
            <div className="min-w-0 flex-1 px-1.5">
                <p className="flex min-w-0 items-center gap-1.5">
                    <bdi className="line-clamp-2 min-w-0 text-[15px] font-semibold leading-5 text-white [overflow-wrap:anywhere]" data-testid="talk-head-name">{name}</bdi>
                    {tag}
                </p>
                {lesson ? <p className="line-clamp-2 text-[12px] leading-4 text-ink-300 [overflow-wrap:anywhere]" data-testid="talk-head-lesson"><bdi>{lesson}</bdi></p> : null}
            </div>
            {sign}
            {extra}
            <button
                type="button"
                onClick={fresh.onClick}
                disabled={fresh.disabled}
                aria-label={fresh.label}
                title={fresh.label}
                className={`${TALK_HEAD_BUTTON} disabled:pointer-events-none disabled:opacity-35`}
                data-testid="chat-new-conversation"
            >
                {fresh.icon}
            </button>
            {menu.items.length > 0 ? (
                <AskMenu label={menu.label} items={menu.items} align="end" buttonClassName={TALK_HEAD_BUTTON}>
                    <MoreIcon />
                </AskMenu>
            ) : null}
        </header>
    );
}
