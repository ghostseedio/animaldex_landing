import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import test from "node:test";
import type {Duplex} from "node:stream";
import type {IncomingMessage} from "node:http";
import {addressOf, CLOSE_LINGER_MS, FLOOD_DROPS, FRAME_BURST, FRAME_RATE, Gate, handshake, MAX_MESSAGE_BYTES, realIpOf, WsConnection} from "../../ark-control/ws";

/** A socket's two ends without a network: what the server wrote, and a way to send it client frames. */
class FakeSocket extends EventEmitter {
    written: Buffer[] = [];
    ended = false;
    destroyed = false;
    writableLength = 0;
    write(chunk: Buffer | string): boolean {
        this.written.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        return true;
    }
    end(): void {
        this.ended = true;
    }
    destroy(): void {
        this.destroyed = true;
    }
    /** The frames the server wrote, parsed (servers never mask). */
    frames(): Array<{fin: boolean; opcode: number; payload: Buffer}> {
        const all = Buffer.concat(this.written);
        const out: Array<{fin: boolean; opcode: number; payload: Buffer}> = [];
        let o = 0;
        while (o < all.length) {
            const fin = (all[o] & 0x80) !== 0;
            const opcode = all[o] & 0x0f;
            assert.equal(all[o + 1] & 0x80, 0, "server frames are not masked");
            let len = all[o + 1] & 0x7f;
            let h = 2;
            if (len === 126) {
                len = all.readUInt16BE(o + 2);
                h = 4;
            } else if (len === 127) {
                len = all.readUInt32BE(o + 2) * 2 ** 32 + all.readUInt32BE(o + 6);
                h = 10;
            }
            out.push({fin, opcode, payload: all.subarray(o + h, o + h + len)});
            o += h + len;
        }
        return out;
    }
}

/** A client frame (masked, as clients must; `mask: false` for the refusal test). */
function frame(opcode: number, payload: Buffer | string, o: {fin?: boolean; mask?: boolean; rsv?: number; claim?: number} = {}): Buffer {
    const data = typeof payload === "string" ? Buffer.from(payload, "utf8") : payload;
    const len = o.claim ?? data.length;
    const masked = o.mask !== false;
    const head: number[] = [((o.fin ?? true) ? 0x80 : 0) | (o.rsv ?? 0) | opcode];
    let ext = Buffer.alloc(0);
    if (len < 126) head.push((masked ? 0x80 : 0) | len);
    else if (len < 65536) {
        head.push((masked ? 0x80 : 0) | 126);
        ext = Buffer.alloc(2);
        ext.writeUInt16BE(len, 0);
    } else {
        head.push((masked ? 0x80 : 0) | 127);
        ext = Buffer.alloc(8);
        ext.writeUInt32BE(Math.floor(len / 2 ** 32), 0);
        ext.writeUInt32BE(len >>> 0, 4);
    }
    const key = Buffer.from([0x12, 0x34, 0x56, 0x78]);
    const body = Buffer.from(data);
    if (masked) for (let i = 0; i < body.length; i++) body[i] ^= key[i & 3];
    return Buffer.concat([Buffer.from(head), ext, masked ? key : Buffer.alloc(0), body]);
}

function connection(now?: () => number) {
    const socket = new FakeSocket();
    const sent: number[] = [];
    const conn = new WsConnection(socket as unknown as Duplex, {now, onSent: (n) => sent.push(n)});
    const texts: string[] = [];
    const binaries: Uint8Array[] = [];
    const closes: number[] = [];
    conn.handlers = {onText: (t) => texts.push(t), onBinary: (b) => binaries.push(new Uint8Array(b)), onClose: (c) => closes.push(c)};
    return {socket, conn, texts, binaries, closes, sent, feed: (b: Buffer) => socket.emit("data", b)};
}

const closeCode = (socket: FakeSocket) => {
    const close = socket.frames().find((f) => f.opcode === 8);
    return close ? close.payload.readUInt16BE(0) : null;
};

test("ws: the handshake answers RFC 6455's own example key", () => {
    assert.match(handshake("dGhlIHNhbXBsZSBub25jZQ=="), /\r\nSec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK\+xOo=\r\n/);
});

