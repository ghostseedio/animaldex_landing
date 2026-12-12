"""ark_audio tests: PYTHONPATH=scripts/lib <venv python> -m pytest scripts/lib/ark_audio  (or -m unittest ark_audio.test_ark_audio).
Short renders call ffmpeg directly (ARK_AUDIO_HEAVY=0: quick probes, not heavy.sh)."""
import hashlib, json, os, shutil, tempfile, unittest

os.environ["ARK_AUDIO_HEAVY"] = "0"

import numpy as np
from scipy.io import wavfile

from ark_audio import banks, credits, ffm, render, species as SP, synth as S, timeline as T

SR = 48000


def _fight(n_calls=True):
    ev = [
        {"t": 0.3, "kind": "footfall", "id": "a", "strength": 0.6},
        {"t": 0.6, "kind": "footfall", "id": "b", "strength": 0.6, "surface": "dirt"},
        {"t": 1.0, "kind": "whoosh", "id": "a", "strength": 0.8},
        {"t": 1.1, "kind": "impact", "id": "b", "strength": 0.9},
        {"t": 1.5, "kind": "bite", "id": "a", "strength": 1.0},
        {"t": 2.2, "kind": "breath", "id": "a", "strength": 0.8},
        {"t": 2.6, "kind": "bodyfall", "id": "b", "strength": 0.9},
    ]
    if n_calls:
        ev += [{"t": 0.1, "kind": "roar", "id": "a", "strength": 0.9}, {"t": 1.6, "kind": "squeal", "id": "b", "strength": 1.0},
               {"t": 2.0, "kind": "growl", "id": "a", "strength": 0.7}]
    return {"duration": 4.0, "cast": {"a": "testwolf", "b": "testdeer"}, "surface": "grass", "events": ev}


