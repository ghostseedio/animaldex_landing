import {arkBody} from "@/ark-scene/stats";
import {intelProfile} from "@/ark-scene/intelligence-profile";
for (const slug of ["red-kangaroo", "eastern-grey-kangaroo", "red-necked-wallaby", "quokka", "agile-wallaby"]) {
    const b = arkBody({model_slug: slug} as any, (intelProfile as any)(slug).plan);
    console.log(slug, JSON.stringify(b));
}
