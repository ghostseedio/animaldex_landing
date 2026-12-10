// Probe helper (never commit): the fallen logs as drawn (same as rock-surfaces.ts drawnLogPlaces, for the before copy).
import meshes from "@/ark-scene/collide/rock-meshes.json";
import {floorPlacements} from "@/ark-scene/floor-assets";
import {placementMatrix} from "@/ark-scene/rock-assets";
export function drawnLogPlaces() {
    const A = meshes as unknown as Record<string, unknown>;
    return floorPlacements().filter((p) => p.id.startsWith("log-")).map((p, k) => ({id: `log:${k}`, shape: `asset:${p.id}`, m: Array.from(placementMatrix(p).elements)})).filter((p) => A[p.shape.slice(6)]);
}
