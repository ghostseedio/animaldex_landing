# Burrow and den entrances: the sizes and where they were read

The table behind `src/ark-scene/props/burrow-kinds.ts` (`BURROW_KINDS`). The Ark is drawn true to life, so an entrance is its real size. Every number here was read on the page linked beside it (November 2026); none is a guess. A test (`src/lib/ark-props.test.ts`) fails if a row in the code has no line here.

How to read a row:
- **Size** is the entrance as the source gives it. A species is drawn at the middle of a range; a smaller or bigger relative moves toward its ends, never outside it.
- **Shape** is the cross-section as drawn: `round`, `tall` (taller than wide), `wide` (wider than tall), `arch` (a low arch on a flat floor: a D on its side, a half moon) or `mound` (a shaft down through a heap).
- **Spoil** is 0 none, 1 a little (also where the source says nothing), 2 a fan, 3 heaps.
- **Holes** is how many are drawn at one roost (four at most), from the source's count.

## Measured entrances

| Kind | Animal | Size (cm) | Shape | Spoil | Holes | Source |
|---|---|---|---|---|---|---|
| `rabbit` | European rabbit, and the domestic breeds (the same species) | 10–15 across | round | 2 | 3 | [BBC Wildlife, "How to identify animal holes"](https://www.discoverwildlife.com/animal-facts/how-to/identify-wildlife/how-to-identify-animal-holes): "There may be extensive spoil outside the holes of rabbit warrens, which are 10-15cm in diameter and usually slope inwards at a shallow angle." |
| `red_fox` | Red fox | about 20 wide, up to 40 high | tall | 2 | 2 | [BBC Wildlife](https://www.discoverwildlife.com/animal-facts/how-to/identify-wildlife/how-to-identify-animal-holes): "Fox burrows are generally taller than broad, around 20cm in diameter." "Generally only a few holes, sometimes with extensive spoil outside." [Mammalian Species 537](https://web.archive.org/web/20120118082953/http://www.science.smith.edu/msi/pdf/i0076-3519-537-01-0001.pdf): "The main entrance is usually 40 cm high" |
| `arctic_fox` | Arctic fox | 15–20 across | round | 1 | 4 | [Université Laval den survey guide](https://science.cen.ulaval.ca/arcticwolves/document/fox_den_search.pdf): "The openings of arctic fox dens are round or slightly oval, measuring 15-20 cm in diameter". [Animal Diversity Web](https://animaldiversity.org/accounts/Vulpes_lagopus/): "These dens have 4-8 entrances" |
| `swift_fox` | Swift fox | 19 wide, 22 high (means) | tall | 1 | 2 | [USDA FEIS](https://research.fs.usda.gov/feis/species-reviews/vuve): "dens had 1 to 4 oval or key-shaped openings", "average width of den entrances was 7.5 inches (19 cm) and the average height was 8.7 inches (22 cm)" |
| `badger` | European badger | 25–35 wide, 20–30 high | arch | 3 | 4 | [NatureScot, "Badgers and Development"](https://web.archive.org/web/20221020144210/https://digital.nls.uk/pubs/e-monographs/2020/216649951.23.pdf): "The entrance holes to the underground tunnels are typically a flattened arch shape around 20–30cm high by 25–35cm wide." "6–12 is more typical". [Badger Trust](https://report.badgertrust.org.uk/open-sett-entrance): "a flattened oval or 'sideways D' shape". [DAERA](https://web.archive.org/web/20261115003049/https://www.daera-ni.gov.uk/articles/advice-badgers): spoil "usually much larger than those created by either foxes or rabbits" |
| `american_badger` | American badger | 20–30 across | wide | 3 | 2 | [UTEP Laboratory for Environmental Biology](https://www.utep.edu/LEB/chklist/listdata/badger.htm): "A typical burrow has a roughly elliptical entrance about 20-30 cm in diameter to accommodate the badger's flattened body. A large mound of earth surrounds the hole" |
| `aardvark` | Aardvark | 40–50 across | round | 2 | 1 | [Mammalian Species 300](https://web.archive.org/web/20111222030834/http://www.science.smith.edu/msi/pdf/i0076-3519-300-01-0001.pdf): "The entrance usually is the narrowest part of a burrow measuring about 40 to 50 cm in diameter (Melton, 1976)." "Of 25 described burrow systems, 15 had one entrance" |
| `prairie_dog` | Black-tailed prairie dog | 10–30 across; a dome crater 2–3 m across and 0.2–0.3 m high | mound | 0 | 2 | [Mammalian Species 535](https://web.archive.org/web/20131023055619/http://www.science.smith.edu/msi/pdf/i0076-3519-535-01-0001.pdf): "Burrows are typically 10 to 30 cm in diameter at the entrances", "Dome craters sometimes have a diameter of 2–3 m, but usually are no higher than 0.2–0.3 m.", "Most black-tailed prairie dog burrows have only one or two entrances." |
| `groundhog` | Groundhog | 25–30 across | round | 2 | 2 | [UConn Home and Garden Education Center](https://homegarden.cahnr.uconn.edu/?p=904): "The main entrance to the burrow is a ten to twelve inch in diameter hole with a mound of soil next to it." [Mammalian Species 591](https://web.archive.org/web/20150226060614/http://www.science.smith.edu/msi/pdf/i0076-3519-591-01-0001.pdf): "a main entrance with a mound of fresh earth and a small plunge (escape) hole" |
| `kangaroo_rat` | Banner-tailed kangaroo rat | 10–15 across | round | 2 | 3 | [Mammalian Species 311](https://web.archive.org/web/20160315234849/http://www.science.smith.edu/msi/pdf/i0076-3519-311-01-0001.pdf): "Ejected material is thrown out fan-wise from openings. The entrances are 10 to 15 cm in diameter", "There are three to 12 openings in each mound." Its mound (about 4 m across and 30 cm high) is not drawn. |
| `meerkat` | Meerkat | 15 across | round | 1 | 4 | [Mammalian Species 483](https://web.archive.org/web/20160315210848/http://www.science.smith.edu/msi/pdf/i0076-3519-483-01-0001.pdf): "Entrance holes, 15 cm in diameter, are dug at 40° angle to the soil surface.", "approximately 15 entrance holes" |
| `bilby` | Greater bilby | 25 wide, 30 high | tall | 3 | 1 | [Journal of the Royal Society of Western Australia 91](https://www.rswa.org.au/wp-content/uploads/2023/10/vol-91-pt-1-21-25-lo-res.pdf): "Burrow entrances were about 300 mm high and 250 mm wide.", "The mound of soil at the entrance was semi-circular and spread up to 1.5 m from the burrow entrance" |
| `armadillo` | Nine-banded armadillo | 17–20 across | round | 1 | 1 | [Mammalian Species 162](https://web.archive.org/web/20160215090142/http://www.science.smith.edu/msi/pdf/i0076-3519-162-01-0001.pdf): "Burrows averaged 17 cm in diameter". [University of Arkansas Extension](https://www.uaex.uada.edu/publications/pdf/FSA-9109.pdf): "typically 7 to 8 inches in diameter" |
| `giant_armadillo` | Giant armadillo | 41–47 wide, 30–37 high | arch | 1 | 1 | [Handbook of the Mammals of the World 8](https://tb.plazi.org/GgServer/xhtml/1740845AA20BFF95AFEC9BEF0B2E7D86): "Burrow entrances are semicircular, 41-47 cm wide, and 30-37 cm high." |
| `pichi` | Pichi | 15 wide, 8 high | arch | 1 | 1 | [Handbook of the Mammals of the World 8](https://tb.plazi.org/GgServer/xhtml/1740845AA20CFF92AACC953B0B7879F8): "Single, dome-shaped burrow entrance c.15 cm wide and 8 cm high is usually hidden under vegetation." |
| `tortoise` | Gopher tortoise, Mojave desert tortoise | as wide as the tortoise is long, within 6–38 | arch | 3 | 1 | [Florida FWC](https://web.archive.org/web/20260512123434/https://myfwc.com/education/wildlife/gopher-tortoise/burrow-id/): "half-moon shaped entrances", "can range from 2.5-15 inches wide based on the size of the tortoise". [UF/IFAS](https://blogs.ifas.ufl.edu/lakeco/2021/11/23/gopher-tortoises-a-keystone-species-and-important-native-neighbor/): "approximately the same width as the length of the tortoise". [Tortoise Tracks](https://tortoise-tracks.org/?p=623) (desert tortoise): "usually the size and shape of the tortoise–half moon in shape and flat on the bottom" |
| `penguin` | African penguin | 33 wide, 18 high (means) | wide | 1 | 1 | [San Diego Zoo, citing Frost et al. 1976](https://ielc.libguides.com/sdzg/factsheets/africanpenguin/reproduction-page): "Mean entrance height = 18.2 cm (7.2 in) Mean entrance width = 32.6 cm (12.8)" |
| `kiwi` | North Island brown kiwi | 14 wide, 12 high | round | 0 | 1 | [New Zealand Journal of Ecology](https://newzealandecology.org/nzje/1710/pdf): "a single well-concealed entrance, approximately 14cm wide by 12 cm high" |
| `platypus` | Platypus | 10–15 across | round | 0 | 1 | [Wildlife Queensland](https://wildlife.org.au/?p=1006721): "Burrow entrances in banks are typically 10–15 cm in diameter." |
| `wolf` | Gray wolf | 51–53 wide, 38–41 high | wide | 3 | 1 | [Murie, "The Wolves of Mount McKinley"](https://web.archive.org/web/20250209095725/https://www.nps.gov/parkhistory/online_books/fauna5/fauna2c.htm): "The entrance was 16 inches high and 21 inches wide.", "there was a large mound of dirt at its mouth. The entrance was 15 inches high and 20 inches wide." |
| `coyote` | Coyote | 30 across | round | 1 | 2 | [USDA FEIS](https://research.fs.usda.gov/feis/species-reviews/cala): "Dens are usually about 1 foot (0.3 m) in diameter" |
| `brown_bear` | Brown bear (a dug den) | 40–150 by 30–110 | wide | 2 | 1 | [fRI Research, Alberta](https://friresearch.ca/wp-content/uploads/2023/09/Corrected_HWP_Grizzly_Bear_Den_Brochure_v1-1.pdf): "Entrance 0.4-1.5m x 0.3-1.1m", "Excavated debris can be visible below the entrance of some dens." The source does not say which figure is the width; the larger is taken. |
| `black_bear` | American black bear (an underground den) | 53–77 wide, 29–55 high | wide | 2 | 1 | [Five Minnesota dens](https://pmc.ncbi.nlm.nih.gov/articles/PMC7401642), entrance height by width: "34 × 77", "55 × 53", "36 × 72", "29 × 72", "55 × 55" |
| `hyena` | Striped hyena | 40 across | wide | 1 | 1 | [Mammalian Species 150](https://web.archive.org/web/20160315232513/http://www.science.smith.edu/msi/pdf/i0076-3519-150-01-0001.pdf): "It had a small opening 0.4 m in diameter.", "thus the burrow width is larger than its height" (one lair) |
| `aardwolf` | Aardwolf | 42 wide, 32 high | wide | 1 | 1 | [Mammalian Species 363](https://web.archive.org/web/20140424041751/http://www.science.smith.edu/msi/pdf/i0076-3519-363-01-0001.pdf): "Most dens are oval-shaped, about 32 cm high and 42 cm wide at the entrance" |
| `puffin` | Atlantic puffin | 25 wide at the mouth | wide | 2 | 1 | [Harris, ITE Occasional Paper 10](https://nora.nerc.ac.uk/id/eprint/5288/1/OP10.pdf): "the entrance is usually wider (c. 25 cm ) than the main section of the tunnel", "the vast bulk of it remains within 50 cm" |
| `sand_martin` | Sand martin (bank swallow) | 5.4–6.4 wide, 3.4–3.8 high | wide | 0 | 1 | [Four Turkish colonies](https://pmc.ncbi.nlm.nih.gov/articles/PMC10668749), width and height of the opening: "5.90 ± 0.88 3.40 ± 0.50", "5.40 ± 0.56 3.60 ± 0.73", "6.32 ± 0.76 3.75 ± 0.57", "6.37 ± 0.98 3.82 ± 0.54" |
| `kingfisher` | Common kingfisher | 3.8–5 wide, 7.7–10 high | tall | 0 | 1 | [BBC Wildlife](https://www.discoverwildlife.com/animal-facts/birds/kingfisher-guide): "The tunnel is just 5cm wide". [Bangladesh Journal of Zoology](https://banglajol.info/index.php/BJZ/article/view/30180/20269): "3.8 to 5 cm", "7.7 to 10 cm" |

## Measured tunnels (no entrance measured; the mouth is drawn with the tunnel's cross-section)

The cross-sections are from the appendix of C. R. White's thesis, [chapter 5, "The allometry of burrow geometry"](https://digital.library.adelaide.edu.au/server/api/core/bitstreams/c6926f59-1ddd-41b3-b455-540d1f5e7af1/content), each with the study it took them from.

| Kind | Animal | Cross-section | Shape | Spoil | Holes | Source |
|---|---|---|---|---|---|---|
| `wombat` | Common wombat | 916.7 cm² (39 by 30 cm as drawn) | wide | 3 | 1 | [White's appendix](https://digital.library.adelaide.edu.au/server/api/core/bitstreams/c6926f59-1ddd-41b3-b455-540d1f5e7af1/content): "Vombatus ursinus 35000 916.7 117.9 McIlroy et al. (1981)". [San Diego Zoo](https://ielc.libguides.com/sdzg/factsheets/wombats/behavior): "Generally elliptical in cross-section (width > height)", "deposits outside entrance, creating ramp" |
| `hairy_nosed_wombat` | Southern hairy-nosed wombat | 754.4 cm² | wide | 3 | 2 | [White's appendix](https://digital.library.adelaide.edu.au/server/api/core/bitstreams/c6926f59-1ddd-41b3-b455-540d1f5e7af1/content): "Lasiorhinus latifrons 26000 754.4 Flösser (1984)". [Journal of Zoology](https://www.cambridge.org/core/journals/journal-of-zoology/article/abs/warren-architecture-and-environment-of-the-southern-hairynosed-wombat-lasiorhinus-latifrons/2FE729F84A294F9379B96129D58F3E66): "simple, single-entrance warrens to a system 89 m long with 28 entrances" |
| `springhare` | Springhare | 240.5 cm² (17.5 cm across) | round | 1 | 3 | [White's appendix](https://digital.library.adelaide.edu.au/server/api/core/bitstreams/c6926f59-1ddd-41b3-b455-540d1f5e7af1/content): "Pedetes capensis 3000 240.5 Butynski and Mattingly (1979)". [Handbook of the Mammals of the World 6](https://tb.plazi.org/GgServer/xhtml/1E484E375256FFDB02F3F9244FAE5033): "up to ten entrances" |

## A relative's measure (the animal's own was not found)

| Kind | Drawn for | Measured on | Source |
|---|---|---|---|
| `marmot` | Alpine marmot, hoary marmot | Himalayan marmot: 23–29 cm across, round, spoil 2, 1 hole | [Ecology and Evolution](https://pmc.ncbi.nlm.nih.gov/articles/PMC8258228): "The long axis (28.59 ± 4.32 cm) of the oval‐shaped entrances was significantly longer than the short axis (22.95 ± 3.57 cm)", "Each of their excavated mounds covers a large area of grassland (~2 m2)" |

Also drawn from a relative's row: the Humboldt penguin (the African penguin's), the northern hairy-nosed wombat (the southern's).

## Estimates (a source says it digs; nothing measured was found)

Sized by White's regression of burrow cross-section on body mass, `1.34 M^0.65` cm² with M in grams (pooled over 96 species, r² = 0.95; [thesis chapter 5, Fig. 5.1](https://digital.library.adelaide.edu.au/server/api/core/bitstreams/c6926f59-1ddd-41b3-b455-540d1f5e7af1/content): "Pooled: Ab = 1.34 M 0.65, r2 = 0.95"). The mass is the catalogue's own estimate from the animal's stored length (`stats.ts` `lengthFromMass`, turned round). The coefficients are the thesis's; the journal paper ([Journal of Zoology 265: 395–403](https://www.cambridge.org/core/journals/journal-of-zoology/article/abs/allometry-of-burrow-geometry/16F61BF6B1D22405571FA127C8BDDF99)) was behind a paywall and was not read.

| Kind | Animal | Comes out at | Source that it digs |
|---|---|---|---|
| `fennec` | Fennec fox | about 14 cm across | [Mammalian Species 714](https://web.archive.org/web/20150430024530/http://www.science.smith.edu/msi/pdf/714_Vulpes_zerda.pdf): "The fennec digs its own burrows" |
| `bat_eared_fox` | Bat-eared fox | about 20 cm across | [Animal Diversity Web](https://animaldiversity.org/accounts/Otocyon_megalotis/): "live in dens that are dug by the foxes themselves or those left by other animals such as aardvarks. Dens have multiple entrances" |
| `honey_badger` | Honey badger | about 25 cm across | [Mammalian Species 721](https://web.archive.org/web/20160315210950/http://www.science.smith.edu/msi/pdf/721_Mellivora_capensis.pdf): "dens excavated by themselves, or abandoned burrows of porcupines" |

## Lodgers (drawn at their host's size)

| Animal | Lives in | Source |
|---|---|---|
| Common warthog | an aardvark's burrow | [San Diego Zoo](https://ielc.libguides.com/sdzg/factsheets/warthog_common/behavior): "In the wild, warthogs do not dig their own burrows; rely solely on those constructed by other animals", "Shelter in aardvark burrows" |
| Cape porcupine | an aardvark's burrow | [Mammalian Species 788](https://web.archive.org/web/20160315174620/http://www.science.smith.edu/msi/pdf/i1545-1410-788-1-1.pdf): "H. africaeaustralis either digs burrows or occupies burrows of aardvarks" |
| Corsac fox | a marmot's burrow | [Mammalian Species 832](https://web.archive.org/web/20140427010145/http://www.science.smith.edu/msi/pdf/i1545-1410-832-1-1.pdf): "Dens often are modified burrows of marmots (Marmota bobak)" |
| Yellow mongoose, Cape ground squirrel | the burrow cluster a meerkat shares | [Mammalian Species 432](https://web.archive.org/web/20160315234150/http://www.science.smith.edu/msi/pdf/i0076-3519-432-01-0001.pdf), [781](https://web.archive.org/web/20151123175703/http://www.science.smith.edu/msi/pdf/i1545-1410-781-1-1.pdf): the three share burrow clusters; the meerkat's row is the entrance measured in them |

## No burrow drawn

A species with no row has none: it does not dig, or nothing was found to size one from. Sourced as not burrowing:
- **Hares and jackrabbits** lie in forms. [Mammal Society](https://mammal.org.uk/british-mammals/brown-hare): "Hares do not use burrows, but make a small depression in the ground among long grass – this is known as a form." [USDA FEIS](https://research.fs.usda.gov/feis/species-reviews/leca) (black-tailed jackrabbit): "shallow excavations called forms that are no more than a few centimeters deep."
- **Cottontails** dig only a nest hole. [USDA FEIS](https://research.fs.usda.gov/feis/species-reviews/syfl): "Eastern cottontails do not dig their own dens (other than nest holes) but use burrows dug by other species"
- **Maned wolf.** [Handbook of the Mammals of the World](https://tb.plazi.org/GgServer/xhtml/03ACCF40BF3AFFC77BA1F707F7BCDF51): "All dens found in the wild have been above ground"
- **Martens and the fisher** den in hollow trees and logs (Mammalian Species 289, 156).
- **American woodcock.** [Connecticut DEEP](https://portal.ct.gov/deep/wildlife/fact-sheets/american-woodcock): "The nest is a shallow depression lined with leaves"
- **Domestic dogs** are not a clean case (they do dig before whelping), but no dug den's size was found, so none is drawn.

Looked for and not found, so not drawn: the entrances of the Cape and crested porcupines' own burrows, the sulcata and Russian tortoises, the hairy armadillos, the Christmas Island red crab, the Carolina wolf spider, the field cricket, the golden jackal, and every burrower not named on this page.
