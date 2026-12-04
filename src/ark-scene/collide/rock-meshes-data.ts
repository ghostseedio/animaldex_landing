/**
 * The drawn rocks' meshes (`rock-meshes.json`, `scripts/ark-rock-meshes.mts`) for `rock-surfaces.ts`. Here, a plain
 * import: the server, the tests and the /ark page have them at once. The embed's bundle (`public/ark/ark-scene.js`,
 * the apps' web view) has `rock-meshes-data.embed.ts` in this module's place instead (`scripts/build-ark-bundle.mjs`):
 * the file beside the bundle, read once the view is in (PERF phone pass, 12-04: 2 MB of the 13.8 MB every phone parsed
 * before its first frame, 1 MB of its 4.5 MB download).
 */
import meshes from "@/ark-scene/collide/rock-meshes.json";

export type StoredRockMesh = {file: string; sha: string; positions: string; index: string};

/** The meshes by asset id (in the embed: none until read, `rockMeshesReady`). */
export function rockMeshes(): Record<string, StoredRockMesh> {
    return meshes as unknown as Record<string, StoredRockMesh>;
}

/** Resolves when `rockMeshes` has them all (here: at once). */
export function rockMeshesReady(): Promise<void> {
    return Promise.resolve();
}
