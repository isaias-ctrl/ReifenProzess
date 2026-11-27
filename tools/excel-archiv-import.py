import csv, json, re, os, sys, unicodedata
OUT = sys.argv[2]
rows = list(csv.reader(open(sys.argv[1], encoding='utf-8-sig'), delimiter=';'))
xs = [r + [''] * 20 for r in rows if len(r) > 2 and r[1].strip() == 'x']
FIN = re.compile(r'^[A-HJ-NPR-Z0-9]{17}$')
KZ = re.compile(r'^D-[A-Z]{1,3} ?\d{1,4}E?\b')
ADDR = {
 "moll": "Comfort Autotechnik\nWiesenstraße 52 · 40549 Düsseldorf",
 "herbrand": "Herbrand Niederrhein GmbH & Co. KG\nMagdeburger Straße 80\n47800 Krefeld",
 "stern-celle": "STERNPARTNER SE & Co. KG\nAm Ohlhorstberge 5 · 29227 Celle",
 "bmw-faba": "BMW Faba Krefelder Str. 570\n41066 Mönchengladbach",
}
def tc(w):  # MACH -> Mach, MÖLLEKEN-TELINDE -> Mölleken-Telinde
    return '-'.join(p[:1].upper() + p[1:].lower() for p in w.split('-'))
def isup(w): return len(w) > 1 and w.upper() == w and any(c.isalpha() for c in w)
def name(s):
    s = re.sub(r'\s+', ' ', s).strip()
    if ',' in s:
        n, v = [x.strip() for x in s.split(',', 1)]
    else:
        t = s.split(' ')
        if len(t) == 1: n, v = t[0], ''
        elif isup(t[0]): n, v = t[0], ' '.join(t[1:])
        elif isup(t[-1]): n, v = t[-1], ' '.join(t[:-1])
        elif t[0] in ('Kohle',): n, v = t[0], ' '.join(t[1:])
        else: n, v = t[-1], ' '.join(t[:-1])
    n = ' '.join(tc(w) if isup(w) else w for w in n.split(' '))
    v = ' '.join(tc(w) if isup(w) else w for w in v.split(' '))
    return n, v
def iso(d):
    m = re.match(r'(\d{2})\.(\d{2})\.(\d{4})', d.strip())
    return f'{m[3]}-{m[2]}-{m[1]}' if m else None
def slug(s):
    s = unicodedata.normalize('NFKD', s.lower().replace('ß','ss').replace('ä','ae').replace('ö','oe').replace('ü','ue'))
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')[:40]
def ablauf(s):
    s = s.strip().lower()
    if s.startswith('schick'): return 'Schicken'
    if s.startswith('fahr'): return 'Fahren'
    if 'einlag' in s or 'eingelag' in s: return 'Einlagern'
    if s.startswith('bleib') or 'ins auto' in s: return 'Bleiben'
    return ''
def empf(h, addr):
    h = h.strip().lower(); a = addr.lower()
    if 'uelzen' in a: return 'stern-uelzen'
    if h.startswith('moll'): return 'moll'
    if h.startswith('herbrand'): return 'herbrand'
    if h.startswith('stern'): return 'stern-celle'
    if h.startswith('bmw'): return 'bmw-faba'
    if h.startswith('kkd') or 'einlagern kkd' in h: return 'kkd'
    if h.startswith('atu'): return 'atu'
    if h.startswith('nutzer') or h.startswith('privat') or h.startswith('saban'): return 'privat'
    return ''
now = '2026-11-27T12:00:00.000Z'
seen = {}
for i, r in enumerate(xs):
    raw = r[2].replace('\t', ' ').strip()
    n, v = name(raw)
    c3, c4 = r[3].strip(), re.sub(r'\s+', ' ', r[4]).strip()
    fin = ''; satz = None; kz = ''; modell = ''; notes = []
    if FIN.match(c3): fin = c3; modell = c4
    else:
        m = re.match(r'(\d)\.\s*Satz', c3)
        if m: satz = int(m[1]); rest = c3[m.end():].strip(' /')
        else: rest = c3
        if KZ.match(rest): kz = rest
        elif rest: notes.append(rest)
        if KZ.match(c4):
            kz = KZ.match(c4)[0]; extra = c4[len(kz):].strip()
            if extra: modell = extra
        elif c4: notes.append(c4)
    addr = r[7].strip().strip('"').strip()
    addr = re.sub(r'\n\s*\n+', '\n', addr).strip()
    eid = empf(r[6], addr)
    if not addr and eid in ADDR: addr = ADDR[eid]
    h = r[6].strip()
    if h and not eid and h not in addr: addr = (h + ('\n' + addr if addr else '')).strip()
    komm = [x.strip() for x in [r[11], r[12], r[13]] if x.strip()]
    notes = notes + komm
    anl = iso(r[8])
    if raw.strip() == 'Werner Mercedes':
        n, v = 'Werner', ''; notes = ['Excel-Eintrag: „Werner Mercedes“'] + notes
    wmi = {'W1N': 'Mercedes-Benz', 'W1K': 'Mercedes-Benz', 'WAU': 'Audi', 'TMB': 'Škoda', 'YV1': 'Volvo', 'HES': 'smart', 'WVW': 'VW', 'WBA': 'BMW'}
    marke = wmi.get(fin[:3], '') if fin else ''
    if marke and modell.lower().startswith(marke.lower() + ' '): modell = modell[len(marke) + 1:]
    if not marke and kz and modell in ('Hyundai', 'Renault'): marke, modell = modell, ''
    base = slug(n + '-' + v) or 'ohne-name'
    k = 'archiv-' + base
    seen[k] = seen.get(k, 0) + 1
    if seen[k] > 1: k += '-' + str(seen[k])
    doc = {
     "anrede": "", "vorname": v, "nachname": n, "email": "", "klasse": "", "elektro": False, "budgetManuell": None,
     "marke": marke, "modell": modell, "fin": fin, "kennzeichen": kz, "cocReifen": "", "antrieb": "", "bezug": "rfz",
     "coc": None, "status": "erledigt", "angebote": [], "gewaehlterSatz": satz,
     "ablauf": ablauf(r[5]), "empfaengerId": eid, "adresse": addr,
     "anlieferung": anl, "bestelltAm": None, "ausgeliefertAm": None,
     "upsSticker": r[9].strip().lower() == 'x', "baendchen": r[10].strip().lower() == 'x',
     "hold": "", "kommentar": ' · '.join(notes), "archiv": True,
     "createdAt": now, "updatedAt": now, "statusAt": (anl + 'T08:00:00.000Z') if anl else now,
     "log": [{"at": now, "by": "", "text": "Archiv: aus Excel „Übersicht WKR“ übernommen (abgeschlossen)"}],
    }
    json.dump(doc, open(os.path.join(OUT, k + '.json'), 'w'), ensure_ascii=False)
    print(k, '|', n, ',', v, '|', fin or kz, '|', modell, '|', satz, '|', doc['ablauf'], eid, '|', anl, '|', doc['kommentar'][:50])
