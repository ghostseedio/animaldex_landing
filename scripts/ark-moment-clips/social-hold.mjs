/**
 * FRIENDS-TOGETHER (owner 2026-12-19: "be sure we can capture these moments ... so we can show them off in the discover feed and
 * our social media pages"): the best cooperation films of a clip run go to the social queue as CANDIDATES for the owner's
 * approval, never to the posting queue. Held items are `ark-story-held/F-<slug>/` (the daily poster only takes `NNN-<slug>`
 * from `ark-story/`); the owner moves one into the queue with `~/AnimalDex-work/social-queue/tools/friends-approve.mjs <slug>`.
 *
 * Only real Ark events (an Ark moment card stays real: no fiction, no invented catch); the words are the moment's own clauses,
 * kinds only, never a person's name. At most one a run, and none while three are already waiting for the owner.
 */
import {copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync} from "node:fs";
import path from "node:path";

const ROOT = "/Users/lennybeadle/AnimalDex-work/social-queue";
const WAITING_MAX = 3;

/** The English words of a cooperation moment (the Discover card's, `src/lib/ark-moments.ts` arkMomentFriendsWords). */
export function friendsWordsEnglish(facts) {
    const helper = facts.helper_name;
    const helped = facts.helped_name;
    const title = {
        warned: `The ${helper} warned its friend the ${helped}`,
        befriended: `The ${helper} saved the ${helped}, and they became friends`,
        fled_together: `The ${helped} and its friend the ${helper} fled together`,
        settled: `The ${helped} moved closer to its friend the ${helper}`
    }[facts.type] ?? `The ${helper} and the ${helped}`;
    const clauses = [];
    if (facts.type === "warned" || facts.type === "befriended") {
        if (facts.how === "smoke") clauses.push("It saw the smoke first.");
        else if (facts.sense) clauses.push(facts.sense === "sight" ? "It saw the danger first." : facts.sense === "hearing" ? "It heard the danger first." : facts.sense === "smell" ? "It smelled the danger first." : "It sensed the danger first.");
        if (facts.vantage === "air") clauses.push("It was watching from the air.");
        else if (facts.vantage === "high") clauses.push("It was watching from up high.");
        else if (facts.vantage === "tall") clauses.push("It could see over the grass.");
        if (facts.signal === "call") clauses.push("It called out.");
        else if (facts.signal === "flight") clauses.push("Its sudden flight was the warning.");
        else if (facts.signal === "presence") clauses.push("It stood its ground.");
        else if (facts.signal === "burrow") clauses.push("It shared its burrow.");
        if (facts.outcome === "abandoned" && facts.hunter_name) clauses.push(`The ${facts.hunter_name} gave up.`);
        else if (facts.outcome === "escaped") clauses.push("They got away.");
    }
    return {title, clauses};
}

const slugOf = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
const tagOf = (name) => "#" + name.replace(/[^A-Za-z0-9]/g, "");

/**
 * Hold the best of this run's cooperation films (entries of record.mjs's `made` with `together` and the moment's facts).
 * `log`: the run's logger. Returns the held folder, or null.
 */
export function holdFriendsForSocial(entries, {log = () => {}, root = ROOT} = {}) {
    const names = (d) => (existsSync(d) ? readdirSync(d) : []);
    const held = path.join(root, "ark-story-held");
    if (!existsSync(root)) return null;
    const waiting = names(held).filter((n) => n.startsWith("F-")).length;
    if (waiting >= WAITING_MAX) {
        log(`social: ${waiting} friends films already wait for the owner; none held this run`);
        return null;
    }
    // Best first: a pair of two kinds, then a rescue (a warning or a friendship a save made) over a journey, then a hunter in it.
    const score = (e) => (e.facts?.cross ? 4 : 0) + (e.facts?.type === "warned" || e.facts?.type === "befriended" ? 2 : 0) + (e.facts?.hunter_name ? 1 : 0);
    const pick = entries.filter((e) => e.together && e.facts?.helper_name && e.facts?.helped_name && e.url && existsSync(e.video)).sort((a, b) => score(b) - score(a))[0];
    if (!pick) return null;
    const facts = pick.facts;
    const words = friendsWordsEnglish(facts);
    const slug = `${slugOf(`${facts.helper_name}-${facts.type}-${facts.helped_name}`)}-${(pick.happened ?? new Date().toISOString()).slice(0, 10)}`;
    const taken = [...names(path.join(root, "ark-story")), ...names(path.join(root, "ark-story-posted")), ...names(held)].some((n) => n.replace(/^(\d{3}|T|F)-/, "") === slug);
    if (taken) return null;
    const dest = path.join(held, `F-${slug}`);
    mkdirSync(dest, {recursive: true});
    copyFileSync(pick.video, path.join(dest, `${slug}_9x16.mp4`));
    if (pick.poster && existsSync(pick.poster)) copyFileSync(pick.poster, path.join(dest, `${slug}_9x16_poster.jpg`));
    const motto = "Every animal has a lesson.";
    const real = "A real moment from the AnimalDex Ark: nothing staged, the Ark's own engine decided it.";
    const tags = [tagOf(facts.helper_name), tagOf(facts.helped_name), "#AnimalFriends", "#AnimalDex"];
    const body = [words.title + ".", words.clauses.join(" ")].filter(Boolean).join("\n\n");
    const talk = `Talk to this ${facts.helped_name.toLowerCase()} in AnimalDex 🐾`;
    const credit = "Footage and sound: the AnimalDex Ark.";
    const captions = {
        tiktok: [body, `${talk}: animaldex.app`, `${real}\n${motto}`, credit, tags.join(" ")].join("\n\n"),
        instagram: [`${words.title} 🐾`, words.clauses.join(" "), `${talk}. Link in bio.`, `${real}\n${motto}`, credit, [...tags, "#animals", "#nature"].join(" ")].filter(Boolean).join("\n\n"),
        youtube: [body, `${talk}: https://animaldex.app`, `${real}\n${motto}`, credit, [...tags, "#shorts"].join(" ")].join("\n\n")
    };
    const title = `${words.title} #shorts`.slice(0, 100);
    writeFileSync(path.join(dest, "caption.json"), JSON.stringify({
        slug, kind: "ark-friends-moment", format: "a real Ark moment (friends together)", story: words.title, species: facts.helped_name,
        video: `${slug}_9x16.mp4`, poster: `${slug}_9x16_poster.jpg`, durationSeconds: pick.seconds, uploadName: `${slug}-9x16.mp4`,
        rowTitle: `${words.title} (Ark friends moment)`, title, captions, credit,
        tiktok: {privacyLevel: "PUBLIC_TO_EVERYONE", madeWithAi: true, allowComment: true, allowDuet: true, allowStitch: true, brandContent: false, brandOrganic: false},
        moment: {ids: pick.ids, url: pick.url, posterUrl: pick.posterUrl ?? null, happened: pick.happened, facts: {type: facts.type, how: facts.how ?? null, signal: facts.signal ?? null, outcome: facts.outcome ?? null, cross: facts.cross === true}},
        approved: null,
        heldFor: "owner approval: friends moments are candidates, never posted automatically (FRIENDS-TOGETHER, 2026-12-19). Approve: node ~/AnimalDex-work/social-queue/tools/friends-approve.mjs " + slug,
        enqueuedAt: new Date().toISOString()
    }, null, 2) + "\n");
    log(`social: held ${dest} for the owner's approval`);
    return dest;
}
