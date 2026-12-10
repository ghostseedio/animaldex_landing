import "@/lib/ark-world-v3-first";
import test from "node:test";
import {sceneSampler} from "@/ark-scene/world-sampler";
import {collideBlocked} from "@/ark-scene/collide";
test("pt", async () => {
    const {openIsland} = await import("@/ark-control/islands");
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 21);
    const sampler = sceneSampler();
    for (let dx = -0.6; dx <= 0.61; dx += 0.1) {
        const x = 43.15 + dx, z = 50.59;
        const sp: string[] = [];
        server.rocks!.spans(x, z, (id, lo, hi) => sp.push(`${id} ${hi.toFixed(2)}`), sampler.heightAt(x, z));
        console.log(x.toFixed(2), "g", sampler.heightAt(x, z).toFixed(2), "blocked0", collideBlocked(x, z, 0.02), "samplerBlocked", sampler.blocked?.(x, z, 0.02), sp.join(";"));
    }
});
