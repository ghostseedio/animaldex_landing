import {abilitiesOf} from "@/ark-control/species";
for (const s of ["wandering-whistling-duck", "mallard", "herring-gull", "brown-pelican", "american-white-pelican", "common-loon"]) {
  const a = abilitiesOf(s) as any;
  console.log(s, {h: a.height, L: a.D, sink: a.floatSink, diver: a.diver, swim: a.canSwim, fly: a.canFly, water: a.water});
}
