import {eaveNestSize, nestProfile, nestRadius} from "@/ark-scene/props/nest-kinds";
import {displayLength} from "@/ark-scene/sizes";
for (const slug of ["eurasian-tree-sparrow","house-sparrow","barn-swallow","common-house-martin","common-swift"]) {
  const p = nestProfile({model_slug: slug, name: "", zone: "farm_garden"} as never);
  const L = displayLength(slug); const r = nestRadius(p, L);
  console.log(slug, p.form, p.site, p.closed, L.toFixed(3), r.toFixed(3), JSON.stringify(eaveNestSize(p, r)));
}
