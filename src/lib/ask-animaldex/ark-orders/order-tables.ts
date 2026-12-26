// The live room's two lists of what can be seen of an order, per kind, for the chat (can-be-seen.ts). The app has a file of this name too:
// it unpacks the same lists, because its server's functions may only be so large. Here they are read as their generators wrote them
// (scripts/ark-order-{seen,body}.mts). Not a copy, so scripts/sync-orders-from-app.sh leaves it alone.

import body from "@/ark-control/order-body.json";
import seen from "@/ark-control/order-seen.json";

type BySlug = Readonly<Record<string, string>>;

/// `species`: any clip a page may play of this kind; `sure`: the clips in its own rig file.
export const ORDER_SEEN = seen as unknown as { species: BySlug; sure: BySlug };
export const ORDER_BODY = body as unknown as { species: BySlug };
