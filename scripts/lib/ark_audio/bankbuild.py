"""Builds the species call banks from bank_sources.json: re-reads each recording's licence at its source (iNaturalist
API, Wikimedia Commons API, the Freesound sound page), refuses anything but CC0, CC BY or public domain, downloads it,
high-passes and de-noises it, cuts its clearest calls into tight one-shots, loudness-matches them and writes

  $ARK_AUDIO_BANKS/<slug>/<slug>-<type>-NN.wav   (48 kHz mono 16-bit; not committed)
  banks/<slug>/credits.json                       (committed: every clip's recordist, licence, source, page)
  manifest.json                                   (committed: species, clip counts by type, licences)

usage: PYTHONPATH=scripts/lib python3 -m ark_audio.bankbuild [slug ...] [--refetch]
Downloads are data only (decoded by ffmpeg, never executed), each species in its own raw folder.
"""
import datetime, html, json, os, re, ssl, sys, time, urllib.parse, urllib.request

import numpy as np
from scipy.io import wavfile

from . import banks, ffm, species

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.environ.get("ARK_AUDIO_RAW", "/Users/lennybeadle/AnimalDex-work/c34-anim/audio/raw")
UA = {"User-Agent": "animal-sound-credit-check/1.0"}
CTX = ssl.create_default_context(cafile="/etc/ssl/cert.pem") if os.path.exists("/etc/ssl/cert.pem") else ssl.create_default_context()
SR = 48000
MIN_DUR = {"howl": 0.8, "roar": 0.5, "bellow": 0.5, "whinny": 0.45, "growl": 0.3, "squeal": 0.25, "wings": 0.3}  # shorter is a fragment, not that call
LIC_URL = {"CC0": "https://creativecommons.org/publicdomain/zero/1.0/", "CC BY": "https://creativecommons.org/licenses/by/4.0/"}


def _get(url, binary=False):
    for wait in (2, 6, 15, 0):
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90, context=CTX).read()
            return r if binary else r.decode("utf8", "replace")
        except Exception:  # noqa: BLE001
            if not wait:
                raise
            time.sleep(wait)


