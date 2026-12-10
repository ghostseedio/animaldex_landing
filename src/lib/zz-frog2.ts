import {behaviourProfile} from "@/ark-scene/behaviour-profile";
for (const s of ["common-frog", "american-bullfrog", "marsh-frog", "pool-frog", "cane-toad", "common-toad", "goliath-frog", "american-green-tree-frog", "african-clawed-frog"]) {
    const p = behaviourProfile(s);
    console.log(s, p.move, JSON.stringify(p.moves), p.water, p.breathes, p.fallback ?? false);
}
