import {townColliderList} from "@/ark-scene/islands/town/colliders";
import {ARK_ISLANDS} from "@/ark-scene/islands";
import {colliderDistance} from "@/ark-scene/collide/colliders";
const o = ARK_ISLANDS.town.archipelago;
console.log("origin", o);
for (const origin of [{x: 0, z: 0}, o]) {
  const list = townColliderList([], origin);
  for (const [x, z, what] of [[853.6, -255.7, "turkey"], [684.3, -168.7, "dove"]] as const) {
    const near = list.filter((c) => colliderDistance(c, x, z) < 0.5).map((c) => ({kind: c.kind, id: (c as {id?: string}).id, y0: +c.y0.toFixed(2), y1: +c.y1.toFixed(2), d: +colliderDistance(c, x, z).toFixed(2)}));
    console.log(JSON.stringify(origin), what, JSON.stringify(near).slice(0, 600));
  }
}
