// Web port of AnimalDex supabase/functions/_shared/animal-reply-length-orders.test.ts (node:test; written by scripts/port-orders-tests-from-app.py: assert calls and import specifiers only).
import assert from "node:assert/strict";
import test from "node:test";
import { askReplyLengthFor } from "@/lib/ask-animaldex/reply-length";

test("Orders: an order-only reply is a line or two; asked of nothing, the length is as it was", () => {
  const long = "please go to the river and tell me everything about what you see there and why you like it so much, in detail";
  assert.deepEqual(askReplyLengthFor({ message: long, mode: "chat", orderOnly: true }), "short");
  assert.deepEqual(askReplyLengthFor({ message: "spin 10 times", mode: "chat", orderOnly: true, depth: "full" }), "short");
  for (const message of ["ok", "spin 10 times", long]) {
    assert.deepEqual(
      askReplyLengthFor({ message, mode: "chat", orderOnly: undefined }),
      askReplyLengthFor({ message, mode: "chat" }),
    );
  }
});
