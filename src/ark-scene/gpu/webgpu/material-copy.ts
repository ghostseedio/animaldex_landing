/**
 * WEBGPU core (lane RIG-FIX for PERF, coordinator 70, 12-05): a node material's `copy` (and so its `clone`) as the stock
 * material's. r170's NodeMaterial.copy copies its node slots and then `Material.copy`, never the stock fields a node
 * material carries for the same look (`map`, `color`, `roughness`, `metalness`, `emissive`, `normalMap`...): a clone
 * came back white and rough. GLTFLoader clones every mesh's material (`assignFinalMaterial`), so in the node build every
 * model loaded without its skin (the golden house_fields: 77 animal materials with a map on WebGL, none on WebGPU).
 * Each node class's copy now also runs its stock class's (the fields, as WebGL copies them), the node material's own
 * `defines` kept as its node copy left them (the stock copy writes its own set).
 */
import {
    LineBasicMaterial,
    LineBasicNodeMaterial,
    LineDashedMaterial,
    LineDashedNodeMaterial,
    MeshBasicMaterial,
    MeshBasicNodeMaterial,
    MeshLambertMaterial,
    MeshLambertNodeMaterial,
    MeshMatcapMaterial,
    MeshMatcapNodeMaterial,
    MeshNormalMaterial,
    MeshNormalNodeMaterial,
    MeshPhongMaterial,
    MeshPhongNodeMaterial,
    MeshPhysicalMaterial,
    MeshPhysicalNodeMaterial,
    MeshStandardMaterial,
    MeshStandardNodeMaterial,
    MeshToonMaterial,
    MeshToonNodeMaterial,
    PointsMaterial,
    PointsNodeMaterial,
    SpriteMaterial,
    SpriteNodeMaterial
} from "three/webgpu";

type Copying = {prototype: {copy: (source: object) => unknown}};

/** Each node class with the stock class whose fields it carries (three-shim.ts gives the node class the stock name). */
export const NODE_STOCK_PAIRS: ReadonlyArray<readonly [Copying, Copying]> = [
    [MeshStandardNodeMaterial, MeshStandardMaterial],
    [MeshPhysicalNodeMaterial, MeshPhysicalMaterial],
    [MeshBasicNodeMaterial, MeshBasicMaterial],
    [MeshLambertNodeMaterial, MeshLambertMaterial],
    [MeshPhongNodeMaterial, MeshPhongMaterial],
    [MeshToonNodeMaterial, MeshToonMaterial],
    [MeshMatcapNodeMaterial, MeshMatcapMaterial],
    [MeshNormalNodeMaterial, MeshNormalMaterial],
    [PointsNodeMaterial, PointsMaterial],
    [SpriteNodeMaterial, SpriteMaterial],
    [LineBasicNodeMaterial, LineBasicMaterial],
    [LineDashedNodeMaterial, LineDashedMaterial]
] as unknown as ReadonlyArray<readonly [Copying, Copying]>;

const FIXED = Symbol.for("ark.materialCopy");

/** Once: every node class's own `copy` (only where the class defines one: a subclass's runs its parent's in turn). */
export function fixMaterialCopy() {
    for (const [node, stock] of NODE_STOCK_PAIRS) {
        const proto = node.prototype as Copying["prototype"] & {[FIXED]?: boolean};
        // (Its own flag: a subclass's prototype inherits its parent's.)
        if (Object.prototype.hasOwnProperty.call(proto, FIXED)) continue;
        const own = proto.copy;
        const fields = stock.prototype.copy;
        proto.copy = function (this: {defines?: Record<string, unknown>}, source: object) {
            own.call(this, source);
            const defines = this.defines;
            fields.call(this, source);
            this.defines = defines;
            return this;
        };
        // (A subclass (Physical of Standard) gets its parent's fields through its own copy's super call, and its own here.)
        proto[FIXED] = true;
    }
}

fixMaterialCopy();
