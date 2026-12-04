import assert from "node:assert/strict";
import test from "node:test";
import {appLocaleMark, appLocaleWrite} from "@/lib/app-locale-sync";

test("the route's locale; English only as a default; ?lang= is a choice", () => {
    assert.deepEqual(appLocaleWrite("id", ""), {locale: "id", ifUnset: false});
    assert.deepEqual(appLocaleWrite("en", ""), {locale: "en", ifUnset: true});
    assert.deepEqual(appLocaleWrite("en", "?lang=de"), {locale: "de", ifUnset: false});
    assert.deepEqual(appLocaleWrite("en", "?x=1&lang=pt_BR"), {locale: "pt", ifUnset: false});
    assert.deepEqual(appLocaleWrite("en", "?lang=en"), {locale: "en", ifUnset: false});
    assert.deepEqual(appLocaleWrite("en", "?lang=klingon"), {locale: "en", ifUnset: true});
    assert.notEqual(appLocaleMark({locale: "en", ifUnset: true}), appLocaleMark({locale: "en", ifUnset: false}));
});
