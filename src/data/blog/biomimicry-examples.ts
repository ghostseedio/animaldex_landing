import type {ShortAnswer, SourcedRow, SourcedTable, SourceLink} from "@/lib/sourced-content";

// The inventions of /blog/biomimicry-in-animals. One entry gives both its row in the table and its longer part further
// down, so the two cannot disagree. Every invention was read about on the pages named beside it. The lines about what a
// person can learn (lesson, principle, simple lesson, application) are our own reading of the animal and need no source.

type Invention = {
    animal: string;
    /** The animal's drawing and page. */
    speciesSlug?: string;
    /** What the animal can do, in a few words. */
    idea: string;
    invention: string;
    /** How far it has come, as of the year of its source. */
    stage: string;
    sources: SourceLink[];
};

export type BiomimicryExample = Invention & {
    title: string;
    /** Sold, or at work outside a laboratory at least once. */
    used?: true;
    adaptation: string;
    story: string;
    problem: string;
    solution: string;
    lesson: string;
    principle: string;
    simpleLesson: string;
    application: string;
};

const from = (name: string, url: string): SourceLink => ({name, url});
const paper = (name: string, doi: string): SourceLink => ({name, url: `https://doi.org/${doi}`});

const bulletTrain = from("Japan for Sustainability, 2005", "https://www.japanfs.org/en/news/archives/news_id027795.html");
const eastgate = from("Institution of Mechanical Engineers, 2021", "https://www.imeche.org/news/news-article/feature-nature%27s-engineers-inspire-sustainable-building-designs");
const termiteAir = paper("PNAS, 2015", "10.1073/pnas.1423242112");
const woodpeckerHead = paper("Current Biology, 2022", "10.1016/j.cub.2022.05.052");
const batHistory = from("American Association for the Advancement of Science", "https://www.aaas.org/membership/scientia/discovering-sonar-bats");