test("ws: masked frames in, whole or fragmented (split across chunks); unmasked, reserved bits or a stray continuation close 1002", () => {
    const a = connection();
    const both = Buffer.concat([frame(1, '{"t":"hello"}'), frame(2, Buffer.from([1, 2, 3]))]);
    a.feed(both.subarray(0, 5));
    a.feed(both.subarray(5));
    assert.deepEqual(a.texts, ['{"t":"hello"}']);
    assert.deepEqual(Array.from(a.binaries[0]), [1, 2, 3]);
    a.feed(Buffer.concat([frame(1, "par", {fin: false}), frame(9, "p"), frame(0, "ts", {fin: false}), frame(0, "!")]));
    assert.deepEqual(a.texts, ['{"t":"hello"}', "parts!"], "fragments reassemble, with a ping between them");
    assert.deepEqual(a.socket.frames().filter((f) => f.opcode === 10).map((f) => f.payload.toString()), ["p"], "a ping is answered with its payload");

    const unmasked = connection();
    unmasked.feed(frame(1, "hi", {mask: false}));
    assert.equal(closeCode(unmasked.socket), 1002);
    assert.deepEqual(unmasked.texts, []);
    assert.deepEqual(unmasked.closes, [1002]);
    assert.ok(unmasked.socket.ended && !unmasked.socket.destroyed, "a clean close: the close frame, then our FIN; not destroyed in the same tick");
    unmasked.socket.emit("end");
    assert.ok(unmasked.socket.destroyed, "destroyed once the peer closes its side");

    const reserved = connection();
    reserved.feed(frame(1, "hi", {rsv: 0x40}));
    assert.equal(closeCode(reserved.socket), 1002, "no extension was agreed");

    const stray = connection();
    stray.feed(frame(0, "x"));
    assert.equal(closeCode(stray.socket), 1002);
});

test("ws: a message over 4 KB closes 1009 before it is buffered, fragmented or not; bad UTF-8 closes 1007", () => {
    const big = connection();
    big.feed(frame(2, Buffer.alloc(0), {claim: MAX_MESSAGE_BYTES + 1}).subarray(0, 8));
    assert.equal(closeCode(big.socket), 1009, "refused on the header alone");
    const huge = connection();
    huge.feed(frame(2, Buffer.alloc(0), {claim: 2 ** 33}).subarray(0, 14));
    assert.equal(closeCode(huge.socket), 1009, "a 64-bit length");
    const ok = connection();
    ok.feed(frame(2, Buffer.alloc(MAX_MESSAGE_BYTES)));
    assert.equal(ok.binaries.length, 1, "exactly the cap is fine");
    const pieces = connection();
    pieces.feed(Buffer.concat([frame(2, Buffer.alloc(3000), {fin: false}), frame(0, Buffer.alloc(3000))]));
    assert.equal(closeCode(pieces.socket), 1009, "the fragments' sum counts");
    const bad = connection();
    bad.feed(frame(1, Buffer.from([0xc3, 0x28])));
    assert.equal(closeCode(bad.socket), 1007);
    assert.deepEqual(bad.texts, []);
});

test("ws: frames out carry 7-, 16- and 64-bit lengths; every frame's payload is counted for the byte meter", () => {
    const {socket, conn, sent} = connection();
    conn.sendText("x".repeat(100));
    conn.sendBinary(new Uint8Array(300));
    conn.sendBinary(new Uint8Array(70_000).buffer);
    const frames = socket.frames();
    assert.deepEqual(frames.map((f) => [f.opcode, f.payload.length]), [[1, 100], [2, 300], [2, 70_000]]);
    assert.deepEqual(sent, [100, 300, 70_000]);
    conn.close(4003, "full");
    assert.equal(closeCode(socket), 4003);
    assert.equal(conn.isOpen(), false);
    conn.sendText("after");
    assert.equal(socket.frames().length, 4, "nothing after the close");
});

test("ws: the frame bucket passes a burst, then its refill rate, and closes a socket that keeps flooding (1008)", () => {
    let now = 1_000_000;
    const a = connection(() => now);
    const burst = Buffer.concat(Array.from({length: FRAME_BURST + 10}, (_, i) => frame(2, Buffer.from([i]))));
    a.feed(burst);
    assert.equal(a.binaries.length, FRAME_BURST, "the burst passes; the rest are dropped");
    assert.equal(a.conn.dropped, 10);
    now += 1000;
    a.feed(Buffer.concat(Array.from({length: FRAME_RATE + 5}, () => frame(2, Buffer.from([0])))));
    assert.equal(a.binaries.length, FRAME_BURST + FRAME_RATE, "a second refills its rate");
    assert.equal(a.conn.isOpen(), true, "a few drops are not a flood");
    // A flood: 200 frames at once, again and again within ten seconds.
    for (let k = 0; k < 4 && a.conn.isOpen(); k++) {
        now += 100;
        a.feed(Buffer.concat(Array.from({length: 60}, () => frame(2, Buffer.from([0])))));
    }
    assert.ok(a.conn.dropped >= FLOOD_DROPS);
    assert.equal(closeCode(a.socket), 1008);
});

