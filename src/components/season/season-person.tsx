"use client";

/** Whose animal it is: their picture and their username, and a way to their page. Only where the server names somebody (lib/season.ts, `SeasonPerson`). */

import {useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {PRESS, SECOND, TYPE} from "@/components/season/season-parts";
import {seasonHandle, type SeasonPerson} from "@/lib/season";

export default function SeasonPersonLink({who, them = null, isLarge = true, className = "", testId}: {
    who: SeasonPerson;
    /** "You", where it is whoever looks. */
    them?: string | null;
    isLarge?: boolean;
    className?: string;
    testId: string;
}) {
    return (
        <Link href={`/u/${encodeURIComponent(who.username)}`} className={`flex max-w-full items-center gap-2 px-2 ${isLarge ? "min-h-11" : "min-h-9"} ${PRESS} ${className}`} data-testid={testId}>
            <Face name={who.username} picture={who.picture} size={isLarge ? 32 : 22} />
            <bdi className={`truncate ${isLarge ? TYPE.callout : TYPE.caption} ${them ? "text-white" : SECOND}`}>{them ?? seasonHandle(who)}</bdi>
        </Link>
    );
}

function Face({name, picture, size}: {name: string; picture: string | null; size: number}) {
    const [isBroken, setIsBroken] = useState(false);
    return (
        <span aria-hidden="true" className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#252D28] font-bold text-white ring-1 ring-white/10" style={{width: size, height: size, fontSize: size * 0.42}}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {picture && !isBroken ? <img src={picture} alt="" className="h-full w-full object-cover" onError={() => setIsBroken(true)} /> : name.slice(0, 1).toUpperCase()}
        </span>
    );
}
