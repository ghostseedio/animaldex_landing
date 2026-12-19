"use client";

/**
 * ANIMAL-POST's two entries beside the chat's menu row (iOS `ArkAnimalPostEntry` / `ArkFocusPostSection`): the card under the empty chat's
 * hero ("Send a message through {name}", its friends' faces and one line), and the Ark focus panel's "Friends on the Ark" section (up to
 * four friends, the hourglass on one that has not read the last note, then the same button). Both open the sheet the chat already has
 * (`animal-post-sheet.tsx`). Nothing is drawn without a friend the server lists (the feature off, not aboard, no friends: nothing).
 */

import dynamic from "next/dynamic";
import {useState} from "react";
import {useAppShellChrome} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {FocusSection} from "@/components/ark/ark-focus-parts";
import {AnimalPostFriendIcon} from "@/components/ask-animaldex/animal-post-block";
import {useAnimalPostFriends} from "@/components/ask-animaldex/use-animal-post";
import {animalPostFriendLabel, type AnimalPostFriends} from "@/lib/ark-animal-post";
import {ARK_POST_WORDS_EN, type ArkPostWords} from "@/lib/ark-animal-post-words";
import {fillWords} from "@/lib/companion-bond";

const AnimalPostSheet = dynamic(() => import("@/components/ask-animaldex/animal-post-sheet"));
const NEON = "#A7F432";

/** The notes' words in the reader's language (the shell's companion words; English outside the app). */
export function useAnimalPostWords(): ArkPostWords {
    return useAppShellChrome().companionWords?.ark.post ?? ARK_POST_WORDS_EN;
}

function PaperPlane({className = "h-4 w-4"}: {className?: string}) {
    return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true" focusable="false">
            <path d="M3.4 11.2 20.2 3.6c.8-.4 1.6.4 1.2 1.2l-7.6 16.8c-.4.9-1.7.8-2-.1l-2-6.2-6.2-2c-.9-.3-1-1.6-.2-2.1zM10.6 13.4l5.2-5.2" />
        </svg>
    );
}

/** The card under the empty chat's hero. */
export function AnimalPostEntryCard({data, name, words, onOpen}: {data: AnimalPostFriends; name: string; words: ArkPostWords; onOpen: () => void}) {
    if (!data.friends.length) return null;
    return (
        <button
            type="button"
            onClick={onOpen}
            className="mx-4 mt-3.5 flex w-[calc(100%-2rem)] max-w-md items-center gap-2.5 self-center rounded-[14px] border border-white/12 bg-white/[0.06] px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.09] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300"
            data-testid="animal-post-entry"
        >
            <span className="flex shrink-0 items-center">
                {data.friends.slice(0, 3).map((friend, index) => (
                    <span key={friend.animalId} className={index > 0 ? "-ml-2" : ""}><AnimalPostFriendIcon friend={friend} size={22} /></span>
                ))}
            </span>
            <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold leading-5 text-white">{fillWords(words.menuSend, {name})}</span>
                <span className="block text-[12px] leading-4 text-white/65">{words.entryNote}</span>
            </span>
            <span className="shrink-0" style={{color: NEON}}><PaperPlane /></span>
        </button>
    );
}

/** The Ark focus panel's section, for the reader's own animal (its card): its friends who can carry a note, and the button. */
export function ArkFocusPostSection({captureId, name}: {captureId: string; name: string}) {
    const words = useAnimalPostWords();
    const post = useAnimalPostFriends(captureId);
    const [composing, setComposing] = useState(false);
    const data = post.friends;
    if (!data || !data.friends.length) return null;
    return (
        <>
            <FocusSection title={words.friendsHeading} testId="ark-focus-post">
                <ul className="flex flex-col gap-2.5">
                    {data.friends.slice(0, 4).map((friend) => (
                        <li key={friend.animalId} className="flex items-center gap-2.5">
                            <AnimalPostFriendIcon friend={friend} size={24} />
                            <span className="min-w-0 flex-1 truncate text-[15px] leading-5 text-white">{animalPostFriendLabel(friend, words)}</span>
                            {friend.waiting ? (
                                <span className="shrink-0 text-white/55" role="img" aria-label={words.waiting} title={words.waiting}>
                                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M6 3h12M6 21h12M7 3v3a5 5 0 0 0 2.5 4.3L12 12l2.5 1.7A5 5 0 0 1 17 18v3M17 3v3a5 5 0 0 1-2.5 4.3L12 12l-2.5 1.7A5 5 0 0 0 7 18v3" /></svg>
                                </span>
                            ) : null}
                        </li>
                    ))}
                </ul>
                <button
                    type="button"
                    onClick={() => setComposing(true)}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-primary-400 px-5 text-[15px] font-black text-black transition-colors hover:bg-primary-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    data-testid="ark-focus-post-send"
                >
                    <PaperPlane />
                    {fillWords(words.menuSend, {name})}
                </button>
            </FocusSection>
            {composing ? (
                <AnimalPostSheet
                    captureId={captureId}
                    name={name}
                    words={words}
                    data={data}
                    placement="page"
                    onSettings={post.setSettings}
                    onSent={post.noteSent}
                    onClose={() => {
                        setComposing(false);
                        post.reload();
                    }}
                    onOff={() => {
                        setComposing(false);
                        post.reload();
                    }}
                />
            ) : null}
        </>
    );
}
