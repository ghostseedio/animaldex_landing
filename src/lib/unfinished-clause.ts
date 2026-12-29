/** Clauses that stop before their noun: "A heavy" of "A heavy, thick-furred hare", "Cold" of "Cold, clear lakes". */
const WAITS_FOR_ITS_NOUN = new RegExp("(?:y|ed|al|ic|ous|ish|ful|less|like|an|ese|\\b(?:a|the|this|its|their|is|are|and|or|whose"
    + "|cold|warm|hot|dark|pale|small|large|big|long|short|slender|slim|deep|shallow|open|dense|thick|thin|wide|narrow|high|low|steep"
    + "|fast|slow|clear|cool|quiet|bold|black|white|cream|grey|gray|brown|red|green|blue|yellow|golden|bright|dull|soft|hard|strong|weak"
    + "|round|flat|broad|old|young|wild|wet|still|calm|clean|tall|bare|oak|soft-water|humid|arid|temperate|remote|rich|loose|moist|damp|native|upright|smooth|rough|sharp|blunt|fine|through|rolling|(?:east|west|north|south)ern))$", "i");
const IS_A_NOUN = new RegExp("\\b(?:\\w*beds?|(?:alkali|mud|reef|salt|sand|tidal) flat|close by|nearby|colony|body|prey|valley|country|sky|belly|family|day|bay|clay|glory|chaparral|understore?y|estuary|canopy|\\w*fly|\\w*(?:reed|seed|weed)|animal|mammal|coral"
    + "|canal|signal|survival|Arctic|Antarctic|Atlantic|Pacific|Baltic|ocean|Caribbean|Mediterranean|Japan|Iran|Pakistan|Bhutan|Italy|Germany|Turkey|Norway|Hungary|Paraguay|Uruguay)$", "i");

export function waitsForItsNoun(clause: string): boolean {
    return WAITS_FOR_ITS_NOUN.test(clause) && !IS_A_NOUN.test(clause);
}
