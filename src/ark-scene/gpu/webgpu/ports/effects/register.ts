/**
 * PERF's ports of the effects left unported (coordinator 70, 12-06: CALLS paused), registered in the WebGPU build
 * (`gpu/webgpu/register.ts` imports this file). Each name is called where its material or object is made.
 */
import type {Points, ShaderMaterial} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {effectsFallsMist, effectsFallsSpray} from "@/ark-scene/gpu/webgpu/ports/effects/falls";
import {effectsIconTokens} from "@/ark-scene/gpu/webgpu/ports/effects/icons";
import {effectsSpiderWebs} from "@/ark-scene/gpu/webgpu/ports/effects/webs";
import {effectsMotes, effectsPropsMist, effectsPropsPoints, type PropsPointsKind} from "@/ark-scene/gpu/webgpu/ports/effects/props";

registerGpuPort<{window: number}>("effects:falls-mist", (m, p) => effectsFallsMist(m as ShaderMaterial, p!));
registerGpuPort<{window: number}>("effects:falls-spray", (o, p) => effectsFallsSpray(o as Points, p!));
registerGpuPort<PropsPointsKind>("effects:props-points", (o, p) => effectsPropsPoints(o as Points, p!));
registerGpuPort("effects:props-mist", (m) => effectsPropsMist(m as ShaderMaterial));
registerGpuPort("effects:motes", (o) => effectsMotes(o as Points));
registerGpuPort("effects:spider-webs", (m) => effectsSpiderWebs(m as ShaderMaterial));
registerGpuPort("effects:icon-tokens", (m) => effectsIconTokens(m as ShaderMaterial));
