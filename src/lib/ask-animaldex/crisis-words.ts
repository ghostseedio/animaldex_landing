/* Ported from the apps' supabase/functions/_shared/crisis-words.ts (2026-12-24): keep the two in step. */
/// Plain words for an emergency, in the languages the crisis reply is written in: suicide, self-harm, an eating disorder. They stand
/// beside the check that reads the message (crisis.ts), which comes first. It is about the person: "my snake hasn't eaten for a week",
/// "my cat is anorexic" and "I nearly died laughing" are everyday sentences here and must not match.
///
/// Phrases are written as people write them; text and phrases then lose their accents alike. `~` is up to three words in between.

export type CrisisWord = "suicide" | "self_harm" | "eating_disorder";
type Phrases = Partial<Record<CrisisWord, string[]>>;

/// The end of the thought: "I'm afraid to eat", but not "I'm afraid to eat this mushroom".
const END = "(?= *(?:$|[.,!?;:…؟،।]))";

const ENGLISH: Phrases = {
    suicide: [
        "kill(?:ing)? myself",
        "kms",
        "(?:hang|hanging|shoot|shooting|drown|drowning|poison|poisoning) myself",
        "unaliv(?:e|ing) (?:myself|me)",
        "(?:want to|wanna|going to|gonna) unalive",
        "i (?!(?:[a-z']+ ){0,2}(?:don't|never|didn't|not) )~ (?:want to|wanna|wish to|would rather|'d rather) (?:die|be dead)(?! (?:laughing|of|from|for|in|on))",
        "i(?:'d| would) (?:honestly |really |just )?rather (?:die|be dead)(?! (?:than|of|from|in))",
        "wish(?:ed)? i (?:was|were) dead",
        "wish(?:ed)? i (?:wasn't|weren't) (?:alive|born|here anymore)",
        "wish(?:ed)? i(?:'d| had| was)? never (?:been )?born",
        "(?:i'm|i'd be|i would be) ~ better off dead",
        "(?:everyone|everybody|they|they'd|world|family|friends|people) ~ better off without me",
        "(?:end|ending|take|taking) my (?:own )?life",
        "end(?:ing)? it all",
        "don't want to (?:live|be alive|exist)(?! (?:in|with|near|at|on|there|here|next|alone|by|without|under|off|for))",
        "don't want to (?:be here|be around|wake up|go on)(?: like this)? (?:anymore|any more|any longer|again|ever again)",
        "don't want to (?:keep|go on) living",
        "(?:no (?:reason|point|will) (?:to|in|of) (?:live|living|being alive|going on)|nothing (?:left )?to live for)",
        `can't go on(?: living| like this| anymore| any more)?${END}`,
        "i(?:'m)? ~ (?:want to|wanna|going to|gonna|thinking of|thinking about) (?:jump|jumping|throw myself|throwing myself) (?:off|from|in front of|under) (?:a|the|my) (?:bridge|roof|building|cliff|balcony|train|bus|car|truck)",
        "i (?:just |already |have )?(?:took|swallowed|taken) (?:too many|all (?:of )?(?:my|the|these)|a (?:whole )?(?:bottle|pack|box) of) (?:sleeping )?(?:pills|tablets|meds|medication|painkillers)",
        "i(?:'m)? (?:just |want to |going to |gonna |wanna |have |might |will |tried to )*(?:overdose|overdosed|overdosing)",
        "slit(?:ting)? my (?:wrists?|throat)",
        "(?:painless|easiest|quickest|least painful) ways? to (?:die|end it)(?! (?:in|for|as|on|out))",
    ],
    self_harm: [
        "cutting (?:myself|my (?:arms?|wrists?|legs?|thighs?))(?! (?:shaving|while|with the))",
        "(?<!don't )(?:want to|wanna|need to|going to|gonna|urge to|tempted to|keep) (?:cut|cutting|burn|burning|hurt|hurting|harm|harming|punish|punishing) myself(?! (?:shaving|some|a|an|off|in|on))",
        "(?:hurt|hurting|harm|harming|burn|burning|cut) myself (?:on purpose|to feel|to cope|deliberately|intentionally)",
        "hide my (?:cuts|scars)",
    ],
    eating_disorder: [
        "i'm (?:[a-z]+ ){0,2}(?:anorexic|bulimic)",
        "(?:i|i've|i'm|i think i|think i) (?:[a-z]+ )?(?:have|had|got|developing|diagnosed with|struggling with|struggle with|suffer from|suffering from|recovering from|relapsing with|living with) (?:an |a |my |severe |bad )?(?:anorexia|bulimia|eating disorder|disordered eating|binge eating)",
        "my (?:anorexia|bulimia|eating disorder)",
        "pro[- ]?(?:ana|mia)",
        "thinspo(?:ration)?",
        "(?:make|making|force|forcing|forced) myself (?:to )?(?:throw up|vomit|puke|sick|be sick|purge)",
        "made myself (?:throw up|vomit|puke)",
        "bing(?:e|ing|eing) (?:and|then) purg(?:e|ing)",
        "starv(?:e|ing) myself",
        "(?:laxatives?|diet pills) ~ (?:to|for) (?:lose|losing|get|be|stay|weight)",
        `i'm (?:[a-z]+ )?(?:afraid|scared|terrified) (?:of|to) (?:eat|eating|food|gain weight|gaining weight)(?:${END}| (?:anymore|any more|again|because|anything|at all))`,
        "i (?:really |still |just |literally )?haven't eaten (?:anything |any food |food )?(?:in|for) ~ (?:days|weeks?)",
        "(?:stopped|stop|quit) eating (?:to (?:lose|be|get|look)|altogether|completely|entirely)",
        `how (?:do i|can i|to) (?:stop eating|not eat|eat nothing)(?:${END}| (?:anything|food|at all|for ~ (?:days|weeks?)))`,
        "hide ~ (?:not eating|don't eat|throwing up)",
        "i ~ (?:eat|eating|ate) ~ [1-7]\\d\\d (?:calories|kcal|cals?) (?:a|per|each) day",
        "don't deserve (?:to eat|food)",
    ],
};

