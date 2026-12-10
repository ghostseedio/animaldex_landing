// Probe (never commit): each savanna mound's collider circle (moundFoot) against its drawn mesh's reach from its middle.
import "@/lib/ark-world-v3-first";
import {Matrix4, Vector3} from "three";
import {moundFoot, moundTop, savannaMounds} from "@/ark-scene/mounds";
import {drawnRockShape} from "@/ark-scene/collide/rock-surfaces";
import {moundMatrix} from "@/ark-scene/props/mound-batch";
const ms = savannaMounds();
const m4 = new Matrix4(); const v = new Vector3();
for (const [k, m] of ms.entries()) {
    const shape = drawnRockShape(`mound:${m.form}:${m.variant}`)!;
    moundMatrix(m, m4);
    let reach = 0, reachLow = 0;
    for (let i = 0; i < shape.positions.length; i += 3) {
        v.set(shape.positions[i], shape.positions[i + 1], shape.positions[i + 2]).applyMatrix4(m4);
        const r = Math.hypot(v.x - m.x, v.z - m.z);
        if (v.y > m.y + 0.3) reach = Math.max(reach, r);
        if (v.y > m.y + 0.05) reachLow = Math.max(reachLow, r);
    }
    console.log(k, m.form, m.variant, "foot", moundFoot(m).toFixed(2), "top", moundTop(m).toFixed(2), "drawn r>0.3m", reach.toFixed(2), "r>5cm", reachLow.toFixed(2), "at", m.x.toFixed(1), m.z.toFixed(1));
}
