/**
 * CALLS' ports, registered in the WebGPU build (`gpu/webgpu/register.ts` imports this file). Each name is called where
 * its material (or object) is made (`gpuPort` / `gpuObject`, `gpu/ports.ts`); parity notes per port in its own file.
 */
import type {Points, ShaderMaterial} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {callsDust} from "@/ark-scene/gpu/webgpu/ports/calls/dust";
import {callsFindDots, callsSelectionRings} from "@/ark-scene/gpu/webgpu/ports/calls/marks";
import {callsTownWeather, type TownWeatherParams} from "@/ark-scene/gpu/webgpu/ports/calls/town-weather";
import {callsTownBuildings, type TownBuildingsParams} from "@/ark-scene/gpu/webgpu/ports/calls/town-buildings";
import {callsTownGround, callsTownPaving} from "@/ark-scene/gpu/webgpu/ports/calls/town-surfaces";
import {callsTraces} from "@/ark-scene/gpu/webgpu/ports/calls/traces";
import {callsRain, callsRainRipples, callsWindLeaves} from "@/ark-scene/gpu/webgpu/ports/calls/weather";

const shader = (port: (m: ShaderMaterial) => object) => (m: object) => port(m as ShaderMaterial);

registerGpuPort("calls:selection-rings", shader(callsSelectionRings));
registerGpuPort("calls:find-dots", shader(callsFindDots));
registerGpuPort("calls:rain", shader(callsRain));
registerGpuPort("calls:rain-ripples", shader(callsRainRipples));
registerGpuPort("calls:wind-leaves", shader(callsWindLeaves));
registerGpuPort("calls:trace-prints", shader((m) => callsTraces(m, "prints")));
registerGpuPort("calls:trace-ripples", shader((m) => callsTraces(m, "ripples")));
registerGpuPort("calls:trace-worn", shader((m) => callsTraces(m, "worn")));
registerGpuPort("calls:dust", (p) => callsDust(p as Points));
registerGpuPort<TownWeatherParams>("calls:town-weather", (m, params) => callsTownWeather(m, params));
registerGpuPort("calls:town-ground", (m) => callsTownGround(m));
registerGpuPort("calls:town-paving", (m) => callsTownPaving(m));
registerGpuPort<TownBuildingsParams>("calls:town-buildings", (m, params) => callsTownBuildings(m, params));
