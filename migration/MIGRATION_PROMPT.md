# Prompt für die neue Sitzung (KKD-Account)

Kopiere alles unterhalb der Linie als erste Nachricht in eine **Claude-Code-Sitzung** (claude.ai/code) im KKD-Account und hänge die ZIP-Datei `kkd-winterraeder-migration.zip` an.

---

Ich ziehe eine fertige Web-App von einem anderen claude.ai-Account in diesen Account um. Bitte stelle sie **1:1** als Artifact wieder her, mit allen Daten und Dateien. Nichts am Code ändern.

**Inhalt der angehängten ZIP** (zuerst in einen eigenen Ordner entpacken, z. B. `kkd-winterraeder-migration/`):
- `app/` – die App: `index.html` (Hauptseite) plus `parser.js`, `logic.js`, `pdfs.js`, `coc.js`, `demo.js`
- `data/faelle/*.json` – 135 Vorgänge (Datenbank-Sammlung `faelle`, Dateiname = Dokument-ID)
- `data/config/settings.json` – Einstellungen (Dokument `config/settings`)
- `data/assets/*.pdf` + `data/assets.json` – 10 hochgeladene PDFs (CoC-Unterlagen, RFZ-Angebote) mit ihrer alten ID und wo sie verwendet werden
- `tools/asset-ids-umschreiben.py`, `tools/batch-listen.py` – Hilfsskripte für die Schritte 3 und 4

**Schritte:**

1. **Artifact veröffentlichen** aus `app/index.html` (der Titel steht schon in der Datei: „KKD Winterräder“, Icon: `tire`). Die anderen fünf JS-Dateien als `files` unter demselben Namen mitveröffentlichen (`parser.js`, `logic.js`, `pdfs.js`, `coc.js`, `demo.js`). Genau diese `capabilities` setzen:
   ```json
   {"db": {"rules": [{"path": "", "read": "interact", "write": "interact"}]},
    "assets": {}, "sample": {"images": true}, "downloads": true,
    "user": {"scopes": ["profile"]}}
   ```
   Die DB-Regel sorgt dafür, dass nur Bearbeiter die echten Fahrerdaten sehen. Besucher über einen öffentlichen Link landen im Testmodus mit Beispieldaten aus `demo.js`. Lade vorher den Skill `artifact-capabilities`, falls deine Regeln das verlangen. Die Seite selbst nicht umgestalten.

2. **PDFs hochladen**: alle 10 Dateien aus `data/assets/` als Assets in genau dieses neue Artifact hochladen (`asset: true`, mehrere auf einmal über `file_paths`). Aus dem Ergebnis eine Datei `neue-ids.json` bauen: `{"<alte ID = Dateiname ohne .pdf>": "<neue 32-stellige ID>"}`.

3. **IDs umschreiben**: im Paket-Ordner `python3 tools/asset-ids-umschreiben.py neue-ids.json` ausführen. Das ersetzt in den Vorgängen die alten Datei-IDs durch die neuen. Es muss „Vorgänge angepasst: 3“ melden.

4. **Datenbank befüllen**: `python3 tools/batch-listen.py` ausführen. Jede ausgegebene JSON-Zeile ist ein `writes`-Argument für das Datenbank-Tool (ArtifactData, `action: "batch"`, URL des neuen Artifacts). Alle Zeilen nacheinander schreiben. Das sind 136 Dokumente: 1 Einstellungen + 135 Vorgänge.

5. **Prüfen**:
   - `faelle` listen: 135 Dokumente, `config` listen: 1 Dokument.
   - `faelle/groeschel-heiko` lesen: `angebote` enthält 3 Sätze, `angebotMP.id` ist eine der neuen IDs.
   - Mit `as_level: "view"` lesen: `faelle` muss leer erscheinen (Datenschutz-Regel greift).
   - Kurz sagen, was geprüft wurde und was nicht.

6. **Mir am Ende sagen**: den neuen Link und dass ich im Teilen-Menü (a) Ioannis Tselios als **Bearbeiter** einladen und (b) optional „Jeder mit dem Link“ einschalten soll. Teilen kannst du nicht selbst, das mache ich.

Wichtig: Die Daten enthalten echte Namen und FINs von Fahrern. Sie gehören nur in dieses Artifact, nicht in ein Git-Repository und nicht in andere Dienste.
