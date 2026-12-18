"""Offline tests for the auto content tools (no network, no spend: the paid calls are stubbed).

  /Users/lennybeadle/AnimalDex-work/c34-autocontent/.venv/bin/python -m unittest scripts/ark-autocontent/test_autocontent.py
"""
import json, os, sys, tempfile, unittest

TMP = tempfile.mkdtemp(prefix="ac-test-") if "common" not in sys.modules else sys.modules["common"].HOME  # one scratch home when run with test_viral
os.environ["AC_HOME"] = TMP  # ledger, state and runs go to a scratch folder
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import promo as P  # noqa: E402
import arkstory as S  # noqa: E402

CLIPS = {c: {"feature": f, "max": 2.5, "shows": c, "path": "/x"} for c, f in
         [("dog-discovered", "identify"), ("ark-flyin", "ark"), ("island-fly", "ark"), ("chat-reply", "talk"), ("story-message", "story"), ("dog-alive", "reveal")]}


def script(lines, **kw):
    s = {"title": "Five things", "hook_text": "An app that shouldn't *exist*", "lines": lines, "caption_hook": "x", "caption_question": "y",
         "hashtags": ["#animaldex", "#animals"]}
    s.update(kw)
    return s


GOOD = [
    {"part": "hook", "text": "I found an app that shouldn't be this good.", "clips": [], "label": ""},
    {"part": "turn", "text": "Here are five things, quick, before you scroll away from me.", "clips": [], "label": ""},
    {"part": "proof", "text": "One. Point it at any animal, and it tells you what it is.", "clips": ["dog-discovered"], "label": "Instant ID"},
    {"part": "proof", "text": "Two. Then that animal lives in a 3D world, eating and resting.", "clips": ["ark-flyin", "island-fly"], "label": "It lives in 3D"},
    {"part": "proof", "text": "Three. You can chat with yours, and it chats back.", "clips": ["chat-reply"], "label": "It answers"},
    {"part": "proof", "text": "Four. Your animals send you story messages about their day.", "clips": ["story-message"], "label": "Story messages"},
    {"part": "payoff", "text": "It's called AnimalDex, and it's free.", "clips": [], "label": ""},
]


class PromoScript(unittest.TestCase):
    def setUp(self):
        P.ANGLES["five_things"]["clips"] = list(CLIPS)

    def test_good_script_passes(self):
        self.assertEqual(P.check_script(script(GOOD), "five_things", CLIPS), [])

    def test_claim_without_its_clip_fails(self):
        bad = [dict(l) for l in GOOD]
        bad[4] = {**bad[4], "clips": ["dog-alive"]}  # "chat back" over a reveal screen
        bad[5] = {**bad[5], "text": "Four. It feels like a tiny world in your pocket, honestly.", "clips": ["story-message"]}
        probs = P.check_script(script(bad), "five_things", CLIPS)
        self.assertTrue(any("talk" in p for p in probs), probs)

    def test_unknown_and_reused_clips_fail(self):
        bad = [dict(l) for l in GOOD]
        bad[3] = {**bad[3], "clips": ["dog-discovered", "nope"]}
        probs = P.check_script(script(bad), "five_things", CLIPS)
        self.assertTrue(any("unknown clip nope" in p for p in probs))
        self.assertTrue(any("used twice" in p for p in probs))

    def test_dramatised_payoff_must_say_ai(self):
        P.ANGLES["pet_back"]["clips"] = list(CLIPS)
        s = script([{**l, "label": ""} for l in GOOD])
        probs = P.check_script(s, "pet_back", CLIPS)
        self.assertTrue(any("dramatised" in p for p in probs))
        s["lines"][-1]["text"] = "I know it's not really him. It's an AI. I still cried."
        self.assertFalse(any("dramatised" in p for p in P.check_script(s, "pet_back", CLIPS)))

    def test_banned_and_length(self):
        bad = [dict(l) for l in GOOD]
        bad[0] = {**bad[0], "text": "This is a true story about the best animal app I have ever seen anywhere."}
        probs = P.check_script(script(bad), "five_things", CLIPS)
        self.assertTrue(any("banned" in p for p in probs))
        self.assertTrue(any("hook line" in p for p in probs))


