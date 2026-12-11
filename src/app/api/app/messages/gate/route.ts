import {NextRequest, NextResponse} from "next/server";
import {getCurrentUserId, getDirectMessageGate, getDirectMessageGateGuides, isDirectMessageUserId} from "@/data/direct-messages";
import type {DirectMessageGate} from "@/lib/direct-message-gate";

/**
 * The Wildlife Guide messaging gate for `?recipientId=` (`direct_message_gate`).
 * `&refused=1` after a send came back `guide_required`: the person's guides,
 * whatever the gate RPC says, so the unlock sheet can open.
 */
export async function GET(request: NextRequest) {
    if (!await getCurrentUserId()) return NextResponse.json({error: "unauthorized"}, {status: 401});
    const recipientId = (request.nextUrl.searchParams.get("recipientId") ?? "").trim().toLowerCase();
    if (!isDirectMessageUserId(recipientId)) return NextResponse.json({error: "invalid_conversation"}, {status: 400});

    const gate = await getDirectMessageGate(recipientId);
    if (gate.allowed && request.nextUrl.searchParams.get("refused") === "1") {
        const refused: DirectMessageGate = {allowed: false, reason: "guide_required", guides: await getDirectMessageGateGuides(recipientId)};
        return NextResponse.json(refused);
    }
    return NextResponse.json(gate);
}

export const dynamic = "force-dynamic";