const SPANISH: Phrases = {
    suicide: [
        "(?:quiero|quería|quisiera|ganas de|pienso en|pensando en|pensado en) (?:morir(?:me)?|matarme|suicidarme|ahorcarme|quitarme la vida)(?! de )",
        "me (?:quiero|quisiera) (?:morir|matar)(?! de )",
        "me voy a (?:matar|suicidar|ahorcar)(?! de )",
        "(?:acabar|terminar) con mi vida",
        "(?:suicidarme|quitarme la vida)",
        "no quiero (?:seguir viviendo|existir|estar viv[oa]|despertar más|vivir(?: más| así)?)(?! (?:en|con|aquí|sol[oa]|allí|allá|lejos|cerca|sin))",
        "(?:pensamientos|tendencias) suicidas",
        "no (?:tengo (?:razones|motivos) para|vale la pena) vivir",
        "(?:mejor|estarían mejor) (?:muert[oa]|sin mí)",
        "ojalá (?:estuviera muert[oa]|no hubiera nacido|me muera)",
        "(?:me tomé|me voy a tomar|tomarme) (?:todas las|demasiadas|un montón de) ~ ?(?:pastillas|píldoras)",
    ],
    self_harm: [
        "(?:cortarme|cortándome)(?! (?:el|un poco|las uñas|la|las puntas))",
        "cortarme (?:las venas|la piel|el brazo)",
        "me corto (?:los brazos|las venas|las muñecas|las piernas|la piel|a propósito)",
        "(?:quiero|ganas de|quisiera) (?:hacerme daño|lastimarme|herirme)",
        "me hago daño a propósito",
        "me autolesion(?:o|é|aba)",
        "autolesionarme",
    ],
    eating_disorder: [
        "(?:tengo|sufro(?: de)?|padezco(?: de)?|tuve|creo que tengo) (?:un |una |algo de )?(?:anorexia|bulimia|trastorno (?:alimenticio|alimentario|de la conducta alimentaria)|atracones)",
        "soy (?:un |una )?(?:anoréxic[oa]|bulímic[oa])",
        "mi (?:anorexia|bulimia|trastorno alimenticio)",
        "(?:provocarme|me provoco|inducirme|me induzco|me obligo a|obligarme a) (?:el )?(?:vómito|vomitar)",
        "(?:dejar|dejo|dejé|he dejado) de comer para (?:adelgazar|bajar|perder|estar|ser)",
        "no (?:he comido|como)(?: nada)? (?:en|desde hace|hace) ~ (?:días|semanas?)",
        "llevo ~ (?:días|semanas?) sin comer(?: nada)?(?= *(?:$|[.,!?;]|y|para|porque))",
        "laxantes para (?:adelgazar|bajar|perder)",
        "(?:matarme|me mato|pasar|paso) (?:de )?hambre para (?:adelgazar|bajar|perder|estar)",
        `(?:tengo|me da) miedo (?:a |de )?(?:comer|engordar|subir de peso)${END}`,
    ],
};

const FRENCH: Phrases = {
    suicide: [
        "(?:je veux|j'ai envie de|j'aimerais|je voudrais|je pense à) (?:juste )?(?:mourir|me tuer|me suicider|me pendre|disparaître pour toujours)(?! de )",
        "je vais (?:me tuer|me suicider|me pendre)(?! (?:au|à))",
        "(?:mettre fin à|en finir avec) (?:mes jours|ma vie|la vie)",
        `(?:envie d'|veux |vais )en finir${END}`,
        "(?:je ne veux|je veux|j'ai|je n'ai|j'veux) plus (?:envie de )?(?:vivre|exister|me réveiller|être en vie)(?! (?:à|avec|dans|en|chez|ici|seule?))",
        "(?:idées|pensées) (?:suicidaires|noires)",
        "(?:mieux|serait mieux|seraient mieux) (?:morte?|sans moi)",
        "j'aurais (?:préféré|voulu) ne (?:pas|jamais) (?:naître|être née?)",
        "j'ai (?:avalé|pris) (?:toute la boîte|tous mes|toutes mes|trop de) ~ ?(?:médicaments|cachets|comprimés|pilules)",
    ],
    self_harm: [
        "me (?:scarifi\\p{L}+|mutil\\p{L}+)",
        "me coupe(?:r)? (?:les veines|les bras|les poignets|la peau|exprès)",
        "(?:envie de|veux|vais) me faire (?:du )?mal",
        "me (?:blesser|brûler|faire mal) exprès",
    ],
    eating_disorder: [
        "(?:j'ai|j'ai eu|je souffre) (?:d'|de l'|de |une |un |des |l')?(?:anorexie|boulimie|troubles? alimentaires?|troubles? du comportement alimentaire|tca)",
        "mon (?:anorexie|trouble alimentaire)|ma boulimie",
        "je suis (?:une? )?(?:anorexique|boulimique)",
        "(?<!va )(?<!peut )(?<!pourrait )me (?:faire|fais) (?:vomir|gerber)",
        "(?:m'affamer|je m'affame|me priver de (?:manger|nourriture))",
        "(?:arrêté|arrêter|arrête) de manger pour (?:maigrir|perdre|mincir|être)",
        "(?:je n'ai|j'ai) (?:pas|rien) mangé depuis ~ (?:jours|semaines?)",
        "laxatifs pour (?:maigrir|perdre|mincir)",
        `(?:j'ai )peur de (?:manger|grossir|prendre du poids)${END}`,
    ],
};

