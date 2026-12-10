import {arkBody} from "@/ark-scene/stats";
import {intelProfile} from "@/ark-scene/intelligence-profile";
for (const s of ["red-kangaroo","red-necked-wallaby","agile-wallaby","parma-wallaby","quokka","dusky-pademelon","yellow-footed-rock-wallaby","matschies-tree-kangaroo","eastern-bettong","long-nosed-potoroo"]) console.log(s, JSON.stringify(arkBody({model_slug: s}, intelProfile(s).plan)));
