// Writes src/ark-control/order-body.json: what each kind's body can be seen doing for an order (`src/ark-control/order-body.ts`), for the
// server that suggests orders. Nothing is asked of any server. Run again when a kind comes in or its gait, body or keeping changes
// (`src/lib/ark-order-body.test.ts` fails until then), then copy the file byte for byte to AnimalDex
// supabase/functions/_shared/ark-orders/order-body.json.
// usage: node_modules/.bin/tsx scripts/ark-order-body.mts
import {writeFileSync} from "node:fs";
import {ORDER_BODY_ABOUT, orderBodyKinds, orderBodyRow} from "@/ark-control/order-body";

const kinds = orderBodyKinds();
const species = Object.fromEntries(kinds.map((slug) => [slug, orderBodyRow(slug)]));
writeFileSync("src/ark-control/order-body.json", `${JSON.stringify({about: ORDER_BODY_ABOUT, species}, null, 1)}\n`);
console.log(kinds.length, "kinds,", kinds.filter((slug) => species[slug] === "0:").length, "nobody can steer");