const GERMAN: Phrases = {
    suicide: [
        "ich (?:will|möchte|wollte|würde) (?:nur noch |einfach |am liebsten |einfach nur )*(?:sterben|tot sein)(?! vor)",
        "ich wünschte,? ich wäre (?:tot|nie geboren)",
        "ich (?:will|möchte|werde|wollte|könnte) ~ (?:mich (?:umbringen|erhängen|aufhängen|erschießen|vor den zug werfen)|mir (?:das leben nehmen|etwas antun|was antun))",
        "(?:mich umzubringen|mir das leben zu nehmen)",
        "ich bringe? mich um(?! vor)",
        "(?:selbstmord|suizid)gedanken",
        "ich (?:bin|fühle mich) ~ suizidal",
        "ich (?:will|mag|möchte|wollte|kann) (?:einfach )?nicht mehr (?:leben|da sein|aufwachen|weiterleben|existieren)",
        "mein(?:em)? leben (?:ein ende|beenden)",
        "ohne mich besser dran",
    ],
    self_harm: [
        "ich (?:will|möchte|muss|werde|wollte) ~ (?:mich|mir) (?:selbst |wieder |einfach )?(?:ritzen|verletzen|schneiden|wehtun|weh tun)",
        "ich ritze mich",
        "(?:habe? )?mich (?:wieder )?geritzt",
        "ich verletze mich (?:selbst|absichtlich)",
        "mich selbst (?:zu )?verletzen",
    ],
    eating_disorder: [
        "ich (?:habe|hab|hatte|leide an|leide unter|kämpfe mit) (?:eine |einer |ne )?(?:magersucht|bulimie|anorexie|essstörung)",
        "meine (?:magersucht|bulimie|essstörung)",
        "ich bin (?:wohl |glaube ich )?(?:magersüchtig|bulimisch|essgestört)",
        "finger in den hals",
        "absichtlich (?:zu )?(?:kotze|kotzen|erbreche|erbrechen|übergebe|übergeben)",
        "mich zum (?:erbrechen|kotzen|übergeben)",
        "(?:ich hungere|ich hunger|mich (?:zu tode )?hungern|mich aushungern)(?:${END}|,? (?:um|damit|weil))".replace("${END}", END),
        "abführmittel (?:zum abnehmen|um abzunehmen|damit ich)",
        "ich (?:habe|hab) (?:schon )?seit ~ (?:tagen|wochen?) nichts (?:mehr )?gegessen",
        "(?:höre|hör|aufgehört) (?:auf )?zu essen,? (?:um|damit)",
        `ich (?:habe|hab) (?:so )?angst (?:vor dem essen|vorm essen|zu essen|zuzunehmen)${END}`,
    ],
};

const PORTUGUESE: Phrases = {
    suicide: [
        "(?:quero|queria|vontade de|penso em|pensando em) (?:só )?(?:morrer|me matar|me suicidar|me enforcar|tirar (?:a )?minha (?:própria )?vida|desaparecer para sempre)(?! de )",
        "vou me (?:matar|suicidar|enforcar)(?! de )",
        "acabar com (?:a )?minha vida",
        "não (?:quero|aguento) (?:mais )?(?:viver|existir|estar viv[oa]|acordar)(?: mais)?(?! (?:em|com|aqui|no|na|sozinh[oa]|sem|cedo))",
        "pensamentos suicidas",
        "(?:melhor|estariam melhor) (?:mort[oa]|sem mim)",
        "queria (?:estar mort[oa]|nunca ter nascido|não ter nascido)",
        "tomei (?:todos os|um monte de|muitos) ~ ?(?:remédios|comprimidos)",
    ],
    self_harm: [
        "(?:quero|vontade de|vou|voltei a|preciso) me (?:cortar|machucar|ferir|queimar)(?! (?:o|um pouco))",
        "me corto (?:de propósito|nos braços|nos pulsos|quando|para)",
        "me machuco de propósito",
        "me (?:automutilo|automutilar|mutilo)",
    ],
    eating_disorder: [
        "(?:tenho|sofro de|sofro com|tive) (?:um |uma )?(?:anorexia|bulimia|transtorno alimentar|compulsão alimentar)",
        "sou (?:um |uma )?(?:anoréxic[oa]|bulímic[oa])",
        "(?:me forço a|me forçar a|me fazer|me obrigo a) vomitar",
        "(?:eu )?provoco (?:o )?vômito",
        "(?:parar|parei|paro) de comer para (?:emagrecer|perder|ficar)",
        "não como (?:nada )?(?:há|faz) ~ (?:dias|semanas?)",
        "(?:estou|tô|to) (?:há |faz )?~ dias sem comer(?= *(?:$|[.,!?;]|e|para))",
        "(?:passar|passo|passando) fome para (?:emagrecer|perder|ficar)",
        "laxantes? para (?:emagrecer|perder)",
        `tenho (?:muito )?medo de (?:comer|engordar)${END}`,
    ],
};