class ArkPayoff(unittest.TestCase):
    """promo.py:605 raised IndexError when no unused Ark payoff clip was left (12-18); the pick now falls back, never raises."""

    def test_first_unused_payoff(self):
        cl = {c: {"feature": "ark"} for c in P.ARK_PAYOFF_CLIPS}
        self.assertEqual(P.pick_ark_payoff(cl, []), "ark-heron-tall")
        self.assertEqual(P.pick_ark_payoff(cl, ["ark-heron-tall"]), "ark-otter-rest")

    def test_all_used_repeats_one_instead_of_failing(self):
        cl = {c: {"feature": "ark"} for c in P.ARK_PAYOFF_CLIPS}
        self.assertEqual(P.pick_ark_payoff(cl, list(P.ARK_PAYOFF_CLIPS)), "ark-heron-tall")

    def test_none_in_the_bank_is_none_for_the_tail_footage_fallback(self):
        self.assertIsNone(P.pick_ark_payoff({"dog-discovered": {"feature": "identify"}}, []))
        self.assertIsNone(P.pick_ark_payoff({}, ["island-fly"]))


class WordTimes(unittest.TestCase):
    def test_tags_skipped_and_gaps_filled(self):
        lines = [{"text": "[softly] Hi there."}, {"text": "Bye now."}]
        text = "[softly] Hi there. Bye now."
        chars = list(text)
        starts = [i * 0.05 for i in range(len(chars))]
        al = {"chars": chars, "starts": starts, "ends": [t + 0.04 for t in starts]}
        words, frac = P.word_times(al, lines)
        self.assertEqual([w[0] for w in words], ["Hi", "there.", "Bye", "now."])
        self.assertEqual(frac, 1.0)
        self.assertEqual([w[3] for w in words], [0, 0, 1, 1])
        self.assertAlmostEqual(words[0][1], starts[text.index("Hi")])
        # a word the alignment spelled differently ("5" said as "five") is interpolated, not dropped
        al2 = {"chars": list("five things"), "starts": [i * 0.1 for i in range(11)], "ends": [i * 0.1 + 0.09 for i in range(11)]}
        w2, f2 = P.word_times(al2, [{"text": "5 things"}])
        self.assertEqual(len(w2), 2)
        self.assertLess(f2, 1.0)
        self.assertIsNotNone(w2[0][1])


class Rotation(unittest.TestCase):
    def test_no_angle_twice_and_no_lead_within_3_days(self):
        hist = []
        os.makedirs(f"{TMP}/state", exist_ok=True)
        for day in range(12):
            P.jdump(hist, f"{TMP}/state/promo-history.json")
            a = P.pick_angle()
            if hist:
                self.assertNotEqual(a, hist[-1]["angle"])
            self.assertNotIn(P.ANGLES[a]["lead"], {h["lead"] for h in hist[-3:]})
            hist.append({"day": day, "angle": a, "lead": P.ANGLES[a]["lead"], "footage": []})
        self.assertEqual(len({h["angle"] for h in hist}), len(P.ORDER))


class Captions(unittest.TestCase):
    def test_chunks_and_alignment(self):
        ch = S.caption_chunks("[softly] Still as a reed. [pause] Then, the strike comes when it is ready.")
        self.assertTrue(all(len(r) <= S.CHUNK for rows in ch for r in rows))
        self.assertTrue(all(len(rows) <= 2 for rows in ch))
        text = "Still as a reed. Then, the strike comes when it is ready."
        al = {"chars": list(text), "starts": [i * 0.05 for i in range(len(text))], "ends": [i * 0.05 + 0.04 for i in range(len(text))]}
        t = S.align_chunks(al, ch)
        self.assertTrue(all(x is not None for x in t))
        self.assertTrue(all(a[1] <= b[0] for a, b in zip(t, t[1:])))

    def test_promo_captions_md_is_enqueue_shaped(self):
        s = script(GOOD)
        md = P.captions_md("pet_back", s, "slug")
        self.assertRegex(md, r'^# Post captions: ".+" \(.+\)')
        for h in ("## TikTok", "## Instagram", "## YouTube Shorts", "Title (", "Description:"):
            self.assertIn(h, md)
        tiktok = md.split("## TikTok")[1].split("```")[1]
        self.assertTrue(any(l.startswith("Music:") and "ElevenLabs" in l for l in tiktok.splitlines()))
        self.assertIn("Dramatised story.", tiktok)
        # Every platform's caption carries its own smart link (animaldex.app/get/<source>), so a visit says where it came from.
        self.assertIn("animaldex.app/get/tiktok", tiktok)
        self.assertIn("https://animaldex.app/get/youtube", md.split("## YouTube Shorts")[1])
        # The motto is every caption's sign-off (owner 12-10), and nothing else is a slogan.
        for section in md.split("## ")[1:]:
            self.assertIn("Every animal has a lesson.", section)