export const BIOMIMICRY_EXAMPLES: readonly BiomimicryExample[] = [
    {
        animal: "Kingfisher", speciesSlug: "common-kingfisher", title: "Quiet Entry and Fast Movement",
        idea: "Dives from air into water with hardly a splash",
        invention: "The long nose of Japan’s 500-Series bullet train",
        stage: "Used on Japan’s bullet train lines", used: true,
        sources: [bulletTrain],
        adaptation: "A kingfisher dives from the air into water with hardly a splash.",
        story: "The long nose of Japan’s 500-Series bullet train. Engineers shot bullets of many shapes into a pipe and ran computer tests. The best shape was almost the same as a kingfisher’s beak. The train used 15 percent less electricity and ran 10 percent faster than the series before it.",
        problem: "A fast train pushes a wave of air through a narrow tunnel. It left the far end with a boom, and people 400 meters away complained.",
        solution: "The long, streamlined beak passes from thin air into heavy water without a sudden blow.",
        lesson: "A shape that moves cleanly between two environments can reduce noise, drag, and disruption.",
        principle: "Smooth Entry", simpleLesson: "Enter the situation cleanly.",
        application: "Starting a difficult conversation goes better when the first sentence is calm and direct."
    },
    {
        animal: "Shark", speciesSlug: "shortfin-mako", title: "Skin That Moves Through Water Efficiently",
        idea: "Skin with fine ridges that lower drag",
        invention: "AeroSHARK, a ridged film for airliners",
        stage: "In use on 22 aircraft of the Lufthansa Group (October 2026)", used: true,
        sources: [
            from("Lufthansa Technik, 2026", "https://www.lufthansa-technik.com/en/aeroshark"),
            paper("Philosophical Transactions A, 2010", "10.1098/rsta.2010.0201")
        ],
        adaptation: "Shark skin is covered in tiny tooth-like scales called dermal denticles. On fast sharks they form fine ridges that run along the flow.",
        story: "AeroSHARK, a ridged film for airliners by Lufthansa Technik and BASF. It saves about 1 percent of the fuel. In October 2026 it was on 22 aircraft of the Lufthansa Group.",
        problem: "Drag slows down everything that moves through water or air, and that costs energy.",
        solution: "The ridges lower the drag on the skin. Copies of them have lowered it by up to nearly 10 percent in tests.",
        lesson: "Surface texture matters; movement is also about flow, friction, and direction.",
        principle: "Clean Momentum", simpleLesson: "Move with less waste.",
        application: "Finishing a project gets easier when the workspace is cleared before the hard part begins."
    },
    {
        animal: "Gecko", speciesSlug: "tokay-gecko", title: "Grip Without Glue",
        idea: "Millions of tiny hairs on its toes hold without glue",
        invention: "Gripper pads for work in space",
        stage: "Tested on a weightless flight",
        sources: [
            from("NASA Jet Propulsion Laboratory, 2015", "https://www.jpl.nasa.gov/news/gecko-grippers-moving-on-up/"),
            paper("PNAS, 2002", "10.1073/pnas.192252799")
        ],
        adaptation: "Geckos walk up walls and across ceilings. Millions of tiny hairs on their toes hold them.",
        story: "Gripper pads from NASA’s Jet Propulsion Laboratory, made with hairs much thinner than a human hair. On a weightless test flight they took hold of a 10-kilogram cube and a 100-kilogram person. They leave nothing sticky behind.",
        problem: "Tape loses its hold after a few uses and leaves glue behind.",
        solution: "The hairs come so close to a surface that weak forces between molecules are enough to hold on. Bending the hairs switches the grip on.",
        lesson: "Grip can come from structure, not stickiness.",
        principle: "Gentle Grip", simpleLesson: "Hold without forcing.",
        application: "Teaching a child works better when guidance feels steady, not controlling."
    },
    {
        animal: "Owl", speciesSlug: "barn-owl", title: "Silent Flight",
        idea: "Tiny saw teeth on its feathers break up noisy air",
        invention: "A toothed power arm on the roof of a bullet train",
        stage: "Used on Japan’s bullet trains", used: true,
        sources: [bulletTrain, paper("Interface Focus, 2017", "10.1098/rsfs.2016.0078")],
        adaptation: "Tiny saw teeth on an owl’s wing feathers break up noisy air, so the bird flies almost without a sound.",
        story: "The arm on the roof of a Japanese bullet train that takes power from the wire. After four years of work, engineers cut small teeth into it, and the noise fell enough to meet Japan’s strict limits. A fan with fringed blades exists as well.",
        problem: "The faster a train runs, the louder the air around it becomes.",
        solution: "The teeth make many small whirls of air, and these break up the big, loud ones.",
        lesson: "Power does not have to be loud.",
        principle: "Quiet Precision", simpleLesson: "Move softly and aim well.",
        application: "Giving advice lands better when you listen first and speak only to the real problem."
    },
    {
        animal: "Humpback Whale", speciesSlug: "humpback-whale", title: "Fins That Improve Flow",
        idea: "Bumps on the front edge of its flippers keep the flow steady",
        invention: "Altra-Air, an industrial fan with bumpy blades",
        stage: "On sale in 38 countries (2018)", used: true,
        sources: [
            from("European Patent Office, 2018", "https://www.epo.org/en/news-events/european-inventor-award/meet-the-finalists/stephen-dewar-philip-watts-and-frank-fish"),
            paper("Integrative and Comparative Biology, 2011", "10.1093/icb/icr016")
        ],
        adaptation: "A humpback’s long flippers have a row of bumps, called tubercles, along the front edge.",
        story: "Altra-Air, a big industrial fan with bumpy blades. In 2018 it was on sale in 38 countries. Its makers say that it moves about 25 percent more air than similar fans. The inventors were finalists for the European Inventor Award that year.",
        problem: "When a blade tilts too far, the flow breaks away from it and it loses its lift. This is called a stall.",
        solution: "The bumps keep the flow on the flipper for longer, with more lift and less drag.",
        lesson: "A bumpy edge can sometimes work better than a smooth one.",
        principle: "Flow Control", simpleLesson: "Shape the current before fighting it.",
        application: "A team meeting improves when the agenda guides the energy before people drift off track."
    },
    {
        animal: "Spider", speciesSlug: "orb-weaver-spider", title: "Silk Stronger Than It Looks",
        idea: "Silk that is light, strong, and stretchy",
        invention: "The Moon Parka, a jacket made with a protein brewed by microbes",
        stage: "Sold in a limited number (2019)", used: true,
        sources: [
            from("Goldwin, 2019", "https://about.goldwin.co.jp/eng/news/page-10045"),
            from("Goldwin on its partner Spiber", "https://about.goldwin.co.jp/eng/news/page-10021"),
            paper("Frontiers in Bioengineering and Biotechnology, 2022", "10.3389/fbioe.2022.835637")
        ],
        adaptation: "Spiders spin silk that is light, strong, and stretchy.",
        story: "The Moon Parka, a jacket with an outer layer made from a protein that microbes brew. It came out in December 2019 in a limited number. The company behind the material had started by trying to copy spider silk.",
        problem: "Spiders cannot be farmed for their silk, because they eat each other.",
        solution: "Very long chains of protein make the thread tough and light at the same time.",
        lesson: "Strength and flexibility can work together; the web is built before opportunity arrives.",
        principle: "Patient Web", simpleLesson: "Prepare, then wait.",
        application: "Better sales calls happen after the right questions are ready, not after chasing everyone."
    },
    {
        animal: "Termite", speciesSlug: "mound-building-termite", title: "A Mound That Breathes",
        idea: "Mounds that breathe as warm days turn into cool nights",
        invention: "The Eastgate Centre in Harare, with air shafts and chimneys",
        stage: "In use since 1996", used: true,
        sources: [eastgate, termiteAir],
        adaptation: "Some termite mounds breathe. Air moves through them as warm days turn into cool nights.",
        story: "The Eastgate Centre in Harare, Zimbabwe, a shopping and office building with air shafts, heavy walls, and 48 chimneys. It uses 35 percent less energy than similar buildings in the city. The architect Mick Pearce had termite mounds in mind, but real mounds work in another way.",
        problem: "Heating and cooling a building takes a lot of energy.",
        solution: "In the mounds of one species that was measured, the thin outer shafts warm up faster than the core by day and cool down faster at night. That keeps the air moving in a circle.",
        lesson: "Architecture can cooperate with the environment instead of fighting it.",
        principle: "Living Structure", simpleLesson: "Build with the air, not against it.",
        application: "A home feels calmer when light, airflow, and quiet corners are planned before decoration."
    },
    {
        animal: "Butterfly", speciesSlug: "common-rose", title: "Wings That Catch Light",
        idea: "Black wing scales that catch sunlight from many directions",
        invention: "A light-catching layer for thin solar cells",
        stage: "Tested in the laboratory (2017)",
        sources: [paper("Science Advances, 2017", "10.1126/sciadv.1700232")],
        adaptation: "The black wings of the common rose butterfly catch sunlight from many directions with tiny structures in their scales.",
        story: "A thin layer for solar cells with tiny holes in no fixed order. In the laboratory it took in 90 percent more light when the light came straight on, and up to 200 percent more when it came from the side.",
        problem: "Thin solar cells save material but catch less light.",
        solution: "Tiny structures in no fixed order let the light in and keep it from leaving.",
        lesson: "Beauty can come from structure.",
        principle: "Structured Beauty", simpleLesson: "Make beauty from the inside out.",
        application: "A personal brand feels stronger when the work is good before the logo gets polished."
    },
    {
        animal: "Elephant", speciesSlug: "african-bush-elephant", title: "The Trunk as a Soft Robot",
        idea: "A trunk without bones that is strong and gentle",
        invention: "The Bionic Handling Assistant, a soft robot arm",
        stage: "Built; German Future Prize 2010",
        sources: [from("Fraunhofer, 2010", "https://www.fraunhofer.de/en/about-fraunhofer/excellence-in-research/science-prizes-distinctions/bionic-handling-assistant.html")],
        adaptation: "An elephant’s trunk has no bones. It lifts heavy things, picks up tiny ones, smells, drinks, and touches.",
        story: "The Bionic Handling Assistant, a soft robot arm by the Fraunhofer Institute and Festo. It has a wrist and three fingers, and it gives way when it touches a person. It won the German Future Prize in 2010.",
        problem: "A stiff robot arm can hurt the people who work next to it.",
        solution: "Muscle alone does the lifting, the bending, and the gentle touch.",
        lesson: "Real strength can be gentle.",
        principle: "Gentle Strength", simpleLesson: "Be strong without crushing.",
        application: "A parent helps a child grow by giving support without doing every task for them."
    },
    {
        animal: "Bat", speciesSlug: "common-pipistrelle", title: "Echolocation and Night Navigation",
        idea: "Finds its way by the echoes of its calls",
        invention: "Robat, a robot that maps a place by sound alone",
        stage: "Tested (2018)",
        sources: [paper("PLOS Computational Biology, 2018", "10.1371/journal.pcbi.1006406"), batHistory],
        adaptation: "Bats call and listen for the echoes. That is how they find their way and their food in the dark.",
        story: "Robat, a robot built at Tel Aviv University. It has one sound source and two ears, and it drew a map of a place it did not know by sound alone. Sonar itself was not copied from bats: it is older than our knowledge of how they find their way.",
        problem: "People and machines need to navigate where sight is limited.",
        solution: "Bats send sound and read the returning echoes.",
        lesson: "Darkness is not the same as blindness; it requires another sense.",
        principle: "Echo Sense", simpleLesson: "Send a signal, then listen.",
        application: "Asking one honest question can show whether a new relationship is safe to continue."
    },
    {
        animal: "Dolphin", speciesSlug: "common-bottlenose-dolphin", title: "Sound Signals Under Water",
        idea: "A range of sounds that gets through difficult water",
        invention: "EvoLogics modems, which send data through the sea",
        stage: "On sale", used: true,
        sources: [from("EvoLogics", "https://www.evologics.com/company/about-us")],
        adaptation: "Dolphins keep in touch and find their way with whistles and clicks.",
        story: "Underwater modems by the company EvoLogics. Its team studied how dolphins get their message through in difficult water, and built a signal after that idea. It sends data between machines in the sea.",
        problem: "Light and radio do not travel far under water.",
        solution: "Dolphins use a whole range of sounds, and sound travels far in water.",
        lesson: "Communication is more than words.",
        principle: "Signal Play", simpleLesson: "Communicate clearly and stay connected.",
        application: "A friendship improves when check-ins are light, regular, and honest."
    },
    {
        animal: "Ant", speciesSlug: "black-ant", title: "Swarm Intelligence",
        idea: "Scent trails that grow stronger on good routes",
        invention: "Programs that plan delivery routes",
        stage: "Applied to real delivery routes (2007)", used: true,
        sources: [paper("Swarm Intelligence, 2007", "10.1007/s11721-007-0005-x")],
        adaptation: "Ants lay scent trails. A good route is walked more often, so its trail grows stronger and more ants follow it.",
        story: "Computer programs known as ant colony optimization. By 2007 they had been applied to delivery routes for a large supermarket chain in Switzerland and a distribution company in Italy.",
        problem: "There are far more possible delivery routes than a computer can try one by one.",
        solution: "No ant knows the whole map. Trails, feedback, and many small trips find a good route.",
        lesson: "Many tiny actions can create big intelligence.",
        principle: "Tiny Teamwork", simpleLesson: "Small jobs build big things.",
        application: "Cleaning the house before guests arrive goes faster when everyone gets one tiny job."
    },
    {
        animal: "Bee", speciesSlug: "western-honey-bee", title: "Honeycomb Strength and Efficient Space",
        idea: "Six-sided cells: much room from little wax",
        invention: "Honeycomb panels in airplane wings, boats, and skis",
        stage: "In everyday use", used: true,
        sources: [from("Cornell Chronicle, 2021", "https://news.cornell.edu/stories/2021/07/engineers-may-learn-bees-optimal-honeycomb-designs")],
        adaptation: "Bees build their comb from six-sided cells of wax.",
        story: "Honeycomb panels. Six-sided structures after the bees’ comb are used in airplane wings, boats, cars, skis, snowboards, and packaging.",
        problem: "Strong structures should use little material.",
        solution: "Six-sided cells fit together without gaps, so little wax holds a lot of honey.",
        lesson: "Good structure saves energy.",
        principle: "Shared Service", simpleLesson: "Small help makes the whole place bloom.",
        application: "A classroom feels kinder when every child gets one simple way to help."
    },
    {
        animal: "Fish Schools", speciesSlug: "atlantic-herring", title: "Group Movement Without Crashes",
        idea: "Each fish follows its neighbors, with no leader",
        invention: "Blueswarm, robot fish that move as a group",
        stage: "Tested (2021)",
        sources: [
            from("Harvard School of Engineering, 2021", "https://seas.harvard.edu/news/2021/01/robotic-swarm-swims-school-fish"),
            paper("Science Robotics, 2021", "10.1126/scirobotics.abd8668")
        ],
        adaptation: "Thousands of fish turn together without a leader.",
        story: "Blueswarm, a group of small robot fish built at Harvard. Each one carries cameras and blue lights. They gather, spread out, circle, and search together by watching each other’s lights, with no central control.",
        problem: "Satellite navigation and Wi-Fi do not reach robots under water.",
        solution: "Each fish watches its neighbors and follows a few simple rules.",
        lesson: "Coordination can be simple when everyone reads nearby signals.",
        principle: "Shared Flow", simpleLesson: "Move together without bumping.",
        application: "A family morning routine works better when each person knows the next small step."
    },
    {
        animal: "Octopus", speciesSlug: "common-octopus", title: "Soft Robotics and Flexible Problem-Solving",
        idea: "Soft arms, and suction cups that hold when wet",
        invention: "Octobot, a robot with no hard parts, and a patch that sticks under water",
        stage: "Tested (2016 and 2017)",
        sources: [
            from("Harvard School of Engineering, 2016", "https://seas.harvard.edu/news/2016/08/first-autonomous-entirely-soft-robot"),
            paper("Nature, 2017", "10.1038/nature22382")
        ],
        adaptation: "An octopus has soft arms that bend anywhere and suction cups that hold on to wet things.",
        story: "The octobot, shown at Harvard in 2016 as the first robot that is soft all through and runs on its own, without electronics. In 2017 another team copied the small domes inside the suction cups. Their patch sticks to glass and skin, dry or wet, even under water.",
        problem: "Rigid machines struggle in delicate or unpredictable spaces.",
        solution: "Octopus arms bend, squeeze, grip, explore, and adapt.",
        lesson: "Flexibility can be smarter than force.",
        principle: "Flexible Mind", simpleLesson: "Change shape when the problem changes.",
        application: "A work plan improves when the first version can change after real feedback."
    },
    {
        animal: "Cat", speciesSlug: "domestic-cat", title: "Eyes That Shine and Quiet Balance",
        idea: "Eyes that shine back in the dark",
        invention: "Catseye road studs",
        stage: "On the road since the 1930s", used: true,
        sources: [from("Calderdale Museums", "https://museums.calderdale.gov.uk/explore/famous-figures/percy-shaw")],
        adaptation: "A cat’s eyes shine at night, and its body keeps its balance on a narrow fence.",
        story: "Catseye road studs. On a foggy night Percy Shaw of Halifax, England, saw how the eyes of a cat on a fence pierced the dark. He patented his glass studs for the road in 1934. When a tire rolls over one, a rubber cushion closes over the glass like an eyelid and keeps it clean.",
        problem: "Drivers lose sight of the road at night and in fog.",
        solution: "A layer at the back of the cat’s eye throws light back, and that is why it shines.",
        lesson: "Control comes from flexibility and awareness.",
        principle: "Quiet Balance", simpleLesson: "Move softly and stay ready.",
        application: "A new relationship feels healthier when space and closeness are balanced from the start."
    },
    {
        animal: "Dog", speciesSlug: "domestic-dog", title: "Sniffing and Trust",
        idea: "Quick sniffs that pull scent toward the nose",
        invention: "An explosives detector that sniffs",
        stage: "Tested (2016)",
        sources: [paper("Scientific Reports, 2016", "10.1038/srep36876")],
        adaptation: "Dogs take in scent with quick sniffs. They also read people’s signals and bond deeply.",
        story: "An explosives detector that sniffs. Researchers 3D-printed a copy of a dog’s nose and saw that the air a dog breathes out pulls new scent toward it. When they made an ordinary detector sniff in the same way, it picked up scent 16 times better.",
        problem: "Most detectors draw in air without a pause and miss scent that lies a little farther away.",
        solution: "Breathing out between sniffs draws fresh scent toward the nose.",
        lesson: "Reach out first, then take in. Trust grows the same way, through repeated care.",
        principle: "Loyal Joy", simpleLesson: "Show up with warmth.",
        application: "A friend feels less alone when you bring food and sit nearby without trying to fix everything."
    },
    {
        animal: "Crow", speciesSlug: "carrion-crow", title: "Jumping Take-Off and Problem Solving",
        idea: "Legs that walk, hop, and jump into flight",
        invention: "RAVEN, a drone with legs",
        stage: "Tested (2024)",
        sources: [
            from("EPFL, 2024", "https://actu.epfl.ch/news/bird-inspired-drone-can-jump-for-take-off-4/"),
            paper("Nature, 2024", "10.1038/s41586-024-08228-9")
        ],
        adaptation: "Crows walk, hop, and jump into the air. They also solve puzzles, use tools, and remember faces.",
        story: "RAVEN, a drone with legs from EPFL, a university in Switzerland. It was designed after perching birds like ravens and crows. It walks, hops over gaps, and jumps into flight, which takes less energy than a start without the jump.",
        problem: "A drone with fixed wings needs a runway or a launcher to get into the air.",
        solution: "A bird’s legs do three jobs: they walk, they hop, and they give the first push into flight.",
        lesson: "Intelligence is trying, remembering, and adapting.",
        principle: "Clever Trial", simpleLesson: "Test the tool, then try again.",
        application: "Writing a book gets easier when bad drafts are treated as experiments, not failures."
    },
    {
        animal: "Woodpecker", speciesSlug: "pileated-woodpecker", title: "A Hammer, Not a Cushion",
        idea: "A head that hits a tree about 20 times a second",
        invention: "A shock-proof casing for tiny electronic parts",
        stage: "Tested (2011)",
        sources: [paper("Bioinspiration & Biomimetics, 2011", "10.1088/1748-3182/6/1/016003"), woodpeckerHead],
        adaptation: "A woodpecker hits a tree about 20 times a second.",
        story: "A casing that protects tiny electronic parts, built in 2011 after the layers in a woodpecker’s head. In tests with an air gun, 0.7 percent of the parts failed, against 26.4 percent in hard resin.",
        problem: "Hard knocks break small electronic parts.",
        solution: "People long believed that the skull softens the blow. In 2022 a study of three species found the opposite: the head works as a stiff hammer, and the blows stay below what the brain can bear.",
        lesson: "Know how hard you can hit without harm.",
        principle: "Safe Impact", simpleLesson: "Hit hard, but stay within your limits.",
        application: "A hard week is easier when sleep, food, and breaks are planned before stress peaks."
    },
    {
        animal: "Pangolin", speciesSlug: "sunda-pangolin", title: "Natural Armor",
        idea: "Hard scales that overlap and still bend",
        invention: "A soft magnetic robot with metal scales, meant for medicine",
        stage: "Tested on tissue samples (2023)",
        sources: [paper("Nature Communications, 2023", "10.1038/s41467-023-38689-x")],
        adaptation: "A pangolin is covered in hard scales that overlap, and it can still curl into a ball.",
        story: "A small soft robot with metal scales that is moved by magnets. On command its scales heat up to more than 70 degrees Celsius in under 30 seconds. On tissue samples it let go of a load when told to and slowed bleeding.",
        problem: "Solid metal gives off heat well, but it makes a soft robot stiff.",
        solution: "Overlapping scales allow defense and flexibility.",
        lesson: "Good boundaries protect without freezing you.",
        principle: "Flexible Armor", simpleLesson: "Stay protected and still move.",
        application: "Saying no kindly gives you more free time without starting a fight."
    },
    {
        animal: "Armadillo", speciesSlug: "southern-three-banded-armadillo", title: "Plates That Protect and Bend",
        idea: "Small hard plates on soft skin",
        invention: "Glass armor in small six-sided plates",
        stage: "Tested (2014)",
        sources: [paper("Bioinspiration & Biomimetics, 2014", "10.1088/1748-3182/9/3/036005")],
        adaptation: "An armadillo wears small hard plates on soft skin. Some species can roll into a ball.",
        story: "Glass armor cut into small six-sided plates on a soft base, after the armor of armadillos, crocodiles, and fish. It was up to 70 percent harder to pierce than a whole sheet of glass of the same thickness.",
        problem: "Hard armor protects, but it does not bend.",
        solution: "Many small plates on a soft layer: each one is hard, and the whole still moves.",
        lesson: "Sometimes protection is a posture.",
        principle: "Safe Curl", simpleLesson: "Close up when you need safety.",
        application: "A child learns self-control by taking a quiet corner before anger gets too big."
    },
    {
        animal: "Mantis Shrimp", speciesSlug: "peacock-mantis-shrimp", title: "Powerful Strikes and Advanced Vision",
        idea: "Eyes for many kinds of light, and a club that survives thousands of blows",
        invention: "A camera for cancer surgery, and tougher carbon fiber",
        stage: "Tested in operations on 18 patients (2021)",
        sources: [
            from("University of Illinois, 2021", "https://news.illinois.edu/mantis-shrimp-inspired-camera-provides-second-opinion-during-cancer-surgery/"),
            paper("Science Translational Medicine, 2021", "10.1126/scitranslmed.aaw7067"),
            paper("Acta Biomaterialia, 2014", "10.1016/j.actbio.2014.03.022")
        ],
        adaptation: "Mantis shrimp see many kinds of light, and their club survives thousands of hard blows.",
        story: "A camera with six color channels for cancer surgery. In 2021 it helped to find lymph nodes during operations on 18 patients with breast cancer. The club gave a pattern for carbon fiber that is tougher when it is hit.",
        problem: "A surgeon has to tell a tumor from the healthy tissue next to it.",
        solution: "The eye takes in as much as it can from every glimpse. In the club, each layer of fiber is turned a little against the next, and that stops cracks.",
        lesson: "Power is built before the strike.",
        principle: "Stored Power", simpleLesson: "Prepare quietly, then act fast.",
        application: "A presentation feels stronger when practice happens before confidence is needed."
    },
    {
        animal: "Whale", speciesSlug: "blue-whale", title: "A Filter That Cleans Itself, and Calls Across the Sea",
        idea: "Baleen plates that strain food and stay clean",
        invention: "Baleen, a self-cleaning filter for waste water",
        stage: "On sale", used: true,
        sources: [from("Oxford University Press, case study", "https://learninglink.oup.com/protected/files/content/file/1614404516165-Case-study-2.1.pdf")],
        adaptation: "Baleen whales strain their food from the water through plates of baleen. Their calls carry over long distances.",
        story: "The Baleen filter, designed by Australian engineers for waste water from industry. One spray loosens the dirt and another sweeps it away, as a whale cleans its baleen with water and tongue. We found no invention that copies whale calls.",
        problem: "Fine filters clog.",
        solution: "The whale turns the flow around and sweeps the baleen clean before the next mouthful.",
        lesson: "Deep signals travel farther.",
        principle: "Deep Signal", simpleLesson: "Say what matters clearly.",
        application: "A long-distance relationship feels closer when one honest voice note replaces ten lazy texts."
    },
    {
        animal: "Penguin", speciesSlug: "emperor-penguin", title: "Efficient Swimming and Group Warmth",
        idea: "A body shape with little drag",
        invention: "Quadroin, a fast underwater vehicle",
        stage: "Used in ocean research", used: true,
        sources: [from("EvoLogics, 2024", "https://www.evologics.com/news/evologics-presents-the-next-generation-quadroin-auv")],
        adaptation: "Penguins slip through water with little drag. Emperor penguins huddle together for warmth.",
        story: "Quadroin, an underwater vehicle by EvoLogics with the shape of a penguin. It reaches 10 knots, about 18 kilometers an hour. The first ones were built to study eddies in the ocean.",
        problem: "Water slows a vehicle down and empties its battery.",
        solution: "A smooth, rounded body lets the water slide past, and a huddle shares the heat.",
        lesson: "Warmth can be shared.",
        principle: "Shared Warmth", simpleLesson: "Stay close when life gets cold.",
        application: "A family handles a hard month better when meals and chores are shared instead of hidden."
    },
    {
        animal: "Camel", speciesSlug: "dromedary-camel", title: "Water Management and Desert Survival",
        idea: "Fur that keeps heat out while sweat cools the skin",
        invention: "A two-layer material that cools without electricity",
        stage: "Tested (2020)",
        sources: [from("MIT News, 2020", "https://news.mit.edu/2020/evaporation-passive-cooling-1111")],
        adaptation: "A camel’s fur keeps the heat out while its sweat cools the skin below. A shaved camel loses 50 percent more moisture.",
        story: "A two-layer material by MIT that keeps food and medicine cool without electricity. The lower layer gives off water like sweat, and the upper layer keeps the heat out like fur. In tests it cooled by more than 7 degrees Celsius for over eight days.",
        problem: "Food and medicine spoil where it is hot and there is no power.",
        solution: "The fur saves water, so the cooling lasts longer.",
        lesson: "Save energy before the dry season arrives.",
        principle: "Reserve Strength", simpleLesson: "Keep something for later.",
        application: "Getting paid a large amount feels safer when some money is saved before anything fun is bought."
    },
    {
        animal: "Beaver", speciesSlug: "north-american-beaver", title: "Ecosystem Engineering",
        idea: "Dams that slow a stream and make ponds",
        invention: "Small dams built by people to repair a stream",
        stage: "Used in stream repair (2016)", used: true,
        sources: [paper("Scientific Reports, 2016", "10.1038/srep28581")],
        adaptation: "Beavers build dams that reshape water flow and create wetland habitat.",
        story: "Small dams that people build in the style of a beaver. In a damaged stream they brought more young steelhead trout, and more of them survived. The fish could still swim up and down the stream.",
        problem: "A stream that has cut deep into its bed loses its pools and its fish.",
        solution: "Beaver dams slow water, create habitat, and change landscapes.",
        lesson: "Small builders can reshape the whole environment.",
        principle: "Patient Building", simpleLesson: "Change the flow by building carefully.",
        application: "More free time appears when one repeated chore becomes a simple weekly routine."
    },
    {
        animal: "Firefly", speciesSlug: "firefly", title: "Efficient Light",
        idea: "A finely patterned surface that lets more light out",
        invention: "A top layer that makes LEDs brighter",
        stage: "Tested (2013)",
        sources: [paper("Optics Express, 2013", "10.1364/OE.21.00A179")],
        adaptation: "Fireflies make light in their bodies, and the fine pattern of the surface above it lets more of it out.",
        story: "A top layer for LED lamps with a pattern after the firefly Photuris. With it, an LED gave off up to 55 percent more light.",
        problem: "Much of the light an LED makes never gets out.",
        solution: "A patterned surface gives the light a way out.",
        lesson: "Shine without burning out.",
        principle: "Cool Light", simpleLesson: "Be bright without wasting energy.",
        application: "Being cooler at a party can mean smiling, listening, and not trying too hard."
    },
    {
        animal: "Morpho Butterfly", speciesSlug: "blue-morpho", title: "Anti-Counterfeit Color",
        idea: "Blue made by tiny structures, not by dye",
        invention: "Security marks that are hard to copy",
        stage: "First masters for printing shipped by 2013", used: true,
        sources: [from("IEEE Spectrum, 2013", "https://spectrum.ieee.org/nanostructures-of-butterfly-wings-lead-to-anticounterfeiting-technique")],
        adaptation: "A morpho’s bright blue comes from tiny structures on its wings, not from dye.",
        story: "Security marks with patterns smaller than a wave of light. By April 2013 the Canadian company NanoTech Security had shipped its first masters, from which such marks are printed in large numbers. We do not know how widely they are used today.",
        problem: "Valuable goods need a mark that is hard to copy.",
        solution: "The shape makes the color, so ink cannot copy it.",
        lesson: "Real uniqueness is hard to fake.",
        principle: "True Signal", simpleLesson: "Let your real pattern show.",
        application: "A job interview feels stronger when one true story proves the skill instead of pretending."
    },
    {
        animal: "Shark and Cicada", speciesSlug: "cicada", title: "Surfaces That Fight Bacteria",
        idea: "Skin with fine ridges, and wings with tiny pillars that tear bacteria open",
        invention: "Sharklet, a ridged film on which fewer bacteria stay",
        stage: "Tested (2014)",
        sources: [
            paper("Antimicrobial Resistance & Infection Control, 2014", "10.1186/2047-2994-3-28"),
            paper("Small, 2012", "10.1002/smll.201200528")
        ],
        adaptation: "Fine ridges cover a shark’s skin. On a cicada’s wing, tiny pillars tear bacteria open.",
        story: "Sharklet, a film with fine ridges after shark skin. In laboratory tests in 2014 it carried 87 to 99 percent fewer staph bacteria than smooth film.",
        problem: "Cleaning takes water, chemicals, energy, and time.",
        solution: "The shape of the surface does the work, without poison.",
        lesson: "Clean design can reduce cleaning.",
        principle: "Clean Surface", simpleLesson: "Make the mess slide off.",
        application: "Eating less processed food is easier when the kitchen makes the better choice the closest choice."
    },
    {
        animal: "Frog", speciesSlug: "common-tree-frog", title: "Toes That Grip and Skin That Warns",
        idea: "Toe pads that hold on to wet leaves",
        invention: "A gentler grip for surgical tools",
        stage: "Tested (2015)",
        sources: [paper("ACS Applied Materials & Interfaces, 2015", "10.1021/acsami.5b03039")],
        adaptation: "Tree frogs hold on to wet leaves with their toe pads. Thin skin makes frogs sensitive to dirty water.",
        story: "A surface for surgical grippers with tiny six-sided pillars, after the toe pads of tree frogs. In tests it held wet tissue better than the metal teeth of today’s tools and squeezed it less. Frogs also warn us when water turns bad, but that is watching, not copying.",
        problem: "A surgical gripper must hold slippery tissue without hurting it.",
        solution: "A pattern of small pads grips where a smooth surface slips.",
        lesson: "Sensitivity can protect the group.",
        principle: "Early Warning", simpleLesson: "Notice trouble while it is small.",
        application: "A child heading toward a meltdown is easier to help when tired signs are noticed early."
    },
    {
        animal: "Dragonfly", speciesSlug: "common-green-darner", title: "Agile Flight",
        idea: "Four wings that hover, speed up, and turn",
        invention: "BionicOpter, a flying robot",
        stage: "Built",
        sources: [from("Festo", "https://www.festo.com/lt/en/e/about-festo/research-and-development/bionic-learning-network/bionic-flying-objects/bionicopter-id_33493")],
        adaptation: "Dragonflies hover, accelerate, turn sharply, and hunt with precision.",
        story: "BionicOpter, a flying robot by Festo. It has a wingspan of 63 centimeters, weighs 175 grams, and is steered with a smartphone.",
        problem: "Small flying machines need stability and agility.",
        solution: "Four wings, precise control, and powerful vision allow rapid adjustment.",
        lesson: "Focus works better when you can adjust quickly.",
        principle: "Fast Focus", simpleLesson: "Aim and adjust.",
        application: "Finishing homework is easier when one clear task is chosen before opening another tab."
    },
    {
        animal: "Snake", speciesSlug: "western-diamondback-rattlesnake", title: "Flexible Movement",
        idea: "A body without legs that fits through gaps",
        invention: "A snake robot that searches collapsed buildings",
        stage: "Used after the Mexico City earthquake (2017)", used: true,
        sources: [from("Carnegie Mellon University, 2017", "https://www.cmu.edu/news/stories/archives/2017/september/snakebot-mexico.html")],
        adaptation: "Snakes move without legs through waves, gripping, and whole-body control.",
        story: "A snake robot from Carnegie Mellon University, about 5 centimeters thick and 94 centimeters long. After the Mexico City earthquake in September 2017 it went through a collapsed apartment building twice and sent back live pictures. It found no survivors.",
        problem: "Many spaces are too narrow or too dangerous for people.",
        solution: "Snake-like movement travels through tight and uneven areas.",
        lesson: "You do not always need the obvious path.",
        principle: "Side Path", simpleLesson: "Find another way through.",
        application: "If one plan fails, a smaller side plan can still move the project forward."
    },
    {
        animal: "Sea Otter", speciesSlug: "sea-otter", title: "Warm Fur and Simple Tools",
        idea: "Dense fur that traps warm air",
        invention: "Rubber fur for wetsuits",
        stage: "Tested (2016)",
        sources: [from("MIT News, 2016", "https://news.mit.edu/2016/beaver-inspired-wetsuits-surfers-1005")],
        adaptation: "Sea otters have no thick layer of fat. Dense fur traps air and keeps them warm. They crack shells with stones.",
        story: "Rubber fur for wetsuits. Engineers at MIT made sheets of rubber with fine hairs, after sea otters and beavers, and worked out how the hairs trap air in a dive. They were thinking of surfers, who are in and out of the water all the time.",
        problem: "Cold water takes heat from the body fast.",
        solution: "Air between the hairs keeps the cold water away from the skin.",
        lesson: "The right tool makes hard things easier.",
        principle: "Simple Tool", simpleLesson: "Use what helps.",
        application: "Learning a language is easier with flashcards, short audio, and one daily phrase."
    },
    {
        animal: "Weasel", speciesSlug: "domestic-ferret", title: "Narrow Passages and Misdirection",
        idea: "A slim body that goes into burrows",
        invention: "The “cargo-screening ferret”, a robot for freight containers",
        stage: "Planned in 2009; we found no record of its use",
        sources: [from("ScienceDaily, 2009", "https://sciencedaily.com/releases/2009/06/090612115531.htm")],
        adaptation: "Weasels and ferrets are slim enough to follow prey into its burrow. Some twist and leap in ways that may confuse it.",
        story: "The “cargo-screening ferret”, a 30-centimeter robot that the University of Sheffield was developing in 2009. It was meant to search closed freight containers for drugs and weapons. We found no record that it went into use.",
        problem: "Officers have to enter or unload a container to see what is inside.",
        solution: "A slim body gets in where a bigger one cannot.",
        lesson: "Redirect chaos before trying to solve it.",
        principle: "Clever Distraction", simpleLesson: "Change the focus.",
        application: "A toddler tantrum can soften when attention shifts to a silly sound, snack choice, or new task."
    },
    {
        animal: "Gorilla", speciesSlug: "western-lowland-gorilla", title: "Many Ways to Move and a Calm Presence",
        idea: "One body that walks on four limbs or two, and climbs",
        invention: "Gorilla Robot, which walks and swings along a ladder",
        stage: "Tested (2003 and 2005)",
        sources: [
            paper("Applied Bionics and Biomechanics, 2003", "10.1155/2003/416178"),
            from("Journal of the Robotics Society of Japan, 2005", "https://www.jstage.jst.go.jp/article/jrsj1983/23/8/23_8_993/_article/-char/en")
        ],
        adaptation: "Gorillas walk on four limbs or two, and they climb. They settle their group with posture and presence.",
        story: "Gorilla Robot, built at Nagoya University in Japan. It walks on two legs, walks on four, and swings along a ladder by its arms. We found no invention that copies how gorillas lead.",
        problem: "A robot that moves in only one way gets stuck when the ground changes.",
        solution: "One body with several ways to move can choose the one that fits.",
        lesson: "Quiet strength can be more powerful than loud control.",
        principle: "Calm Presence", simpleLesson: "Be steady.",
        application: "Respect grows when promises are kept, words stay calm, and actions match."
    }
];