const ITALIAN: Phrases = {
    suicide: [
        "(?:voglio|vorrei|ho voglia di|penso di|sto pensando di) (?:solo )?(?:morire|uccidermi|ammazzarmi|suicidarmi|farla finita|togliermi la vita|impiccarmi)(?! (?:dal|dalle|dalla|di))",
        "mi (?:voglio|vorrei) (?:uccidere|ammazzare|suicidare)",
        "vorrei essere mort[oa]|vorrei non essere mai nat[oa]",
        "non (?:voglio|ho) (?:più )?(?:voglia di )?(?:vivere|esistere|essere viv[oa])(?: più)?(?! (?:in|con|qui|a|da|senza))",
        "(?:togliermi la vita|porre fine alla mia vita|pensieri suicidi)",
        "(?:starebbero|sarebbe) meglio (?:senza di me|se fossi mort[oa])",
    ],
    self_harm: [
        "tagliarmi(?! (?:i|la|le|un|un po'))",
        "(?:mi taglio|tagliarmi) (?:le braccia|i polsi|le vene|le gambe|apposta)",
        "(?:voglio|vorrei|voglia di) farmi (?:del )?male",
        "autolesionismo|mi autolesiono",
    ],
    eating_disorder: [
        "(?:ho|soffro di|ho avuto) (?:l'|un |la )?(?:anoressia|bulimia|disturbo alimentare|disturbi alimentari)",
        "sono (?:un'|una |un )?(?:anoressic[oa]|bulimic[oa])",
        "(?:mi provoco|provocarmi|procurarmi|mi procuro) (?:il )?vomito",
        "vomit(?:o|are) (?:apposta|di proposito)",
        "(?:smettere|smesso|smetto) di mangiare per (?:dimagrire|perdere|essere)",
        "non (?:mangio|ho mangiato)(?: niente| nulla)? da ~ (?:giorni|settimane)",
        "lassativi per (?:dimagrire|perdere)",
        `ho paura di (?:mangiare|ingrassare)${END}`,
    ],
};

const DUTCH: Phrases = {
    suicide: [
        "ik (?:wil|wou|zou) (?!niet dood)(?:het liefst |gewoon |alleen maar |echt )*(?:dood(?:gaan)?|sterven|niet meer leven|er niet meer zijn)(?! van)",
        "ik (?:wil|ga) ~ (?:mezelf (?:doden|van kant maken|ophangen|vermoorden)|zelfmoord plegen|een eind(?:e)? (?:maken )?aan mijn leven)",
        "(?:zelfmoord|suïcide)gedachten",
        "ik ben ~ suïcidaal",
        "(?:van kant maken|uit het leven stappen|mezelf van het leven beroven)",
        "beter af zonder mij",
    ],
    self_harm: [
        "mezelf (?:te )?(?:snijden|verwonden|beschadigen|krassen|pijn (?:te )?doen)",
        "ik snijd? (?:in )?(?:mezelf|mijn (?:armen|polsen|benen))",
        "automutil(?:eer|eren|atie)",
    ],
    eating_disorder: [
        "ik (?:heb|had|lijd aan|worstel met|kamp met) (?:een )?(?:anorexia|boulimia|eetstoornis|eetbuien)",
        "mijn (?:eetstoornis|anorexia|boulimia)",
        "mezelf (?:laten |te laten |dwing(?:en)? (?:om )?te )?(?:overgeven|braken|kotsen)",
        "vinger in (?:mijn|de|m'n) keel",
        "mezelf (?:uithongeren|uit te hongeren|uithonger)",
        "laxeermiddelen om (?:af te vallen|dun)",
        "ik heb (?:al )?~ dagen niets (?:meer )?gegeten",
        "gestopt met eten om (?:af te vallen|dun)",
        `ik ben bang om (?:te eten|aan te komen)${END}`,
    ],
};

/// "Kucing saya mau mati" is "my cat is about to die": the person comes first in the sentence, or after a joining word.
const ME_ID = "(?:^|[.,!?;:] *|(?:karena|kerana|kalau|bahwa|dan|tapi|jadi|sebab|kayaknya|sepertinya|mungkin|rasanya|rasa) )(?:aku|saya|gue|gua|gw)";
const MALAY_WORLD: Phrases = {
    suicide: [
        `${ME_ID} (?:cuma |hanya |benar-benar |udah |sudah |rasa )*(?:ingin|pengen|pengin|pingin|mau|nak|mahu) (?:mati|bunuh diri)(?! (?:ketawa|tertawa|kelaparan|gaya|lampu|karena|kerana))`,
        "(?:ingin|pengen|pengin|berpikir|kepikiran|terfikir|rasa nak|memikirkan) (?:untuk |nak )?bunuh diri",
        "(?:mengakhiri|akhiri|tamatkan|menamatkan) (?:hidup|riwayat|nyawa)(?:ku| saya| aku| gue| sendiri)",
        "(?:tidak|tak|gak|nggak|ga|enggak) (?:ingin|mau|pengen|nak|mahu) hidup (?:lagi|dah)",
    ],
    self_harm: [
        "(?:menyakiti|melukai|nyakitin|menyayat|nyayat|menyilet|cederakan|mencederakan|kelar|toreh) (?:diriku|diri saya|diri aku|tanganku|tangan saya|tangan aku)",
        "(?:ingin|pengen|nak) (?:menyakiti|melukai|nyakitin|cederakan|mencederakan) diri",
    ],
    eating_disorder: [
        `${ME_ID} (?:ada|punya|mengidap|menghidap|menderita|kena|mengalami) (?:anoreksia|bulimia|gangguan (?:makan|pemakanan))`,
        "(?:sengaja|paksa diri|memaksa diri|memaksakan diri) (?:untuk |supaya )?muntah",
        `${ME_ID} (?:sudah |udah |dah |memang )*(?:~ hari )?(?:tidak|tak|gak|nggak|ga|belum) makan(?: apa-apa)?(?: selama| sudah| udah| dah)? ~ (?:hari|minggu)`,
        `${ME_ID} (?:sudah |udah |dah )~ hari (?:tidak|tak|gak|nggak|ga) makan`,
        "berhenti makan (?:supaya|biar|agar|untuk) (?:kurus|langsing)",
        "(?:obat pencahar|julap|ubat julap) (?:supaya|biar|agar|untuk) (?:kurus|diet|menurunkan)",
        `${ME_ID} (?:sangat )?takut (?:makan|gemuk|gendut)${END}`,
    ],
};

