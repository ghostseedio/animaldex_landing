/**
 * CLIP-VOICES: the parts of the site's code `voice.mjs` speaks through, bundled for Node at run time (esbuild, as
 * record.mjs bundles clip-entry.ts for the page): each species' voice (its chat voice, `story-voice.ts`) and the house LLM
 * (`anthropicClient`, whose fetch hands the call to Gemini through `gemini-bridge.ts` while LLM_PROVIDER is not
 * "anthropic", memory gemini-bridge-all-llm-2026-12-20).
 */
export {ARK_STORY_GOOGLE_VOICES, resolveArkStoryVoice} from "@/lib/ark-clips/story-voice";
export {anthropicClient} from "@/lib/anthropic-keys";
export {ASK_CHAT_VOICE_KEYS} from "@/lib/ask-animaldex/persona";
