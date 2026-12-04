/**
 * Sound banks never played (the Ark's calls, clips and the chat's animal sounds), by species_profile_id.
 * A tiny module of its own so the chat does not load the Ark's sound code to read it.
 */

/** Held by the chat's final listen (`AnimalDex/scripts/animal-sounds/data/published-species.csv`, status "held"). */
const FINAL_LISTEN_HELD = [
    "b2c3d4e5-f6a7-4890-b123-456789abcdef", // Red Ant
    "66b6eb21-b4b3-4054-bb39-506d9cf0b8e2", // Rock Cavy
    "9a33d433-8cfb-42e8-aed8-ba8ad62ac2c6", // Ruddy Shelduck
    "94edbb32-d80e-455f-8d71-06d79f1c7c8f", // Ruff
    "e5d7d97f-f3dc-4b26-8260-1766b0a19aac", // Parasitic Wasp
    "2fabfa9a-6ec9-4d71-8cf2-1933edaef6d2", // Human
    "0b84428a-4cce-44c8-af78-b44be673a7d8", // Coypu
    "bc30ba0c-9be5-4823-b101-15c119cb2d5c", // Common Field Grasshopper
    "9ff4678a-df29-48d4-b4d1-95122614b7a2", // Giant Redeye
    "9b02dbbd-dfdc-4dd2-89cd-9c8706dcb91f", // Common Kestrel
    "f6018aef-a61c-4b9f-9d91-39dd54e79e18", // Eurasian Spoonbill
    "7c20fff8-09bd-42ad-bbc2-6f70958f0840", // Quenda
    "eac6f24d-d6ee-44e2-ae4d-e7a14e1ddc8d", // Nacunda Nighthawk
    "9d9329cb-529e-4d7c-81e3-4ec120d89c38", // Surinam Horned Frog
    "5b50ee3a-fc81-480c-bef7-f42a844209a9", // Bateleur
    "fc7c175f-74fc-4236-bc3a-00c56fd00404", // Bee Hummingbird
    "4641397e-9e18-486e-a087-d36c4e2b6555", // Red-crowned Crane
    "ed180bf5-0ea4-485d-8fa6-e6c508bb7add" // Beluga Sturgeon
];

/**
 * Published banks with another animal's recordings, or none at all: a Wikimedia Commons file the catalogue's
 * free-text search matched by a word, which the final listen let through (lane CALLS audit 2026-12-05,
 * ~/AnimalDex-work/calls/stage-2/published-audit.md). Held until each is rebuilt from its own species' recordings.
 */
