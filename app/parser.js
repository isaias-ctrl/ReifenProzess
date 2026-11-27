/*
 * RFZ-Angebotsparser.
 * Liest die Textelemente (mit x/y-Position) aus den RFZ-Angebots-PDFs und
 * baut daraus pro Angebot (= Satz) ein strukturiertes Objekt.
 * Läuft im Browser (window.OfferParser) und in Node (module.exports) für Tests.
 *
 * Eingabe: pages = [[{str, x, y, w}, ...], ...]  (pdf.js getTextContent, x/y aus transform[4]/[5])
 */
(function (root) {
  "use strict";

  const MONEY_RE = /^-?\d{1,3}(?:\.\d{3})*,\d{2}$/;

  function parseMoney(s) {
    if (s == null) return null;
    const t = String(s).trim();
    if (!MONEY_RE.test(t)) return null;
    return Math.round(parseFloat(t.replace(/\./g, "").replace(",", ".")) * 100) / 100;
  }

  function cleanItems(items) {
    return items
      .filter((it) => it && typeof it.str === "string" && it.str.trim() !== "")
      .map((it) => ({ str: it.str, x: it.x, y: it.y, w: it.w || 0 }));
  }

  // Elemente mit gleicher Grundlinie (± tol) zu Zeilen gruppieren, oben -> unten.
  function groupLines(items, tol) {
    tol = tol == null ? 2.5 : tol;
    const sorted = items.slice().sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const it of sorted) {
      let line = lines.find((l) => Math.abs(l.y - it.y) <= tol);
      if (!line) {
        line = { y: it.y, items: [] };
        lines.push(line);
      }
      line.items.push(it);
    }
    for (const l of lines) l.items.sort((a, b) => a.x - b.x);
    lines.sort((a, b) => b.y - a.y);
    return lines;
  }

  // Elemente zu Text verbinden; Lücke > 1.8pt = Leerzeichen.
  function joinItems(items) {
    let out = "";
    let lastEnd = null;
    for (const it of items) {
      if (lastEnd != null && it.x - lastEnd > 1.8 && !out.endsWith(" ")) out += " ";
      out += it.str;
      lastEnd = it.x + it.w;
    }
    return out.replace(/\s+/g, " ").trim();
  }

  function findItem(items, re) {
    return items.find((it) => re.test(it.str));
  }

  function center(it) {
    return it.x + it.w / 2;
  }

  // Wert unterhalb eines Kopf-Labels (Kunden-Nr., Beleg-Nr., Datum, Blatt)
  function valueBelow(items, header, maxDy, re) {
    if (!header) return null;
    const cands = items.filter(
      (it) => it.y < header.y - 3 && it.y > header.y - (maxDy || 20) && Math.abs(it.x - header.x) < 18 &&
        (!re || re.test(it.str.trim()))
    );
    cands.sort((a, b) => Math.abs(a.x - header.x) - Math.abs(b.x - header.x) || b.y - a.y);
    return cands.length ? cands[0].str.trim() : null;
  }

  function isOfferPage(items) {
    // Text ohne Leerzeichen zusammenziehen, damit auch zerlegte Wörter ("A N G E B O T", "Bezeich" + "nung") passen
    const joined = items.map((it) => it.str).join("").replace(/\s+/g, "");
    return /ANGEBOT/i.test(joined) && /Bezeichnung/i.test(joined);
  }

  // Kopf-Element finden: erst exakt, dann "enthält"; bevorzugt in der Zeile der Tabellenkopfes
  function findHeader(items, re, nearY) {
    const exact = items.filter((it) => re.test(it.str.trim()));
    const cands = exact.length ? exact : [];
    if (!cands.length) return null;
    if (nearY == null) return cands[0];
    return cands.slice().sort((a, b) => Math.abs(a.y - nearY) - Math.abs(b.y - nearY))[0];
  }

  function classify(desc) {
    if (/felge/i.test(desc)) return "felge";
    if (/\b\d{3}\/\d{2}\s*Z?R\s?\d{2}\b/i.test(desc)) return "reifen";
    if (/RDKS|Sensor/i.test(desc)) return "rdks";
    if (/Montage|Wuchten/i.test(desc)) return "montage";
    if (/Fahrgestell/i.test(desc)) return "fin";
    if (/Schl\.?\s*-?\s*Nr/i.test(desc)) return "schl";
    if (/Zubeh|Schraub|Ventil|Mutter|Zentrierring/i.test(desc)) return "zubehoer";
    if (/\d+\s*kW|;/.test(desc)) return "fahrzeug";
    return "sonstiges";
  }

  function parseFelge(desc) {
    const m = desc.match(/(\d+(?:[.,]\d)?\s*J?\s*x\s*\d{2})\s+(\d+x\d+(?:[.,]\d+)?)\/(\d+)\/(\d+(?:[.,]\d+)?)\s*(.*)$/i);
    if (!m) return { text: desc };
    return { text: desc, groesse: m[1].replace(/\s/g, ""), lochkreis: m[2], et: m[3], nabe: m[4], name: m[5].trim() };
  }

  // EU-Reifenlabel: "Rollwiderstand:D Nässeverhalten:B Außengeräusch:B Pegel:70dB ..."
  function parseEuLabel(label) {
    if (!label) return null;
    const g = (re) => { const m = label.match(re); return m ? m[1] : null; };
    const eu = {
      roll: g(/Rollwiderstand\s*:?\s*([A-G])/i),
      nass: g(/N(?:ä|a)sse\w*\s*:?\s*([A-G])/i),
      geraeusch: g(/Au(?:ß|ss)engeräusch\s*:?\s*([A-C])/i) || g(/Geräusch\w*\s*:?\s*([A-C])/i),
      db: g(/Pegel\s*:?\s*(\d{2})\s*dB/i),
    };
    return eu.roll || eu.nass || eu.db ? eu : null;
  }

  function parseReifen(desc) {
    const m = desc.match(/(\d{3}\/\d{2}\s*Z?R\s?\d{2})\s+(\d{2,3}(?:\/\d{2,3})?[A-Z])\b(.*)$/);
    if (!m) return { text: desc };
    const rest = m[3].trim();
    const words = rest.split(" ");
    return { text: desc, groesse: m[1].replace(/\s/g, ""), index: m[2], marke: words[words.length - 1], profil: rest };
  }

  function parsePage(rawItems) {
    const items = cleanItems(rawItems);
    const hBez = findHeader(items, /^Bezeichnung$/) || findHeader(items, /Bezeichnung/);
    const hy = hBez ? hBez.y : null;
    const near = (it) => it && hy != null && Math.abs(it.y - hy) < 4 ? it : null;
    const hMenge = near(findHeader(items, /^Menge$/, hy)) || near(findHeader(items, /^Menge|Anz/i, hy));
    const hEinzel = near(findHeader(items, /^Einzelpreis|^E-?Preis|^Preis/i, hy));
    const hNetto = near(findHeader(items, /^Netto/i, hy));
    const hBrutto = near(findHeader(items, /^Brutto/i, hy));
    const hMwst = items.find((it) => /^MwSt\.?$/.test(it.str.trim()) && hBez && Math.abs(it.y - hBez.y) < 3);
    const hWaren = findItem(items, /^Warenwert/);
    const hEnd = findItem(items, /^Endbetrag|^Gesamtbetrag|^Rechnungsbetrag/i);
    const hZahlbar = findItem(items, /^Zahlbar/) || hWaren || hEnd;

    // Kopfdaten
    const hKunde = items.find((it) => /^Kunden$/.test(it.str.trim()) && it.x > 300) || findItem(items, /^Kunden-?Nr/);
    const hBeleg = items.find((it) => /^Beleg$/.test(it.str.trim()) && it.x > 380) || findItem(items, /^Beleg-?Nr/);
    const hDatum = findItem(items, /^Datum$/);
    const hBlatt = findItem(items, /^Blatt$/);
    const kundenNr = valueBelow(items, hKunde, 20, /^\d+$/);
    const belegNr = valueBelow(items, hBeleg, 20, /^\d+$/);
    const datum = valueBelow(items, hDatum, 20, /^\d{2}\.\d{2}\.\d{4}$/);
    const blatt = valueBelow(items, hBlatt, 20, /^\d+$/);
    const beraterLabel = findItem(items, /^Sie wurden beraten/);
    const berater = beraterLabel ? valueBelow(items, beraterLabel, 15) : null;

    // Positionsbereich: unterhalb Tabellenkopf, oberhalb "Zahlbar"
    const top = hBez ? hBez.y - 3 : Infinity;
    const bottom = hZahlbar ? hZahlbar.y + 3 : -Infinity;
    const body = items.filter((it) => it.y < top && it.y > bottom);
    const lines = groupLines(body);

    const descMinX = hBez ? hBez.x - 4 : 60;
    // ohne erkannte Mengen-Spalte: erste Zahlenspalte rechts der Bezeichnung schätzen
    const numMinX = hMenge ? hMenge.x - 12 : (hEinzel ? hEinzel.x - 60 : (hBez ? hBez.x + 205 : 270));
    const cols = [
      ["menge", hMenge || (hEinzel ? { x: hEinzel.x - 40, w: 20 } : null)],
      ["einzel", hEinzel],
      ["netto", hNetto],
      ["brutto", hBrutto],
      ["mwst", hMwst],
    ].filter((c) => c[1]);

    const positions = [];
    let cur = null;
    for (const line of lines) {
      const posItems = line.items.filter((it) => it.x < descMinX && /^\d{1,3}$/.test(it.str.trim()));
      const descItems = line.items.filter((it) => it.x >= descMinX && it.x < numMinX);
      const numItems = line.items.filter((it) => it.x >= numMinX);
      const desc = joinItems(descItems);
      if (posItems.length) {
        cur = { pos: parseInt(posItems[0].str, 10), desc: desc, label: null };
        for (const n of numItems) {
          let best = null, bd = Infinity;
          for (const [k, h] of cols) {
            const d = Math.abs(center(n) - center(h));
            if (d < bd) { bd = d; best = k; }
          }
          if (best === "menge") cur.menge = parseFloat(n.str.replace(",", "."));
          else if (best === "mwst") cur.mwstSatz = parseFloat(n.str.replace(",", "."));
          else if (best) cur[best] = parseMoney(n.str);
        }
        positions.push(cur);
      } else if (cur && desc) {
        if (/Rollwiderstand|eprel|Verordnung/i.test(desc)) cur.label = desc;
        else cur.desc = (/-$/.test(cur.desc) ? cur.desc + desc : cur.desc + " " + desc).trim();
      }
    }
    for (const p of positions) p.typ = classify(p.desc);

    // Summen
    let warenwert = null, mwstBetrag = null, endbetrag = null;
    if (hWaren || hEnd) {
      const hy = (hWaren || hEnd).y;
      const nums = items.filter((it) => it.y < hy - 4 && it.y > hy - 35 && MONEY_RE.test(it.str.trim()));
      if (nums.length) {
        const byX = nums.slice().sort((a, b) => a.x - b.x);
        endbetrag = parseMoney(byX[byX.length - 1].str);
        if (hWaren) {
          const w = nums.slice().sort((a, b) => Math.abs(center(a) - center(hWaren)) - Math.abs(center(b) - center(hWaren)))[0];
          warenwert = parseMoney(w.str);
        }
        // MwSt-Betrag: die Zahl links neben dem Endbetrag
        if (byX.length >= 2) mwstBetrag = parseMoney(byX[byX.length - 2].str);
      }
    }

    const get = (t) => positions.find((p) => p.typ === t);
    const finPos = get("fin");
    const schlPos = get("schl");
    const fzPos = get("fahrzeug");
    const unpriced = positions.filter((p) => p.typ === "sonstiges" && p.brutto == null && p.menge == null);
    const namePos = unpriced.length ? unpriced[unpriced.length - 1] : null;
    const finMatch = finPos && finPos.desc.match(/([A-HJ-NPR-Z0-9]{17})/i);

    const felgePos = get("felge");
    const reifenPos = get("reifen");
    const hasPrices = positions.some((p) => p.brutto != null || p.einzel != null);

    return {
      kundenNr, belegNr, datum, blatt: blatt ? parseInt(blatt, 10) : null, berater,
      positions,
      felge: felgePos ? parseFelge(felgePos.desc) : null,
      reifen: reifenPos ? Object.assign(parseReifen(reifenPos.desc), { label: reifenPos.label, eu: parseEuLabel(reifenPos.label) }) : null,
      rdks: (get("rdks") || {}).desc || null,
      montage: (get("montage") || {}).desc || null,
      zubehoer: positions.filter((p) => p.typ === "zubehoer").map((p) => p.desc),
      fin: finMatch ? finMatch[1].toUpperCase() : null,
      schlNr: schlPos ? schlPos.desc.replace(/^.*?Nr\.?:?\s*/i, "") : null,
      fahrzeug: fzPos ? fzPos.desc : null,
      name: namePos ? namePos.desc : null,
      warenwert, mwstBetrag, endbetrag,
      hasPrices,
    };
  }

  /**
   * Alle Seiten eines PDFs parsen. Leere Seiten (Duplex-Rückseiten) werden
   * übersprungen. Folgeseiten (Blatt > 1 oder ohne Summe) werden an das
   * vorherige Angebot angehängt.
   */
  function parseOfferPdf(pages) {
    const offers = [];
    for (let pi = 0; pi < pages.length; pi++) {
      const items = cleanItems(pages[pi]);
      if (!items.length || !isOfferPage(items)) continue;
      const p = parsePage(items);
      p.seiten = [pi + 1];
      const prev = offers[offers.length - 1];
      const continuation = prev && (
        (p.blatt && p.blatt > 1 && (!p.belegNr || p.belegNr === prev.belegNr)) ||
        (prev.endbetrag == null)
      );
      if (continuation) {
        prev.positions = prev.positions.concat(p.positions);
        prev.seiten = prev.seiten.concat(p.seiten);
        for (const k of ["felge", "reifen", "rdks", "montage", "fin", "schlNr", "fahrzeug", "name", "warenwert", "mwstBetrag", "endbetrag"]) {
          if (prev[k] == null && p[k] != null) prev[k] = p[k];
        }
        prev.zubehoer = prev.zubehoer.concat(p.zubehoer);
        prev.hasPrices = prev.hasPrices || p.hasPrices;
      } else {
        offers.push(p);
      }
    }
    offers.forEach((o, i) => { o.satz = i + 1; });
    const withPrices = offers.some((o) => o.hasPrices);
    return { offers, mitPreisen: withPrices };
  }

  /** Kurzbeschreibung eines Satzes für Listen, Mails und Bändchen. */
  function summary(o) {
    const parts = [];
    if (o.felge) parts.push(o.felge.name ? `${o.felge.name} ${o.felge.groesse || ""}`.trim() : o.felge.text);
    if (o.reifen) parts.push(o.reifen.groesse ? `${o.reifen.marke || ""} ${o.reifen.groesse} ${o.reifen.index || ""}`.replace(/\s+/g, " ").trim() : o.reifen.text);
    return parts.join(" · ");
  }

  const api = { parseOfferPdf, parseEuLabel, parseFelge, parseReifen, parsePage, groupLines, joinItems, parseMoney, summary };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.OfferParser = api;
})(typeof window !== "undefined" ? window : this);
