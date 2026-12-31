/**
 * The chat's cards for one animal: saved public data, no account and no model. GET lists them all, so a tap shows its card at
 * once. POST says whether one quiz choice is right (the right answers are never sent out with the questions, and nothing is
 * written or paid: the app's Warmup stays the only one that counts).
 */
import {NextResponse} from "next/server";
import {loadCardDeck, readCardQuiz} from "@/data/ask-cards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
    const search = new URL(request.url).searchParams;
    const deck = await loadCardDeck((search.get("slug") ?? "").trim().toLowerCase(), (search.get("path") ?? "").slice(0, 200));
    return NextResponse.json(deck, {headers: {"Cache-Control": deck.cards.length ? "public, max-age=300" : "no-store"}});
}

export async function POST(request: Request) {
    const body = await request.json().catch(() => null) as {slug?: unknown; question?: unknown; choice?: unknown} | null;
    const slug = typeof body?.slug === "string" ? body.slug.trim().toLowerCase() : "";
    const questions = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? await readCardQuiz(slug) : [];
    const question = questions[Number(body?.question)];
    if (!question) return NextResponse.json({error: "not_found"}, {status: 404});
    const correct = Number(body?.choice) === question.answer;
    return NextResponse.json({correct, ...(correct && question.explain ? {explain: question.explain} : {})});
}
