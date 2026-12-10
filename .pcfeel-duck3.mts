import {abilitiesOf} from "@/ark-control/species";
import {readFileSync} from "node:fs";
const snap = JSON.parse(readFileSync("public/ark-local/prod.json", "utf8"));
const slugs = [...new Set((snap.animals ?? []).map((a: any) => a.model_slug))] as string[];
const RE = /(?:^|-)(?:gull|tern|gannet|booby|pelican|puffin|cormorant|shag|shearwater|petrel|albatross|frigatebird|skua|osprey|fish-eagle|kingfisher|noddy|tropicbird|murre|guillemot|razorbill|auk|prion|fulmar|kittiwake)(?:-|$)/;
for (const s of slugs.filter((s) => RE.test(s))) { const a = abilitiesOf(s); console.log(s, a.canSwim, a.canFly, a.paddles); }
