import {behaviourProfile} from "@/ark-scene/behaviour-profile";
for (const s of ["red-kangaroo", "red-necked-wallaby", "agile-wallaby", "parma-wallaby", "quokka", "eastern-grey-kangaroo"]) console.log(s, JSON.stringify(behaviourProfile(s)).slice(0, 400));
