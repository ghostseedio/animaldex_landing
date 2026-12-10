import {NO_INPUT} from "@/ark-control/movement";
import {PracticeRoom} from "@/ark-practice/room";
import {GridTerrain} from "@/lib/ark-control-fixtures";
const r = new PracticeRoom({animal: {id: "00000000-0000-4000-8000-0000000000a1", slug: "wildcat", zone: "grassland", area: null}, start: {x: 0, z: 0, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0});
r.setClips((n) => ["idle", "walk", "run", "pounce", "bite", "eat", "strike"].includes(n));
let caught = 0; r.onCaught = () => caught++;
let t = 0; let looks = 0;
r.setPrey({id: "m", name: "House Mouse", length: 0.08, flight: 1.5}, () => { looks++; const x = looks <= 1 ? 0.6 : 20; return {x, z: 0}; });
for (let i = 0; i < 120 && !caught; i++) { r.step(NO_INPUT, 1 / 60, (t += 1000 / 60)); if (i < 6 || i % 20 === 0) console.log(i, looks, r.huntLine, (r as any).hunt?.phase, (r as any).mover.x.toFixed(2)); }
console.log("caught", caught, "looks", looks);
