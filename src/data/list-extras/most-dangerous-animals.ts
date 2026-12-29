import {humanDeathsTable} from "@/data/list-extras/human-deaths";
import type {ListExtras} from "@/data/list-extras/types";

const PLOS = {name: "PLOS Biology, 2023", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.3001946"};

export const mostDangerousAnimalsExtras: ListExtras = {
    answer: "Mosquitoes kill the most people, about 760,000 a year, through the diseases they carry. Face to face, big animals such as crocodiles, hippos and elephants are among the deadliest.",
    before: [
        {kind: "table", table: humanDeathsTable},
        {
            kind: "answers",
            id: "how-this-list-is-made",
            title: "How this list is made",
            items: [
                {
                    question: "What does the ranking measure?",
                    answer: "The first ten are our own pick of animals that can kill an adult, in our order. From number 11 down one number decides: of the attacks, bites or stings on record, the share that killed."
                },
                {
                    question: "Why can a rare animal rank above a common one?",
                    answer: "A share says how bad one attack is, not how often it happens. A crocodile that few people ever meet can rank far above a dog that bites millions. Small records also swing widely: one death in ten bites is already 10 percent."
                },
                {
                    question: "Why does the wolf have a lower number here than in some reports?",
                    answer: "We use the recent count, 2002 to 2020, without rabies: 12 deaths in 109 attacks. A wider record back to 1950 has 268 deaths in 409 attacks. Most of those victims were children, many in places with few guns, so it says little about meeting a wolf today.",
                    sources: [{name: "Norwegian Institute for Nature Research, 2021", url: "https://wolf.org/wp-content/uploads/2021/11/WolfAttacksUpdate.pdf"}, PLOS]
                },
                {
                    question: "Are the lion, tiger and bear shares exact?",
                    answer: "No. They come from reports collected worldwide from 1950 to 2019. Deadly attacks are more likely to be written down than mild ones, so such shares can lean high.",
                    sources: [PLOS]
                },
                {
                    question: "Why are the black mamba, honey badger and white rhinoceros not here?",
                    answer: "We found no study that counts both their attacks and the deaths in the same place. That is a gap in the records, not a sign that they are safe."
                }
            ]
        }
    ]
};