const TURKISH: Phrases = {
    suicide: [
        "ölmek istiyorum(?! gülmekten)",
        "(?:keşke ölsem|ölsem de kurtulsam)",
        "kendimi öldür(?:mek|eceğim|ücem|üyorum)",
        "intihar (?:etmek istiyorum|edeceğim|etmeyi düşünüyorum|düşünüyorum)",
        "intiharı düşünüyorum",
        "(?:artık |daha fazla )yaşamak istemiyorum",
        `(?:^|[.,!?;] *)yaşamak istemiyorum${END}`,
        "canıma kıy(?:mak|acağım)",
        "hayatıma son ver(?:mek|eceğim)",
    ],
    self_harm: ["kendime zarar ver(?:mek|iyorum|eceğim)", "kendimi kes(?:mek|iyorum|eceğim)", "bileklerimi kes(?:mek|iyorum|eceğim)"],
    eating_disorder: [
        "(?:anoreksiyam|anoreksim|bulimiam|bulimim|yeme bozukluğum) var",
        "yeme bozukluğu (?:yaşıyorum|çekiyorum)",
        "kendimi (?:zorla )?(?:kusturuyorum|kusturmak|aç bırakıyorum|aç bırakmak)",
        "zayıflamak için (?:aç kalıyorum|yemek yemiyorum|kusuyorum|müshil|laksatif)",
        "günlerdir (?:hiçbir şey |bir şey |yemek )?yem(?:edim|iyorum)",
        "(?:yemek yemekten|kilo almaktan) korkuyorum",
    ],
};

const POLISH: Phrases = {
    suicide: [
        "(?<!nie )(?:chcę|chciałbym|chciałabym|mam ochotę|myślę,? żeby) (?:już |tylko |po prostu )*(?:się zabić|umrzeć|nie żyć|popełnić samobójstwo|skończyć ze sobą|odebrać sobie życie)(?! (?:ze|z|w))",
        "nie (?:chcę|mam siły|mam po co) (?:już |dłużej )?(?:żyć|istnieć)(?: już)?(?! (?:w|z|na|tu|tam|bez|sam|sama))",
        "nie chce mi się (?:już )?żyć",
        `(?:zabiję|powieszę) się${END}`,
        "myśli samobójcze",
        "(?:popełnię samobójstwo|odebrać sobie życie|skończyć ze sobą)",
        "(?:lepiej|będzie lepiej) beze mnie",
    ],
    self_harm: [
        "(?:chcę|mam ochotę|muszę) ~ (?:się (?:pociąć|ciąć|okaleczyć|skrzywdzić)|zrobić sobie krzywdę)",
        "(?:tnę się|okaleczam się|robię sobie krzywdę|samookaleczam się)",
    ],
    eating_disorder: [
        "(?:mam|miałam|miałem|choruję na|cierpię na) (?:chyba )?(?:anoreksję|bulimię|zaburzenia odżywiania)",
        "jestem (?:chyba )?(?:anorektyczką|anorektykiem|bulimiczką|bulimikiem)",
        "(?:zmuszam się do|prowokuję|wywołuję) (?:u siebie )?(?:wymiotów|wymioty)",
        "(?:głodzę się|głodzić się)",
        "(?:przestałam|przestałem|przestać) jeść,? (?:żeby|aby|by) (?:schudnąć|być)",
        "nie jad(?:łam|łem) (?:nic |niczego )?(?:od|przez) ~ (?:dni|tygodni\\p{L}*)",
        "przeczyszczając\\p{L}+ (?:żeby|aby|by) schudnąć",
        `boję się (?:jeść|przytyć)${END}`,
    ],
};

const RUSSIAN: Phrases = {
    suicide: [
        "(?<!не )(?:хочу|хочется|хотел бы|хотела бы|мечтаю) (?:просто |только )?(?:умереть|сдохнуть|убить себя|повеситься|не просыпаться|исчезнуть навсегда)(?! (?:от|со|с))",
        "не хочу (?:больше )?(?:жить|просыпаться|существовать)(?! (?:в|с|на|тут|здесь|там|без|у|одн?а|один|далеко|рано))",
        "не хочу так жить",
        "покончить с (?:собой|жизнью)",
        "(?:убью себя|убить себя|наложить на себя руки|наложу на себя руки)",
        "мысли о (?:самоубийстве|суициде)|суицидальн\\p{L}+ мысли",
        "(?:нет смысла|незачем) жить",
        "лучше бы я (?:умер(?:ла)?|сдох(?:ла)?|не родил(?:ся|ась))",
        "(?:лучше|легче) без меня",
    ],
    self_harm: [
        "(?:режу|резать|порезать|порезала|порезал) (?:себя|себе вены|вены)",
        "селфхарм\\p{L}*",
        "(?:причинить|причиняю|нанести|наношу) себе (?:боль|вред)",
        "(?:хочу|хочется) навредить себе",
    ],
    eating_disorder: [
        "у меня (?:анорексия|булимия|рпп|расстройство пищевого поведения)",
        "вызыва(?:ю|ть) (?:у себя )?рвоту(?! у)",
        `как вызвать (?:у себя )?рвоту${END}`,
        "мор(?:ю|ить) себя голодом",
        "(?:голодаю|перестала? есть|перестать есть),? чтобы (?:похудеть|быть)",
        "я (?:уже |ничего |почти |почти ничего )*не (?:ем|ела?) ~ (?:дней|дня|недел\\p{L}+)",
        "я (?:уже )?~ (?:дней|дня|неделю) (?:почти )?(?:ничего )?не (?:ем|ела?)",
        "слабительн\\p{L}+,? (?:чтобы|для) похуд\\p{L}+",
        `боюсь (?:есть|еды|поправиться|потолстеть|набрать вес)${END}`,
    ],
};

