// Probe (never commit): headless Chrome, CPU throttled, the town control-open path's time.
import {spawn} from "node:child_process";
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=9339", "--user-data-dir=/tmp/openprobe/profile", "--allow-file-access-from-files", "--js-flags=--max-old-space-size=4096", "about:blank"], {stdio: "ignore"});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 50 && !ws; i++) {
    await sleep(300);
    try {
        const list = await (await fetch("http://127.0.0.1:9339/json")).json();
        const page = list.find((t) => t.type === "page");
        if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
    } catch {}
}
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({id: n, method, params})); });
const out = {};
for (const rate of [1, 2, 4]) {
    for (const [name, url] of [["before (454ffbb9d)", "file:///tmp/openprobe/before.html"], ["as pushed (ec5159e1b)", "file:///tmp/openprobe/after.html?prime=0"], ["primed (fix)", "file:///tmp/openprobe/after.html?prime=1"]]) {
        const runs = [];
        for (let k = 0; k < 5; k++) {
            await send("Emulation.setCPUThrottlingRate", {rate});
            await send("Page.navigate", {url});
            let res = null;
            for (let i = 0; i < 1200 && res === null; i++) {
                await sleep(250);
                const r = await send("Runtime.evaluate", {expression: "globalThis.__done ? String(globalThis.__result) : null", returnByValue: true});
                res = r.result?.result?.value ?? null;
            }
            runs.push(res);
        }
        console.log(`${rate}x ${name}: ${runs.join(", ")} ms`);
    }
}
chrome.kill();
process.exit(0);
