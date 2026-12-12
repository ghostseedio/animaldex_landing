"""CREDITS.md in the house format of the Ark films (c34-ministory4/for-approval/CREDITS.md, round 4): a title, the
licence note, an "Animal calls" table (Film | Recording | Recordist, place, date | Licence | Source), the effects line
and the credit line each post needs."""
import datetime, json

from .species import NONVOCAL


def _date(d):
    try:
        return datetime.date.fromisoformat(d[:10]).strftime("%-d %b %Y")
    except (ValueError, TypeError):
        return d or ""


def _by(c):
    """The recordist, or for a re-upload the original author with the uploader."""
    if c.get("original_author"):
        return f"{c['original_author']} (uploaded by {c.get('recordist', 'unknown')})"
    return c.get("recordist", "unknown")


def _who(c):
    parts = [_by(c)]
    if c.get("place"):
        parts.append(c["place"])
    if c.get("date"):
        parts.append(_date(c["date"]))
    return ", ".join(parts)


def _src_short(c):
    lic = c["licence"]
    fam = "CC0" if lic.startswith("CC0") else ("CC BY" if lic.startswith("CC BY") else lic)
    return f"{c['source']}, {fam}"


def post_line(doc):
    """One film's credit line for its post: each recording once, then the effects."""
    seen, parts = set(), []
    for c in doc.get("calls", []):
        key = (c["name"], c["recordist"], c["source"])
        if key in seen:
            continue
        seen.add(key)
        rel = f" ({c['relative'].split(' (')[0]})" if c.get("relative") else ""
        what = c["type"] if c.get("type") in NONVOCAL else "call"
        parts.append(f"{c['name']} {what}{rel}: {_by(c)} ({_src_short(c)})")
    line = ". ".join(parts)
    if doc.get("synth"):
        line += (". " if line else "") + "Sound effects synthesised by AnimalDex"
    return line + "." if line else ""


def to_md(docs, title=None):
    docs = docs if isinstance(docs, list) else [docs]
    films = ", ".join(d["film"] for d in docs)
    today = datetime.date.today().strftime("%-d %b %Y")
    out = [f"# Credits: {title or 'AnimalDex Ark films, sound'} ({films})", "",
           f"Every licence below was read at its source on {today}. All of them allow commercial use. \"CC BY\" means attribution is required: "
           "each film's credit line for posts is at the end of this file.", ""]
    out += ["## Animal calls", "| Film | Recording | Recordist, place, date | Licence | Source |", "|---|---|---|---|---|"]
    notes, captive = [], []
    any_call = False
    for d in docs:
        rows = {}
        for c in d.get("calls", []):
            key = c["page"]
            r = rows.setdefault(key, {**c, "types": [], "files": []})
            if c["type"] not in r["types"]:
                r["types"].append(c["type"])
            r["files"].append(c["file"])
        for r in rows.values():
            any_call = True
            what = f"{r['name'].lower()} {' and '.join(r['types'])}"
            if r["source"] != "iNaturalist" and r.get("title"):
                what += f" (\"{r['title']}\")"
            if r.get("relative"):
                what += f"; stand-in: {r['relative']}"
                note = f"- **{d['film']}, {r['name']}:** the {' and '.join(r['types'])} is a {r['relative']}, labelled as a close relative."
                if note not in notes:
                    notes.append(note)
            if r.get("captive"):
                what += "; " + r["captive"].split(" (")[0]
                note = f"- **{d['film']}, {r['name']}:** the {' and '.join(r['types'])} recording: {r['captive']}."
                if note not in captive:
                    captive.append(note)
            src = r["page"] + (f" (original: {r['original_url']})" if r.get("original_url") and r["original_url"] != r["page"] else "")
            out.append(f"| {d['film']} | {what} | {_who(r)} | {r['licence']} | {src} |")
    if not any_call:
        out.append("| (none) | no recorded call is used | | | |")
    out += ["", "Each call was trimmed, high-passed, lightly de-noised and loudness-matched (scripts/lib/ark_audio/bankbuild.py)."]
    if notes:
        out += ["", "**Close relatives.**"] + notes
    if captive:
        out += ["", "**Captive animals.**"] + captive
    synth = sorted({s for d in docs for s in d.get("synth", [])})
    if synth:
        from .synth import SFX_NAMES
        names = [SFX_NAMES.get(s, s) for s in synth]
        names = ", ".join(names[:-1]) + (" and " if len(names) > 1 else "") + names[-1]
        out += ["", f"**Effects.** The {names} are synthesised in Python (ours: synthesised by AnimalDex, no recordings)."]
    out += ["", "## Credit lines for posts"]
    for d in docs:
        out.append(f"- **{d['film']}:** *{post_line(d)}*")
    return "\n".join(out) + "\n"


def write_md(credit_paths, md_path, title=None):
    docs = []
    for p in credit_paths:
        d = json.load(open(p))
        docs.extend(d if isinstance(d, list) else [d])
    open(md_path, "w").write(to_md(docs, title))
    return md_path