const WRONG_RECORDINGS_HELD = [
    "31df92dc-8e74-4ac4-b7ec-0afbf47c467d", // Domestic Pig: guinea pig
    "4dfb9fa4-af14-4ee4-ba7f-4a1c8cdc08df", // Drill: a power drill
    "28bd225b-11cf-4135-b380-4ca757d4bfb5", // Domestic Goat: a man imitating a goat
    "e24a55c4-6f42-4bf3-9914-3eb74d149ddb", // Green Peafowl: a spoken joke
    "4dcf8941-aadc-425e-abae-b14ff9fc76ec", // Guira Cuckoo: an agogô, a percussion instrument
    "15a82600-ad8a-4773-adef-31e77f2874a8", // Rhinoceros: rhinoceros hornbill
    "70907582-ca24-5f74-bdd6-8e0563101882", // Termite: an ant, Megaponera analis
    "076f0266-83fe-4af3-827e-ce6f158a6be2", // Sword-billed Hummingbird: a katydid, Common Conehead
    "59f1a1a9-cf08-4418-9baf-b20ddd00ceb3", // Gray Wolf: a dog barking
    "64f95cbc-ffaa-4de0-87a9-55fafe3a82e6", // American Marten: European green woodpecker
    "faf6acad-2897-475d-b155-9fc923b9f22c", // Bank Swallow: black-headed gull
    "45bfa732-3cfe-4bf6-ac8e-9d7f60304023", // Blackbuck: rufous-fronted prinia
    "fe586960-c29e-4b25-8d7e-b5135732ebc2", // Coal Tit: hawfinch
    "96f373a1-0287-4366-b768-457c0d5b5ebd", // Common Wood Pigeon: carrion crow
    "060bfa61-7ecd-42f6-917c-36265b53a195", // Eared Dove: Harris's hawk
    "e25b1be5-f609-4112-bdac-69dfa5f035b0", // Eurasian Woodcock: eastern towhee
    "2a6296c2-1edb-4817-b63d-ec35572bbfcd", // Great Skua: parasitic jaeger
    "3a8b6a1a-000c-4da9-a81e-e17c25bf4f2f", // Guianan Cock-of-the-rock: Andean flicker, Colaptes rupicola: the search matched 'rupicola'
    "aee72f8c-694a-4e7d-8622-be7f1db460a2", // Kagu: common cuckoo
    "bacf33a9-6b21-4eec-aad4-47880be31d2e", // Loggerhead Shrike: grey butcherbird
    "338face2-86a2-4ea2-8ae4-39e58884752c", // Northern Hawk Owl: brown hawk-owl, Ninox scutulata
    "6219966d-391d-498d-91d6-47c6a85bc07d", // Peaceful Dove: zebra dove
    "c772c57d-8ba4-4105-a9a0-3ddcf87eeb07", // Purple Gallinule: western swamphen
    "a2bdeabf-ece3-425b-97de-913fb9a7a750", // Rainbow Lorikeet: superb lyrebird and a tusked frog
    "0bc5e2dd-d2cb-4341-ac84-0e759faed436", // Red Kite: black kite
    "28568cd9-5808-4ff7-99ec-ad08b5ef517a", // Sacred Kingfisher: Pacific koel and an unidentified recording
    "4bd9d7b5-45fc-4e04-bca9-b4a4b6505745", // Sarus Crane: sandhill crane
    "c513ebce-0421-4b92-8d29-a85ecc8e161d", // Siamang: black gibbons
    "91a9711a-078b-4048-ac9a-28a21fee339f", // Snowy Egret: little egret
    "155a02f3-b759-41e8-a58e-57d2d8eb4c74", // Spotted Dove: fulvous-breasted woodpecker
    "ab7ac66b-7770-479f-a7c6-cc7599fb6d1c", // White-tailed Deer: blue-grey gnatcatcher
    "31511a06-0650-4cfd-8831-e7b94867ad63", // Wilson's Snipe: Virginia rail
    "3d70b2ce-04ad-478d-9d93-0df26dd51f01", // Zebra Finch: crested pigeon
    "8b6fd8f9-2480-4e0c-9bc1-3e435f44a358", // American Green Tree Frog: Cope's gray treefrog, Hyla chrysoscelis
    "2f42e66c-acf5-49d0-9933-adf64f22f04e", // Australian Green Tree Frog: Cope's gray treefrog, Hyla chrysoscelis
    "672796aa-7038-4a0d-9c68-1eb53d35f13b", // African Sacred Ibis: red-naped ibis and glossy ibis
    "ea2e2edd-799e-4895-b4ec-96378c0fb732", // Asian Glossy Starling: Asian koel
    "7e20a444-bdad-4bcb-ae39-c258acabda70", // Ankole-Watusi Cattle: western cattle egret
    "836f5d8e-4efc-4ac0-ad55-9f7a600b37ce", // Coscoroba Swan: Bewick's swan
    "5fb9ea26-9fb3-41e8-9b95-36bc5fde8dd6", // Mountain Zebra: Grévy's zebra
    "42982c1c-912b-4112-8f86-ece278dceeeb", // Common Hippopotamus: Grévy's zebra sound effects and 'Various.ungulates'
    "bff73dfd-9557-4a14-b9fe-dde6d39536ac", // American Bison: a grizzly bear eating, 'Various.ungulates', a soundscape
    "cc9d855f-82e6-4c15-aa65-5887eda6a544", // Przewalski's Horse: horses galloping
    "62091192-88f4-4bee-aa99-576c43d8a292", // Vaquita: 'Sonido de Animal no identificado'
    "355114d7-d9b2-44bd-a567-cf23bd454456", // Eurasian Wolf: a dog: 'Lisa, the Finnish Spitz, talking'
    "560495da-5aec-4a88-8f7b-ecf1a85146de", // Boat-billed Heron: an unidentified recording
    "83c23040-6ba9-43bd-b2f1-fc9a07b6cf20", // Song Thrush: an unidentified recording
    "d111ba93-9196-4641-9265-6413c89c6165", // Greater Bee Fly: bee sounds
    // The 'worth a listen' ones with no clean rebuild (stage-2-fix, 12-05): the wrong animal or no call at all.
    "628d61b3-2cbe-49f3-a811-cea9f9f5dff3", // Markhor: a herd of domestic goats
    "1db2ad71-ef3d-43dc-b7a2-f341f9dff8c7", // Mouflon: farm sheep (Mudchute)
    "346e2005-802c-4000-bf9b-722c66506084", // European Wildcat: a house cat meowing and purring
    "cbdf4dc0-2503-4342-b159-adc5a7cc02c6", // Brown Bear: a grizzly chewing, not a call
    "9bea2025-e1b9-4ab7-96eb-2bfb90dfcbfc", // Grévy's Zebra: a 'Sound Effects' upload of uncertain origin
];

export const HELD_SOUND_BANKS: ReadonlySet<string> = new Set([...FINAL_LISTEN_HELD, ...WRONG_RECORDINGS_HELD]);

/** Whether a species' bank must stay quiet. */
export function soundBankHeld(speciesProfileId: string | null | undefined): boolean {
    return Boolean(speciesProfileId) && HELD_SOUND_BANKS.has(speciesProfileId!.toLowerCase());
}
