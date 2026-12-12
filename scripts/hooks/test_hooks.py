"""Offline tests for the shared hook module (no network, no spend; model calls stubbed).

  /Users/lennybeadle/AnimalDex-work/c34-autocontent/.venv/bin/python -m unittest scripts/hooks/test_hooks.py
"""
import json, os, sys, tempfile, unittest

TMP = tempfile.mkdtemp(prefix="hooks-test-")
os.environ.setdefault("HOOKS_FX", os.path.join(os.environ.get("AC_HOME", "/Users/lennybeadle/AnimalDex-work/c34-autocontent"), "assets", "audio", "fx"))  # read-only sfx bank
os.environ["AC_HOME"] = TMP
os.environ["HOOKS_LEDGER"] = f"{TMP}/costs.jsonl"
os.environ["HOOKS_LOG"] = f"{TMP}/hook-log.jsonl"
os.environ["AC_LLM_BACKEND"] = "api"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import hooks as H  # noqa: E402
from hooks import media as M, opener as O  # noqa: E402

# Never touch the live ledger or hook log (12-12: the package is imported before this module's body runs).
assert O.ledger_path().startswith(TMP) and H.log_path().startswith(TMP), "tests must write to a temp dir"


def cand(**kw):
    d = dict(idea="a heron's bill snaps shut on a fish at the lens", subject="Grey Heron", source_id="s", start_s=1.0,
             ramp=[{"src_seconds": 1.0, "speed": 1.5}, {"src_seconds": 0.8, "speed": 0.4}], framing="extreme-macro", focus_x=0.5, focus_y=0.4,
             zoom_start=2.0, zoom_end=1.2, motion="speed-ramp", impact_s=0.7, caption="Faster than your *blink*", caption_device="claim",
             spoken="Gone.", sound="impact", claim="c", claim_basis="b", payoff="p", generated=False, gen_motion_prompt="", gen_restyle=False)
    d.update(kw)
    return H.Candidate(**d)


class Prefilter(unittest.TestCase):
    def setUp(self):
        self.ctx = H.HookContext(flow="t", video_id="v1", species="Grey Heron", facts=[], story="")
        self.src = {"s": H.Source(id="s", path="/x.png", desc="", kind="photo")}

    def test_good(self):
        self.assertEqual(H.check_candidate(cand(), self.ctx, self.src, []), [])

    def test_caption_and_spoken_limits(self):
        p = H.check_candidate(cand(caption="This one tiny bird is smarter than *you*", spoken="you will never ever guess"), self.ctx, self.src, [])
        self.assertTrue(any("caption" in x for x in p) and any("spoken" in x for x in p))

    def test_length_window(self):
        p = H.check_candidate(cand(ramp=[{"src_seconds": 6, "speed": 1.0}]), self.ctx, self.src, [])
        self.assertTrue(any("hook length" in x for x in p))

    def test_decisive_instant(self):
        v = f"{TMP}/clip10.mp4"
        if not os.path.exists(v):
            M.run([M.FFMPEG, "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=320x568:r=30:d=10", "-c:v", "libx264", v])
        src = {"s": H.Source(id="s", path=v, desc="", kind="ark", instant_s=6.0)}
        ok = cand(start_s=5.0, ramp=[{"src_seconds": 1.2, "speed": 1.0}, {"src_seconds": 0.8, "speed": 0.5}])
        self.assertFalse(any("instant" in x for x in H.check_candidate(ok, self.ctx, src, [])))
        early = cand(start_s=1.6, ramp=[{"src_seconds": 1.0, "speed": 1.0}, {"src_seconds": 0.8, "speed": 0.5}])
        self.assertTrue(any("instant" in x for x in H.check_candidate(early, self.ctx, src, [])))
        lead = cand(start_s=3.5, ramp=[{"src_seconds": 3.0, "speed": 1.0}])  # holds it, but frame 1 is 2.5 s before it
        self.assertTrue(any("instant" in x for x in H.check_candidate(lead, self.ctx, src, [])))

    def test_generated_needs_permission(self):
        self.ctx.allow_generated = False
        self.assertIn("generated not allowed here", H.check_candidate(cand(generated=True), self.ctx, self.src, []))

    def test_uniqueness_14_days(self):
        row = {"video_id": "other", "day_wib": "2026-12-10", "framing": "extreme-macro", "motion": "speed-ramp", "caption_device": "claim",
               "caption": "Faster than a *blink*", "idea": "something else entirely"}
        p = H.uniqueness_problems(cand(), [row])
        self.assertTrue(any("same framing" in x for x in p) and any("caption" in x for x in p))
        self.assertEqual(H.uniqueness_problems(cand(), [dict(row, video_id="v1")], video_id="v1"), [])  # its own re-render

    def test_log_roundtrip_and_window(self):
        H.log_hook(self.ctx, cand(), {"avg": 7.5}, "real", "/x.mp4")
        rows = H.log_rows()
        self.assertEqual(rows[-1]["caption"], "Faster than your *blink*")
        with open(H.log_path(), "a") as f:
            f.write(json.dumps({"ts": 0, "caption": "old"}) + "\n")
        self.assertNotIn("old", [r["caption"] for r in H.log_rows()])


