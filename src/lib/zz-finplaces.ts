// Probe helper (never commit): the jungle's buttress fins as drawn (jungle-render.ts: buttressGeometry(5, process.env.CAP !== "0"), each foot's place, yaw, scale r).
import {Matrix4, Quaternion, Vector3} from "three";
import {buttressGeometry, jungleFeet} from "@/ark-scene/islands/wild/art/canopy-kit";
import {RockSurfaces, type RockShape} from "@/ark-control/rock-surfaces";
export function finPlaces() {
    const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0);
    return jungleFeet().map((f, j) => ({f, j})).filter(({f}) => f.buttress).map(({f, j}) => ({id: `buttress:${j}`, shape: "made:buttress:5", m: Array.from(m.compose(new Vector3(f.x, f.y, f.z), q.setFromAxisAngle(up, f.yaw), new Vector3(f.r, f.r, f.r)).elements), r: f.r}));
}
export function finShape(): RockShape {
    const p = buttressGeometry(5, process.env.CAP !== "0").getAttribute("position").array as Float32Array;
    const index = new Uint16Array(p.length / 3);
    for (let i = 0; i < index.length; i++) index[i] = i;
    return {positions: Float32Array.from(p), index};
}
export function finSurfaces(): RockSurfaces {
    return new RockSurfaces(new Map([["made:buttress:5", finShape()]]), finPlaces());
}