def _strip(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()


def resolve(src):
    """The source's live metadata: recordist, licence, page, file url, place, date, title. Raises on a refused licence."""
    if "inat" in src:
        obs, sid = src["inat"]
        o = json.loads(_get(f"https://api.inaturalist.org/v1/observations/{obs}"))["results"][0]
        s = next(s for s in o["sounds"] if s["id"] == sid)
        code = (s.get("license_code") or "").lower()
        lic = {"cc0": "CC0", "cc-by": "CC BY"}.get(code)
        if not lic:
            raise ValueError(f"iNaturalist sound {sid}: licence {code!r} refused")
        return {"source": "iNaturalist", "recordist": o["user"].get("name") or o["user"]["login"], "licence": lic, "licence_url": LIC_URL[lic],
                "page": f"https://www.inaturalist.org/observations/{obs}", "url": s["file_url"], "id": f"inat-{sid}",
                "place": o.get("place_guess") or "", "date": o.get("observed_on") or "", "taxon": (o.get("taxon") or {}).get("name"),
                "grade": o.get("quality_grade"), "title": f"observation {obs}, sound {sid}"}
    if "commons" in src:
        t = "File:" + src["commons"]
        q = urllib.parse.urlencode({"action": "query", "titles": t, "prop": "imageinfo", "iiprop": "url|extmetadata", "format": "json"})
        p = next(iter(json.loads(_get(f"https://commons.wikimedia.org/w/api.php?{q}"))["query"]["pages"].values()))
        ii = p["imageinfo"][0]
        md = {k: v.get("value") for k, v in ii["extmetadata"].items()}
        short = _strip(md.get("LicenseShortName"))
        lic = "CC0" if "CC0" in short.upper() else ("Public domain" if "public domain" in short.lower() else short)
        if not banks.licence_ok(lic):
            raise ValueError(f"Commons {t}: licence {short!r} refused")
        return {"source": "Wikimedia Commons", "recordist": _strip(md.get("Artist")) or "unknown", "licence": lic,
                "licence_url": md.get("LicenseUrl") or LIC_URL.get(lic, ""), "page": ii["descriptionurl"], "url": ii["url"],
                "id": "commons-" + re.sub(r"[^A-Za-z0-9]+", "-", src["commons"])[:60], "place": "", "date": _strip(md.get("DateTimeOriginal"))[:10],
                "title": _strip(md.get("ObjectName")) or src["commons"]}
    if "freesound" in src:
        page = src["freesound"]
        h = _get(page)
        m = re.search(r'creativecommons\.org/(licenses|publicdomain)/([^"]+)" target="_blank"', h)
        code = m.group(2).strip("/") if m else ""
        lic = "CC0" if code.startswith("zero") else ("CC BY " + code.split("/")[1] if re.fullmatch(r"by/[\d.]+", code) else None)
        if not lic:
            raise ValueError(f"Freesound {page}: licence {code!r} refused")
        prev = re.search(r"(https://cdn\.freesound\.org/previews/\d+/\d+_\d+-hq\.mp3)", h)
        title = re.search(r"<title>Freesound - (.*?)</title>", h, re.S)
        user = re.search(r"freesound\.org/people/([^/]+)/sounds/(\d+)", page)
        return {"source": "Freesound", "recordist": urllib.parse.unquote(user.group(1)), "licence": lic,
                "licence_url": "http://creativecommons.org/" + m.group(1) + "/" + code + "/", "page": page, "url": prev.group(1),
                "id": f"freesound-{user.group(2)}", "place": "", "date": "", "title": _strip(title.group(1)) if title else "",
                "note": "Freesound high-quality preview (the sound's own licence)"}
    raise ValueError(f"unknown source {src}")


def events(x, max_n=4, t_from=0.0, t_to=None, min_snr=20.0, min_dur=0.12, band=None):
    """The clearest calls in x: [(start s, end s, snr dB, peak dB)], loudest-and-cleanest first. `band` (Hz): detect in
    that band only (a distant howl stands out of the wind there)."""
    if band:
        from scipy import signal
        x = signal.sosfilt(signal.butter(4, [band[0] / (SR / 2), band[1] / (SR / 2)], btype="band", output="sos"), x)
    hop = int(0.005 * SR)
    win = int(0.02 * SR)
    if len(x) < win * 4:
        return []
    frames = np.lib.stride_tricks.sliding_window_view(x, win)[::hop]
    db = 10 * np.log10(np.mean(frames.astype(np.float64) ** 2, axis=1) + 1e-12)
    db = np.convolve(db, np.ones(5) / 5, mode="same")
    i0 = int(t_from * SR / hop)
    i1 = min(int(t_to * SR / hop), len(db)) if t_to else len(db)
    floor = np.percentile(db, 15)  # the recording's own noise floor (a window may be all call)
    peak = db[i0:i1].max()
    thr = max(floor + 10, peak - 26)
    on = np.zeros(len(db), bool)
    on[i0:i1] = db[i0:i1] > thr
    regs, k = [], i0
    while k < i1:
        if on[k]:
            j = k
            while j < i1 and on[j]:
                j += 1
            regs.append([k, j])
            k = j
        else:
            k += 1
    merged = []
    for r in regs:  # bridge short gaps (a roar's breaths, a growl's pulses)
        if merged and (r[0] - merged[-1][1]) * hop / SR < 0.12:
            merged[-1][1] = r[1]
        else:
            merged.append(r)
    out = []
    for a, b in merged:
        lo = floor + 6
        ext = int(0.25 * SR / hop)
        a2 = a
        while a2 > max(i0, a - ext) and db[a2 - 1] > lo:
            a2 -= 1
        b2 = b
        while b2 < min(i1, b + ext) and db[b2] > lo:
            b2 += 1
        s, e = a2 * hop / SR, (b2 * hop + win) / SR
        if e - s < min_dur:
            continue
        pk = db[a:b].max()
        snr = pk - floor
        if snr < min_snr:
            continue
        if e - s > 3.6:  # keep the loudest 3.4 s
            c = (a + int(np.argmax(db[a:b]))) * hop / SR
            s = max(s, c - 1.0)
            e = s + 3.4
        s, e = max(s, t_from), min(e, t_to) if t_to else e
        out.append((s, e, snr, pk))
    out.sort(key=lambda r: -(r[2] + 0.3 * (r[3] - peak)))
    picked = []
    for r in out:
        if all(r[1] <= p[0] or r[0] >= p[1] for p in picked):
            picked.append(r)
        if len(picked) >= max_n:
            break
    return picked


def one_shot(x, s, e):
    """Cut, fade and loudness-match a call: its active RMS to −20 dBFS, peak at most −1 dBFS."""
    seg = x[int(s * SR): int(e * SR)].astype(np.float64)
    nf, no = int(0.006 * SR), int(0.04 * SR)
    seg[:nf] *= np.linspace(0, 1, nf)
    seg[-no:] *= np.linspace(1, 0, no)
    fr = np.lib.stride_tricks.sliding_window_view(seg, 960)[::240]
    rms = np.sqrt(np.mean(fr ** 2, axis=1))
    act = rms[rms > rms.max() * 0.3]
    g = 10 ** (-20 / 20) / max(np.sqrt(np.mean(act ** 2)), 1e-6)
    seg *= g
    pk = np.max(np.abs(seg))
    if pk > 10 ** (-1 / 20):
        seg *= 10 ** (-1 / 20) / pk
    return seg.astype(np.float32)


def build(slug, spec, refetch=False, log=print):
    out_dir = os.path.join(banks.root(), slug)
    raw_dir = os.path.join(RAW, slug)
    os.makedirs(out_dir, exist_ok=True)
    os.makedirs(raw_dir, exist_ok=True)
    for f in os.listdir(out_dir):
        if f.endswith(".wav"):
            os.remove(os.path.join(out_dir, f))
    clips, counts, refused = [], {}, []
    for src in spec.get("sources", []):
        try:
            meta = resolve(src)
        except Exception as e:  # noqa: BLE001
            refused.append({"source": src, "why": str(e)[:200]})
            log(f"  {slug}: skipped {src}: {e}")
            continue
        ext = os.path.splitext(urllib.parse.urlparse(meta["url"]).path)[1] or ".bin"
        raw = os.path.join(raw_dir, meta["id"] + ext)
        if refetch or not os.path.exists(raw) or os.path.getsize(raw) < 1000:
            open(raw, "wb").write(_get(meta["url"], binary=True))
            time.sleep(0.5)
        try:
            x = ffm.decode(raw, SR, 1, af=f"highpass=f={spec.get('hp', 120)},afftdn=nf=-30")
        except Exception as e:  # noqa: BLE001
            refused.append({"source": src, "why": f"decode: {e}"[:200]})
            continue
        windows = src.get("segments") or [{"from": src.get("from", 0.0), "to": src.get("to"), "type": src["type"], "max": src.get("max", 3)}]
        for w in windows:  # a recording of several call types (a paper's S1 audio) is cut by its labelled windows
            t = w["type"]
            md = min(MIN_DUR.get(v, 0.12) for v in (t.values() if isinstance(t, dict) else [t]) if isinstance(v, str))
            evs = events(x, w.get("max", 3), w.get("from", 0.0), w.get("to"), src.get("min_snr", 20.0), md, src.get("band"))
            log(f"  {slug}: {meta['id']} {meta['licence']} {meta['recordist'][:30]}: {len(evs)} calls (snr {', '.join(f'{r[2]:.0f}' for r in evs)})")
            for s, e, snr, pk in sorted(evs):
                t = w["type"]
                if isinstance(t, dict):
                    t = t["short"] if e - s < t.get("split", 0.5) else t["long"]
                if e - s < MIN_DUR.get(t, 0.12):
                    continue
                counts[t] = counts.get(t, 0) + 1
                name = f"{slug}-{t}-{counts[t]:02d}.wav"
                wavfile.write(os.path.join(out_dir, name), SR, (np.clip(one_shot(x, s, e), -1, 1) * 32767).astype(np.int16))
                c = {"file": name, "type": t, "dur": round(e - s, 3), "from_s": round(s, 3), "to_s": round(e, 3), "snr_db": round(snr, 1),
                     **{k: meta[k] for k in ("recordist", "licence", "licence_url", "source", "page", "url", "place", "date", "title") if k in meta}}
                for k in ("taxon", "grade", "note"):
                    if meta.get(k):
                        c[k] = meta[k]
                for k in ("place", "date"):  # from the source's own page text where its API has none (Freesound)
                    if src.get(k) and not c.get(k):
                        c[k] = src[k]
                if src.get("recordist") and c.get("recordist") in (None, "", "unknown"):  # a Commons file with no machine-readable author
                    c["recordist"] = src["recordist"]
                for k in ("original_author", "original_url", "captive"):  # a re-upload's original author and link; a captive animal
                    if src.get(k):
                        c[k] = src[k]
                if w.get("label"):
                    c["label"] = w["label"]
                if src.get("relative"):
                    c["relative"] = src["relative"]
                clips.append(c)
    doc = {"slug": slug, "name": species.info(slug)["name"], "built": datetime.date.today().isoformat(),
           "licences_read": "each licence re-read at its source on the build date", "clips": clips}
    if spec.get("synth"):
        doc["synth"] = spec["synth"]
    if spec.get("note"):
        doc["note"] = spec["note"]
    if refused:
        doc["refused"] = refused
    os.makedirs(os.path.join(banks.CREDITS_DIR, slug), exist_ok=True)
    json.dump(doc, open(os.path.join(banks.CREDITS_DIR, slug, "credits.json"), "w"), indent=1, ensure_ascii=False)
    return doc


def write_manifest():
    man = {"about": "Species call banks: clip counts by type and licences (files under $ARK_AUDIO_BANKS, credits in banks/<slug>/credits.json).", "species": {}}
    for slug in sorted(os.listdir(banks.CREDITS_DIR)):
        p = os.path.join(banks.CREDITS_DIR, slug, "credits.json")
        if not os.path.exists(p):
            continue
        d = json.load(open(p))
        by = {}
        for c in d["clips"]:
            by[c["type"]] = by.get(c["type"], 0) + 1
        man["species"][slug] = {"name": d.get("name"), "clips": len(d["clips"]), "types": by,
                                "licences": sorted({c["licence"] for c in d["clips"]}),
                                "recordings": len({c["page"] for c in d["clips"]}),
                                "relative": sorted({c["relative"] for c in d["clips"] if c.get("relative")}),
                                **({"captive": sorted({c["type"] for c in d["clips"] if c.get("captive")})} if any(c.get("captive") for c in d["clips"]) else {}),
                                **({"synth": d["synth"]} if d.get("synth") else {})}
    json.dump(man, open(os.path.join(HERE, "manifest.json"), "w"), indent=1, ensure_ascii=False)
    return man


def main(argv):
    srcs = json.load(open(os.path.join(HERE, "bank_sources.json")))["species"]
    want = [a for a in argv if not a.startswith("--")] or list(srcs)
    for slug in want:
        print(f"{slug}:")
        build(slug, srcs[slug], refetch="--refetch" in argv)
    man = write_manifest()
    for slug, m in man["species"].items():
        print(f"{slug:28s} {m['clips']:3d} clips {m['types']} {m['licences']}")


if __name__ == "__main__":
    main(sys.argv[1:])