class Caps(unittest.TestCase):
    def test_voice_cap_stops_before_spending(self):
        orig = C.el_budget_left
        C.el_budget_left = lambda: (100, {"used": 0, "limit": 1, "tier": "t"})
        try:
            with self.assertRaises(C.CapHit):
                C.el_speak("v", "x" * 200, f"{TMP}/x.mp3", "test")
        finally:
            C.el_budget_left = orig
        self.assertFalse(os.path.exists(f"{TMP}/x.mp3"))
        self.assertTrue(any(r.get("kind") == "cap" for r in C.ledger_rows()))

    def test_llm_cap_stops_before_spending(self):
        C.ledger({"kind": "llm", "model": "claude-haiku-5-5", "what": "earlier", "usd": C.LLM_DAY_CAP})
        with self.assertRaises(C.CapHit):
            C.llm_parse("test", "s", "u", dict, backend="api")


class Backend(unittest.TestCase):
    """--llm api|session (owner money rule 12-12): one function, the same prompts, claude -p stubbed."""

    def setUp(self):
        self.env = {k: os.environ.get(k) for k in ("AC_LLM_BACKEND", "AC_SCHEDULED")}
        for k in self.env:
            os.environ.pop(k, None)

    def tearDown(self):
        for k, v in self.env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    def test_defaults(self):
        self.assertEqual(C.llm_backend(), "session")  # a hand run
        os.environ["AC_SCHEDULED"] = "1"
        self.assertEqual(C.llm_backend(), "api")  # daily.sh
        os.environ["AC_LLM_BACKEND"] = "session"
        self.assertEqual(C.llm_backend(), "session")  # explicit wins
        argv = ["x", "make", "--llm", "api", "--enqueue"]
        self.assertEqual(C.set_backend_from_argv(argv), "api")
        self.assertEqual(argv, ["x", "make", "--enqueue"])
        with self.assertRaises(ValueError):
            C.llm_backend("gpt")

    def test_session_path_same_prompt_no_api_key(self):
        from pydantic import BaseModel
        import subprocess as sp

        class Out(BaseModel):
            x: int

        seen = {}

        def fake_run(cmd, input=None, env=None, **kw):
            seen.update(cmd=cmd, input=input, env=env)
            return sp.CompletedProcess(cmd, 0, stdout=json.dumps({"is_error": False, "structured_output": {"x": 4}, "total_cost_usd": 0.01,
                                                                 "usage": {"input_tokens": 5, "output_tokens": 3}}), stderr="")
        orig = C.subprocess.run
        C.subprocess.run = fake_run
        os.environ["ANTHROPIC_API_KEY"] = "test-not-a-key"
        try:
            out = C.llm_parse("t", "SYSTEM TEXT", "USER TEXT", Out, backend="session", images=[f"{TMP}/a.png"])
        finally:
            C.subprocess.run = orig
            os.environ.pop("ANTHROPIC_API_KEY", None)
        self.assertEqual(out.x, 4)
        cmd = seen["cmd"]
        self.assertEqual(cmd[cmd.index("--system-prompt") + 1], "SYSTEM TEXT")
        self.assertEqual(cmd[cmd.index("--model") + 1], C.SESSION_MODEL)
        self.assertIn("--json-schema", cmd)
        self.assertTrue(seen["input"].startswith("USER TEXT"))
        self.assertIn(f"{TMP}/a.png", seen["input"])
        self.assertNotIn("ANTHROPIC_API_KEY", seen["env"])
        row = [r for r in C.ledger_rows() if r.get("what") == "t"][-1]
        self.assertEqual((row["backend"], row["usd"]), ("session", 0))
        self.assertEqual(C.llm_spent_today() >= 0, True)


if __name__ == "__main__":
    unittest.main()
