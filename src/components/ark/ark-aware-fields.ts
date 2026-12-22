"use client";

/**
 * ARK-AWARE, the chat request's pointing fields (SPEC section 2; the store is `ark-aware-store.ts`). Loaded with the chat, never with the
 * Ark's page.
 */

import {awareTapOf} from "@/lib/ark-aware";
import {visibleAnimals, type VisibleAnimal} from "@/lib/ark-aware-view";
import {awareNow, noteAwareOrder, noteAwareTap, type AwareSceneSource} from "@/components/ark/ark-aware-store";
import {arkTalkNow} from "@/components/ark/ark-talk-store";

/**
 * The fields an own-card chat request carries while the Ark scene is on screen: `visible_animals` (at most 12, in view, nearest first,
 * never the person's own animal) and, once, `tapped_animal_id` after a tap on an animal. Nothing: no scene, or nothing in view.
 * `ownId`: the person's own animal's id, when known (its distance is where the others are measured from).
 */
export function awareRequestFields(options: {ownId?: string | null} = {}): {visible_animals?: VisibleAnimal[]; tapped_animal_id?: string; order_act?: string} {
    const now = awareNow();
    // (The scene the Ark's own chat panel sits over is the page's stage: `ark-talk-store.ts`.)
    const scene = (now.scene ?? now.focus?.scene ?? arkTalkNow().stage?.scene ?? null) as AwareSceneSource | null;
    let handle: ReturnType<AwareSceneSource> = null;
    try {
        handle = scene ? scene() : null;
    } catch {
        handle = null;
    }
    const ownId = options.ownId ?? now.chat?.animalId ?? now.focus?.animalId ?? null;
    const animals = handle
        ? visibleAnimals(handle, {ownId, viewSize: typeof window !== "undefined" ? {width: window.innerWidth, height: window.innerHeight} : undefined})
        : [];
    const tapped = awareTapOf(now.tap, Date.now());
    // The tapped animal goes with this message only.
    if (now.tap) noteAwareTap(null);
    // AWARE-FIX: the order chip's act, once (a chip is the message it sends, sent at once).
    const orderAct = now.order && Date.now() - now.order.at <= 30_000 ? now.order.act : null;
    if (now.order) noteAwareOrder(null);
    return {...(animals.length > 0 ? {visible_animals: animals} : {}), ...(tapped ? {tapped_animal_id: tapped} : {}), ...(orderAct ? {order_act: orderAct} : {})};
}
