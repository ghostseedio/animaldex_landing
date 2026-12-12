"""ark_audio: the shared sound layer of the Ark films (fights, chases, catches).

  python3 -m ark_audio render --timeline t.json --out stem.wav --credits credits.json [--lufs -14] [--seed N] [--no-pan] [--title T]
  python3 -m ark_audio from-events --events events.json --acts acts.txt --cast cast.json --out t.json [--surface grass] [--duration S] [--seed N]
  python3 -m ark_audio credits --credits credits.json [more.json ...] --md CREDITS.md [--title T]
  python3 -m ark_audio mux --video in.mp4 --stem stem.wav --out out.mp4   # the stem as the film's sound (video copied)
  python3 -m ark_audio banks            # what each species bank holds

Run with PYTHONPATH=scripts/lib (numpy and scipy needed: scripts/lib/ark-audio uses the shared venv).
"""
import argparse, json, sys


def main(argv=None):
    ap = argparse.ArgumentParser(prog="ark_audio", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("render")
    r.add_argument("--timeline", required=True)
    r.add_argument("--out", required=True)
    r.add_argument("--credits")
    r.add_argument("--lufs", type=float, default=-14.0)
    r.add_argument("--seed", type=int, default=0)
    r.add_argument("--no-pan", action="store_true")
    r.add_argument("--title")
    f = sub.add_parser("from-events")
    f.add_argument("--events")
    f.add_argument("--acts")
    f.add_argument("--cast", required=True)
    f.add_argument("--out", required=True)
    f.add_argument("--surface", default="grass")
    f.add_argument("--duration", type=float)
    f.add_argument("--seed", type=int, default=0)
    c = sub.add_parser("credits")
    c.add_argument("--credits", nargs="+", required=True)
    c.add_argument("--md", required=True)
    c.add_argument("--title")
    x = sub.add_parser("mux")
    x.add_argument("--video", required=True)
    x.add_argument("--stem", required=True)
    x.add_argument("--out", required=True)
    sub.add_parser("banks")
    a = ap.parse_args(argv)

    if a.cmd == "render":
        from .render import render
        doc = render(json.load(open(a.timeline)), a.out, a.credits, a.lufs, a.seed, not a.no_pan, a.title)
        ln = doc["loudnorm"]
        print(f"{a.out}: {ln.get('measured_i')} LUFS, TP {ln.get('measured_tp')} dBTP (ebur128; loudnorm {ln.get('normalization_type')}); "
              f"{len(doc['calls'])} calls credited, synthesised: {', '.join(doc['synth']) or 'none'}")
    elif a.cmd == "from-events":
        from .timeline import from_events, parse_acts
        ev = json.load(open(a.events)) if a.events else []
        acts = parse_acts(a.acts) if a.acts else {}
        tl = from_events(ev, acts, json.load(open(a.cast)), a.surface, a.duration, a.seed)
        json.dump(tl, open(a.out, "w"), indent=1)
        kinds = {}
        for e in tl["events"]:
            kinds[e["kind"]] = kinds.get(e["kind"], 0) + 1
        print(f"{a.out}: {tl['duration']} s, {len(tl['events'])} events {kinds}")
    elif a.cmd == "credits":
        from .credits import write_md
        print(write_md(a.credits, a.md, a.title))
    elif a.cmd == "mux":
        from .ffm import mux
        print(mux(a.video, a.stem, a.out))
    elif a.cmd == "banks":
        from . import banks
        import os
        man = json.load(open(os.path.join(os.path.dirname(__file__), "manifest.json")))
        for slug, m in man["species"].items():
            have = len(banks.bank(slug)["clips"])
            print(f"{slug:28s} {m['clips']:3d} clips ({have} on disk) {m['types']} {m['licences']}{' synth ' + m['synth'] if m.get('synth') else ''}")


if __name__ == "__main__":
    sys.exit(main())
