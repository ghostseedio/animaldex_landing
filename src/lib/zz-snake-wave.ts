import {leglessCycles, newLeglessMemory} from "@/ark-scene/locomotion/legless";
for (const [slug, mode, L, before, after] of [["ball-python","rectilinear",1.25,2.60/3.6,1.01/3.6],["ball-python steered","rectilinear",1.25,3.38/3.6,1.01/3.6],["black-mamba","lateral",2.5,5.37/3.6,1.8/3.6],["corn-snake","lateral",1.2,3.24/3.6,1.08/3.6]] as const) {
  const hz = (v: number) => { const m = newLeglessMemory(0); for (let i = 0; i < 120; i++) leglessCycles(m, mode as any, v / 60, 1/60, L); const c0 = m.cycles; for (let i = 0; i < 60; i++) leglessCycles(m, mode as any, v / 60, 1/60, L); return m.cycles - c0; };
  console.log(slug, "Hz before", hz(before).toFixed(2), "after", hz(after).toFixed(2));
}
