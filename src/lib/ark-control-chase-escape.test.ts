/**
 * PC-FEEL item 4 (owner: a player who runs well can get away; ARK-FOOD's escape rule, coordinator 70): a strike at a
 * controlled prey goes to engine-live with the chase from the room's own poses: the lead when the hunter's run began,
 * both speeds at contact and the prey's stamina; the hunter's stamina with every strike. The prey's player is told.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {homeRadius, Room} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {abilitiesOf, type Abilities} from "@/ark-control/species";
import {encodePose, type StartPose} from "@/ark-control/protocol";
import {MOUTH_SHARE, strikeReach} from "@/ark-control/contact";
import type {AnimalFacts} from "@/ark-control/rules";
import {FakeClock, FakeEngine, FakeLink, GridTerrain, sendControl, settle, TEST_KEY, USER_A, USER_B} from "@/lib/ark-control-fixtures";
import {HUD_WORDS} from "@/ark-scene/control/hud";

const FOX = "00000000-0000-4000-8000-0000000000f0";
const RABBIT = "00000000-0000-4000-8000-0000000000e1";
const RABBIT_KIND = "00000000-0000-4000-8000-00000000ab01";
const HOME = {x: -10, z: -30};

test("chase: the strike at a controlled prey carries the run's lead, both speeds and both staminas, from the room's own poses", async () => {
    const clock = new FakeClock();
    const epochBase = clock.ms - 5000;
    const store = new MemoryStore(clock.now);
    const engine = new FakeEngine(store);
    engine.check = {ok: true, until: 100.5, hunter: {preyKinds: [RABBIT_KIND], dueFrom: 99, townKind: null}, court: true, moves: []};
    store.addAnimal({id: FOX, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A], species_profile_id: null});
    store.addAnimal({id: RABBIT, slug: "european-rabbit", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_B], species_profile_id: RABBIT_KIND});
    const homeOf = (_f: AnimalFacts, a: Abilities) => ({...HOME, r: homeRadius(a)});
    const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine, now: clock.now, epochBase, homeOf, pvp: true});
    const join = async (user: string, animal: string, start: StartPose) => {
        const link = new FakeLink();
        const id = room.connect(link);
        room.message(id, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web"}));
        const minted = await store.mint(user, animal, "wild", TEST_KEY);
        assert.ok(minted.ok);
        await sendControl(room, id, link, minted.ok ? minted.ticket : "", start);
        assert.ok(link.last("control-ok"));
        return {id, link};
    };
    const foxD = abilitiesOf("red-fox").D;
    const reach = MOUTH_SHARE * foxD + strikeReach(foxD, abilitiesOf("european-rabbit").D) * 0.5;
    const LEAD = 4;
    const fox = await join(USER_A, FOX, {x: HOME.x, y: 0.5, z: HOME.z, yaw: 0, mode: "ground"});
    const rabbitZ = HOME.z + LEAD;
    const rabbit = await join(USER_B, RABBIT, {x: HOME.x, y: 0.5, z: rabbitZ, yaw: 0, mode: "ground"});
    // The fox runs at the rabbit (2.5 m/s, a pose and a tick every 100 ms) till its mouth is in reach; the rabbit sits.
    let seq = 0;
    let z = HOME.z;
    let rseq = 0;
    while (rabbitZ - z > reach) {
        clock.advance(100);
        z = Math.min(z + 0.25, rabbitZ - reach * 0.9);
        room.message(fox.id, encodePose({seq: ++seq, t: clock.ms - epochBase, x: HOME.x, y: 0.5, z, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "run", speed: 2.5, flags: 0}, 0.01));
        room.message(rabbit.id, encodePose({seq: ++rseq, t: clock.ms - epochBase, x: HOME.x, y: 0.5, z: rabbitZ, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "idle", speed: 0, flags: 0}, 0.01));
        room.tick();
    }
    room.message(fox.id, JSON.stringify({t: "act", act: "strike", seq: 1, target: {kind: "animal", id: RABBIT}}));
    assert.equal(rabbit.link.acts("threat").length, 1, "the prey's player is warned");
    // Held in contact while both run on (the rabbit has bolted at its run, 0.55 m/s; the fox keeps on its tail).
    let rz = rabbitZ;
    for (let t = 0; t < 500; t += 100) {
        clock.advance(100);
        z += 0.055;
        rz += 0.055;
        room.message(fox.id, encodePose({seq: ++seq, t: clock.ms - epochBase, x: HOME.x, y: 0.5, z, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "walk", speed: 0.55, flags: 0}, 0.01));
        room.message(rabbit.id, encodePose({seq: ++rseq, t: clock.ms - epochBase, x: HOME.x, y: 0.5, z: rz, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "run", speed: 0.55, flags: 0}, 0.01));
        room.tick();
        await settle(1);
    }
    await settle(5);
    const [hunt] = engine.of("hunt") as Array<{evidence: string; stamina?: number; chase?: {startLead: number; hunterSpeed: number; preySpeed: number; preyStamina: number}}>;
    assert.ok(hunt, "held: asked");
    assert.equal(hunt.evidence, "pose");
    assert.ok(hunt.chase, "a controlled prey's chase");
    assert.ok(Math.abs(hunt.chase!.startLead - (LEAD - 0.25)) < 0.45, `lead at the run's start: ${hunt.chase!.startLead}`);
    assert.ok(hunt.chase!.hunterSpeed > 0.4, `${hunt.chase!.hunterSpeed}`);
    assert.ok(hunt.chase!.preySpeed > 0.4, `${hunt.chase!.preySpeed}`);
    assert.ok(hunt.chase!.preyStamina > 0.9 && hunt.chase!.preyStamina <= 1);
    assert.ok(typeof hunt.stamina === "number" && hunt.stamina < 1, "the hunter's own stamina (paid the strike)");
});

test("chase: the prey's player is told a hunter is on it (the threat), so the escape is theirs to run", () => {
    assert.match(HUD_WORDS.hunted, /run/);
    assert.match(readFileSync(new URL("../ark-scene/control/index.ts", import.meta.url), "utf8"), /event\.kind === "hunted"\) this\.say\(event\.swat \? HUD_WORDS\.swat\.flyOff : HUD_WORDS\.hunted\)/, "(SWAT: a hand at a steered mosquito says Fly off instead)");
});

test("chase: PvP's switch comes from engine-live's session check (absent: off); the room's own option still decides where given", async () => {
    const src = readFileSync(new URL("../ark-control/room.ts", import.meta.url), "utf8");
    assert.match(src, /this\.o\.pvp \?\? s\.check\.pvp === true/);
    const client = readFileSync(new URL("../../ark-control/engine-client.ts", import.meta.url), "utf8");
    assert.match(client, /b\.pvp === true \? \{pvp: true\}/);
});
