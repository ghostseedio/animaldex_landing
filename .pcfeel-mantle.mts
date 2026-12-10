import {Matrix4} from "three";
import {loadRig} from "./scripts/ark-pose-lib.mts";
import {ReactionPose} from "@/ark-scene/locomotion/reaction-pose";
const tries: Record<string, (p: any, w: Matrix4[], rig: any) => void> = {
  wings: (p, w) => p.wings(w, 100, -28),
  pitch: (p, w) => p.pitchAll(w, -22, p.feet("hind")),
  neck55: (p, w, rig) => p.aim(w, rig.neck, rig.head, 55),
  neck75: (p, w, rig) => p.aim(w, rig.neck, rig.head, 75),
  headbend: (p, w, rig) => p.bend(w, rig.head, 25),
  tail60: (p, w) => p.tail(w, 60, 0),
  pitchwings: (p, w) => { p.pitchAll(w, -22, p.feet("hind")); p.wings(w, 100, -28); },
  pitch35wings: (p, w) => { p.pitchAll(w, -35, p.feet("hind")); p.wings(w, 100, -28); },
};
for (const slug of ["common-buzzard","barn-owl","golden-eagle","peregrine-falcon","tawny-owl","red-kite","eurasian-eagle-owl","osprey","common-kestrel","bald-eagle","snowy-owl","harpy-eagle"]) {
  const r = await loadRig(`${process.env.HOME}/AnimalDex-work/ark-anim/live/decoded/${slug}.glb`, slug);
  const pose = new ReactionPose(r.rig, {positions: r.positions, joints: r.joints, weights: r.weights, index: r.index} as any) as any;
  const w = r.rig.bones.map(() => new Matrix4());
  const res: string[] = [];
  for (const [k, f] of Object.entries(tries)) { r.rig.bones.forEach((b: any, i: number) => w[i].copy(b.restWorld)); f(pose, w, r.rig); pose.settle(w, true); res.push(`${k}:${pose.stretch(w).toFixed(2)}`); }
  console.log(slug, res.join(" "));
}
