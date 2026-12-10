import {NO_INPUT} from "@/ark-control/movement";
import {PracticeRoom} from "@/ark-practice/room";
import {GridTerrain} from "@/lib/ark-control-fixtures";
const cases: Array<[string, any, number, number]> = [["wildcat", {id: "m", name: "House Mouse", length: 0.08, flight: 1.5}, 0.6, 0], ["grey-heron", {id: "f", name: "Roach", length: 0.2, flight: 1}, 0.55, 0], ["common-frog", {id: "i", name: "Cricket", length: 0.02, flight: 0.3}, 0.09, 0], ["nile-crocodile", {id: "z", name: "Impala", length: 1.3, flight: 8}, 3.5, 0], ["bengal-tiger", {id: "d", name: "Chital", length: 1.3, flight: 12}, 6, 0]];
for (const [slug, prey, dist] of cases) {
  const r = new PracticeRoom({animal: {id: "00000000-0000-4000-8000-0000000000a1", slug, zone: "grassland", area: null}, start: {x: 0, z: 0, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0});
  r.setClips((n) => ["idle", "walk", "run", "pounce", "bite", "eat", "strike"].includes(n));
  let caught = false; r.onCaught = () => { caught = true; };
  let t = 0; const step = (i = NO_INPUT) => r.step(i, 1 / 60, (t += 1000 / 60));
  r.setPrey(prey, () => ({x: dist, z: 0}));
  const lines = new Set<string>();
  for (let i = 0; i < 60 * 3 && !caught; i++) { step(); if (r.huntLine) lines.add(r.huntLine); }
  console.log(slug, dist, "caught", caught, [...lines].join(" | ").slice(0, 120), (r as any).a.D.toFixed(2));
}
