/**
 * `src/ark-control/order-body.json`: what each kind's body can be seen doing for an order. The server that suggests orders reads it
 * (AnimalDex `ark-orders/can-be-seen.ts`), so it must be what the live room's own code says today, for every kind.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

import {ORDER_BODY_ABOUT, orderBodyKinds, orderBodyRow} from "@/ark-control/order-body";
import data from "@/ark-control/order-body.json";
import {abilitiesOf} from "@/ark-control/species";

const species = data.species as Readonly<Record<string, string>>;

test("the list is what the live room's code says today: after a new kind, or a change of a gait or a body, run scripts/ark-order-body.mts and copy it to the app", () => {
    assert.equal(data.about, ORDER_BODY_ABOUT);
    const kinds = orderBodyKinds();
    assert.deepEqual(Object.keys(species), kinds);
    assert.deepEqual(kinds.filter((slug) => species[slug] !== orderBodyRow(slug)), []);
});

test("every row reads: a pace, then what it can; a walker walks, a swimmer swims, nothing nobody can steer is said to do anything", () => {
    for (const [slug, row] of Object.entries(species)) assert.match(row, /^\d+(\.\d)?:[a-z]*$/, slug);
    const can = (slug: string) => species[slug].split(":")[1];
    assert.ok(can("red-fox").includes("w") && !can("red-fox").includes("f"));
    assert.ok(can("great-egret").includes("f") && abilitiesOf("great-egret").canFly);
    assert.ok(can("mallard").includes("s"));
    assert.ok(Object.keys(species).length > 2700);
});

test("the chat's rule reads these very lists", () => {
    const text = (name: string) => readFileSync(new URL(`./ask-animaldex/ark-orders/${name}.ts`, import.meta.url), "utf8");
    assert.match(text("can-be-seen"), /import \{ ORDER_BODY, ORDER_SEEN \} from "@\/lib\/ask-animaldex\/ark-orders\/order-tables"/);
    assert.match(text("order-tables"), /from "@\/ark-control\/order-body\.json"/);
    assert.match(text("order-tables"), /from "@\/ark-control\/order-seen\.json"/);
});
