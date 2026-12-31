import {NextRequest, NextResponse} from "next/server";
import {getCurrentUserId, getDirectMessageGate, getDirectMessageGateGuides, isDirectMessageUserId} from "@/data/direct-messages";
import type {DirectMessageGate} from "@/lib/direct-message-gate";

/**
 * What stands in the way of a new chat with `?recipientId=` (`direct_message_gate`).
 * `&refused=1` after a send was refused: closed whatever the gate RPC says, so
 * the sheet can open, with the person's guides if they sell any.
 */
export async function GET(request: NextRequest) {
    if (!await getCurrentUserId()) return NextResponse.json({error: "unauthorized"}, {status: 401});
    const recipientId = (request.nextUrl.searchParams.get("recipientId") ?? "").trim().toLowerCase();
    if (!isDirectMessageUserId(recipientId)) return NextResponse.json({error: "invalid_conversation"}, {status: 400});

    const gate = await getDirectMessageGate(recipientId);
    if (gate.allowed && request.nextUrl.searchParams.get("refused") === "1") {
        const guides = await getDirectMessageGateGuides(recipientId);
        const refused: DirectMessageGate = {allowed: false, reason: guides.length > 0 ? "guide_required" : "follow_required", guides};
        return NextResponse.json(refused);
    }
    return NextResponse.json(gate);
}

export const dynamic = "force-dynamic";