class FakeBanks(unittest.TestCase):
    """A throwaway bank (two species, synthetic 'recordings' with made-up credits) so the tests need no downloads."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="ark_audio_test_")
        self.old = (os.environ.get("ARK_AUDIO_BANKS"), banks.CREDITS_DIR)
        os.environ["ARK_AUDIO_BANKS"] = os.path.join(self.tmp, "audio")
        banks.CREDITS_DIR = os.path.join(self.tmp, "credits")
        banks.clear_cache()
        rng = np.random.default_rng(0)
        for slug, types in (("testwolf", ["growl", "roar"]), ("testdeer", ["squeal", "alarm"]), ("domestic-pigeon", ["wings"])):
            os.makedirs(os.path.join(self.tmp, "audio", slug))
            clips = []
            for k, t in enumerate(types):
                n = int(0.6 * SR)
                x = np.sin(2 * np.pi * (180 + 90 * k) * np.arange(n) / SR) * np.hanning(n) * 0.3 + rng.standard_normal(n) * 0.02
                f = f"{slug}-{t}-01.wav"
                wavfile.write(os.path.join(self.tmp, "audio", slug, f), SR, (x * 32767).astype(np.int16))
                clips.append({"file": f, "type": t, "recordist": f"Recordist {slug} {t}", "licence": "CC0" if k else "CC BY",
                              "licence_url": "", "source": "iNaturalist", "page": f"https://www.inaturalist.org/observations/{9000 + k}{len(slug)}",
                              "place": "Somewhere", "date": "2025-09-01"})
            # one refused clip: must never be used
            clips.append({"file": f"{slug}-bad.wav", "type": types[0], "recordist": "NC person", "licence": "CC BY-NC", "source": "x", "page": "nc"})
            wavfile.write(os.path.join(self.tmp, "audio", slug, f"{slug}-bad.wav"), SR, np.zeros(4800, np.int16))
            os.makedirs(os.path.join(banks.CREDITS_DIR, slug))
            json.dump({"slug": slug, "name": slug, "clips": clips}, open(os.path.join(banks.CREDITS_DIR, slug, "credits.json"), "w"))

    def tearDown(self):
        if self.old[0] is None:
            os.environ.pop("ARK_AUDIO_BANKS", None)
        else:
            os.environ["ARK_AUDIO_BANKS"] = self.old[0]
        banks.CREDITS_DIR = self.old[1]
        banks.clear_cache()
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _render(self, tl, seed, lufs=-14.0, name="stem"):
        out = os.path.join(self.tmp, f"{name}-{seed}-{lufs}.wav")
        cj = out + ".credits.json"
        doc = render.render(tl, out, cj, lufs=lufs, seed=seed)
        return out, doc

    def test_deterministic_with_seed(self):
        tl = _fight()
        a, _ = self._render(tl, 7, name="a")
        b, _ = self._render(tl, 7, name="b")
        c, _ = self._render(tl, 8, name="c")
        h = lambda p: hashlib.sha256(open(p, "rb").read()).hexdigest()
        self.assertEqual(h(a), h(b))
        self.assertNotEqual(h(a), h(c))
        m1, _ = render.mix(tl, 7)
        m2, _ = render.mix(tl, 7)
        self.assertTrue(np.array_equal(m1, m2))

    def test_lufs_within_one_of_target_and_true_peak(self):
        for target in (-14.0, -18.0):
            out, doc = self._render(_fight(), 3, lufs=target)
            m = ffm.measure(out)
            self.assertLessEqual(abs(m["lufs"] - target), 1.0, m)
            self.assertLessEqual(m["true_peak"], -1.0 + 0.2, m)
            sr, x = wavfile.read(out)
            self.assertEqual(sr, 48000)
            self.assertEqual(x.shape[1], 2)

    def test_credits_for_every_call_used(self):
        tl = _fight()
        out, doc = self._render(tl, 5)
        voices = sum(1 for e in tl["events"] if e["kind"] in SP.CALL_KINDS or e["kind"] == "bite")
        self.assertEqual(sum(c["uses"] for c in doc["calls"]), voices)
        for c in doc["calls"]:
            self.assertTrue(banks.licence_ok(c["licence"]), c)
            for k in ("recordist", "licence", "source", "page"):
                self.assertTrue(c.get(k), (k, c))
            self.assertNotIn("bad", c["file"])
        self.assertIn("footfall", doc["synth"])
        md = credits.to_md([doc], "test")
        for c in doc["calls"]:
            self.assertIn(c["page"], md)
            self.assertIn(c["recordist"], md)
        self.assertIn("synthesised by AnimalDex", md)
        self.assertIn("| Film | Recording | Recordist, place, date | Licence | Source |", md)
        # a species with no bank gets a synthesised voice, credited as such and with no recording row
        tl2 = {"duration": 2.0, "cast": {"i": "black-spiny-tailed-iguana"}, "events": [{"t": 0.2, "kind": "snarl", "id": "i", "strength": 0.8}]}
        _, d2 = self._render(tl2, 1, name="iguana")
        self.assertEqual(d2["calls"], [])
        self.assertIn("hiss", d2["synth"])

    def test_bird_voices_wing_clatter_and_flight_sfx(self):
        """A pigeon's squeal and its take-off use its banked wing clatter (credited as wings); a bird with nothing banked
        stays silent instead of growling; the flight, strike and fall effects render at the target loudness."""
        tl = {"duration": 6.0, "cast": {"f": "peregrine-falcon", "p": "domestic-pigeon", "i": "impala"}, "surface": "dirt", "events": [
            {"t": 0.2, "kind": "flap", "id": "p", "strength": 0.7, "dur": 1.6, "takeoff": True},
            {"t": 0.5, "kind": "flap", "id": "f", "strength": 0.7, "dur": 1.0},
            {"t": 1.5, "kind": "wind", "id": "f", "strength": 1.0, "dur": 2.5, "cut": True},
            {"t": 4.0, "kind": "impact", "id": "p", "strength": 1.0}, {"t": 4.01, "kind": "feathers", "id": "p", "strength": 1.0},
            {"t": 4.05, "kind": "squeal", "id": "p", "strength": 0.8}, {"t": 4.3, "kind": "growl", "id": "f", "strength": 0.8},
            {"t": 4.5, "kind": "dust", "id": "i", "strength": 0.8}, {"t": 4.6, "kind": "skid", "id": "i", "strength": 0.9, "dur": 0.7}]}
        out, doc = self._render(tl, 2, name="flight")
        m = ffm.measure(out)
        self.assertLessEqual(abs(m["lufs"] + 14.0), 1.0, m)
        self.assertLessEqual(m["true_peak"], -1.0 + 0.2, m)
        self.assertEqual([(c["slug"], c["type"], c["uses"]) for c in doc["calls"]], [("domestic-pigeon", "wings", 2)])
        for k in ("wind", "flap", "feathers", "dust", "skid"):
            self.assertIn(k, doc["synth"])
        self.assertNotIn("growl", doc["synth"])  # the falcon has no bank here: silent, not a synthesised growl
        line = credits.post_line(doc)
        self.assertIn("Domestic pigeon wings: Recordist domestic-pigeon wings", line)
        md = credits.to_md([doc])
        for name in ("wind roar", "wing beats", "feather bursts", "dust bursts", "skids"):
            self.assertIn(name, md)

    def test_licence_filter(self):
        for ok in ("CC0", "CC BY", "CC BY 4.0", "Public domain"):
            self.assertTrue(banks.licence_ok(ok), ok)
        for bad in ("CC BY-NC", "CC BY-SA 4.0", "CC BY-ND", "CC BY-NC-SA", "All rights reserved", "", None):
            self.assertFalse(banks.licence_ok(bad), bad)


class FromEvents(unittest.TestCase):
    def test_footfall_cadence_by_gait_and_size(self):
        acts = {"w": [(0.0, "rest"), (1.0, "walk"), (3.0, "gallop"), (7.0, "rest")],
                "h": [(0.0, "rest"), (1.0, "walk"), (3.0, "gallop"), (7.0, "rest")]}
        tl = T.from_events([], acts, {"w": "eurasian-wolf", "h": "domestic-horse"}, duration=8.0, seed=1)
        for i, slug in (("w", "eurasian-wolf"), ("h", "domestic-horse")):
            ff = [e for e in tl["events"] if e["kind"] == "footfall" and e["id"] == i]
            walk = [e for e in ff if 1.0 <= e["t"] < 3.0]
            gallop = [e for e in ff if 3.0 <= e["t"] < 7.0]
            self.assertAlmostEqual(len(walk) / 2.0, SP.footfalls_per_second(slug, "walk"), delta=4 / 2.0 * 0.6)
            self.assertAlmostEqual(len(gallop) / 4.0, SP.footfalls_per_second(slug, "gallop"), delta=4 / 4.0 * 0.6)
            self.assertFalse([e for e in ff if e["t"] < 1.0 or e["t"] >= 7.0 + 1e-6])
            self.assertTrue(all(e["gait"] == "gallop" for e in gallop))
            self.assertGreater(np.mean([e["strength"] for e in gallop]), np.mean([e["strength"] for e in walk]))
        # a big animal strides slower than a small one
        self.assertLess(SP.stride_hz("domestic-horse", "gallop"), SP.stride_hz("eurasian-wolf", "gallop"))
        # a wolf gallop: 4.48·40^-0.14·1.1 strides a second, 4 feet each (about 11.8 footfalls a second)
        self.assertAlmostEqual(SP.footfalls_per_second("eurasian-wolf", "gallop"), 4.48 * 40 ** -0.14 * 1.1 * 4, places=6)

    def test_events_breath_calls_and_death(self):
        ev = [{"t": 5.0, "kind": "lunge", "a": "w", "b": "d", "strength": 0.9}, {"t": 5.1, "kind": "catch", "a": "w", "b": "d", "strength": 1.0},
              {"t": 5.4, "kind": "death", "a": "d", "strength": 0.9}, {"t": 1.0, "kind": "rear", "a": "w", "strength": 0.8},
              {"t": 2.0, "kind": "blow", "a": "w", "b": "d", "strength": 0.7}, {"t": 2.5, "kind": "strike", "a": "d", "b": "w", "strength": 0.6}]
        acts = {"w": [(0.0, "rest"), (1.5, "gallop"), (5.2, "walk"), (6.0, "rest")], "d": [(0.0, "alert"), (1.2, "gallop"), (5.1, "rest")]}
        tl = T.from_events(ev, acts, {"w": "eurasian-wolf", "d": "red-deer"}, surface="dirt", duration=9.0, seed=2)
        kinds = lambda i, k: [e for e in tl["events"] if e["id"] == i and e["kind"] == k]
        self.assertTrue(kinds("w", "bite") and kinds("d", "impact") and kinds("d", "bodyfall") and kinds("w", "roar"))
        self.assertTrue(kinds("d", "squeal") and kinds("d", "call"))  # the catch and the alert
        self.assertEqual(len(kinds("w", "whoosh")), 1)  # the lunge (the catch's own whoosh merges into it)
        self.assertTrue(kinds("d", "whoosh"))
        br = kinds("w", "breath")
        self.assertTrue(br and all(5.2 <= e["t"] <= 8.5 for e in br if e["t"] > 4), br)
        self.assertFalse([e for e in kinds("d", "footfall") if e["t"] > 5.4])  # no feet after death
        self.assertFalse(kinds("d", "breath"))
        self.assertEqual(tl["surface"], "dirt")

    def test_parse_acts_formats(self):
        tmp = tempfile.mkdtemp()
        try:
            p = os.path.join(tmp, "x-acts.txt")
            open(p, "w").write("0.0 s: w 0.17 predator run screen 0.07,-0.34,-1.01 shown true | prey rest screen 5.5,0.9,1.2 shown false dir 0.70,0,1\n"
                               "0.5 s: w 0.67 predator chase screen 0,0,0.3 shown true occ 0 | prey run screen 0,0,0.3 shown true cut\n"
                               "1.0 s: w 1.17 predator hunt/stalk screen 0,0,0.3 shown true | prey - screen none shown false\n")
            a = T.parse_acts(p)
            self.assertEqual(a["predator"], [(0.0, "run"), (0.5, "run"), (1.0, "stalk")])
            self.assertEqual(a["prey"], [(0.0, "rest"), (0.5, "run"), (1.0, "-")])
            q = os.path.join(tmp, "s-acts.txt")
            open(q, "w").write("0.0 s: graze (1.0, 0.20, 2.0) shown true screen 0.1,0.2,0.3 d 4.0\n0.5 s: walk (1.1, 0.20, 2.0) shown true\n")
            self.assertEqual(T.parse_acts(q)["star"], [(0.0, "graze"), (0.5, "walk")])
            j = os.path.join(tmp, "h.json")
            json.dump({"trace": [{"t": 0.0, "id": "x", "clip": "idle", "action": "scan"}, {"t": 1.0, "id": "x", "clip": "gallop", "action": "flee"}]}, open(j, "w"))
            self.assertEqual(T.parse_acts(j)["x"], [(0.0, "rest"), (1.0, "gallop")])
        finally:
            shutil.rmtree(tmp)

    def test_schema(self):
        with self.assertRaises(ValueError):
            T.validate({"duration": 2, "cast": {"a": "red-deer"}, "events": [{"t": 0, "kind": "explosion", "id": "a"}]})
        with self.assertRaises(ValueError):
            T.validate({"duration": 2, "cast": {"a": "red-deer"}, "events": [{"t": 0, "kind": "call", "id": "zz"}]})
        with self.assertRaises(ValueError):
            T.validate({"duration": 2, "cast": {}, "surface": "lava", "events": []})


class Synth(unittest.TestCase):
    """The flight, strike and fall effects."""

    @staticmethod
    def _rms_db(x):
        return 10 * np.log10(np.mean(np.asarray(x, np.float64) ** 2) + 1e-20)

    @staticmethod
    def _centroid(x):
        X = np.abs(np.fft.rfft(x)) ** 2
        f = np.fft.rfftfreq(len(x), 1 / SR)
        return float((X * f).sum() / X.sum())

    def test_wind_rises_in_level_and_pitch_and_cuts_hard(self):
        size = SP.size01("peregrine-falcon")
        w = S.wind(np.random.default_rng(1), size, 1.0, 2.6)
        self.assertEqual(len(w), int(2.6 * SR))
        self.assertTrue(np.all(np.isfinite(w)) and w.dtype == np.float32)
        q = int(0.4 * SR)
        self.assertGreater(self._rms_db(w[-q:]) - self._rms_db(w[q:2 * q]), 10)  # louder at the strike
        self.assertGreater(self._centroid(w[-q:]), 1.5 * self._centroid(w[q:2 * q]))  # and higher
        # cut: still at full roar 10 ms before the end; eased: faded by then
        end = lambda x: self._rms_db(x[-int(0.03 * SR):-int(0.006 * SR)]) - self._rms_db(x[-q:])
        self.assertGreater(end(w), -3)
        self.assertLess(end(S.wind(np.random.default_rng(1), size, 1.0, 2.6, cut=False)), -8)

    def _beats(self, x, min_gap):
        from scipy import signal
        e = S.lp(np.abs(x), 25)
        pk, _ = signal.find_peaks(e, distance=int(min_gap * SR), prominence=0.3 * e.max())
        return len(pk)

    def test_flap_beat_rates(self):
        pig, fal = SP.wingbeat_hz("domestic-pigeon"), SP.wingbeat_hz("peregrine-falcon")
        self.assertTrue(5.0 <= pig <= 8.0, pig)
        self.assertLess(fal, pig)
        self.assertLess(SP.wingbeat_hz("golden-eagle"), fal)
        for slug, hz in (("domestic-pigeon", pig), ("peregrine-falcon", fal)):
            x = S.flap(np.random.default_rng(3), SP.size01(slug), 0.7, 3.0, hz)
            self.assertAlmostEqual(self._beats(x, 0.6 / hz), 3.0 * hz, delta=3, msg=slug)
        tk = S.flap(np.random.default_rng(3), SP.size01("domestic-pigeon"), 0.7, 3.0, pig, takeoff=True)
        self.assertGreater(self._rms_db(tk[: int(0.6 * SR)]), self._rms_db(tk[int(2.0 * SR): int(2.6 * SR)]) + 3)  # take-off harder

    def test_feathers_dust_skid(self):
        for f in (lambda r: S.feathers(r, 0.9), lambda r: S.dust(r, 0.6, 0.8), lambda r: S.skid(r, 0.6, 0.9, 0.7, "dirt"),
                  lambda r: S.skid(r, 0.6, 0.9, 0.7, "grass")):
            a, b, c = f(np.random.default_rng(5)), f(np.random.default_rng(5)), f(np.random.default_rng(6))
            self.assertTrue(np.array_equal(a, b))
            self.assertFalse(np.array_equal(a[: len(c)], c[: len(a)]))
            self.assertTrue(np.all(np.isfinite(a)) and 0.2 < np.max(np.abs(a)) <= 0.71)
        self.assertEqual(len(S.skid(np.random.default_rng(0), 0.6, 0.9, 0.7)), int(0.7 * SR))
        for k in ("wind", "flap", "feathers", "dust", "skid"):
            self.assertIn(k, S.SFX_NAMES)


class FlightAndFalls(unittest.TestCase):
    """from-events: stoop, strike, feathers, trip, dust and the harness trace's flight clips."""

    @staticmethod
    def _trace(spans, dt=0.1):
        rows = []
        for i, segs in spans.items():
            for t0, t1, clip, action in segs:
                for k in range(int(round((t1 - t0) / dt))):
                    rows.append({"t": round(t0 + k * dt, 3), "id": i, "clip": clip, "action": action})
        tmp = tempfile.mkdtemp()
        p = os.path.join(tmp, "h.json")
        json.dump({"trace": rows}, open(p, "w"))
        try:
            return T.parse_acts(p)
        finally:
            shutil.rmtree(tmp)

    def test_stoop_strike_feathers_and_flaps(self):
        acts = self._trace({"f": [(0, 1.4, "perch", "alarm"), (1.4, 2.0, "fly", "hunt"), (2.0, 4.6, "stoop", "hunt"), (4.6, 8.0, "fly", "carry")],
                            "p": [(0, 3.0, "fly", "alarm"), (3.0, 4.6, "glide", "flee"), (4.6, 8.0, "carried", "limp")]})
        ev = [{"t": 2.0, "kind": "stoop", "a": "f", "b": "p", "strength": 1.0},
              {"t": 4.6, "kind": "strike", "a": "f", "b": "p", "strength": 0.8, "point": [0, 10, 0]},
              {"t": 4.6, "kind": "feathers", "b": "p", "strength": 0.9}]
        tl = T.from_events(ev, acts, {"f": "peregrine-falcon", "p": "domestic-pigeon"}, "rock", 8.0, seed=1)
        get = lambda i, k: [e for e in tl["events"] if e["id"] == i and e["kind"] == k]
        wind = get("f", "wind")
        self.assertEqual(len(wind), 1)
        self.assertEqual((wind[0]["t"], wind[0]["dur"], wind[0]["cut"]), (2.0, 2.6, True))  # ends on the strike
        imp = get("p", "impact")
        self.assertEqual(len(imp), 1)
        self.assertEqual(imp[0]["t"], 4.6)
        self.assertGreaterEqual(imp[0]["strength"], 0.9)  # a hard hit
        self.assertEqual(len(get("p", "feathers")), 1)  # the strike's and the film's feathers merge
        self.assertTrue(get("p", "squeal"))
        self.assertFalse(get("f", "snarl") or get("f", "whoosh"))  # the wind carries the stoop
        self.assertTrue(get("f", "call"))  # the perched falcon's alarm
        ff = sorted((e["t"], e["dur"], e["takeoff"]) for e in get("f", "flap"))
        self.assertEqual(ff, [(1.4, 0.6, True), (4.6, 3.4, False)])  # none in the stoop; a take-off from the perch only
        pf = get("p", "flap")
        self.assertEqual([(e["t"], e["dur"], e["takeoff"]) for e in pf], [(0.0, 3.0, False)])  # none in the glide or after
        self.assertFalse(get("p", "footfall") or get("f", "footfall"))
        self.assertEqual(self._trace({"x": [(0, 0.1, "fly", "alarm")]})["x"], [(0.0, "fly")])  # a flight clip beats the action

    def test_stoop_with_no_hit_eases_off_and_catch_ends_it(self):
        tl = T.from_events([{"t": 1.0, "kind": "stoop", "a": "f", "strength": 0.9}], {}, {"f": "peregrine-falcon"}, duration=6.0)
        w = [e for e in tl["events"] if e["kind"] == "wind"]
        self.assertEqual((w[0]["dur"], w[0]["cut"]), (T.STOOP_DEFAULT_S, False))
        ev = [{"t": 1.0, "kind": "stoop", "a": "f"}, {"t": 3.2, "kind": "catch", "a": "f", "b": "p", "strength": 1.0},
              {"t": 3.6, "kind": "death", "a": "p", "strength": 0.9}]
        tl = T.from_events(ev, {}, {"f": "peregrine-falcon", "p": "domestic-pigeon"}, duration=6.0)
        w = [e for e in tl["events"] if e["kind"] == "wind"]
        self.assertEqual((w[0]["dur"], w[0]["cut"]), (2.2, True))
        self.assertFalse([e for e in tl["events"] if e["kind"] == "bodyfall"])  # dies in the talons: no fall to the ground

    def test_trip_and_dust(self):
        ev = [{"t": 7.0, "kind": "trip", "a": "c", "b": "i", "strength": 0.9, "point": [1, 0, 2]},
              {"t": 7.15, "kind": "dust", "strength": 0.8, "point": [1, 0, 2]}]
        tl = T.from_events(ev, {}, {"c": "cheetah", "i": "impala"}, "dirt", 10.0)
        got = sorted((e["kind"], e["id"]) for e in tl["events"])
        self.assertEqual(got, sorted([("whoosh", "c"), ("impact", "i"), ("bodyfall", "i"), ("skid", "i"), ("grunt", "i"), ("dust", "c")]))
        skid = next(e for e in tl["events"] if e["kind"] == "skid")
        self.assertGreater(skid["dur"], 0.4)
        self.assertEqual(tl["surface"], "dirt")
        self.assertTrue(set(T.EVENT_KINDS) >= {"stoop", "strike", "feathers", "trip", "dust"})

    def test_schema_new_kinds(self):
        for k in ("wind", "flap", "feathers", "dust", "skid"):
            T.validate({"duration": 2, "cast": {"a": "domestic-pigeon"}, "events": [{"t": 0, "kind": k, "id": "a", "dur": 1.0}]})
        for bad in (0, -1, "2"):
            with self.assertRaises(ValueError):
                T.validate({"duration": 2, "cast": {"a": "domestic-pigeon"}, "events": [{"t": 0, "kind": "wind", "id": "a", "dur": bad}]})

    def test_species_and_call_types(self):
        self.assertEqual((SP.info("impala")["class"], SP.info("impala")["feet"]), ("mammal", "hoof"))
        self.assertEqual(SP.info("domestic-pigeon")["class"], "bird")
        self.assertEqual(SP.info("rock-dove")["class"], "bird")
        self.assertIn("snort", SP.call_types("impala", "call"))  # an impala's alarm is its snort
        self.assertEqual(SP.call_types("domestic-horse", "call")[:6], ["call", "alarm", "roar", "howl", "bellow", "whinny"])
        for types in SP.KIND_TYPES.values():
            self.assertFalse(SP.NONVOCAL & set(types))


