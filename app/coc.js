/*
 * CoC-Unterlagen verarbeiten.
 * Typischer Fall: ein PDF mit Anschreiben, Zulassungsbescheinigung (Brief/Schein) und CoC.
 *  1. Mehrere Dateien (PDFs, Fotos) werden zu einem PDF zusammengeführt.
 *  2. Jede Seite wird klassifiziert: zuerst über den eingebetteten Text, dann (falls verfügbar) per KI.
 *  3. Fahrzeugdaten werden aus CoC (und Zulassungsbescheinigung) gelesen.
 *  4. Für RFZ wird ein Auszug nur mit den CoC-Seiten erzeugt. Wird keine CoC-Seite erkannt,
 *     geht das komplette Dokument an RFZ.
 * Browser: window.Coc. Die reinen Text-Funktionen sind auch in Node nutzbar (Tests).
 */
(function (root) {
  "use strict";

  const TYP_LABEL = { coc: "CoC", zb1: "Zulassungsbescheinigung Teil I", zb2: "Zulassungsbescheinigung Teil II", brief: "Anschreiben", sonstiges: "Sonstiges", unbekannt: "nicht erkannt" };
  const FIN_RE = /\b([A-HJ-NPR-Z0-9]{17})\b/;

  // Seitentyp aus eingebettetem Text (null = kein Text, KI muss entscheiden)
  function typAusText(text) {
    const t = String(text || "").replace(/\s+/g, " ").trim();
    if (t.length < 25) return null;
    if (/Übereinstimmungsbescheinigung|Ubereinstimmungsbescheinigung|Certificate of Conformity|EG-Übereinstimmung|EU-Übereinstimmung|\bCOC\b|C\.O\.C/i.test(t)) return "coc";
    if (/Zulassungsbescheinigung\s*Teil\s*(I{2}|2)\b|Fahrzeugbrief/i.test(t)) return "zb2";
    if (/Zulassungsbescheinigung\s*Teil\s*(I|1)\b|Fahrzeugschein/i.test(t)) return "zb1";
    if (/Zulassungsbescheinigung/i.test(t)) return "zb1";
    // Folgeseiten einer CoC haben oft nur nummerierte Felder
    if (/(^|\s)(0\.1|0\.2\.1|0\.4|0\.5|0\.10)\s|Fabrikmarke|Typgenehmigungsnummer|Handelsbezeichnung/i.test(t)) return "coc";
    if (/Sehr geehrte|Mit freundlichen Grüßen|Anlage|Anbei erhalten/i.test(t)) return "brief";
    return "sonstiges";
  }

  // "3-5, 7" -> [3,4,5,7] (nur 1..max)
  function parseSeiten(spec, max) {
    const out = new Set();
    for (const part of String(spec || "").split(/[,;\s]+/)) {
      if (!part) continue;
      const m = part.match(/^(\d+)(?:-(\d+))?$/);
      if (!m) continue;
      const a = parseInt(m[1], 10), b = m[2] ? parseInt(m[2], 10) : a;
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (i >= 1 && (!max || i <= max)) out.add(i);
    }
    return [...out].sort((x, y) => x - y);
  }

  // [3,4,5,7] -> "3–5, 7"
  function formatSeiten(list) {
    const l = (list || []).slice().sort((a, b) => a - b);
    const parts = [];
    for (let i = 0; i < l.length; i++) {
      let j = i;
      while (j + 1 < l.length && l[j + 1] === l[j] + 1) j++;
      parts.push(j > i ? `${l[i]}–${l[j]}` : String(l[i]));
      i = j;
    }
    return parts.join(", ");
  }

  // ---------- Browser-Teil ----------

  function libs() {
    if (!root.pdfjsLib) throw new Error("PDF-Leser nicht geladen");
    if (!root.PDFLib) throw new Error("PDF-Werkzeug nicht geladen");
    return { pdfjs: root.pdfjsLib, PDFLib: root.PDFLib };
  }

  async function imageToJpegBytes(file) {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
    return new Uint8Array(await blob.arrayBuffer());
  }

  /** Mehrere Dateien (PDF/Bilder) zu einem PDF zusammenführen. Ein einzelnes PDF bleibt unverändert. */
  async function zusammenfuehren(files) {
    const isPdf = (f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name || "");
    if (files.length === 1 && isPdf(files[0])) {
      return { bytes: new Uint8Array(await files[0].arrayBuffer()), name: files[0].name || "CoC.pdf" };
    }
    const { PDFLib } = libs();
    const out = await PDFLib.PDFDocument.create();
    for (const f of files) {
      if (isPdf(f)) {
        const src = await PDFLib.PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true });
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach((p) => out.addPage(p));
      } else if (/^image\//.test(f.type)) {
        const img = await out.embedJpg(await imageToJpegBytes(f));
        // A4 hoch, Bild eingepasst
        const W = 595.28, H = 841.89, m = 18;
        const s = Math.min((W - 2 * m) / img.width, (H - 2 * m) / img.height);
        const page = out.addPage([W, H]);
        page.drawImage(img, { x: (W - img.width * s) / 2, y: (H - img.height * s) / 2, width: img.width * s, height: img.height * s });
      }
    }
    const base = (files[0] && files[0].name ? files[0].name.replace(/\.[^.]+$/, "") : "Unterlagen");
    return { bytes: await out.save(), name: base + (files.length > 1 ? "_gesamt" : "") + ".pdf" };
  }

  /** Neues PDF nur mit den angegebenen Seiten (1-basiert). */
  async function auszug(bytes, seiten) {
    const { PDFLib } = libs();
    const src = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
    const out = await PDFLib.PDFDocument.create();
    const pages = await out.copyPages(src, seiten.map((n) => n - 1));
    pages.forEach((p) => out.addPage(p));
    return new Blob([await out.save()], { type: "application/pdf" });
  }

  async function renderSeite(pdf, n, maxW) {
    const page = await pdf.getPage(n);
    const vp1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(2.4, maxW / vp1.width) });
    const c = document.createElement("canvas");
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    return await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
  }

  /**
   * Analyse eines (zusammengeführten) PDFs.
   * @returns {total, typen: {nr: typ}, cocSeiten: number[], daten: {...}, ki: bool, hinweis: string|null}
   */
  async function analysieren(bytes, sample, onStep) {
    const step = onStep || (() => {});
    const { pdfjs } = libs();
    step("PDF wird geöffnet …");
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)), isEvalSupported: false }).promise;
    const total = pdf.numPages;
    const texte = [];
    for (let i = 1; i <= total; i++) {
      const tc = await (await pdf.getPage(i)).getTextContent();
      texte.push(tc.items.map((x) => x.str).join(" ").replace(/\s+/g, " ").trim());
    }
    const typen = {};
    texte.forEach((t, i) => { typen[i + 1] = typAusText(t) || "unbekannt"; });
    const textFin = (texte.join(" ").toUpperCase().match(FIN_RE) || [])[1] || null;

    let daten = {}, ki = false, hinweis = null;
    let limits = null;
    if (sample) { try { limits = await sample.limits(); } catch (e) { limits = null; } }
    const maxImg = limits && limits.images ? Math.min(limits.images.maxCount || 0, 20) : 0;

    if (sample && maxImg > 0) {
      // Seiten auswählen: unbekannte zuerst, dann CoC-Kandidaten, Rest auffüllen
      const order = [];
      for (let i = 1; i <= total; i++) if (typen[i] === "unbekannt") order.push(i);
      for (let i = 1; i <= total; i++) if (typen[i] === "coc") order.push(i);
      for (let i = 1; i <= total; i++) if (!order.includes(i)) order.push(i);
      const send = order.slice(0, maxImg).sort((a, b) => a - b);
      const breite = send.length > 8 ? 1100 : 1500;
      step(`${send.length} von ${total} Seiten werden für die KI vorbereitet …`);
      const images = [];
      for (const n of send) images.push(await renderSeite(pdf, n, breite));
      const textHint = texte.map((t, i) => t ? `Seite ${i + 1}: ${t.slice(0, 700)}` : "").filter(Boolean).join("\n").slice(0, 8000);
      const prompt = [
        "Du bekommst Unterlagen zu einem Neuwagen, zum Beispiel Anschreiben des Händlers, Zulassungsbescheinigung Teil I (Fahrzeugschein), Teil II (Fahrzeugbrief) und das CoC-Papier (EG/EU-Übereinstimmungsbescheinigung, Certificate of Conformity, oft mehrere Seiten mit nummerierten Feldern 0.1, 0.2 … 52).",
        `Die ${images.length} angehängten Bilder sind in dieser Reihenfolge die PDF-Seiten: ${send.join(", ")}.`,
        textHint ? "Eingebetteter Text einzelner Seiten (kann fehlen oder unvollständig sein):\n<<<\n" + textHint + "\n>>>" : "",
        "Aufgabe 1: Ordne JEDE angehängte Seite einem Typ zu: coc (jede Seite der Übereinstimmungsbescheinigung, auch Folgeseiten und Rückseiten mit Feldern), zb1, zb2, brief (Anschreiben/Lieferschein), sonstiges.",
        "Aufgabe 2: Lies die Fahrzeugdaten, bevorzugt aus der CoC, sonst aus der Zulassungsbescheinigung.",
        "Antworte NUR mit JSON in genau dieser Form:",
        '{"seiten": [{"nr": 1, "typ": "brief"}, …],',
        ' "fin": "17-stellige FIN (CoC-Feld 0.10 bzw. ZB-Feld E) oder null",',
        ' "marke": "Fabrikmarke (0.1), z. B. Mercedes-Benz, Audi, Škoda" oder null,',
        ' "modell": "Handelsbezeichnung (0.2.1), kurz" oder null,',
        ' "typVariante": "Typ/Variante/Version (0.2)" oder null,',
        ' "antrieb": "Benzin | Diesel | Hybrid | Plug-in-Hybrid | Elektro | sonstiges" oder null,',
        ' "elektro": true NUR bei reinem Elektrofahrzeug (BEV), sonst false,',
        ' "leistungKw": Zahl oder null,',
        ' "reifen": "Reifen-/Rad-Kombinationen aus CoC-Feld 35, mehrere mit Semikolon" oder null,',
        ' "kennzeichen": "amtliches Kennzeichen aus der Zulassungsbescheinigung Teil I (Feld A)" oder null,',
        ' "unsicher": "kurzer Hinweis zu unleserlichen oder unsicheren Angaben" oder null}',
        "Erfinde nichts. Unbekanntes als null.",
      ].filter(Boolean).join("\n");
      step("KI liest die Unterlagen …");
      const res = await sample.json(prompt, { images, modelTier: "default" });
      if (res && typeof res === "object") {
        ki = true;
        for (const s of Array.isArray(res.seiten) ? res.seiten : []) {
          const n = parseInt(s && s.nr, 10);
          if (n >= 1 && n <= total && TYP_LABEL[s.typ]) typen[n] = s.typ;
        }
        daten = res;
        delete daten.seiten;
      }
      if (total > send.length) hinweis = `Das PDF hat ${total} Seiten, die KI hat ${send.length} davon angesehen.`;
    }

    if (daten.fin) daten.fin = String(daten.fin).replace(/\s/g, "").toUpperCase();
    if (!daten.fin && textFin) daten.fin = textFin;
    if (textFin && daten.fin && textFin !== daten.fin) {
      hinweis = (hinweis ? hinweis + " " : "") + `Im PDF-Text steht die FIN ${textFin}, gelesen wurde ${daten.fin}. Bitte prüfen.`;
    }

    let cocSeiten = Object.keys(typen).map(Number).filter((n) => typen[n] === "coc").sort((a, b) => a - b);
    if (!cocSeiten.length) {
      cocSeiten = Array.from({ length: total }, (_, i) => i + 1);
      hinweis = (hinweis ? hinweis + " " : "") + "CoC-Seiten nicht eindeutig erkannt. An RFZ geht das komplette Dokument.";
    }
    return { total, typen, cocSeiten, daten, ki, hinweis };
  }

  /** Kurzbeschreibung: "S. 1 Anschreiben · S. 2 Zulassungsbescheinigung Teil I · S. 3–5 CoC" */
  function seitenUebersicht(typen) {
    const nrs = Object.keys(typen || {}).map(Number).sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < nrs.length; i++) {
      let j = i;
      while (j + 1 < nrs.length && typen[nrs[j + 1]] === typen[nrs[i]] && nrs[j + 1] === nrs[j] + 1) j++;
      out.push(`S. ${j > i ? nrs[i] + "–" + nrs[j] : nrs[i]} ${TYP_LABEL[typen[nrs[i]]] || typen[nrs[i]]}`);
      i = j;
    }
    return out.join(" · ");
  }

  const api = { TYP_LABEL, typAusText, parseSeiten, formatSeiten, seitenUebersicht, zusammenfuehren, auszug, analysieren };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Coc = api;
})(typeof window !== "undefined" ? window : this);
