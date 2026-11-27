/*
 * PDF-Erzeugung im Browser mit jsPDF (window.jspdf.jsPDF):
 *  - Bändchen: A4 quer, 4 gleiche Zeilen (Name | FIN | Modell) zum Ausschneiden, eine Seite pro Vorgang
 *  - Angebotsübersicht für den Nutzer: alle Sätze mit Felge/Reifen und Zuzahlung, ohne RFZ-Preise
 */
(function (root) {
  "use strict";

  function jsPDFCtor() {
    if (!root.jspdf || !root.jspdf.jsPDF) throw new Error("PDF-Bibliothek nicht geladen");
    return root.jspdf.jsPDF;
  }

  // Zeichen, die die Standardschrift (WinAnsi) nicht kann, ersetzen
  function safe(s) {
    return String(s == null ? "" : s)
      .replace(/[‐-‒]/g, "-")
      .replace(/[   ]/g, " ")
      .replace(/[^\x00-\xff€–—‘’‚“”„•…ŒœŠšŸŽž]/g, "?");
  }

  function fitText(doc, text, maxW, size) {
    let s = size;
    doc.setFontSize(s);
    while (s > 9 && doc.getTextWidth(text) > maxW) {
      s -= 0.5;
      doc.setFontSize(s);
    }
    return s;
  }

  /**
   * @param faelle [{name, fin, modell}]
   * @returns Blob
   */
  function baendchen(faelle) {
    const JsPDF = jsPDFCtor();
    const doc = new JsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    // Maße aus eurer Vorlage abgeleitet (A4 quer, 297 x 210 mm)
    const x0 = 20, x1 = 281;
    const colX = [x0, 100, 191, x1];
    const y0 = 24, rowH = 38, rows = 4;
    faelle.forEach((f, idx) => {
      if (idx > 0) doc.addPage("a4", "landscape");
      doc.setDrawColor(190, 190, 190);
      doc.setLineWidth(0.25);
      doc.rect(x0, y0, x1 - x0, rowH * rows);
      for (let r = 1; r < rows; r++) doc.line(x0, y0 + r * rowH, x1, y0 + r * rowH);
      for (let c = 1; c < 3; c++) doc.line(colX[c], y0, colX[c], y0 + rowH * rows);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(20, 20, 20);
      const vals = [safe(f.name), safe(f.fin), safe(f.modell)];
      for (let r = 0; r < rows; r++) {
        const cy = y0 + r * rowH + rowH / 2;
        for (let c = 0; c < 3; c++) {
          const w = colX[c + 1] - colX[c];
          const size = fitText(doc, vals[c], w - 16, 17);
          doc.setFontSize(size);
          const tw = doc.getTextWidth(vals[c]);
          const x = c === 2 ? colX[c] + (w - tw) / 2 : colX[c] + 12;
          doc.text(vals[c], x, cy, { baseline: "middle" });
        }
      }
      doc.setFontSize(8);
      doc.setTextColor(150, 150, 150);
      doc.text(safe(`Bändchen · ${f.name} · Satz ${f.satz || "-"}`), x0, 200);
    });
    return doc.output("blob");
  }

  /**
   * Angebotsübersicht ohne Preise (Anhang für die Nutzer-Mail).
   * @param info {name, fahrzeug, fin, budgetText}
   * @param offers berechnete Angebote (Logic.calcOffers)
   */
  function uebersicht(info, offers, euro) {
    const JsPDF = jsPDFCtor();
    const doc = new JsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const L = 20, R = 190, W = R - L;
    let y = 22;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(17);
    doc.setTextColor(15, 30, 45);
    doc.text(safe("Angebote Winterkompletträder"), L, y);
    y += 9;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10.5);
    doc.setTextColor(60, 70, 80);
    const meta = [
      ["Nutzer", info.name],
      ["Fahrzeug", info.fahrzeug],
      ["FIN", info.fin],
      ["Budget", info.budgetText],
    ];
    for (const [k, v] of meta) {
      doc.setTextColor(120, 130, 140);
      doc.text(safe(k), L, y);
      doc.setTextColor(20, 30, 40);
      doc.text(safe(v || "–"), L + 26, y);
      y += 5.6;
    }
    y += 4;

    for (const o of offers) {
      const lines = [];
      if (o.felge) lines.push(["Felge", o.felge.text]);
      if (o.reifen) lines.push(["Reifen", o.reifen.text]);
      if (o.reifen && o.reifen.eu) {
        const e = o.reifen.eu;
        lines.push(["EU-Label", [e.roll && `Rollwiderstand ${e.roll}`, e.nass && `Nasshaftung ${e.nass}`, e.geraeusch && `Geräusch ${e.geraeusch}`, e.db && `${e.db} dB`].filter(Boolean).join(" · ")]);
      }
      if (o.rdks) lines.push(["RDKS", o.rdks]);
      if (o.zubehoer && o.zubehoer.length) lines.push(["Zubehör", o.zubehoer.join(", ")]);
      if (o.montage) lines.push(["Montage", o.montage]);

      // Höhe schätzen für Seitenumbruch
      doc.setFontSize(10);
      let h = 12;
      for (const [, v] of lines) h += doc.splitTextToSize(safe(v), W - 30).length * 4.8 + 1.2;
      if (y + h > 280) { doc.addPage(); y = 22; }

      doc.setFillColor(238, 242, 245);
      doc.rect(L, y - 5, W, 9, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(15, 30, 45);
      doc.text(`${o.satz}. Satz`, L + 3, y + 1);
      const zz = o.zuzahlung === 0 ? "Ohne Zuzahlung" : `Zuzahlung ${euro(o.zuzahlung)}`;
      doc.setFontSize(11);
      doc.text(safe(zz), R - 3 - doc.getTextWidth(safe(zz)), y + 1);
      y += 10;
      doc.setFontSize(10);
      for (const [k, v] of lines) {
        doc.setFont("helvetica", "normal");
        doc.setTextColor(120, 130, 140);
        doc.text(safe(k), L + 3, y);
        doc.setTextColor(25, 35, 45);
        const wrapped = doc.splitTextToSize(safe(v), W - 30);
        doc.text(wrapped, L + 28, y);
        y += wrapped.length * 4.8 + 1.2;
      }
      y += 6;
    }

    doc.setFontSize(8.5);
    doc.setTextColor(140, 145, 150);
    doc.text(safe("KKD GmbH · Abt. Großkunden · Hafenstr. 280 · 45354 Essen"), L, 288);
    return doc.output("blob");
  }

  root.Pdfs = { baendchen, uebersicht };
})(window);
