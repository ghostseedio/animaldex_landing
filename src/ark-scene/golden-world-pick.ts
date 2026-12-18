/**
 * The golden page's world (D-ENV-6, lane ark-env-scene; ~/AnimalDex-work/ark-env/DESIGN.md §2.7): imported first by
 * `golden-entry.ts`, so the world is chosen before any of the scene's modules sample it. The picture checks render the
 * world the live /ark shows (world_layout v3, the Whittaker biomes), not the retired v1, whose polar ice lies about 35 m
 * from the grassland and showed as "snow on the savanna" in grassland stills. `?world=v1` (or v2) asks for an older one
 * (a before/after against an old baseline).
 */

import {setArkWorld, type ArkWorldId} from "@/ark-scene/world";

export const GOLDEN_WORLD_DEFAULT: ArkWorldId = "v3";

const asked = typeof location !== "undefined" ? new URLSearchParams(location.search).get("world") : null;
setArkWorld(asked === "v1" || asked === "v2" || asked === "v3" ? asked : GOLDEN_WORLD_DEFAULT);
