import {SolidIndex} from "@/ark-control/solids";
import {cellAtPoint, CELL, WATER_KIND} from "@/ark-control/terrain";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
const solids = new SolidIndex([{kind: "trunk", id: "trunk:t", y0: 1.8, y1: 11, gap: 0, shape: "circle", x: 0, z: 0, r: 0.3}] as any);
const base: any = {height: 2, slope: 0, depth: 0, water: WATER_KIND.NONE, flags: CELL.WALK, climbTop: 0, zone: "woodland", area: null, pen: null, surface: 0, floor: 0, canopy: 0};
const terrain = {island: "wild", half: 50, solids, trees: null, height: () => 2, cell: (x: number, z: number) => cellAtPoint(solids, base, x, z)} as never;
let clock = 0;
const m = new ControlMover(ControlWorld.of({wild: {terrain}}), {id: "00000000-0000-4000-8000-0000000000c2", slug: "northern-pig-tailed-macaque", zone: "woodland", area: null}, {x: -3, y: 2, z: 0, yaw: Math.PI / 2, mode: "ground"}, {selfCheck: true, now: () => clock, autoJump: true, autoPerch: true});
for (let i = 0; i < 60 * 6; i++) { clock += 1000 / 60; const p = m.step({...NO_INPUT, dirX: 1, dirZ: 0, amount: 1}, 1 / 60); if (i % 20 === 0) console.log(i, p.mode, p.x.toFixed(2), p.y.toFixed(2), m.hurdleWord, (m as any).corrections); }
console.log(JSON.stringify(cellAtPoint(solids, base, -0.4, 0)));
