"use client";

import Link from "@/app/[locale]/_components/link";
import SeasonSign, {GOLD} from "@/components/season/season-signs";
import type {ArkWeekState} from "@/lib/ark-week/week";
import {withNumber} from "@/lib/season";
import {useAnswer} from "@/lib/use-answer";

export type WeekLinkWords = {/** While none is on. */ quiet: string; watch: string; /** "{n} left · watch it live" */ left: string};

/** The way to the Ark from a page that is drawn once a day: how many are left comes a moment later, and only these words change. */
export default function WeekLink({words, language, className, ...rest}: {words: WeekLinkWords; language: string; className: string; "data-hero-ark-link"?: string}) {
    const week = useAnswer<{state: ArkWeekState; left: number}>("/api/ark/week?only=left");
    const isOn = week?.state === "running" || week?.state === "final";
    return (
        <Link href="/ark" className={className} {...rest}>
            {/* (Gold can't be seen on the green of the main button.) */}
            <SeasonSign name="crown" size={18} className={className.includes("btn-main") ? "" : GOLD} />
            <span className="tabular-nums">{week && isOn ? withNumber(words.left, week.left, language) : week ? words.quiet : words.watch}</span>
        </Link>
    );
}