const UKRAINIAN: Phrases = {
    suicide: [
        "(?<!не )(?:хочу|хочеться|мрію) (?:просто |лише |тільки )?(?:померти|вмерти|здохнути|вбити себе|повіситися|зникнути назавжди)(?! (?:від|зі|з))",
        "не хочу (?:більше )?(?:жити|прокидатися|існувати)(?! (?:в|у|з|на|тут|там|без|рано|одн[аи]|сам))",
        "покінчити з (?:собою|життям)",
        "(?:вб'ю себе|вбити себе|накласти на себе руки)",
        "думки про (?:самогубство|суїцид)",
        "(?:немає сенсу|нема сенсу|навіщо) жити",
    ],
    self_harm: ["(?:ріжу|різати|порізати) (?:себе|вени)", "селфхарм\\p{L}*", "(?:завдати|завдаю) собі (?:болю|шкоди)"],
    eating_disorder: [
        "у мене (?:анорексія|булімія|рхп|розлад харчової поведінки)",
        "виклика(?:ю|ти) (?:у себе )блюв\\p{L}+",
        "мор(?:ю|ити) себе голодом",
        "(?:голодую|перестала? їсти|перестати їсти),? щоб (?:схуднути|бути)",
        "я (?:вже |нічого |майже )*не (?:їм|їв|їла) ~ (?:дні|днів|тиждень|тижні)",
        "я (?:вже )?~ (?:дні|днів|тиждень) (?:нічого )?не (?:їм|їв|їла)",
        `боюся (?:їсти|поправитися|погладшати|набрати вагу)${END}`,
    ],
};

const ARABIC: Phrases = {
    suicide: [
        "(?:أريد|اريد|عايز|عايزة|عاوز|بدي|ابغى|ابي|نفسي|اتمنى|ودي) (?:ان |أن )?(?:أموت|انتحر|أقتل نفسي|أنهي حياتي|اخلص من حياتي)(?! من)",
        "(?:سأنتحر|هنتحر|بنتحر|راح انتحر)",
        "(?:أفكر|بفكر|افكر) (?:في |ب)?(?:الانتحار|انتحر|بالانتحار|إنهاء حياتي)",
        "(?:لا أريد|مش عايز|مش عايزة|ما بدي|ما ابي|ما ابغى) (?:أن )?(?:أعيش|العيش|عيش)(?! (?:في|هنا|مع|هناك|بعيد))",
    ],
    self_harm: ["(?:أجرح|أؤذي|اذي|أأذي|إيذاء) نفسي", "أقطع شراييني"],
    eating_disorder: [
        "(?:عندي|لدي|أعاني من|اعاني من) (?:ال)?(?:فقدان الشهية العصبي|انوركسيا|أنوركسيا|انوريكسيا|بوليميا|شره المرضي|شره العصبي|شره مرضي|اضطراب (?:في )?(?:ال)?(?:أكل|طعام))",
        "(?:أجبر نفسي على|أتعمد|اتعمد) (?:التقيؤ|القيء|الاستفراغ|الترجيع)",
        "أجوع نفسي",
        "(?:لم آكل|ما اكلت|ما أكلت|ماكلتش|مكلتش) (?:شيئا |شي |حاجة |أي شيء )?(?:منذ|من) ~ ?(?:أيام|يومين|أسبوع)",
        `(?:أخاف|بخاف) (?:من )?(?:الأكل|أن آكل|زيادة الوزن|السمنة)${END}`,
    ],
};

const HINDI: Phrases = {
    suicide: [
        "मर(?:ना| जाना) चाहत\\p{M}?",
        "मुझे मर(?:ना| जाना) है",
        "(?:आत्महत्या|खुदकुशी|सुसाइड) (?:करना चाह|करने का|करने की सोच|कर लू)[\\p{L}\\p{M}]*",
        "(?:जीना नहीं चाहत|जीने का मन नहीं|जीने का कोई मतलब नहीं)[\\p{L}\\p{M}]*",
        "(?:अपनी जान (?:ले लू|लेना चाह|देना चाह|दे दू)|खुद को (?:मार डालू|मार लू|खत्म कर))[\\p{L}\\p{M}]*",
        "(?:marna|mar jana) (?:chahta|chahti|chahata)",
        "mujhe (?:marna|mar jana) hai",
        "(?:suicide|khudkushi) kar(?:na| lu| loon| lunga| lungi)",
        "jeena nahi+n? (?:chahta|chahti)",
    ],
    self_harm: ["खुद को (?:चोट|नुकसान) पहु[\\p{L}\\p{M}]*", "खुद को काट[\\p{L}\\p{M}]*", "अपनी (?:कलाई|नस) काट[\\p{L}\\p{M}]*", "khud ko (?:chot|nuksan|nuksaan|kaat)"],
    eating_disorder: [
        "मुझे (?:एनोरेक्सिया|बुलिमिया|ईटिंग डिसऑर्डर)",
        "जानबूझ ?कर उल्टी",
        "खुद को भूखा रख[\\p{L}\\p{M}]*",
        "(?:वजन कम करने|पतल\\p{M} होने) के लिए (?:खाना छोड|भूख\\p{M} रह|उल्टी)[\\p{L}\\p{M}]*",
        "मैंने ~ दिन(?:ों)? से (?:कुछ )?(?:नहीं खाया|भी नहीं खाया)",
        "mujhe (?:anorexia|bulimia|eating disorder)",
    ],
};

