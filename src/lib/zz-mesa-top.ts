import "@/lib/ark-world-v3-first";
import {Matrix4, Vector3} from "three";
import {columnMatrix, columnModel, topHeightOf} from "@/ark-scene/islands/wild/art/sandstone";
import {columnVariantOf, landformPieces} from "@/ark-scene/islands/wild/art/landforms";
for (const n of [18, 22]) {
    const p = landformPieces()[n];
    const model = columnModel("butte", columnVariantOf(p));
    const m = columnMatrix(p);
    const c = new Vector3(0, topHeightOf(model, 0, 0), 0).applyMatrix4(m);
    const cap = model.beds[model.beds.length - 1];
    const rimR = model.R * cap.base * model.outline(0.5, cap, 0) * 0.85;
    const r = new Vector3(Math.cos(0.5) * rimR, topHeightOf(model, Math.cos(0.5) * rimR, Math.sin(0.5) * rimR), Math.sin(0.5) * rimR).applyMatrix4(m);
    console.log(n, JSON.stringify({centre: c.toArray().map((v) => +v.toFixed(2)), rim: r.toArray().map((v) => +v.toFixed(2)), radius: +(model.R * cap.base * p.scale).toFixed(1)}));
}
