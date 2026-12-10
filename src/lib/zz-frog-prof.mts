import fs from "node:fs";
import {frogSwims} from "@/ark-scene/locomotion/frog-swim";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
const d = JSON.parse(fs.readFileSync("data/ark/behaviour-profiles.json", "utf8"));
const rows = d.profiles;
const list = (Array.isArray(rows) ? rows : Object.values(rows)) as Array<Record<string, any>>;
for (const r of list.filter((r) => frogSwims(r.slug))) { const p = behaviourProfile(r.slug); console.log(r.slug.padEnd(34), r.zone, p.move, JSON.stringify(p.moves), p.water, r.plan); }