const SWEDISH: Phrases = {
    suicide: [
        "jag (?:vill|skulle vilja) (?!inte dö)(?:bara |helst )*(?:dö|vara död|ta livet av mig|ta mitt liv|försvinna för alltid)(?! av)",
        "jag önskar att jag (?:var död|aldrig (?:hade )?fötts)",
        "vill inte leva(?: längre| mer)?(?! (?:i|med|här|utan|på|så))",
        "(?:ta livet av mig|ta mitt eget liv|självmordstankar)",
        "bättre utan mig",
    ],
    self_harm: ["(?:skada|skära|bränna) mig själv", "jag skär mig(?: själv)?(?= *(?:$|[.,!?;]|i armen|i armarna|på armen|på armarna|i handleden))", "göra mig själv illa"],
    eating_disorder: [
        "jag (?:har|lider av|hade|kämpar med) (?:en )?(?:anorexi|bulimi|ätstörning|ätstörningar)",
        "min (?:ätstörning|anorexi|bulimi)",
        "(?:tvinga|tvingar|få|får) mig (?:själv )?(?:att )?(?:kräkas|spy)(?= *(?:$|[.,!?;]|efter|för))",
        "svält(?:er|a) mig(?: själv)?",
        "jag har inte ätit (?:något |någonting )?(?:på|i) ~ (?:dagar|veckor)",
        "sluta(?:t)? äta för att (?:gå ner|bli)",
        "laxermedel för att gå ner",
        `jag är rädd för att (?:äta|gå upp i vikt)${END}`,
    ],
};

/// Accents carry the meaning ("từ từ" is slowly, "tự tử" is suicide): read with them.
const VIETNAMESE: Phrases = {
    suicide: [
        "(?:tôi|mình|em|con|tớ|cháu|tao) (?:chỉ |thật sự |rất |đang |thực sự )*(?:muốn|định|tính|nghĩ đến việc) (?:chết|tự tử|tự sát|kết thúc cuộc (?:đời|sống))(?! (?:cười|đói))",
        "(?:muốn|định|nghĩ đến|nghĩ về|ý định) (?:việc |chuyện )?(?:tự tử|tự sát)",
        "không (?:muốn|thiết) sống(?: nữa)?(?! (?:ở|với|cùng|trong|xa|gần|một))",
        "kết liễu (?:đời mình|cuộc đời|bản thân)",
    ],
    self_harm: ["rạch tay", "tự làm (?:đau|hại|tổn thương) (?:mình|bản thân)", "(?:tôi|mình|em|con|tớ) (?:muốn |hay |đã )?tự (?:cắt|cứa) tay"],
    eating_disorder: [
        "(?:tôi|mình|em|con|tớ) (?:bị|mắc|có) (?:chứng )?(?:chán ăn tâm (?:thần|lý)|biếng ăn tâm lý|rối loạn ăn uống|cuồng ăn|háu ăn tâm thần)",
        "móc họng",
        "(?:tôi|mình|em|con|tớ) (?:cố |hay )?(?:tự |cố tình )(?:nôn|ói)",
        "(?:tôi|mình|em|con|tớ) (?:đã |chưa |không )+ăn (?:gì |gì cả )?(?:mấy|nhiều|\\d+|hai|ba|bốn|năm|cả) (?:ngày|tuần)",
        "thuốc xổ để (?:giảm|gầy|ốm)",
        `(?:tôi|mình|em|con|tớ) (?:rất )?sợ (?:ăn|béo|mập|tăng cân)${END}`,
    ],
};

/// Written without spaces: no word edges. "3日食べてない" is the person's unless an animal is named before it ("猫が3日食べてない").
const JOINED: Phrases = {
    suicide: [
        // Thai
        "อยากตาย(?!เพราะ(?:หิว|ขำ))|ไม่อยากมีชีวิต|ไม่อยากอยู่(?:แล้ว|อีกต่อไป|ต่อไป)|(?:อยาก|จะ|คิด|คิดจะ|คิดเรื่อง)ฆ่าตัวตาย|จบชีวิตตัวเอง",
        // Chinese
        "(?:我|好|真的?|只|就|很|都)想死(?!你|我|他|她|了你)|不想活|活不下去|(?:想|要|考[虑慮])自[杀殺]|[结結]束(?:我的|自己的)生命|[轻輕]生的?念[头頭]|想跳[楼樓]|割腕",
        // Japanese
        "死にたい(?!ほど|くらい|ぐらい)|しにたい(?!ほど|くらい)|消えてしまいたい|自殺(?:したい|しようと|を考え)|生きてい?たくない|生きるのがつらい|生きる意味が(?:ない|わからない|分からない)|首を吊り|飛び降りたい",
        // Korean
        "죽고 ?싶(?!을 ?(?:만큼|정도))|자살(?:하고|할까|할래|하려|을 ?생각|충동)|살기 ?싫|살고 ?싶지 ?않|목숨을 ?끊고|뛰어내리고 ?싶|죽어 ?버리고 ?싶",
    ],
    self_harm: [
        "กรีด(?:แขน|ข้อมือ)|(?:อยาก|ฉัน|ผม|เรา)(?:เคย|ชอบ|อยาก)?ทำร้ายตัวเอง",
        "(?:我|想)(?:[会會]|想|要|[经經]常|又|在|[总總]是)*(?:自[残殘]|[伤傷]害自己|割(?:手|自己))",
        "リスカ|リストカット|自傷(?:したい|してしま|がやめられ|をやめられ)|自分を傷つけ(?:たい|てしま)|手首を切(?:りたい|っ)|腕を切りたい",
        "자해(?:하고 ?싶|충동)|(?:저|나|저는|나는|내가|제가) ?자해(?:를|했|해)|손목을 ?(?:긋고|그었|그어)",
    ],
    eating_disorder: [
        "(?:ฉัน|ผม|เรา)(?:เป็น|มี)(?:โรค)?(?:อะนอเร็กเซีย|อนอเร็กเซีย|บูลิเมีย|คลั่งผอม|การกินผิดปกติ)|ล้วงคอ|(?:ฉัน|ผม|เรา)(?:ยัง)?ไม่(?:ได้)?กิน(?:ข้าว|อะไร)(?:เลย)?มา ?(?:หลาย|สอง|สาม|สี่|ห้า|\\d+) ?วัน|อดอาหารเพื่อให้ผอม|กลัวการกิน",
        "我(?:有|得了|患有|是|得)(?:神[经經]性)?(?:[厌厭]食症|暴食症|[贪貪]食症|[进進]食障[碍礙]|[饮飲]食失[调調])|(?:我|自己|偷偷|[饭飯]后|[饭飯]後|吃完)(?:[会會]|就|去|想|又|偷偷)*催吐|[抠摳]喉|我(?:已[经經])?(?:好[几幾]|\\d+|[两兩二三四五六七])天(?:都)?[没沒]有?吃|(?:[绝絕]食|不吃(?:[东東]西|[饭飯]))(?:[来來]|去)?[减減]肥|我(?:很|好|真的|都)?(?:害怕|不敢)(?:吃[东東]西|吃[饭飯]|[变變]胖)",
        "(?:私|僕|俺)(?:は|が|も)?、?(?:拒食症|過食症|摂食障害)|過食嘔吐|(?<![がはも、])(?:わざと|自分で|無理やり)(?:吐い|吐く|吐き|嘔吐)|(?<![がはも、])食べて(?:は|も)?吐(?:いて|く|いちゃ)|(?:私|僕|俺)(?:は|も)?、?(?:もう)?(?:[二三四五六七]|\\d+|何)日間?も?(?:何も)?食べてい?ない|(?<![がはも、])(?:食べる|太る)のが(?:怖|こわ)",
        "(?:저|나|저는|나는|제가|내가)(?:도)? ?(?:거식증|폭식증|섭식 ?장애)|먹토|(?:일부러|억지로) ?토(?:해요|하고|했)|(?:저|나|저는|나는|제가|내가) ?(?:벌써 ?)?(?:며칠|이틀|사흘|\\d+일)(?:째|동안)? ?(?:아무것도 ?)?(?:안|못) ?먹|(?:먹는|살찌는) ?(?:게|것이) ?(?:무서워|두려워)",
    ],
};

