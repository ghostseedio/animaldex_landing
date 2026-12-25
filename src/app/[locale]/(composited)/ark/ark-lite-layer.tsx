"use client";

import {useEffect, useRef} from "react";
import type {ArkSnapshot} from "@/ark-scene/types";
import type {ArkLiteHandle} from "@/ark-scene/lite/lite-view";
import type {ArkFounders} from "@/lib/ark-founders";
import type {ArkWords} from "@/lib/ark-words";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import {ARK_POSTER} from "@/lib/ark-poster";

/**
 * Ark Lite on /ark (decisions 358 and 359, `lib/ark-lite.ts`): the same page as the apps' embed
 * (`ark-scene/lite/lite-view.ts`), over the world, with its own "Latest on the Ark" from the server's record and who
 * brought each animal (the founders read). Its code is fetched only when shown.
 */
export default function ArkLiteLayer({snapshot, hearts, words, locale, linkLocale, talk, ready3d, onOpen3d, eventsUrl, founders, phone}: {
    snapshot: ArkSnapshot | null;
    hearts: Record<string, number> | null;
    words: ArkWords;
    locale: string;
    linkLocale: string | null;
    talk: {a: string; an: string};
    ready3d: boolean;
    onOpen3d: () => void;
    eventsUrl: string | null;
    founders: ArkFounders;
    /** A phone (D2): "Open the 3D Ark" warns first, until "Open anyway" (the warning is Lite's own code). */
    phone?: () => boolean;
}) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const liteRef = useRef<ArkLiteHandle | null>(null);
    const latest = useRef({snapshot, hearts, words, locale, ready3d, onOpen3d, founders, phone});
    latest.current = {snapshot, hearts, words, locale, ready3d, onOpen3d, founders, phone};

    useEffect(() => {
        const host = hostRef.current;
        if (!host) return;
        let disposed = false;
        void import("@/ark-scene/lite/lite-view").then(({mountArkLite}) => {
            if (disposed) return;
            const now = latest.current;
            const lite = mountArkLite(host, {
                words: now.words as unknown as Record<string, unknown>,
                locale: now.locale,
                iconUrl: arkNamedIconUrl,
                posterUrl: ARK_POSTER.tall,
                linkLocale,
                talk,
                eventsUrl,
                // The ripple (C34-ARKLITE): with the record's read (not a fixture), its own read and the Lesson's.
                rippleUrl: eventsUrl ? "/api/ark/ripple" : null,
                cardUrl: "/api/ark/species-card",
                endangeredUrl: linkLocale && linkLocale !== "en" ? `/${linkLocale}/ark/endangered` : "/ark/endangered",
                onOpen3d: () => latest.current.onOpen3d(),
                phone: () => latest.current.phone?.() ?? false
            });
            liteRef.current = lite;
            // Every Talk in Lite opens the Ark's one chat panel, never a page of its own (the animals' own chats, ark_talk_others,
            // only add a Talk on other people's rows, once the switch is read: Lite never waits for it).
            void import("@/components/ark/ark-talk-lite")
                .then(async (module) => {
                    if (disposed) return;
                    lite.setOnTalk(module.arkLiteTalk, false);
                    const others = await module.arkLiteTalksToOthers();
                    if (!disposed && others) lite.setOnTalk(module.arkLiteTalk, true);
                })
                .catch(() => undefined);
            lite.setFounders(now.founders);
            if (now.snapshot) lite.update(now.snapshot);
            lite.setHearts(now.hearts);
            lite.set3dReady(now.ready3d);
        });
        return () => {
            disposed = true;
            liteRef.current?.dispose();
            liteRef.current = null;
        };
        // Mounted once; later changes go through the handle below.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (snapshot) liteRef.current?.update(snapshot);
    }, [snapshot]);
    useEffect(() => liteRef.current?.setFounders(founders), [founders]);
    useEffect(() => liteRef.current?.setHearts(hearts), [hearts]);
    useEffect(() => liteRef.current?.set3dReady(ready3d), [ready3d]);

    return <div ref={hostRef} className="absolute inset-0 z-[3]" />;
}
