/**
 * `rock-meshes-data.ts` in the embed's bundle (`scripts/build-ark-bundle.mjs` puts this in its place for
 * `public/ark/ark-scene.js` only; the build copies the JSON beside it as `public/ark/rock-meshes.json`). The meshes are
 * read once wanted (the view in, or a steered walker's terrain), not parsed with the code a phone waits on before its
 * first frame (PERF phone pass, 12-04). A read that fails for good leaves no asset meshes: those rocks keep their
 * colliders' flat tops, as a rock without a mesh does.
 */
import {fetchOk, readUntilIn} from "@/ark-scene/model-files";
import type {StoredRockMesh} from "@/ark-scene/collide/rock-meshes-data";

let meshes: Record<string, StoredRockMesh> | null = null;
let reading: Promise<void> | null = null;

export function rockMeshes(): Record<string, StoredRockMesh> {
    return meshes ?? {};
}

export function rockMeshesReady(): Promise<void> {
    reading ??= readUntilIn("rock meshes", async () => (await fetchOk(`/ark/rock-meshes.json?v=${process.env.ARK_ROCK_MESHES_V ?? ""}`)).json() as Promise<Record<string, StoredRockMesh>>)
        .then((read) => {
            meshes = read;
        })
        .catch(() => {
            meshes = {};
        });
    return reading;
}