const MORE: readonly Invention[] = [
    {
        animal: "Mosquito", speciesSlug: "mosquito",
        idea: "Three fine needles that push in by turns",
        invention: "A needle that needs less force to pierce skin",
        stage: "Tested on artificial skin (2013)",
        sources: [from("Journal of the Visualization Society of Japan, 2013", "https://www.jstage.jst.go.jp/article/jvs/33/131/33_25/_article/-char/en")]
    },
    {
        animal: "Stingray", speciesSlug: "common-stingray",
        idea: "Wide fins that ripple",
        invention: "A tiny soft ray, moved by rat heart cells and steered by light",
        stage: "Tested (2016)",
        sources: [paper("Science, 2016", "10.1126/science.aaf4292")]
    },
    {
        animal: "Jellyfish", speciesSlug: "moon-jellyfish",
        idea: "A bell that pumps water",
        invention: "Medusoid, a swimming bell of silicone and rat tissue",
        stage: "Tested (2012)",
        sources: [paper("Nature Biotechnology, 2012", "10.1038/nbt.2269")]
    },
    {
        animal: "Razor clam",
        idea: "Turns the sand around it to mush and digs 70 centimeters deep",
        invention: "RoboClam, a digging robot",
        stage: "Tested (2014)",
        sources: [paper("Bioinspiration & Biomimetics, 2014", "10.1088/1748-3182/9/3/036009")]
    },
    {
        animal: "Namib beetle", speciesSlug: "namib-desert-beetle",
        idea: "A bumpy back that collects drinking water from fog",
        invention: "Covers for tents and roofs that catch water",
        stage: "Proposed (2001)",
        sources: [paper("Nature, 2001", "10.1038/35102108")]
    },
    {
        animal: "Lobster", speciesSlug: "european-lobster",
        idea: "Eyes made of square tubes that mirror light to one place",
        invention: "The wide-field X-ray telescope of the Einstein Probe",
        stage: "In use in space",
        sources: [from("European Space Agency", "https://www.esa.int/articles/about-us/directorates/science/einstein-probe-factsheet")]
    },
    {
        animal: "Moth", speciesSlug: "deaths-head-hawkmoth",
        idea: "Eyes that hardly reflect any light",
        invention: "Glass that hardly reflects",
        stage: "Tested (2016)",
        sources: [paper("ACS Applied Materials & Interfaces, 2016", "10.1021/acsami.6b10960")]
    },
    {
        animal: "Kangaroo", speciesSlug: "red-kangaroo",
        idea: "Tendons that store the energy of each landing",
        invention: "BionicKangaroo, a jumping robot",
        stage: "Built",
        sources: [from("Festo", "https://www.festo.com/id/en/e/about-festo/research-and-development/bionic-learning-network/bionic-walking-robots/bionickangaroo-id_33482")]
    },
    {
        animal: "Agama lizard",
        idea: "Swings its tail to keep its body level in a leap",
        invention: "A robot that steadies itself with a tail",
        stage: "Tested (2012)",
        sources: [paper("Nature, 2012", "10.1038/nature10710")]
    },
    {
        animal: "Harbor seal", speciesSlug: "harbor-seal",
        idea: "Whiskers that feel the wake of something that swam past",
        invention: "Artificial whiskers that feel moving water",
        stage: "Tested (2015)",
        sources: [paper("Journal of Fluid Mechanics, 2015", "10.1017/jfm.2015.513")]
    },
    {
        animal: "Polar bear", speciesSlug: "polar-bear",
        idea: "Hair with a light core in a firm shell",
        invention: "A sweater about as warm as down and one-fifth as thick",
        stage: "Tested (2023)",
        sources: [paper("Science, 2023", "10.1126/science.adj8013")]
    },
    {
        animal: "Cheetah", speciesSlug: "cheetah",
        idea: "Bounds over the ground at a run",
        invention: "A robot that jumps hurdles 46 centimeters high while running",
        stage: "Tested (2015)",
        sources: [from("MIT News, 2015", "https://news.mit.edu/2015/cheetah-robot-lands-running-jump-0529")]
    }
];

