import "@/lib/ark-world-v3-first";
import test from "node:test";
import {sceneSampler} from "@/ark-scene/world-sampler";
test("steep", () => {
    const s = sceneSampler();
    const centres = (process.env.AT ?? "").split(";").map((p) => p.split(",").map(Number));
    for (const [cx, cz] of centres) {
        const found: Array<[number, number, number]> = [];
        for (let x = cx - 40; x <= cx + 40; x += 1) for (let z = cz - 40; z <= cz + 40; z += 1) {
            const e = 0.75;
            const dx = (s.heightAt(x + e, z) - s.heightAt(x - e, z)) / (2 * e), dz = (s.heightAt(x, z + e) - s.heightAt(x, z - e)) / (2 * e);
            const deg = (Math.atan(Math.hypot(dx, dz)) * 180) / Math.PI;
            const wet = (s.waterSurface?.(x, z) ?? -Infinity) > s.heightAt(x, z) - 0.5;
            if (!wet && !s.blocked?.(x, z, 1) && deg > 26 && deg < 36) found.push([x, z, deg]);
        }
        found.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cz) - Math.hypot(b[0] - cx, b[1] - cz));
        console.log(cx, cz, found.length, found.slice(0, 6).map((f) => `${f[0]},${f[1]} ${f[2].toFixed(0)}°`).join(" | "));
    }
});
