/**
 * WORLD-ART's landforms drawn from their own files (`landforms.ts`, `rocks/<asset>.lod0.glb`) that are solid as drawn
 * (lane SURFACES, the owner 2026-12-03: an animal "in mid air" off a big open-land boulder): the outcrops, boulders,
 * lava rocks, termite mounds, the crater's crags and ridges, the jungle's logs and roots, driftwood. Their triangles are
 * in `collide/rock-meshes.json` as `landform/<asset>` (`scripts/ark-rock-meshes.mts`). Not the columns (built in code,
 * `columnGeometry`), the floating bergy bits, nor the traveller's palm (a plant: its collider stays).
 */
export const DRAWN_LANDFORMS: readonly string[] = ["crater-crag-a", "crater-ridge-a", "driftwood-a", "fjord-wall-a", "jungle-log-a", "jungle-roots-a", "lava-rock-a", "outcrop-a", "outcrop-b", "snow-boulder-a", "termite-mound-a"];

/** A landform's key among the drawn rock meshes. */
export const landformMeshKey = (asset: string): string => `landform/${asset}`;
