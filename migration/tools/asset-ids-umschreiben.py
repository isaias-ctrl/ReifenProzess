"""Ersetzt in data/faelle/*.json die alten Datei-IDs durch die neuen.
Aufruf (im Paket-Ordner):  python3 tools/asset-ids-umschreiben.py neue-ids.json
neue-ids.json: {"<alteId>": "<neueId>", ...}  (neueId = 32 Hex-Zeichen aus dem Upload-Ergebnis)
"""
import json, glob, os, re, sys
mapping = json.load(open(sys.argv[1]))
assets = json.load(open("data/assets.json"))
fehlt = [a["alteId"] for a in assets if a["alteId"] not in mapping]
if fehlt: sys.exit("Für diese alten IDs fehlt eine neue ID: " + ", ".join(fehlt))
for v in mapping.values():
    if not re.fullmatch(r"[0-9a-f]{32}", v): sys.exit("Ungültige neue ID: " + v)
geaendert = 0
for f in glob.glob("data/faelle/*.json"):
    d = json.load(open(f)); changed = False
    for k in ["coc", "cocAuszug", "angebotMP", "angebotOP"]:
        v = d.get(k)
        if isinstance(v, dict) and v.get("id") in mapping:
            v["id"] = mapping[v["id"]]; changed = True
    if changed:
        json.dump(d, open(f, "w"), ensure_ascii=False, indent=1); geaendert += 1
print("Vorgänge angepasst:", geaendert)
