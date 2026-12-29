# Where our animals live

`scripts/refreshPlaceAnimals.mjs` turns open sighting records (GBIF) into `src/data/place-animals.json`, the list of
animals on every location page. These files are its rules.

| File | What it holds |
| --- | --- |
| `places.json` | One line per location page: `src` is its outline, `zones` the zones it lies in, `sea` marks pages about a sea, `in` names the place it lies in (`"in": "zambia"`). |
| `species.json` | One line per animal: GBIF species key, group, zones it is native to, zones it has settled in, and `"shore"` for water birds and shore animals that also belong on a page about a sea. |
| `not-here.json` | Animals struck off by hand for one place: strays, zoo escapes, stocked fish, look-alikes. |
| `only-in.json` | Animals that live in these places only. |
| `also-here.json` | Animals that live in a place but have no open record there, mostly threatened ones whose sightings are kept secret. Checked by hand. |

An outline is one of `cc:ZM` (countries, joined with `+`), `gadm:USA.5_1` (states and provinces, GADM ids),
`box:west,south,east,north` or `poly:lng,lat;lng,lat;...` (several rings joined with `&`).

A place has every animal its parts have: whatever is recorded in South Luangwa National Park also stands on the list of
Zambia. So give a park, island, city or state its `in`, but only when it lies wholly inside that place. Leave it out for
regions that cross a border.

The key in `species.json` is a list when GBIF files one animal under several species, as it does since the barn owl and
the giraffe were split: every key counts. A name in that list instead of a number (`"Botaurus exilis"`) stands for records
that GBIF keeps under a new name without knowing which species it is.

After a change to `also-here.json`, `not-here.json` or `only-in.json` alone, `node scripts/refreshPlaceAnimals.mjs --by-hand`
takes it over in a second.

To add a place, add its line to `places.json` and run
`node scripts/refreshPlaceAnimals.mjs --only=<slug>`. Fewer than 20 animals: leave the page out.

## Zone codes

Land:

- `NEU` Northern Europe (British Isles, Iceland, Faroe, Scandinavia, Finland, Denmark, Svalbard)
- `MEU` Central Europe (Germany, Poland, Czechia, Slovakia, Austria, Switzerland, Hungary, Benelux)
- `SWE` South-west Europe (France, Spain, Portugal, Andorra, Gibraltar, Corsica, Balearics)
- `SEE` South-east Europe (Italy, Malta, Slovenia, Balkans, Greece, Bulgaria, Romania, European Turkey)
- `EEU` Eastern Europe (Baltic states, Belarus, Ukraine, Moldova, European Russia)
- `MAC` Macaronesia (Azores, Madeira, Canary Islands, Cape Verde)
- `NAF` North Africa (Morocco to Egypt, northern Sahara)
- `WAF` West Africa (Mauritania and Senegal to Nigeria, Mali, Niger)
- `CAF` Central Africa (Cameroon, Gabon, both Congos, CAR, Equatorial Guinea, Sao Tome)
- `NEA` North-east Africa (Sudan, South Sudan, Eritrea, Ethiopia, Djibouti, Somalia, Chad)
- `EAF` East Africa (Kenya, Uganda, Tanzania, Rwanda, Burundi)
- `SAF` Southern Africa (Angola, Zambia, Malawi, Mozambique and everything south)
- `MAD` Madagascar and western Indian Ocean islands (Seychelles, Comoros, Mauritius, Reunion, Mayotte)
- `WAS` Western Asia (Turkey, Cyprus, Levant, Iraq, Iran, Caucasus)
- `ARP` Arabian Peninsula
- `CAS` Central Asia (Kazakhstan, Uzbekistan, Turkmenistan, Tajikistan, Kyrgyzstan, Afghanistan, Mongolia)
- `SIB` Siberia and the Russian Far East
- `CHN` China, Tibet and Hong Kong
- `EAS` Japan, Korea and Taiwan
- `SAS` South Asia (India, Pakistan, Nepal, Bhutan, Bangladesh, Sri Lanka, Maldives)
- `SEM` Mainland South-east Asia (Myanmar, Thailand, Laos, Cambodia, Vietnam)
- `SUN` Sundaland (Malay Peninsula, Singapore, Borneo, Sumatra, Java, Bali)
- `PHI` Philippines
- `WAL` Wallacea (Sulawesi, Maluku, Lombok to Timor)
- `PNG` New Guinea and the Solomon Islands
- `AUS` Australia mainland
- `TAS` Tasmania
- `NZL` New Zealand
- `PAC` Pacific islands (Fiji, Vanuatu, New Caledonia, Samoa, Tonga, Polynesia, Micronesia, Guam, Palau)
- `HAW` Hawaii
- `ALA` Alaska
- `ARN` Arctic North America (Yukon, Northwest Territories, Nunavut, Greenland)
- `CAN` Southern Canada (British Columbia to Newfoundland)
- `USW` Western USA (Rocky Mountain states, Pacific states, Arizona, New Mexico, Nevada, Utah)
- `USC` Central USA (Dakotas to Texas, Minnesota, Iowa, Missouri, Arkansas, Louisiana)
- `USE` Eastern USA (Great Lakes and Mississippi to the Atlantic, Florida)
- `MEX` Mexico
- `CAM` Central America (Guatemala to Panama)
- `CRB` Caribbean islands, Bahamas and Bermuda
- `NSA` Northern South America (Colombia, Venezuela, Guianas, Trinidad)
- `WSA` Western South America (Ecuador, Peru, Bolivia)
- `GAL` Galapagos
- `BRA` Brazil
- `SSA` Southern South America (Argentina, Chile, Uruguay, Paraguay, Falklands, Easter Island)
- `ANT` Antarctica and subantarctic islands (South Georgia and others)

Sea:

- `sBNS` British Isles, North Sea, Norway, Iceland, Faroe waters
- `sBAL` Baltic Sea
- `sIBE` Bay of Biscay, Iberia, Azores, Madeira, Canaries, Atlantic Morocco waters
- `sMED` Mediterranean and Black Sea
- `sNWA` North-west Atlantic (Greenland, eastern Canada to the Carolinas)
- `sCAR` Caribbean, Gulf of Mexico, Florida, Bahamas, Bermuda
- `sSWA` South-west Atlantic (Guianas, Brazil to Argentina, Falklands)
- `sEAT` Tropical and southern eastern Atlantic (Cape Verde, West Africa to Namibia and the Cape)
- `sWIO` Western Indian Ocean (KwaZulu-Natal, Mozambique, East Africa, Madagascar, Seychelles, Mauritius)
- `sRED` Red Sea, Gulf of Aden, Persian Gulf
- `sNIO` Northern Indian Ocean (Arabian Sea, Maldives, Sri Lanka, Bay of Bengal, Andaman Sea)
- `sCOR` South-east Asian seas and Coral Triangle (Indonesia, Malaysia, Philippines, Papua New Guinea, Solomons)
- `sNWP` North-west Pacific (Taiwan, China, Korea, Japan, Russian Pacific)
- `sNEP` North-east Pacific (Alaska to California)
- `sETP` Eastern tropical Pacific (Baja California to Peru, Galapagos)
- `sSEP` Chile and Easter Island waters
- `sCPA` Central and South Pacific islands, including Hawaii
- `sAUS` Australian waters, including the Great Barrier Reef
- `sNZL` New Zealand waters
- `sSOU` Southern Ocean
- `sARC` Arctic Ocean
