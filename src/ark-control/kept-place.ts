/**
 * Where a kept animal is drawn on the town (the page's own placement, `placement.ts`) and what really holds it there: its
 * room, its display, its fenced ground (a garden, a yard, a paddock, a run), its enclosure's pen, else the few metres its
 * day keeps to. For the room's kept orders (`kept-orders.ts`); the server's only (it pulls the town's plan).
 */
import type {KeptPlace} from "@/ark-control/kept-orders";
import type {KeptAnimal} from "@/ark-control/room";
import {zooEnclosureFor} from "@/ark-control/zoo-pens";
import type {Terrain} from "@/ark-control/terrain";
import {townAreas} from "@/ark-scene/islands/town/areas";
import {inBox} from "@/ark-scene/islands/town/geom";
import {placeTownAnimals} from "@/ark-scene/islands/town/placement";
import type {ArkAnimal} from "@/ark-scene/types";

/**
 * The town's spots, built once a process, the first time a kept animal is placed: every tree, log, lamp and building of it, 0.35 s of
 * work on a fast computer. The server does it before it lets anyone in (`server.mts`). Left to the first order for a kept animal, that
 * person waited for it, on the live server's half a processor, and both rooms stood still.
 */
export function buildTownSpots(): number {
    return townAreas().spots.length;
}

/** It as the page's list has it. */
const listed = (k: KeptAnimal): ArkAnimal => ({id: k.id, species_profile_id: k.speciesProfileId ?? "", name: "", scientific_name: null, model_slug: k.slug, zone: k.zone, area: k.area, enclosure: k.enclosure, container: k.container ?? null, origin: k.origin ?? "arrived", slot: k.slot, slot_rank: k.slotRank}) as unknown as ArkAnimal;

export function townKeptPlace(terrain: Terrain, k: KeptAnimal): KeptPlace | null {
    if (terrain.island !== "town" || k.area === null) return null;
    // (A zoo resident among the enclosures the whole town has open, the ground's own: from its own enclosure alone the zoo is laid
    // out otherwise, and a jaguar and the small geese stood on other plots than their pens, where no order could begin.)
    // (Its own with them: one that opened after this ground was made is drawn all the same.)
    const own = k.area === "zoo" && terrain.open?.length ? zooEnclosureFor(terrain, {model_slug: k.slug, enclosure: k.enclosure, area: k.area}) : null;
    const open = own ? (terrain.open!.includes(own) ? terrain.open! : [...terrain.open!, own]) : undefined;
    const placed = placeTownAnimals([listed(k)], open);
    const at = placed.places.get(k.id);
    const info = placed.town.get(k.id);
    if (!at || !info) return null;
    const x = at.x, z = at.z;
    const disc = (r: number) => (px: number, pz: number) => Math.hypot(px - x, pz - z) <= r;
    const reachOf = (b: {w: number; d: number}) => Math.hypot(b.w, b.d);
    const y = info.room ? info.room.room.floor : at.ground;
    // (In a tank, a cage or a vivarium: it stays in it; only what it can do where it is.)
    if (info.display) return {x, y, z, reach: 1, bound: "display", keep: disc(0.35)};
    if (info.room) {
        const floor = info.room.room.free;
        return {x, y, z, reach: reachOf(floor), bound: "room", keep: (px, pz) => inBox(floor, px, pz)};
    }
    if (info.pen) {
        const pen = info.pen, margin = info.penMargin ?? 0;
        return {x, y, z, reach: reachOf(pen), bound: "fenced", keep: (px, pz) => inBox(pen, px, pz, -Math.max(margin - 0.1, 0))};
    }
    // (A zoo resident: its pen in the terrain is its wall, `rules.ts`.)
    if (info.enclosure) return {x, y, z, reach: 60, bound: "enclosure", keep: () => true};
    const range = Math.max(info.range, 1);
    return {x, y, z, reach: range + 1, bound: "nearby", keep: disc(range)};
}

/**
 * Where the page draws an animal that lives free on the town's island (a duck on its pond, a sparrow on a roof), or null.
 * For an order to one the positions atlas has no home for there.
 */
export function townFreePlace(terrain: Terrain, k: KeptAnimal): {x: number; y: number; z: number} | null {
    if (terrain.island !== "town" || k.area !== null) return null;
    const at = placeTownAnimals([listed(k)]).places.get(k.id);
    return at ? {x: at.x, y: at.ground, z: at.z} : null;
}
