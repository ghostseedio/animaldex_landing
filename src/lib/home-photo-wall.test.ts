import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {
    HOME_WALL_MIN_GRADE,
    dayOrder,
    isPersonRow,
    isPossibleMinor,
    isWallRow,
    looksRephotographed,
    pickDistinct,
    seededRandom,
    wallDayKey,
    wallPlaceLabel,
    type HomeWallRow
} from "./home-photo-wall";

const root = join(process.cwd(), "src");

function row(overrides: Partial<HomeWallRow> = {}): HomeWallRow {
    return {
        capture_id: "c1",
        user_id: "u1",
        animal_name: "Red Deer",
        scientific_name: "Cervus elaphus",
        normalized_identity_key: "red_deer",
        identity_kind: "species",
        profile_username: "someone",
        capture_grade: 9,
        zoo_or_wild: "Wild",
        human_context: "Free-ranging",
        location_display_label: "Scotland · United Kingdom",
        location_lat: 57.1,
        confidence: 0.97,
        image_bucket: "capture-images",
        image_path: "u1/c1.jpg",
        image_mime_type: "image/jpeg",
        image_media_kind: "photo",
        image_quality: "clear",
        authenticity: "likely_authentic",
        validity: "valid_live_capture",
        originality: "false",
        authenticity_signals: [],
        ...overrides
    };
}

test("a good wild photo with a username and a shared place is on the wall", () => {
    assert.equal(isWallRow(row()), true);
    assert.equal(HOME_WALL_MIN_GRADE, 8);
});

test("only the top grades, clear photos, wild animals, live captures", () => {
    assert.equal(isWallRow(row({capture_grade: 7})), false);
    assert.equal(isWallRow(row({capture_grade: 8})), true);
    assert.equal(isWallRow(row({image_quality: "blurry"})), false);
    assert.equal(isWallRow(row({image_quality: null})), false);
    assert.equal(isWallRow(row({zoo_or_wild: "Zoo"})), false);
    assert.equal(isWallRow(row({zoo_or_wild: "Domestic"})), false);
    assert.equal(isWallRow(row({validity: "likely_non_live_source"})), false);
    assert.equal(isWallRow(row({authenticity: "likely_non_live_source"})), false);
    assert.equal(isWallRow(row({confidence: 0.5})), false);
});

test("no username to credit, no shared place, no video: not on the wall", () => {
    assert.equal(isWallRow(row({profile_username: null})), false);
    assert.equal(isWallRow(row({profile_username: "  "})), false);
    assert.equal(isWallRow(row({location_lat: null})), false);
    assert.equal(isWallRow(row({image_media_kind: "video"})), false);
    assert.equal(isWallRow(row({image_path: null})), false);
});

test("people are left off the wall", () => {
    assert.equal(isPersonRow(row({normalized_identity_key: "human", animal_name: "Human"})), true);
    assert.equal(isPersonRow(row({normalized_identity_key: "homo_sapiens", animal_name: null, scientific_name: "Homo sapiens"})), true);
    assert.equal(isPersonRow(row({normalized_identity_key: "portuguese_man_o_war", animal_name: "Portuguese Man o' War"})), false);
    assert.equal(isWallRow(row({normalized_identity_key: "human", animal_name: "Human", scientific_name: "Homo sapiens"})), false);
});

test("anyone who might be under 18 is never shown; no stored year is not a reason to hide", () => {
    assert.equal(isPossibleMinor(2012, 2026), true);
    assert.equal(isPossibleMinor(2008, 2026), true);
    assert.equal(isPossibleMinor(2007, 2026), false);
    assert.equal(isPossibleMinor(1990, 2026), false);
    assert.equal(isPossibleMinor(null, 2026), false);
    assert.equal(isPossibleMinor(undefined, 2026), false);
});

test("a place is region and country only: never a street, a business or a park", () => {
    assert.equal(wallPlaceLabel("Zuidbroek · Groningen · Nederland"), "Groningen, Netherlands");
    assert.equal(wallPlaceLabel("Pierz, Morrison County, MN, United States"), "Minnesota, United States");
    assert.equal(wallPlaceLabel("Greg Shaw - State Farm Insurance · Newberry, SC, United States"), "South Carolina, United States");
    assert.equal(wallPlaceLabel("Crossfit Zoo · Near Silver Springs State Park, Silver Springs, FL, United States"), "Florida, United States");
    assert.equal(wallPlaceLabel("Steppes · Tasmania · Australia"), "Tasmania, Australia");
    assert.equal(wallPlaceLabel("Wono Kerto · Kecamatan Turi · Daerah Istimewa Yogyakarta · Indonesia"), "Yogyakarta, Indonesia");
    assert.equal(wallPlaceLabel("Barreirinhas, MA, Brasil"), "Brazil");
    assert.equal(wallPlaceLabel("England · United Kingdom"), "England, United Kingdom");
    assert.equal(wallPlaceLabel("Scotland · Velká Británie"), "Scotland, United Kingdom");
    // No country in it: an address could be anything, so nothing is said.
    assert.equal(wallPlaceLabel("100 Springhouse Farm Ln"), null);
    assert.equal(wallPlaceLabel("Hunting Island State Park"), null);
    assert.equal(wallPlaceLabel(""), null);
    assert.equal(wallPlaceLabel(null), null);
    for (const label of ["Greg Shaw - State Farm Insurance · Newberry, SC, United States", "Washington Area Humane Society · Washington, PA, United States"]) {
        assert.doesNotMatch(wallPlaceLabel(label) ?? "", /Greg|State Farm|Humane|Society|Insurance/);
    }
});

