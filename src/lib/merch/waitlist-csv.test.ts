import assert from "node:assert/strict";
import test from "node:test";
import {csvCell, waitlistCsv, type WaitlistRow} from "./waitlist-csv";

const row: WaitlistRow = {
    email: "ada@example.com",
    product_label: 'Komodo "Dragon", big',
    product_id: null,
    colour: "black",
    size: "M",
    user_id: null,
    source: "merch",
    locale: "id",
    created_at: "2026-12-11T03:00:00Z",
    updated_at: "2026-12-11T03:00:00Z"
};

test("waitlist CSV quotes every cell, doubles quotes and keeps nulls empty", () => {
    const csv = waitlistCsv([row]);
    const [head, line] = csv.split("\r\n");
    assert.equal(head, '"email","product_label","product_id","colour","size","user_id","source","locale","created_at","updated_at"');
    assert.equal(line, '"ada@example.com","Komodo ""Dragon"", big","","black","M","","merch","id","2026-12-11T03:00:00Z","2026-12-11T03:00:00Z"');
    assert.ok(csv.endsWith("\r\n"));
});

test("waitlist CSV neutralises spreadsheet formulas from public input", () => {
    assert.equal(csvCell("=HYPERLINK(1)@x.com"), `"'=HYPERLINK(1)@x.com"`);
    assert.equal(csvCell("+1@x.com"), `"'+1@x.com"`);
    assert.equal(csvCell("-1@x.com"), `"'-1@x.com"`);
    assert.equal(csvCell("@a@x.com"), `"'@a@x.com"`);
    assert.equal(csvCell("fine@x.com"), '"fine@x.com"');
});
