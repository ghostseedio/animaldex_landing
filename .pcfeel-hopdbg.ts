import {readFileSync} from "node:fs";
import {abilitiesOf} from "@/ark-control/species";
import {liveCanopyWay, type CanopyWays} from "@/ark-control/canopy-live";
import {canopyRange, type CanopyWorld} from "@/ark-scene/positions/canopy-range";
const ways = JSON.parse(readFileSync("src/ark-scene/positions/canopy-ways.json", "utf8")) as CanopyWays;
const way = liveCanopyWay(ways, "common-marmoset")!;
const world: CanopyWorld = {trees: [[0, 0, 0.3, 10, 0], [-4, -4, 0.3, 10, 0]], holds: [[0, 0.4, 5, 0, 12], [0, 1.2, 5, 0, 12], [1, -4.4, 5, -4, 12], [1, -3.6, 5, -4, 12]], ground: [[[1, 0]], [[0, 0]]], walks: [[0, 0, -4, -4]]};
const r = canopyRange(world, way.mode, way.name, way.share, abilitiesOf("common-marmoset").D, {x: 0, z: 0}, way.mode.radius);
console.log(way.name, r && {hold: r.hold, x: r.x, links: r.links});
