"""Gibt die Schreibpakete (je max. 50) für das ArtifactData-Tool aus.
Aufruf (im Paket-Ordner):  python3 tools/batch-listen.py
Ausgabe: eine JSON-Liste pro Zeile = ein 'writes'-Argument für ArtifactData action=batch.
"""
import json, glob, os
base = os.path.abspath(".")
writes = [{"op": "set", "collection": "config", "doc_id": "settings", "file_path": os.path.join(base, "data/config/settings.json")}]
for f in sorted(glob.glob("data/faelle/*.json")):
    writes.append({"op": "set", "collection": "faelle", "doc_id": os.path.basename(f)[:-5], "file_path": os.path.join(base, f)})
for i in range(0, len(writes), 50):
    print(json.dumps(writes[i:i + 50], ensure_ascii=False))
print("# Dokumente gesamt:", len(writes), "(1 Einstellungen +", len(writes) - 1, "Vorgänge)")
