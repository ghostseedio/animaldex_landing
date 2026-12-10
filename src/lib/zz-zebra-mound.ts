import "@/lib/ark-world-v3-first";
import {savannaMounds} from "@/ark-scene/mounds";
import {drawnMoundReach} from "@/ark-scene/collide/mound-reach";
const z = {x: 46.829, z: -32.359};
savannaMounds().map((m, k) => ({k, m, d: Math.hypot(m.x - z.x, m.z - z.z)})).sort((a, b) => a.d - b.d).slice(0, 3).forEach(({k, m, d}) => console.log(k, m.form, m.variant, "at", m.x.toFixed(2), m.z.toFixed(2), "zebra d", d.toFixed(2), "foot", m.foot.toFixed(2), "reach", drawnMoundReach(m).toFixed(2)));