test("the day's order is the same all day and different tomorrow; a grade 10 is favoured, no grade is left out", () => {
    const rows = Array.from({length: 60}, (_, index) => ({capture_id: `c${index}`, capture_grade: 8 + (index % 3)}));
    const a = dayOrder(rows, "2026-12-11").map((r) => r.capture_id);
    const b = dayOrder(rows, "2026-12-11").map((r) => r.capture_id);
    const c = dayOrder(rows, "2026-12-12").map((r) => r.capture_id);
    assert.deepEqual(a, b);
    assert.notDeepEqual(a, c);
    assert.equal(new Set(a).size, rows.length);
    // Over many days the top of the order carries more grade 10s than 8s.
    const count = {8: 0, 9: 0, 10: 0} as Record<number, number>;
    for (let day = 1; day <= 40; day += 1) {
        for (const r of dayOrder(rows, `2026-01-${String(day).padStart(2, "0")}`).slice(0, 12)) count[r.capture_grade as number] += 1;
    }
    assert.ok(count[10] > count[8], JSON.stringify(count));
    assert.ok(count[8] > 0);
});

test("seeded random is stable per seed", () => {
    assert.equal(seededRandom("x")(), seededRandom("x")());
    assert.notEqual(seededRandom("x")(), seededRandom("y")());
    assert.equal(wallDayKey(new Date("2026-12-11T23:59:59Z")), "2026-12-11");
    assert.equal(wallDayKey(new Date("2026-12-12T00:00:00Z")), "2026-12-12");
});

test("one photo per person and per species on a wall", () => {
    const rows = [
        {user_id: "a", normalized_identity_key: "red_deer", scientific_name: null, animal_name: "Red Deer"},
        {user_id: "a", normalized_identity_key: "mute_swan", scientific_name: null, animal_name: "Mute Swan"},
        {user_id: "b", normalized_identity_key: "red_deer", scientific_name: null, animal_name: "Red Deer"},
        {user_id: "c", normalized_identity_key: "mute_swan", scientific_name: null, animal_name: "Mute Swan"},
        {user_id: "d", normalized_identity_key: "otter", scientific_name: null, animal_name: "Otter"}
    ];
    const picked = pickDistinct(rows, 10);
    assert.deepEqual(picked.map((r) => r.user_id), ["a", "c", "d"]);
    assert.equal(new Set(picked.map((r) => r.user_id)).size, picked.length);
    assert.equal(new Set(picked.map((r) => r.normalized_identity_key)).size, picked.length);
    // Taken sets carry across calls (the steps' animal is not on the wall).
    const taken = {users: new Set(["d"]), species: new Set<string>()};
    assert.ok(!pickDistinct(rows, 10, taken).some((r) => r.user_id === "d"));
});

test("the reader asks only for the public feed's best rows and checks age before anything shows", () => {
    const source = readFileSync(join(root, "data/home-photo-wall.ts"), "utf8");
    assert.match(source, /discover_feed_v1/);
    assert.match(source, /capture_grade=gte\.8/);
    assert.match(source, /profile_age_consent/);
    assert.match(source, /if \(!years\) return EMPTY/);
    assert.doesNotMatch(source, /cache:\s*["']no-store["']|createSignedStorageUrl/);
    // Thumbnails only: the card and medium renditions, never the original route.
    assert.match(source, /toCaptureCardThumbnailRoute\(full\)/);
    assert.match(source, /toCaptureCardThumbnailRoute\(full, 960\)/);
});

test("photos of screens, prints or other photos never reach the landing page (owner 12-11: the moiré Barn Swallow)", () => {
    // The swallow: graded 10, "likely_authentic", but the model could not tell it was an original photo.
    assert.equal(isWallRow(row({originality: "true"})), false);
    // No verdict at all (an older row) is not a pass either.
    assert.equal(isWallRow(row({originality: null})), false);
    assert.equal(isWallRow(row({authenticity: null})), false);
    assert.equal(isWallRow(row({authenticity: "unclear"})), false);
    assert.equal(isWallRow(row({validity: null})), false);
    assert.equal(isWallRow(row({authenticity_signals: ["screen_capture_likely"]})), false);
    assert.equal(isWallRow(row({authenticity_signals: ["poster_or_print_likely"]})), false);
    assert.equal(isWallRow(row({capture_notes: "shot off my monitor"})), false);
    assert.equal(isWallRow(row({identity_explanation: "Visible moiré pattern from a screen"})), false);
    assert.equal(isWallRow(row({capture_title: "Saw it on TV"})), false);
    // A courtship display or a footprint is not a screen or a print.
    assert.equal(looksRephotographed(row({identity_explanation: "A male in courtship display near its footprint"})), false);
    assert.equal(isWallRow(row()), true);
});
