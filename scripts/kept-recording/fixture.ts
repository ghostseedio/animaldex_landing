// Local recording only (not shipped): the made-up snapshot, one wild, one house, one farm, one zoo animal.
import {decodeArkSnapshot} from "@/ark-scene";
import base from "@/ark-scene/fixtures/snapshot-v2.json";
import type {ArkSnapshot} from "@/ark-scene/types";

export const USER = "00000000-0000-4000-8000-00000000000a";
export const CAST = {
    wild: {id: "", slug: "plains-zebra", name: "Zebra", area: null as string | null, enclosure: null as string | null},
    house: {id: "00000000-0000-4000-8000-0000000000c1", slug: "domestic-cat", name: "Cat", area: "house", enclosure: null as string | null},
    farm: {id: "00000000-0000-4000-8000-0000000000c2", slug: "domestic-chicken", name: "Chicken", area: "farm", enclosure: null as string | null},
    zoo: {id: "00000000-0000-4000-8000-0000000000c3", slug: "meerkat", name: "Meerkat", area: "zoo", enclosure: "small_mammals-1" as string | null}
};

export function fixture(): ArkSnapshot {
    const snap = decodeArkSnapshot(base as never) as ArkSnapshot;
    const like = snap.animals[0];
    const zebra = snap.animals.find((a) => a.model_slug === "plains-zebra")!;
    CAST.wild.id = zebra.id;
    const extra = [CAST.house, CAST.farm, CAST.zoo].map((c, i) => ({...like, id: c.id, model_slug: c.slug, name: c.name, species_profile_id: c.id, area: c.area, enclosure: c.enclosure, scientific_name: ["Felis catus", "Gallus gallus domesticus", "Suricata suricatta"][i], activity: undefined, sociality: undefined, slot: i, slot_rank: 0, mine: true, origin: "arrived", zone: "grassland", island: "town"}));
    return {...snap, animals: [...snap.animals.map((a) => ({...a, island: "wild" as const})), ...(extra as typeof snap.animals)]};
}
