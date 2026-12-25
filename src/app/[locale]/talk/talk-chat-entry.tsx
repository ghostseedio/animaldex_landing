"use client";

import dynamic from "next/dynamic";
import type {TalkChatProps} from "@/app/[locale]/talk/talk-chat";

/**
 * The chat for /talk/<slug>'s page file. Everything a page file imports is loaded with every page it renders, and this
 * one also renders the landing pages, which show no chat: so the chat's code is its own download. The server still
 * sends the chat's first frame in the HTML, and it stays on screen until the code is here.
 */
const TalkChat = dynamic<TalkChatProps>(() => import("@/app/[locale]/talk/talk-chat"));

export default TalkChat;
