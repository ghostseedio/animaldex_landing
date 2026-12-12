"""ark_audio tests: PYTHONPATH=scripts/lib <venv python> -m pytest scripts/lib/ark_audio  (or -m unittest ark_audio.test_ark_audio).
Short renders call ffmpeg directly (ARK_AUDIO_HEAVY=0: quick probes, not heavy.sh)."""
import hashlib, json, os, shutil, tempfile, unittest

os.environ["ARK_AUDIO_HEAVY"] = "0"

import numpy as np
from scipy.io import wavfile

from ark_audio import banks, credits, ffm, render, species as SP, timeline as T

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
        for slug, types in (("testwolf", ["growl", "roar"]), ("testdeer", ["squeal", "alarm"])):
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


if __name__ == "__main__":
    unittest.main()
