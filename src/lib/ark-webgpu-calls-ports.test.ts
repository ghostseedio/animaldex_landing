/**
 * WEBGPU (lane CALLS, 12-05): every look of the lane's handed to a port (`gpuPort` / `gpuObject` "calls:*", where its
 * material or object is made) has a port registered for it in the WebGPU build, and every registered port is asked for
 * somewhere (read as text: the tests never load three's node build). Parity (WebGL vs WebGPU, the FX alone, linear
 * output, Metal, 12-05): rings, dots, prints/wakes/worn, rain, ripples, leaves ≤ 1/255; dust ≤ 4/255; the town's weather
 * kit (soak, cloud shade, wet roughness, cutaway, street lamps at night) ≤ 1/255.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(__dirname, "..", "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

test("CALLS' WebGPU ports: each name asked for is registered, each registered name is asked for", () => {
    const register = read("src/ark-scene/gpu/webgpu/ports/calls/register.ts");
    const registered = new Set(Array.from(register.matchAll(/registerGpuPort(?:<[^>]*>)?\("(calls:[a-z-]+)"/g), (m) => m[1]));
    const asked = new Set<string>();
    for (const file of ["src/ark-scene/marks.ts", "src/ark-scene/weather-fx.ts", "src/ark-scene/traces.ts", "src/ark-scene/dust.ts", "src/ark-scene/islands/town/render/materials.ts", "src/ark-scene/islands/town/render/surfaces.ts", "src/ark-scene/islands/town/render/buildings.ts"]) {
        for (const m of Array.from(read(file).matchAll(/"(calls:[a-z-]+)"/g))) asked.add(m[1]);
    }
    assert.deepEqual(Array.from(asked).sort(), Array.from(registered).sort());
    assert.deepEqual(Array.from(registered).sort(), ["calls:dust", "calls:find-dots", "calls:rain", "calls:rain-ripples", "calls:selection-rings", "calls:town-buildings", "calls:town-ground", "calls:town-paving", "calls:town-weather", "calls:trace-prints", "calls:trace-ripples", "calls:trace-worn", "calls:wind-leaves"]);
    assert.match(read("src/ark-scene/gpu/webgpu/register.ts"), /import "@\/ark-scene\/gpu\/webgpu\/ports\/calls\/register";/);
    // (The scene adds the dust's drawn object, the quads in the WebGPU build, never the Points itself.)
    assert.doesNotMatch(read("src/ark-scene/index.ts"), /scene\.add\(dust\.points\)/);
    assert.doesNotMatch(read("src/ark-scene/traces.ts"), /this\.dust\.points\)/);
});
