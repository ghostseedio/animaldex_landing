import type {ArkAnimal} from "@/ark-scene/types";
import {placeTownAnimals} from "@/ark-scene/islands/town/placement";
import {carerPosts} from "@/ark-scene/islands/town/carer-posts";
import {townSolids, solidDistance} from "@/ark-scene/islands/town/solids";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {inBox} from "@/ark-scene/islands/town/geom";
import {townStreetPosts} from "@/ark-scene/islands/town/render/scenery";
import {townObstacles} from "@/ark-scene/islands/town/obstacles";
/** A town animal for the checks (deterministic ids; the fields placement and the scene read). */
function animal(i: number, slug: string, area: ArkAnimal["area"], zone: string, enclosure: string | null = null, extra: Partial<ArkAnimal> = {}): ArkAnimal {
    return {id: `tb-${String(i).padStart(4, "0")}-${slug}`, species_profile_id: `sp-${slug}`, name: slug, scientific_name: null, model_slug: slug, zone: zone as ArkAnimal["zone"], arrived_at: `2026-11-${String(1 + (i % 9)).padStart(2, "0")}T10:00:00Z`, brought_by: {label: "x", named: false}, mine: false, area, island: "town", enclosure, ...extra} as ArkAnimal;
}

/** Every kind of town animal: pets of each keeping, farm stock, zoo residents of the houses, pools and paddocks, wildlife. */
function townPopulation(): ArkAnimal[] {
    const out: ArkAnimal[] = [];
    let i = 0;
    const home = ["domestic-dog", "domestic-cat", "domestic-rabbit", "guinea-pig", "domestic-chicken", "domestic-duck", "domestic-goose", "domestic-pigeon", "greek-tortoise", "goldfish", "koi", "red-eared-slider", "guppy", "siamese-fighting-fish", "axolotl", "amano-shrimp", "asian-arowana", "budgerigar", "domestic-canary", "cockatiel", "golden-hamster", "central-bearded-dragon", "leopard-gecko", "corn-snake", "ball-python", "tarantula", "domestic-horse", "cow", "domestic-goat", "house-fly"];
    for (let k = 0; k < 4; k++) for (const slug of home) out.push(animal(i++, slug, "house", "farm_garden"));
    for (const slug of ["domestic-chicken", "domestic-horse", "cow", "domestic-sheep", "domestic-goat", "domestic-pig", "domestic-duck", "alpaca"]) for (let k = 0; k < 3; k++) out.push(animal(i++, slug, "farm", "farm_garden"));
    const zoo: Array<[string, string, string]> = [
        ["koi", "river_lake", "aquarium-1"], ["largetooth-sawfish", "coral_reef", "aquarium-1"], ["nurse-shark", "coral_reef", "aquarium-1"], ["dugong", "coral_reef", "aquarium-1"], ["green-sea-turtle", "coral_reef", "aquarium-1"],
        ["moon-jellyfish", "open_ocean", "aquarium-2"], ["ocellaris-clownfish", "coral_reef", "aquarium-2"], ["common-octopus", "coral_reef", "aquarium-2"], ["chocolate-chip-sea-star", "coral_reef", "aquarium-2"], ["arapaima", "river_lake", "aquarium-2"], ["guppy", "river_lake", "aquarium-2"],
        ["saltwater-crocodile", "wetland", "reptile_house-1"], ["reticulated-python", "rainforest", "reptile_house-1"], ["leopard-gecko", "desert", "reptile_house-2"], ["green-iguana", "rainforest", "reptile_house-2"],
        ["red-kneed-tarantula", "rainforest", "insect_house-1"], ["common-raccoon", "woodland", "nocturnal_house-1"], ["western-gorilla", "rainforest", "primate_house-1"], ["common-marmoset", "rainforest", "primate_house-1"],
        ["humboldt-penguin", "polar", "penguin_seal_pools-1"], ["african-lion", "grassland", "big_cats-1"], ["giraffe", "grassland", "savanna_paddocks-1"], ["domestic-donkey", "farm_garden", "childrens_farm-1"]
    ];
    for (const [slug, zone, enclosure] of zoo) for (let k = 0; k < 3; k++) out.push(animal(i++, slug, "zoo", zone, enclosure));
    for (const [slug, zone] of [["mallard", "river_lake"], ["brown-rat", "farm_garden"], ["red-fox", "woodland"], ["european-robin", "farm_garden"], ["peregrine-falcon", "mountains"], ["common-toad", "farm_garden"]] as const) for (let k = 0; k < 3; k++) out.push(animal(i++, slug, null, zone, null, {slot: k, slot_rank: k} as Partial<ArkAnimal>));
    return out;
}
const plan = townPlan();
const animals = townPopulation();
const placed = placeTownAnimals(animals);
const kept: any[] = [];
placed.town.forEach((place: any, id: string) => { const at = placed.places.get(id); if (at && (place.area === "house" || place.area === "farm" || place.area === "zoo")) kept.push({id, place, x: at.x, z: at.z}); });
const posts = carerPosts(kept, new Map());
const solids = townSolids([], plan);
const props = townObstacles(plan).filter((o: any) => o.kind === "prop");
const trees = townStreetPosts(plan).filter((p) => p.kind === "tree");
const WALK_IN = 3.2, BODY = 0.22;
const byKind: Record<string, {posts: number; into: number; graze: number}> = {};
const ex: string[] = [];
for (const p of posts) {
  const home = plan.buildings.find((b) => inBox(b.at, p.x, p.z, 0));
  if (home) {
    const k = (byKind[`${p.kind}-indoor`] ??= {posts: 0, into: 0, graze: 0}); k.posts++;
    // Indoors: the whole walk in its own building, a body off its outer walls.
    let worst = 9;
    for (let s = 0; s <= (p.walkIn ?? WALK_IN); s += 0.1) { const x = p.x - Math.sin(p.yaw) * s, z = p.z - Math.cos(p.yaw) * s; for (let g = 0; g <= 0.5; g += 0.02) if (!inBox(home.at, x, z, -g)) { worst = Math.min(worst, g - 0.02); break; } }
    if (worst < 0.05) { k.into++; if (ex.length < 40) ex.push(`${p.kind}-indoor ${p.carer} ${p.x.toFixed(1)},${p.z.toFixed(1)} yaw ${p.yaw.toFixed(2)} wall d=${worst.toFixed(2)}`); } else if (worst < BODY) k.graze++;
    continue;
  }
  const k = (byKind[p.kind] ??= {posts: 0, into: 0, graze: 0}); k.posts++;
  let worst = 9, what = "";
  for (let s = 0; s <= (p.walkIn ?? WALK_IN); s += 0.1) {
    const x = p.x - Math.sin(p.yaw) * s, z = p.z - Math.cos(p.yaw) * s;
    for (const o of solids) { const d = solidDistance(o, x, z); if (d < worst) { worst = d; what = `${o.kind}:${o.id}@${s.toFixed(1)}`; } }
    for (const b of plan.buildings) if (inBox(b.at, x, z, BODY)) { const d = inBox(b.at, x, z, 0) ? -0.1 : 0.1; if (d < worst) { worst = d; what = `building:${b.id}@${s.toFixed(1)}`; } }
    for (const t of trees) { const d = Math.hypot(x - t.x, z - t.z) - t.r; if (d < worst) { worst = d; what = `tree@${s.toFixed(1)}`; } }
  }
  if (worst < 0.05) { k.into++; if (ex.length < 25) ex.push(`${p.kind} ${p.carer} post ${p.x.toFixed(1)},${p.z.toFixed(1)} near=${p.near} ${what} d=${worst.toFixed(2)}`); }
  else if (worst < BODY) k.graze++;
}
console.log("carer posts", posts.length, JSON.stringify(byKind));
for (const e of ex) console.log("  ", e);
const hist: Record<string, number> = {}; for (const p of posts) { const w = p.walkIn ?? WALK_IN; const b = w >= WALK_IN ? "full" : w > 1.5 ? "1.5-3.2" : w > 0.3 ? "0.3-1.5" : "standing"; hist[`${p.kind}:${b}`] = (hist[`${p.kind}:${b}`] ?? 0) + 1; } console.log(JSON.stringify(hist));
