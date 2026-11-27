/*
 * Geschäftslogik Winterräder: Budgets, Aufschlag, Zuzahlung, Mailtexte, .eml-Entwürfe.
 * Reine Funktionen, im Browser als window.Logic, in Node als module.exports.
 */
(function (root) {
  "use strict";

  // ---------- Stammdaten / Defaults ----------

  const STATUS = [
    { id: "angelegt", label: "Angelegt", next: "Angebot bei RFZ anfragen" },
    { id: "angefragt", label: "Angebot angefragt", next: "Auf Angebote von RFZ warten" },
    { id: "angebote", label: "Angebote da", next: "Zuzahlung prüfen und Nutzer anschreiben" },
    { id: "nutzer", label: "Beim Nutzer", next: "Auf Entscheidung des Nutzers warten" },
    { id: "entschieden", label: "Entschieden", next: "Bei RFZ bestellen" },
    { id: "bestellt", label: "Bestellt", next: "Auf Anlieferung warten" },
    { id: "angeliefert", label: "Angeliefert", next: "Bändchen anbringen und ausliefern" },
    { id: "erledigt", label: "Ausgeliefert", next: "" },
  ];
  const STATUS_IDX = Object.fromEntries(STATUS.map((s, i) => [s.id, i]));

  const DEFAULT_SETTINGS = {
    aufschlagProzent: 40,
    klassen: [
      { id: "5", label: "5 – BZH", budget: 1600, budgetElektro: 2000 },
      { id: "4BC", label: "4 – B/C", budget: 1600, budgetElektro: 2000 },
      { id: "4A", label: "4 – A", budget: 1600, budgetElektro: 2000 },
      { id: "3", label: "3 – FLL", budget: 1600, budgetElektro: 2000 },
      { id: "2", label: "2 – LAU 14–15", budget: 2400, budgetElektro: 2400 },
      { id: "1", label: "1 – Grade 15–18", budget: 2400, budgetElektro: 2400 },
    ],
    rfzEmail: "",
    rfzAnrede: "Frau Glöckner",
    absender: ["Isaias Tsarnos", "Ioannis Tselios"],
    anhangNutzer: "uebersicht", // "uebersicht" (App-PDF ohne Preise) | "op" (RFZ-PDF ohne Preise)
    lieferadresse: "KKD GmbH, Abt. Großkunden, Hafenstr. 280, 45354 Essen",
    empfaenger: [
      { id: "moll", name: "Moll (Comfort Autotechnik)", adresse: "Comfort Autotechnik\nWiesenstraße 52 · 40549 Düsseldorf", ablauf: "Fahren" },
      { id: "herbrand", name: "Herbrand Krefeld", adresse: "Herbrand Niederrhein GmbH & Co. KG\nMagdeburger Straße 80\n47800 Krefeld", ablauf: "Fahren" },
      { id: "stern-celle", name: "Stern Celle", adresse: "STERNPARTNER SE & Co. KG\nAm Ohlhorstberge 5 · 29227 Celle", ablauf: "Schicken" },
      { id: "stern-uelzen", name: "Stern Uelzen", adresse: "Oldenstädter Straße 68, 29525 Uelzen", ablauf: "Schicken" },
      { id: "bmw-faba", name: "BMW Faba", adresse: "BMW Faba Krefelder Str. 570\n41066 Mönchengladbach", ablauf: "Fahren" },
      { id: "kkd", name: "KKD (vor Ort)", adresse: "KKD", ablauf: "Bleiben" },
      { id: "atu", name: "ATU-Filiale", adresse: "", ablauf: "Schicken" },
      { id: "privat", name: "Privat (Nutzer)", adresse: "", ablauf: "Schicken" },
    ],
    markenEmpfaenger: {
      "mercedes": "stern-celle", "mercedes-benz": "stern-celle",
      "audi": "moll", "volkswagen": "moll", "vw": "moll", "skoda": "moll", "škoda": "moll", "seat": "moll", "cupra": "moll",
      "bmw": "bmw-faba", "mini": "bmw-faba",
      "hyundai": "kkd", "kia": "kkd", "renault": "kkd", "peugeot": "kkd",
    },
    vorlagen: {
      anfrageBetreff: "Angebotsanfrage Winterkompletträder – {name} – {fin}",
      anfrageText:
        "Hallo {rfz_anrede},\n\nanbei die CoC-Papiere für folgendes Fahrzeug:\n\nNutzer: {name}\nFahrzeug: {fahrzeug}\nFIN: {fin}\n{coc_reifen}\nBitte senden Sie uns 2–3 Angebote für Winterkompletträder, jeweils mit und ohne Preise.\n\nVielen Dank\n\nMit freundlichen Grüßen\n{absender}",
      nutzerBetreff: "Angebote Winterräder – {fahrzeug}",
      nutzerText:
        "{anrede},\n\nanbei erhalten Sie die Angebote für die Winterräder.\n\nBei Ihrem Budget von {budget} werden für die jeweiligen Sätze folgende Zuzahlungen erforderlich sein:\n\n{zuzahlungen}\n\nDetails zu den Reifen finden Sie in der angefügten Datei.\n\nBitte teilen Sie mir mit, für welchen Satz Sie sich entscheiden, damit ich die Bestellung entsprechend veranlassen kann.\n\nVielen Dank\n\nMit freundlichen Grüßen\n{absender}",
      bestellBetreff: "Bestellung Winterkompletträder – {name} – {satz}. Satz (Beleg-Nr. {beleg})",
      bestellText:
        "Hallo {rfz_anrede},\n\nfür {name} ({fahrzeug}, FIN {fin}) bestellen wir den {satz}. Satz aus Ihrem Angebot vom {angebot_datum} (Beleg-Nr. {beleg}):\n\n{satz_details}\n\nLieferung bitte an: {lieferadresse}\n\nVielen Dank\n\nMit freundlichen Grüßen\n{absender}",
    },
  };

  const ABLAEUFE = ["Fahren", "Schicken", "Bleiben", "Einlagern"];

  // ---------- Hilfen ----------

  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

  function euro(n, opts) {
    if (n == null || isNaN(n)) return "–";
    const s = Number(n).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (opts && opts.noSymbol) ? s : s + " €";
  }

  // "2400,-€" wie in den bisherigen Mails
  function budgetText(n) {
    if (n == null) return "–";
    return Number.isInteger(n) ? `${n},-€` : euro(n);
  }

  function fullName(f) {
    if (!f) return "";
    if (f.nachname && f.vorname) return `${f.nachname}, ${f.vorname}`;
    return f.nachname || f.vorname || "";
  }

  function anredeZeile(f) {
    if (f.anrede === "Herr") return `Hallo Herr ${f.nachname || ""}`.trim();
    if (f.anrede === "Frau") return `Hallo Frau ${f.nachname || ""}`.trim();
    return `Hallo ${[f.vorname, f.nachname].filter(Boolean).join(" ")}`.trim();
  }

  function fahrzeugText(f) {
    return [f.marke, f.modell].filter(Boolean).join(" ") || "Fahrzeug";
  }

  function fill(tpl, vars) {
    return String(tpl || "").replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
  }

  function isValidFin(fin) {
    return /^[A-HJ-NPR-Z0-9]{17}$/.test(String(fin || "").toUpperCase());
  }

  function todayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function deDate(iso) {
    if (!iso) return "";
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso);
  }

  function daysSince(iso) {
    if (!iso) return null;
    const t = Date.parse(iso);
    if (isNaN(t)) return null;
    return Math.floor((Date.now() - t) / 86400000);
  }

  // ---------- Budget & Zuzahlung ----------

  function budgetFor(fall, settings) {
    if (fall.budgetManuell != null && fall.budgetManuell !== "") return Number(fall.budgetManuell);
    const k = (settings.klassen || []).find((x) => x.id === fall.klasse);
    if (!k) return null;
    return fall.elektro ? k.budgetElektro : k.budget;
  }

  /**
   * Berechnet je Satz Kundenpreis und Zuzahlung.
   * offer.endbetrag = RFZ-Endbetrag brutto. Aufschlag in %, je Satz überschreibbar.
   * offer.nullBestaetigt = {by, at} -> Zuzahlung manuell auf 0 gesetzt.
   */
  function calcOffers(offers, budget, settings) {
    const std = Number(settings.aufschlagProzent);
    return (offers || []).map((o) => {
      const aufschlag = o.aufschlagProzent != null && o.aufschlagProzent !== "" ? Number(o.aufschlagProzent) : std;
      const ek = o.endbetrag;
      const kundenpreis = ek != null ? round2(ek * (1 + aufschlag / 100)) : null;
      const zuzahlungNormal = kundenpreis != null && budget != null ? Math.max(0, round2(kundenpreis - budget)) : null;
      const zuzahlung = o.nullBestaetigt ? 0 : zuzahlungNormal;
      // Aufschlag, der bei Zuzahlung 0 effektiv übrig bleibt
      const effAufschlag = o.nullBestaetigt && ek ? round2((budget / ek - 1) * 100) : aufschlag;
      return Object.assign({}, o, { aufschlag, kundenpreis, zuzahlungNormal, zuzahlung, effAufschlag });
    });
  }

  /**
   * Hinweis, wenn kein Satz ohne Zuzahlung ist: günstigsten Satz vorschlagen,
   * der manuell auf 0 € gerundet werden kann.
   */
  function nullHinweis(calced, budget) {
    if (!calced.length || budget == null) return null;
    if (calced.some((o) => o.zuzahlung === 0)) return null;
    const best = calced.filter((o) => o.zuzahlungNormal != null).sort((a, b) => a.zuzahlungNormal - b.zuzahlungNormal)[0];
    if (!best) return null;
    const effAufschlag = round2((budget / best.endbetrag - 1) * 100);
    return {
      satz: best.satz,
      zuzahlungNormal: best.zuzahlungNormal,
      effAufschlag,
      unterEinkauf: budget < best.endbetrag, // Budget deckt nicht einmal den RFZ-Preis
    };
  }

  function zuzahlungZeilen(calced) {
    return calced.map((o) => `${o.satz}.Satz: ${o.zuzahlung === 0 ? "Ohne Zuzahlung" : euro(o.zuzahlung)}`).join("\n");
  }

  // ---------- Kurzbeschreibungen ----------

  function felgeText(o) {
    if (!o || !o.felge) return "";
    const f = o.felge;
    return f.name ? `${f.name} ${f.groesse || ""}`.trim() : f.text;
  }
  function reifenText(o) {
    if (!o || !o.reifen) return "";
    const r = o.reifen;
    return r.groesse ? `${r.marke || ""} ${r.groesse} ${r.index || ""}`.replace(/\s+/g, " ").trim() : r.text;
  }
  function satzDetails(o) {
    if (!o) return "";
    const z = [];
    if (o.felge) z.push(`Felge: ${o.felge.text}`);
    if (o.reifen) z.push(`Reifen: ${o.reifen.text}`);
    if (o.rdks) z.push(`RDKS: ${o.rdks.replace(/^RDKS\s*/i, "") || o.rdks}`);
    if (o.zubehoer && o.zubehoer.length) z.push(`Zubehör: ${o.zubehoer.join(", ")}`);
    if (o.montage) z.push(o.montage);
    return z.join("\n");
  }

  // ---------- Mails ----------

  function baseVars(fall, settings, absender) {
    return {
      name: fullName(fall),
      vorname: fall.vorname || "",
      nachname: fall.nachname || "",
      anrede: anredeZeile(fall),
      fahrzeug: fahrzeugText(fall),
      fin: fall.fin || "(FIN fehlt)",
      rfz_anrede: settings.rfzAnrede || "",
      absender: absender || "",
      lieferadresse: settings.lieferadresse || "",
      coc_reifen: fall.cocReifen ? `Reifen laut CoC: ${fall.cocReifen}\n` : "",
    };
  }

  function mailAnfrage(fall, settings, absender) {
    const v = baseVars(fall, settings, absender);
    const t = settings.vorlagen;
    return { to: settings.rfzEmail || "", subject: fill(t.anfrageBetreff, v), body: fill(t.anfrageText, v) };
  }

  function mailNutzer(fall, settings, absender) {
    const budget = budgetFor(fall, settings);
    const calced = calcOffers(fall.angebote, budget, settings);
    const v = Object.assign(baseVars(fall, settings, absender), {
      budget: budgetText(budget),
      zuzahlungen: zuzahlungZeilen(calced),
    });
    const t = settings.vorlagen;
    return { to: fall.email || "", subject: fill(t.nutzerBetreff, v), body: fill(t.nutzerText, v) };
  }

  function mailBestellung(fall, settings, absender) {
    const o = (fall.angebote || []).find((x) => x.satz === fall.gewaehlterSatz);
    const v = Object.assign(baseVars(fall, settings, absender), {
      satz: fall.gewaehlterSatz || "?",
      beleg: (o && o.belegNr) || "?",
      angebot_datum: (o && o.datum) || "?",
      satz_details: satzDetails(o),
    });
    const t = settings.vorlagen;
    return { to: settings.rfzEmail || "", subject: fill(t.bestellBetreff, v), body: fill(t.bestellText, v) };
  }

  // ---------- .eml (öffnet in Outlook als Entwurf dank X-Unsent: 1) ----------

  function b64utf8(str) {
    if (typeof Buffer !== "undefined") return Buffer.from(str, "utf8").toString("base64");
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function wrap76(s) {
    return s.replace(/(.{76})/g, "$1\r\n");
  }
  function encodeHeader(s) {
    return /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64utf8(s)}?=`;
  }
  function asciiName(s) {
    return s.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ä/g, "Ae").replace(/Ö/g, "Oe")
      .replace(/Ü/g, "Ue").replace(/ß/g, "ss").replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  }

  /**
   * @param mail {to, cc?, subject, body}
   * @param attachments [{filename, contentType, base64}]
   */
  function buildEml(mail, attachments) {
    const boundary = "----=_KKD_" + Math.random().toString(36).slice(2);
    const L = [];
    L.push("X-Unsent: 1");
    if (mail.to) L.push(`To: ${mail.to}`);
    if (mail.cc) L.push(`Cc: ${mail.cc}`);
    L.push(`Subject: ${encodeHeader(mail.subject || "")}`);
    L.push("MIME-Version: 1.0");
    L.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
    L.push("");
    L.push(`--${boundary}`);
    L.push("Content-Type: text/plain; charset=UTF-8");
    L.push("Content-Transfer-Encoding: base64");
    L.push("");
    L.push(wrap76(b64utf8(String(mail.body || "").replace(/\r?\n/g, "\r\n"))));
    for (const a of attachments || []) {
      const fn = a.filename || "anhang.pdf";
      L.push(`--${boundary}`);
      L.push(`Content-Type: ${a.contentType || "application/octet-stream"}; name="${asciiName(fn)}"`);
      L.push(`Content-Disposition: attachment; filename="${asciiName(fn)}"; filename*=UTF-8''${encodeURIComponent(fn)}`);
      L.push("Content-Transfer-Encoding: base64");
      L.push("");
      L.push(wrap76(a.base64));
    }
    L.push(`--${boundary}--`);
    L.push("");
    return L.join("\r\n");
  }

  function mailtoHref(mail) {
    const q = [];
    if (mail.cc) q.push("cc=" + encodeURIComponent(mail.cc));
    q.push("subject=" + encodeURIComponent(mail.subject || ""));
    q.push("body=" + encodeURIComponent(mail.body || ""));
    return `mailto:${encodeURIComponent(mail.to || "")}?${q.join("&")}`;
  }

  // ---------- Empfänger-Vorschlag ----------

  function empfaengerVorschlag(marke, settings) {
    const key = String(marke || "").toLowerCase().trim();
    const id = (settings.markenEmpfaenger || {})[key] ||
      Object.entries(settings.markenEmpfaenger || {}).find(([k]) => key.startsWith(k))?.[1];
    return (settings.empfaenger || []).find((e) => e.id === id) || null;
  }

  // ---------- Abgleich CoC/Fall <-> Angebot ----------

  function pruefeAngebote(fall, offers) {
    const w = [];
    for (const o of offers) {
      if (fall.fin && o.fin && o.fin !== String(fall.fin).toUpperCase()) {
        w.push(`${o.satz}. Satz: FIN im Angebot (${o.fin}) passt nicht zur FIN im Vorgang (${fall.fin}).`);
      }
      if (o.endbetrag == null) w.push(`${o.satz}. Satz: Endbetrag nicht gefunden.`);
    }
    if (fall.nachname && offers.length && offers[0].name &&
        !String(offers[0].name).toLowerCase().includes(String(fall.nachname).toLowerCase())) {
      w.push(`Name im Angebot („${offers[0].name}“) passt nicht zu ${fall.nachname}.`);
    }
    return w;
  }

  const api = {
    STATUS, STATUS_IDX, DEFAULT_SETTINGS, ABLAEUFE,
    round2, euro, budgetText, fullName, anredeZeile, fahrzeugText, fill, isValidFin, todayIso, deDate, daysSince,
    budgetFor, calcOffers, nullHinweis, zuzahlungZeilen, felgeText, reifenText, satzDetails,
    mailAnfrage, mailNutzer, mailBestellung, buildEml, mailtoHref, b64utf8, empfaengerVorschlag, pruefeAngebote,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Logic = api;
})(typeof window !== "undefined" ? window : this);
