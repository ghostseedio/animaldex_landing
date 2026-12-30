// Does each animal's map show the places that its own range text names, and no others? The two stand side by side on the page.
//
//   npx tsx scripts/checkRangeMaps.mts
//
// A map is put right in src/data/animal-range-regions.json, after a look at where the animal lives. Never by moving the
// keywords in src/data/native-range.ts: the first one that fits wins, so that changes the maps of other animals.
import {rangeMapGaps, type RangeMapGap} from "@/lib/range-map-gaps";

const {mapped, leftOut, notNamed} = rangeMapGaps();
const isWrong = ({reason}: RangeMapGap) => !reason;
const isExplained = ({reason}: RangeMapGap) => Boolean(reason);

function print(title: string, list: RangeMapGap[], difference: (gap: RangeMapGap) => string) {
    if (!list.length) return;
    console.log(`${title}:`);
    for (const gap of list) {
        console.log(`  ${gap.slug}: "${gap.range}" ${difference(gap)}`);
        if (gap.reason) console.log(`    ${gap.reason}`);
    }
    console.log("");
}

const missing = ({places, shown}: RangeMapGap) => `names ${places.join(", ")}; the map shows ${shown.join(", ")}`;
const surplus = ({places, shown}: RangeMapGap) => `has no name for ${places.join(", ")}; the map shows ${shown.join(", ")}`;

print("Maps that leave out a place their text names", leftOut.filter(isWrong), missing);
print("Maps that show a region their text has no name for", notNamed.filter(isWrong), surplus);
print("Places left out with a reason", leftOut.filter(isExplained), missing);
print("Regions shown with a reason", notNamed.filter(isExplained), surplus);

const wrong = [...leftOut, ...notNamed].filter(isWrong).length;
console.log(`${mapped} animals with a map: ${wrong} to put right, ${leftOut.length + notNamed.length - wrong} left with a reason.`);
if (wrong) process.exitCode = 1;