class RealBanks(unittest.TestCase):
    """The committed credits match the banks on disk (skipped where the banks are not fetched)."""

    def test_every_banked_clip_is_credited_and_allowed(self):
        root = banks.DEFAULT_ROOT
        if not os.path.isdir(root):
            self.skipTest("banks not fetched here")
        here = os.path.join(os.path.dirname(__file__), "banks")
        for slug in os.listdir(here):
            d = json.load(open(os.path.join(here, slug, "credits.json")))
            files = {c["file"] for c in d["clips"]}
            for c in d["clips"]:
                self.assertTrue(banks.licence_ok(c["licence"]), c)
                self.assertTrue(c["recordist"] and c["page"].startswith("http"), c)
            disk = {f for f in os.listdir(os.path.join(root, slug))} if os.path.isdir(os.path.join(root, slug)) else set()
            self.assertEqual({f for f in disk if f.endswith(".wav")}, files, slug)

    def test_round4_banks(self):
        """The impala and pigeon banks (CC0/CC BY, credited), and the cheetah's captive recording marked as captive."""
        here = os.path.join(os.path.dirname(__file__), "banks")
        load = lambda s: json.load(open(os.path.join(here, s, "credits.json")))
        imp, pig, che = load("impala"), load("domestic-pigeon"), load("cheetah")
        self.assertEqual({c["type"] for c in imp["clips"]}, {"snort", "grunt"})
        self.assertEqual({c["type"] for c in pig["clips"]}, {"wings"})
        for c in imp["clips"] + pig["clips"]:
            self.assertTrue(banks.licence_ok(c["licence"]), c)
            self.assertTrue(c["recordist"] not in ("", "unknown") and c["page"].startswith("https://"), c)
        self.assertTrue(all(c.get("captive") for c in che["clips"]))
        man = json.load(open(os.path.join(os.path.dirname(__file__), "manifest.json")))["species"]
        self.assertEqual(man["impala"]["clips"], len(imp["clips"]))
        self.assertEqual(man["domestic-pigeon"]["types"], {"wings": len(pig["clips"])})


if __name__ == "__main__":
    unittest.main()
