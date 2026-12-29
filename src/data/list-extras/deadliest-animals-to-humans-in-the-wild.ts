import {humanDeathsTable} from "@/data/list-extras/human-deaths";
import type {ListExtras} from "@/data/list-extras/types";

export const deadliestAnimalsExtras: ListExtras = {
    answer: "Mosquitoes kill the most people, about 760,000 a year, through the diseases they carry. Face to face, big animals such as crocodiles, hippos and elephants are among the deadliest.",
    before: [
        {kind: "table", table: humanDeathsTable},
        {
            kind: "answers",
            id: "two-lists",
            title: "How this differs from our most dangerous list",
            items: [
                {
                    question: "How is this list different from the most dangerous list?",
                    answer: "This list is our own order of animals to meet in the wild. Our most dangerous animals list shows recorded attacks and deaths in every row, and from number 11 down is ordered by the share that killed.",
                    sources: [{name: "Most dangerous animals, with the numbers", url: "https://animaldex.app/tier-list/most-dangerous-animals"}]
                }
            ]
        }
    ]
};
