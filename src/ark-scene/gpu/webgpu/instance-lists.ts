/**
 * SPIKE (three r187, branch only): r187 binds an instanced mesh's matrices and colours per render object itself
 * (`instancedMesh` → `referenceAttribute('instanceMatrix')`: instanced meshes share builds), which is what the r170
 * patch here did by hand (InstanceNode/BatchNode prototypes, render-object slots). Those patches are dropped; the ports'
 * instance reads go through r187's own per-object references. BatchNode's per-batch build is left as r187 has it.
 */
import type {Node} from "three/webgpu";
import {referenceAttribute, type ShaderNodeObject} from "three/tsl";

type N = ShaderNodeObject<Node>;
const matrix = referenceAttribute("instanceMatrix", "mat4") as unknown as N;
const columns = [0, 1, 2, 3].map((k) => (matrix as unknown as {element: (i: number) => N}).element(k));
const colour = referenceAttribute("instanceColor", "vec3") as unknown as N;

/** Column `k` of the drawn instance's matrix (0–2 its axes, scaled; 3 where it stands), object space. */
export const instanceColumn = (k: 0 | 1 | 2 | 3): N => columns[k];
/** The drawn instance's colour (the mesh's instanceColor). */
export const instanceColour = (): N => colour;
/** (r170 only.) */
export function fixInstanceSlots(_objects: object) {}
/** (r170 only.) */
export function checkInstanceLists() {}
