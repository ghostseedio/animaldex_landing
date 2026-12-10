import {TownHumans, walkGround} from "@/ark-scene/humans/town-humans";
import {bridgeAt} from "@/ark-scene/islands/town/canal-bridges";
import {sampleTownGround, townHeight} from "@/ark-scene/islands/town/ground";
const ROSTER = Array.from({length: 112}, (_, i) => `fixture-human-${String(i).padStart(3, "0")}`);
const at = (day: number, hours: number) => ((day - 4) * 24 + hours) * 3600 * 1000;
const humans = new TownHumans({origin: {x: 0, z: 0}}); humans.setRoster(ROSTER.map((id) => ({id})));
for (const [day, hours] of [[20411, 14], [20411, 10.4], [20413, 8.5], [20413, 17.2], [20411, 20.1], [20413, 12.3]] as const)
  for (const h of humans.frame(at(day, hours), null, 6).filter((h) => h.what === "pavement")) {
    const floor = bridgeAt(h.x, h.z) ? walkGround(h.x, h.z, "pavement") : townHeight(h.x, h.z);
    if (h.y < floor - 0.01 || h.y > floor + 0.3) { const g = sampleTownGround(h.x, h.z); console.log(day, hours, h.id, h.x.toFixed(2), h.z.toFixed(2), "y", h.y.toFixed(2), "floor", floor.toFixed(2), "bridge", !!bridgeAt(h.x, h.z), "walkGround", walkGround(h.x, h.z, "pavement").toFixed(2), g.surface, g.height.toFixed(2)); }
  }
