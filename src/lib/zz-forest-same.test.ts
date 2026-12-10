import "@/lib/ark-world-v3-first";
import test from "node:test";
import assert from "node:assert/strict";
import type {InstancedMesh, Object3D} from "three";
import stands from "@/ark-scene/positions/forest-stands.json";
import {loggingsAround, type StandTable} from "@/ark-scene/positions/forestry";
import {ForestGround} from "@/ark-scene/forestry/forest-render";
import {ForestGround as OldGround} from "@/lib/zz-old-render";
import {worldDecor, forestFill} from "@/ark-scene/decor";
import {jungleTrees} from "@/ark-scene/islands/wild/jungle";
import {assetTreePlacement} from "@/ark-scene/tree-pick";
import {footRadius, trunkRadius} from "@/ark-scene/forestry/forest-trees";
import {sampleGround} from "@/ark-scene/world";

test("same", () => {
    const table = stands as unknown as StandTable;
    const trees: Array<{x: number; y: number; z: number; radius: number; trunk: number; height: number; buttress: boolean}> = [];
    for (const list of [worldDecor(), forestFill(), jungleTrees()] as Array<Array<{x: number; y: number; z: number}>>) {
        for (const item of list) {
            const p = assetTreePlacement(item as never);
            if (!p || !table.stands.some((s) => Math.hypot(s.x - item.x, s.z - item.z) <= s.r)) continue;
            const b = p.height > 25;
            trees.push({x: item.x, y: item.y, z: item.z, radius: footRadius(p.height, b), trunk: trunkRadius(p.height), height: p.height, buttress: b});
        }
    }
    const ground = (x: number, z: number) => sampleGround(x, z).height;
    const a = new ForestGround(ground);
    const b = new OldGround(ground);
    const meshes = (o: Object3D) => {
        const out: InstancedMesh[] = [];
        o.traverse((c) => {
            if ((c as InstancedMesh).isInstancedMesh) out.push(c as InstancedMesh);
        });
        return out;
    };
    let checked = 0;
    let shown = 0;
    for (let day = 303; day < 303 + 24 * 6; day += 0.0137) {
        const gs = loggingsAround(table, 303, day);
        a.update(gs, trees, day);
        b.update(gs, trees, day);
        const ma = meshes(a.group), mb = meshes(b.group);
        assert.equal(ma.length, mb.length);
        for (let i = 0; i < ma.length; i++) {
            assert.equal(ma[i].name, mb[i].name);
            assert.equal(ma[i].count, mb[i].count, `${ma[i].name} count at ${day}`);
            assert.equal(ma[i].visible, mb[i].visible);
            const n = ma[i].count * 16;
            assert.deepEqual(Array.from(ma[i].instanceMatrix.array.slice(0, n)), Array.from(mb[i].instanceMatrix.array.slice(0, n)), `${ma[i].name} at ${day}`);
            if (ma[i].instanceColor) assert.deepEqual(Array.from(ma[i].instanceColor!.array.slice(0, ma[i].count * 3)), Array.from(mb[i].instanceColor!.array.slice(0, ma[i].count * 3)));
            shown += ma[i].count;
        }
        checked++;
    }
    console.log("days", checked, "instances compared", shown);
});
