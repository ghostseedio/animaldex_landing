"use client";

/**
 * Whether this reader is shown the way to talk to other people's Ark animals:
 * the public switch, or, for a signed-in reader while it is off, the tester
 * list (`/api/ark/talk/access`, asked once per tab). Signed out, nothing more
 * is read than the switch.
 */

import {useEffect, useState} from "react";
import {loadAppFeatureFlag} from "@/components/use-app-feature-flag";
import {ARK_TALK_FLAG} from "@/lib/ark-talk";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";

let cache: Promise<boolean> | null = null;

export function loadArkTalkOn(): Promise<boolean> {
    cache ??= loadAppFeatureFlag(ARK_TALK_FLAG).then(async (on) => {
        if (on || !requestHasSupabaseAuthCookie(document.cookie)) return on;
        const response = await fetch("/api/ark/talk/access", {headers: {Accept: "application/json"}, cache: "no-store"});
        return response.ok && ((await response.json()) as {on?: unknown}).on === true;
    }).catch(() => {
        cache = null;
        return false;
    });
    return cache;
}

export function useArkTalkOn(): boolean {
    const [on, setOn] = useState(false);
    useEffect(() => {
        let gone = false;
        void loadArkTalkOn().then((value) => {
            if (!gone) setOn(value);
        });
        return () => {
            gone = true;
        };
    }, []);
    return on;
}