const COLUMNS = ["Animal", "Idea from the animal", "Invention", "How far it has come"];
const row = ({animal, speciesSlug, idea, invention, stage, sources}: Invention): SourcedRow => ({cells: [animal, idea, invention, stage], speciesSlug, sources});

export const biomimicryTable: SourcedTable = {
    id: "animal-biomimicry-examples",
    title: "Examples of animal biomimicry: the animal, the idea, the invention",
    columns: COLUMNS,
    rows: BIOMIMICRY_EXAMPLES.map(row),
    note: "How far an invention has come is given as of the date of its source."
};

export const moreIdeasTable: SourcedTable = {
    id: "more-animal-biomimicry-ideas",
    title: "More animal biomimicry ideas",
    columns: COLUMNS,
    rows: MORE.map(row)
};

export const MISTOLD_STORIES: ShortAnswer[] = [
    {
        question: "Was sonar copied from bats?",
        answer: "No. Paul Langevin received the first echoes of his underwater sonar in April 1917. Only in 1938 did the student Donald Griffin find out, with a sound detector at Harvard, that bats call at a pitch we cannot hear. Today the help goes the other way: bats inspire better sonar.",
        sources: [
            from("EBSCO Research Starters", "https://www.ebsco.com/research-starters/history/langevin-develops-active-sonar/"),
            batHistory
        ]
    },
    {
        question: "Does the Eastgate Centre cool itself like a termite mound?",
        answer: "Not really. The building does save energy, with heavy walls, air shafts, and big fans that run at night. But termite mounds do not hold an even temperature, as people once believed.",
        sources: [
            eastgate,
            from("Harvard Gazette, 2010", "https://news.harvard.edu/gazette/story/2010/10/termites-as-architects/"),
            termiteAir
        ]
    },
    {
        question: "Is a woodpecker’s skull a shock absorber?",
        answer: "No. A study of three species found in 2022 that the head works as a stiff hammer. A skull that softened the blow would only weaken it. The brain is safe because the blows stay below what it can bear.",
        sources: [woodpeckerHead]
    },
    {
        question: "Did shark-like swimsuits make people faster?",
        answer: "A 2012 test found no steady gain in speed with a well-known swimsuit fabric. Real shark skin did better: a bending strip of it swam about 12 percent faster than the same strip without its scales.",
        sources: [paper("Journal of Experimental Biology, 2012", "10.1242/jeb.063040")]
    }
];
