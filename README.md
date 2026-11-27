# KKD Winterräder

Web-App für den Winterräder-Prozess der Targobank-Nutzer:
CoC einlesen → Angebot bei RFZ anfragen → RFZ-Angebote (PDF) auslesen → Zuzahlung berechnen (Budget je Fahrerklasse, 40 % Aufschlag) → Mail an Nutzer → Bestellung bei RFZ → Anlieferung, Bändchen, Auslieferung.

Läuft als claude.ai-Artifact (gemeinsame Datenbank, Dateiablage, KI-Auslesen der CoC-Papiere).

## Dateien
- `app/index.html` – Oberfläche (Preact/htm)
- `app/parser.js` – Parser für RFZ-Angebots-PDFs (mit/ohne Preise, leere Duplex-Seiten werden übersprungen)
- `app/logic.js` – Budgets, Aufschlag, Zuzahlung, Mailvorlagen, `.eml`-Entwürfe (X-Unsent → öffnet in Outlook als Entwurf)
- `app/pdfs.js` – Bändchen (A4 quer, 4×) und Angebotsübersicht ohne RFZ-Preise

## Parser testen
```
npm i pdfjs-dist@3.11.174
node tests/parser-check.js angebot_mP.pdf angebot_oP.pdf
```
