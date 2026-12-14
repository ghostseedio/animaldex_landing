"use client";

/**
 * Whether this reader is shown the way to gather their animal's neighbours:
 * the public switch, or, for a signed-in reader while it is off, the tester
 * list (`/api/ark/gathering/access`, asked once per tab). Signed out, nothing
 * more is read than the switch.
 */

import {useEffect, useState} from "react";
import {loadAppFeatureFlag} from "@/components/use-app-feature-flag";
import {ARK_GATHERINGS_FLAG} from "@/lib/ark-gathering";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";

let cache: Promise<boolean> | null = null;

function load(): Promise<boolean> {
    cache ??= loadAppFeatureFlag(ARK_GATHERINGS_FLAG).then(async (on) => {
        if (on || !requestHasSupabaseAuthCookie(document.cookie)) return on;
        const response = await fetch("/api/ark/gathering/access", {headers: {Accept: "application/json"}, cache: "no-store"});
        return response.ok && ((await response.json()) as {on?: unknown}).on === true;
    }).catch(() => {
        cache = null;
        return false;
    });
    return cache;
}

/** `ask` false: nothing is read (not the reader's own animal). */
export function useArkGatheringOn(ask = true): boolean {
    const [on, setOn] = useState(false);
    useEffect(() => {
        if (!ask) return;
        let gone = false;
        void load().then((value) => {
            if (!gone) setOn(value);
        });
        return () => {
            gone = true;
        };
    }, [ask]);
    return ask && on;
}
