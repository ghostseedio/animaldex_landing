import "@/lib/ark-world-v3-first";
import test from "node:test";
import {sceneSampler} from "@/ark-scene/world-sampler";
import {scheduleWorld} from "@/ark-scene/behaviour-schedule";
import {colliderDistance} from "@/ark-scene/collide/colliders";
test("butte", async () => {
    const {openIsland} = await import("@/ark-control/islands");
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 21);
    const sampler = sceneSampler() as ReturnType<typeof sceneSampler> & {colliders?: {near: (x: number, z: number, r: number) => Array<{id: string; kind: string; shape: string}>}};
    const world = scheduleWorld(sampler);
    for (const [x, z] of (process.env.PTS ?? "128.2,98").split(";").map((q) => q.split(",").map(Number))) {
        const spans: string[] = [];
        server.rocks!.spans(x, z, (id, lo, hi) => spans.push(`${id} ${lo.toFixed(1)}..${hi.toFixed(2)}`), sampler.heightAt(x, z));
        const near = (sampler as unknown as {colliders?: {near: (x: number, z: number, r: number) => Array<{id: string; kind: string; shape: string}>}}).colliders?.near(x, z, 6) ?? [];
        console.log(`${x},${z} h ${sampler.heightAt(x, z).toFixed(2)} blocked ${sampler.blocked(x, z, 0)} walkable ${world.nav.walkable(x, z, 0.6)} spans ${spans.join("; ")} colliders ${near.filter((c) => c.id.startsWith("landform")).map((c) => `${c.id}/${c.shape} d ${colliderDistance(c as never, x, z).toFixed(2)}`).join(", ")}`);
    }
});