class Scoring(unittest.TestCase):
    def test_pass_needs_gates_avg_and_floor(self):
        s = H.Score(idx=0, s1_frame1=9, s2_motion=8, s3_extreme=8, s4_hyperreal=7, s5_provocation=8, s6_sound=8, s7_text=9, s8_unique=8,
                    g3_true=True, g4_payoff=True, surface_ok=True, note="")
        self.assertTrue(H.summarise(s)["pass"])
        self.assertFalse(H.summarise(s.model_copy(update={"g3_true": False}))["pass"])
        self.assertFalse(H.summarise(s.model_copy(update={"s4_hyperreal": 3}))["pass"])


class Spend(unittest.TestCase):
    def test_cap_blocks_before_any_call(self):
        O._log("earlier", O.OPENER_DAY_CAP - 0.10, True)
        ok, why = O.budget_check(0.26)
        self.assertFalse(ok)
        self.assertIn("opener cap", why)
        called = []
        orig = O._req
        O._req = lambda *a, **k: called.append(a) or (_ for _ in ()).throw(AssertionError("no network"))
        try:
            self.assertIsNone(O.kling_i2v("/nonexistent.jpg", "x", f"{TMP}/g.mp4", "t"))
        finally:
            O._req = orig
        self.assertEqual(called, [])
        self.assertTrue(any(r.get("skipped") for r in O._rows_today()))

    def test_out_of_credit_blocks(self):
        O._log("x i2v", 0, False, error='higgsfield submit 403: "not_enough_credits"')
        ok, why = O.budget_check(0.01)
        self.assertFalse(ok)


class Media(unittest.TestCase):
    def test_caption_is_huge_and_inside_safe_area(self):
        w, h, cap, lines = M.caption_plate("Would you *survive* this bite?", f"{TMP}/c.png")
        self.assertGreaterEqual(cap, M.MIN_CAP_HEIGHT)
        self.assertLessEqual(w, M.W - M.SAFE["left"] - M.SAFE["right"] + 60)
        self.assertLessEqual(len(lines), 3)
        self.assertGreaterEqual(M.caption_y(h), M.SAFE["top"])

    def test_render_and_qc_offline(self):
        from PIL import Image, ImageDraw
        im = Image.new("RGB", (1080, 1920), (40, 90, 60))
        ImageDraw.Draw(im).ellipse([300, 700, 800, 1200], fill=(230, 200, 60))
        im.save(f"{TMP}/still.jpg")
        os.environ["HOOKS_NO_HEAVY"] = "1"
        ctx = H.HookContext(flow="t", video_id="v2", species="Test", facts=[], story="")
        c = cand(source_id="p", ramp=[{"src_seconds": 2.6, "speed": 1.0}], zoom_start=2.4, zoom_end=1.0, motion="crash-zoom", impact_s=None, sound="whoosh")
        r = H.render_hook(ctx, c, [H.Source(id="p", path=f"{TMP}/still.jpg", desc="", kind="photo")], f"{TMP}/r")
        ok, checks = H.qc_hook(ctx, c, r, look=False)
        by = {x["check"].split(" ")[0] + x["check"].split(" ")[1]: x for x in checks}
        self.assertTrue(by["frame1"]["ok"])
        self.assertTrue(by["soundin"]["ok"], by["soundin"])
        self.assertAlmostEqual(r["dur"], 2.6, places=1)


if __name__ == "__main__":
    unittest.main()
