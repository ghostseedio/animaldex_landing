// Does each animal's map show the places that its own range text names? The two stand side by side on the page.
//
//   npx tsx scripts/checkRangeMaps.mts
//
// A map is put right in src/data/animal-range-regions.json, after a look at where the animal lives. Never by moving the
// keywords in src/data/native-range.ts: the first one that fits wins, so that changes the maps of other animals.
import {rangeMapGaps, type RangeMapGap} from "@/lib/range-map-gaps";

const {mapped, gaps} = rangeMapGaps();
const wrong = gaps.filter(({reason}) => !reason);
const explained = gaps.filter(({reason}) => reason);

function print(title: string, list: RangeMapGap[]) {
    if (!list.length) return;
    console.log(`${title}:`);
    for (const {slug, range, shown, missing, reason} of list) {
        console.log(`  ${slug}: "${range}" names ${missing.join(", ")}; the map shows ${shown.join(", ")}`);
        if (reason) console.log(`    ${reason}`);
    }
    console.log("");
}

print("Maps that leave out a place their text names", wrong);
print("Left as they are, with a reason", explained);
console.log(`${mapped} animals with a map: ${wrong.length} to put right, ${explained.length} left with a reason.`);
if (wrong.length) process.exitCode = 1;
