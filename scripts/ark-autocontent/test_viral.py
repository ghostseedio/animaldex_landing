"""C34-VIRAL tooling: the film QC gates, the encounter phases, word timing, the word-by-word plates (no network, no spend).

  /Users/lennybeadle/AnimalDex-work/c34-autocontent/.venv/bin/python -m unittest scripts/ark-autocontent/test_viral.py
"""
import os
import tempfile, sys, tempfile, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "ark-ministory3"))
os.environ.setdefault("AC_HOME", tempfile.mkdtemp())
import viral_qc as Q
import story2 as S2
import battle
import captions2


def tl(end=26.0, card_at=23.6, shots=None, hook_t0=0.0):
    return {"end": end, "card": {"at": card_at}, "shots": shots or [{"src": "a", "in": 0, "out": 2.5}], "plates": [{"file": "hook_hook.png", "t0": hook_t0}]}


class Gates(unittest.TestCase):
    def test_words(self):
        self.assertTrue(Q.words(["The otter waits.", "Every animal has a lesson."])["ok"])
        self.assertFalse(Q.words(["Its Power: patience"])["ok"])
        self.assertFalse(Q.words(["every animal has a power"])["ok"])
        self.assertFalse(Q.words(["[whispers] power"])["ok"])  # (the tag is dropped, the word itself still counts)
        self.assertTrue(Q.words(["[powerful] go"])["ok"])  # (inside a v3 tag: never spoken)

    def test_pacing(self):
        self.assertTrue(Q.pacing(tl())["ok"])
        self.assertFalse(Q.pacing(tl(end=41.7))["ok"])                                    # too long
        self.assertFalse(Q.pacing(tl(card_at=20.0))["ok"])                                # card 6 s
        self.assertFalse(Q.pacing(tl(hook_t0=1.0))["ok"])                                 # no hook in the first frames
        self.assertFalse(Q.pacing(tl(shots=[{"src": "a", "in": 0, "out": 5.0}]))["ok"])   # a 5 s shot
        self.assertTrue(Q.pacing(tl(shots=[{"src": "a", "in": 0, "out": 4.0, "decisive": True}]))["ok"])
        self.assertTrue(Q.pacing(tl(shots=[{"src": "a", "in": 0, "out": 12.0, "speed": 4}]))["ok"])

    def test_sample(self):
        r = {"x": 0.0, "y": 0.0, "z": 0.8, "shown": "true", "occ": 0, "box": [-0.2, -0.3, 0.2, 0.3]}
        self.assertTrue(Q.sample_ok(r, 0.5))
        self.assertFalse(Q.sample_ok({**r, "occ": 1}, 0.5))                              # behind something
        self.assertFalse(Q.sample_ok({**r, "x": 0.9, "box": [0.8, -0.3, 1.0, 0.3]}, 0.5))  # outside the 9:16 window
        self.assertFalse(Q.sample_ok({**r, "box": [-0.005, -0.005, 0.005, 0.005]}, 0.5))   # a speck


class Timing(unittest.TestCase):
    def test_word_times_drop_tags(self):
        text = "[whispers] Go now"
        al = {"chars": list(text), "starts": [i * 0.1 for i in range(len(text))], "ends": [i * 0.1 + 0.1 for i in range(len(text))]}
        ws = S2.word_times(al)
        self.assertEqual([w["w"] for w in ws], ["Go", "now"])
        self.assertAlmostEqual(ws[0]["t0"], 1.1)

    def test_phases_ambush(self):
        # (a walk up, a burst, a leap at frame 60, the prey down at frame 120)
        fr = []
        for k in range(150):
            ax = k * 0.03 if k < 50 else 1.5 + (k - 50) * 0.5 if k < 60 else 6.5
            fr.append({"f": k, "t": k / 30, "cast": [[ax, 0, 0, 0, 1.2, "leap" if k == 60 else "walk", 1], [7.0, 0, 0, 0, 2.0, "lie" if k >= 120 else "run", 1]]})
        ph = battle.phases({"frames": 150, "moment": 60, "catchFrame": 60, "scout": fr})
        self.assertAlmostEqual(ph["moment"], 2.0)
        self.assertAlmostEqual(ph["down"], 4.0)
        self.assertLess(ph["moment"] - ph["chase"], 2.0)


class Plates(unittest.TestCase):
    def test_groups(self):
        ws = [{"w": w} for w in "I see you, little one hiding there".split()]
        g = captions2.groups(ws)
        self.assertTrue(all(len(x) <= 3 for x in g))
        self.assertEqual([w["w"] for w in g[0]], ["I", "see", "you,"])

    def test_render(self):
        d = tempfile.mkdtemp()
        plates = captions2.render({"out": d, "phrases": [{"id": "hook", "style": "hook", "words": [{"w": w, "t0": 0, "t1": 1.5} for w in "Who wins this fight?".split()]},
                                                         {"id": "a", "words": [{"w": "Wait", "t0": 2.0, "t1": 2.3}, {"w": "for", "t0": 2.3, "t1": 2.5}, {"w": "it.", "t0": 2.5, "t1": 2.9}]}], "flashes": [1.2]})
        self.assertTrue(any("hook" in p["file"] and p["t0"] == 0 for p in plates))
        for p in plates:
            self.assertTrue(os.path.exists(os.path.join(d, p["file"])))


class Takes(unittest.TestCase):
    """battle.seen_rows / best_spot: a beat goes to the take that frames its subject, sliding when none does."""
    def _acts(self, d, take, rows):
        with open(os.path.join(d, f"{take}-acts.txt"), "w") as f:
            for t, (x, y, z) in rows:
                f.write(f"{t:.1f} s: w {t:.2f} predator walk screen {x},{y},{z} shown true | prey rest screen 0,0,0.3 shown true\n")

    def test_framed_only(self):
        import battle
        with tempfile.TemporaryDirectory() as d:
            # edge of frame, a metre from the lens, then well framed
            self._acts(d, "faceP", [(0.0, (0.93, 0, 0.3)), (0.5, (0, 0, -0.9)), (1.0, (0.1, 0.1, -0.4)), (1.5, (0.2, 0, 0.2))])
            self.assertEqual(battle.seen_rows(d, "faceP", 0, 1.6, (0,)), (2, 4))

    def test_slide_and_variety(self):
        import battle
        with tempfile.TemporaryDirectory() as d:
            self._acts(d, "faceP", [(k * 0.5, (0, 0, 0.3) if k >= 4 else (0.99, 0, 0.3)) for k in range(12)])
            self._acts(d, "track", [(k * 0.5, (0.99, 0, 0.3)) for k in range(12)])
            take, a, b = battle.best_spot(d, "faceP", 0.0, 1.0, (0,), lo=0, hi=6, slide=3.0)
            self.assertEqual(take, "faceP")
            ok, n = battle.seen_rows(d, "faceP", a, b, (0,))
            self.assertTrue(a > 0 and n and ok == n)  # slid to where faceP frames it
            self.assertAlmostEqual(b - a, 1.0)
            # the previous beat's take is passed over when another frames it as well
            self._acts(d, "track", [(k * 0.5, (0, 0, 0.3)) for k in range(12)])
            self.assertEqual(battle.best_spot(d, "faceP", 2.0, 3.0, (0,), lo=0, hi=6, slide=0, prev="faceP")[0], "track")


if __name__ == "__main__":
    unittest.main()
