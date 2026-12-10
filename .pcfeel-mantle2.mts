import {loadRig} from "./scripts/ark-pose-lib.mts";
import {ReactionPose, reactionCheck} from "@/ark-scene/locomotion/reaction-pose";
for (const slug of ["common-buzzard","barn-owl","golden-eagle","peregrine-falcon","tawny-owl","red-kite","eurasian-eagle-owl","osprey","common-kestrel","bald-eagle","snowy-owl","harpy-eagle"]) {
  const r = await loadRig(`${process.env.HOME}/AnimalDex-work/ark-anim/live/decoded/${slug}.glb`, slug).catch(() => null);
  if (!r) { console.log(slug, "no rig"); continue; }
  const pose = new ReactionPose(r.rig, {positions: r.positions, joints: r.joints, weights: r.weights, index: r.index} as any);
  const out = [0,1,2].map((s) => { const c = reactionCheck(pose, "react_mantle", null, s); return [s, +c.stretch.toFixed(3), +c.turn.toFixed(1), +c.flip.toFixed(1)]; });
  console.log(slug, (r.clips.react_mantle as any)?.shape, JSON.stringify(out));
}