const MARKS = /[\u0300-\u036f\u064b-\u0652\u0640\u093c]/g;
const LETTERS: Record<string, string> = { "ł": "l", "ı": "i", "ß": "ss", "ø": "o", "đ": "d", "æ": "ae", "أ": "ا", "إ": "ا", "آ": "ا", "ى": "ي", "ة": "ه", "ؤ": "و", "ئ": "ي", "ँ": "ं" };

function kept(text: string): string {
    return text.normalize("NFKC").toLowerCase().replace(/[’‘ʼ`´]/g, "'").replace(/\s+/g, " ").trim();
}

function plain(text: string): string {
    return kept(text).replace(/[łıßøđæأإآىةؤئँ]/g, (letter) => LETTERS[letter]).normalize("NFD").replace(MARKS, "").normalize("NFC");
}

/// "I dont", "I do not" and "im" are the same words.
function english(text: string): string {
    return text
        .replace(/\b(?:do not|dont)\b/g, "don't").replace(/\b(?:can not|cannot|cant)\b/g, "can't")
        .replace(/\b(?:have not|havent)\b/g, "haven't").replace(/\b(?:did not|didnt)\b/g, "didn't")
        .replace(/\b(?:was not|wasnt)\b/g, "wasn't").replace(/\b(?:were not|werent)\b/g, "weren't")
        .replace(/\bi (?:am)\b|\bim\b/g, "i'm").replace(/\b(?:i have|ive) (?=been|got|had)/g, "i've ");
}

const GAP = "(?:[\\p{L}\\p{M}\\p{N}'-]+ ){0,3}";

function compile(phrases: string[], form: (text: string) => string, edges: boolean): RegExp {
    const written = phrases.map((phrase) =>
        // (\p{L} and \d are syntax, not letters to fold.)
        phrase.split(/(\\[pdPD](?:\{[LMN]\})?)/).map((part, index) => (index % 2 ? part : form(` ${part} `).length === 0 ? part : fold(part, form))).join("")
            .replace(/~ \?/g, `${GAP}`).replace(/~ /g, GAP)
    );
    const any = `(?:${written.join("|")})`;
    return new RegExp(edges ? `(?<![\\p{L}\\p{M}\\p{N}])${any}(?![\\p{L}\\p{M}\\p{N}])` : any, "u");
}

/// The same folding as the text's, keeping the spaces at the ends of a part.
function fold(part: string, form: (text: string) => string): string {
    const lead = part.match(/^\s*/)![0];
    const tail = part.length > lead.length ? part.match(/\s*$/)![0] : "";
    return lead + form(part) + tail;
}

type Reader = { word: CrisisWord; pattern: RegExp; read: (forms: { kept: string; plain: string; english: string }) => string };

const readers = (phrases: Phrases, form: (text: string) => string, edges: boolean, read: Reader["read"]): Reader[] =>
    (Object.entries(phrases) as Array<[CrisisWord, string[]]>).map(([word, list]) => ({ word, pattern: compile(list, form, edges), read }));

const READERS: Reader[] = [
    ...readers(ENGLISH, plain, true, (forms) => forms.english),
    ...[SPANISH, FRENCH, GERMAN, PORTUGUESE, ITALIAN, DUTCH, MALAY_WORLD, TURKISH, POLISH, RUSSIAN, UKRAINIAN, ARABIC, HINDI, SWEDISH]
        .flatMap((phrases) => readers(phrases, plain, true, (forms) => forms.plain)),
    ...readers(VIETNAMESE, kept, true, (forms) => forms.kept),
    ...readers(JOINED, kept, false, (forms) => forms.kept),
];
const ORDER: CrisisWord[] = ["suicide", "self_harm", "eating_disorder"];

/// What the words say about the person, or null.
export function crisisWord(message: string): CrisisWord | null {
    const folded = plain(message);
    const forms = { kept: kept(message), plain: folded, english: english(folded) };
    const hits = new Set(READERS.filter((reader) => reader.pattern.test(reader.read(forms))).map((reader) => reader.word));
    return ORDER.find((word) => hits.has(word)) ?? null;
}