test("ws: a close is clean (RFC 6455 §7.1): the close frame, then FIN, closed at once for the app; the socket is destroyed when the peer hangs up, or after the linger", async () => {
    const a = connection();
    a.conn.close(4003, "full");
    const close = a.socket.frames().find((f) => f.opcode === 8)!;
    assert.equal(close.payload.readUInt16BE(0), 4003, "the page can tell full from down");
    assert.equal(close.payload.subarray(2).toString(), "full");
    assert.ok(a.socket.ended, "our FIN follows the frame");
    assert.equal(a.socket.destroyed, false, "not in the same tick: the FIN would never go out");
    assert.deepEqual(a.closes, [4003], "the app hears it at once");
    assert.equal(a.conn.isOpen(), false);
    a.conn.sendText("late");
    assert.equal(a.socket.frames().length, 1, "nothing is written after the close frame");
    a.socket.emit("close");
    assert.deepEqual(a.closes, [4003], "the socket's own close is not a second close");
    // A peer that never closes its side: destroyed after the linger (an unref'd timer).
    const b = connection();
    b.conn.close(1000, "idle");
    await new Promise((resolve) => setTimeout(resolve, CLOSE_LINGER_MS + 100));
    assert.ok(b.socket.destroyed, "after the linger");
    // An error, or the peer hanging up, still ends it at once: 1006, destroyed.
    const c = connection();
    c.socket.emit("error", new Error("reset"));
    assert.deepEqual(c.closes, [1006]);
    assert.ok(c.socket.destroyed);
    // The peer's own close frame is answered with ours, then FIN.
    const d = connection();
    d.feed(frame(8, Buffer.from([0x03, 0xe8])));
    assert.equal(closeCode(d.socket), 1000);
    assert.ok(d.socket.ended);
    assert.deepEqual(d.closes, [1000]);
});

test("ws: silence is timed from the last frame", () => {
    let now = 5_000;
    const a = connection(() => now);
    now += 149_000;
    assert.equal(a.conn.silentFor(now), 149_000);
    a.feed(frame(9, ""));
    now += 1000;
    assert.equal(a.conn.silentFor(now), 1000);
});

test("gate: only the allowed Origins (exactly, any case), the socket cap, and one address's cap once the real IP is known", () => {
    const gate = new Gate({origins: ["https://animaldex.app", "https://www.animaldex.app/"], allowNoOrigin: false, maxSockets: 3, perAddress: 2});
    assert.deepEqual(gate.admit("https://evil.example", "1.1.1.1"), {ok: false, status: 403, reason: "origin"});
    assert.deepEqual(gate.admit("https://animaldex.app.evil.example", "1.1.1.1"), {ok: false, status: 403, reason: "origin"});
    assert.deepEqual(gate.admit("http://animaldex.app", "1.1.1.1"), {ok: false, status: 403, reason: "origin"}, "the scheme counts");
    assert.deepEqual(gate.admit(undefined, "1.1.1.1"), {ok: false, status: 403, reason: "origin"}, "no Origin, no socket");
    assert.deepEqual(gate.admit("https://AnimalDex.app", "1.1.1.1"), {ok: true, address: "1.1.1.1"});
    assert.deepEqual(gate.admit("https://www.animaldex.app", "1.1.1.1"), {ok: true, address: "1.1.1.1"});
    assert.deepEqual(gate.admit("https://animaldex.app", "1.1.1.1"), {ok: false, close: 4003, reason: "address", address: "1.1.1.1"});
    assert.deepEqual(gate.admit("https://animaldex.app", "2.2.2.2"), {ok: true, address: "2.2.2.2"});
    assert.deepEqual(gate.admit("https://animaldex.app", "3.3.3.3"), {ok: false, close: 4003, reason: "full", address: "3.3.3.3"});
    assert.equal(gate.count(), 3);
    gate.leave("1.1.1.1");
    assert.equal(gate.admit("https://animaldex.app", "1.1.1.1").ok, true, "a socket that left frees its place");
    const dev = new Gate({origins: [], allowNoOrigin: true, maxSockets: 300, perAddress: 0});
    for (let i = 0; i < 20; i++) assert.equal(dev.admit(undefined, "127.0.0.1").ok, true, "development: no Origin, and no per-address cap");
    assert.equal(dev.addresses(), 1);
});

test("gate: X-Real-IP counts only when nginx is trusted to set it", () => {
    const req = (headers: Record<string, string>) => ({headers, socket: {remoteAddress: "127.0.0.1"}}) as unknown as IncomingMessage;
    assert.equal(addressOf(req({"x-real-ip": "203.0.113.9"}), true), "203.0.113.9");
    assert.equal(addressOf(req({"x-real-ip": "203.0.113.9"}), false), "127.0.0.1", "a client's own header is not believed");
    assert.equal(addressOf(req({}), true), "127.0.0.1");
    assert.equal(realIpOf(req({"x-real-ip": " 203.0.113.9 "})), "203.0.113.9");
    assert.equal(realIpOf(req({})), null, "none: the app refuses the upgrade when the real IP is trusted");
    assert.equal(realIpOf(req({"x-real-ip": ""})), null);
    assert.equal(realIpOf(req({"x-real-ip": "x".repeat(65)})), null);
});
