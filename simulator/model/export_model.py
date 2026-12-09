# Funki-Vorschau: exportiert die FreeCAD-Baugruppe (Funki_Pult.FCStd) für den 3D-Viewer im Browser.
# Aufruf (FreeCAD 26.3, headless):
#   FUNKI_FCSTD=/pfad/Funki_Pult.FCStd FUNKI_OUT=web/model freecadcmd -c "exec(open('simulator/model/export_model.py').read())"
# Ergebnis: model.bin (Dreiecke, Float32/Uint32) + model.json (Teile, Gruppen, Farben, Maße, Anschlusspunkte).
import os, json, struct, re
import FreeCAD as App
import Part

SRC = os.environ.get('FUNKI_FCSTD', '/mnt/project-files/funki-gehaeuse/freecad/Funki_Pult.FCStd')
OUT = os.environ.get('FUNKI_OUT', 'web/model')
TOL = float(os.environ.get('FUNKI_TOL', '0.04'))
os.makedirs(OUT, exist_ok=True)
doc = App.openDocument(SRC)

# ---------- Farben (aus funki_pult.FCMacro und funki-cad/src/teile.py) ----------
GRUEN, SCHWARZ, GRAU, ORANGE, WEISS, PETG = (0.16, 0.29, 0.21), (0.07, 0.07, 0.08), (0.45, 0.46, 0.47), (0.96, 0.56, 0.22), (0.93, 0.93, 0.90), (0.92, 0.94, 0.95)
C = dict(PCB_BLAU=(0.10, 0.25, 0.65), PCB_SCHWARZ=(0.08, 0.08, 0.08), PCB_GRUEN=(0.15, 0.45, 0.20), METALL=(0.75, 0.75, 0.78), GOLD=(0.85, 0.68, 0.25),
         SW=(0.05, 0.05, 0.05), WEISS=(0.95, 0.95, 0.92), GLAS=(0.20, 0.22, 0.28), AKTIV=(0.35, 0.55, 0.85), CREME=(0.93, 0.90, 0.80),
         ORANGE=(0.85, 0.50, 0.10), BRAUN=(0.45, 0.30, 0.18), DUNKEL=(0.2, 0.2, 0.2))
LABEL_COL = [
    ('XIAO_Platine', 'SW'), ('XIAO_Pads', 'GOLD'), ('XIAO_USB-C', 'METALL'), ('ESP32-C3', 'SW'), ('Taster_BOOT', 'METALL'), ('Taster_RESET', 'METALL'),
    ('LDO', 'SW'), ('Lader', 'SW'), ('Quarz', 'METALL'), ('LED_Laden', 'ORANGE'), ('Sicherung', 'SW'), ('U.FL_Sockel', 'CREME'), ('U.FL_Buchse', 'GOLD'),
    ('FPC_Antenne', 'ORANGE'), ('Antennenstruktur', 'GOLD'), ('Loetstelle', 'METALL'), ('Koaxkabel', 'SW'), ('U.FL_Stecker', 'METALL'),
    ('LCD_Platine', 'PCB_BLAU'), ('LCD_Loetaugen', 'GOLD'), ('LCD_Panel', 'GLAS'), ('LCD_Aktive', 'AKTIV'), ('JST_PH', 'CREME'), ('Kleinteile', 'SW'),
    ('PHR-8', 'WEISS'), ('Stick_Platine', 'SW'), ('WS2812', 'WEISS'), ('Kondensatoren', 'BRAUN'), ('LED_Fenster', (0.98, 0.95, 0.75)), ('Pads_Rueckseite', 'GOLD'),
    ('Taster_Gehaeuse', 'SW'), ('Taster_Blech', 'METALL'), ('Stoessel', 'SW'), ('Taster_Beine', 'METALL'),
    ('1N4001_Koerper', 'SW'), ('1N4001_Ring', (0.75, 0.75, 0.78)), ('1N4001_Draehte', 'METALL'), ('R330_Koerper', (0.85, 0.75, 0.55)), ('R330_Draehte', 'METALL'),
    ('Elko_Becher', 'SW'), ('Minus-Streifen', 'METALL'), ('Gummistopfen', 'SW'), ('Elko_Draehte', 'METALL'),
    ('Lochraster_Platine', (0.55, 0.42, 0.20)), ('Loetaugen', 'METALL'), ('Leiste_Koerper', 'SW'), ('Stifte', 'GOLD'),
    ('USB-C_Steckerzunge', 'METALL'), ('USB-C_Umspritzung', 'DUNKEL'), ('Kabel_D4', 'DUNKEL'),
    ('HeatSetNut', (0.78, 0.62, 0.25)), ('Screw', (0.15, 0.15, 0.16)),
]
ADER = [C['SW'], C['BRAUN'], C['ORANGE'], (0.9, 0.8, 0.1), C['PCB_GRUEN'], C['AKTIV'], (0.5, 0.2, 0.6), (0.6, 0.6, 0.6)]
BODY_COL = {'Haube': GRUEN, 'Chassis': GRAU, 'Frontplatte': SCHWARZ, 'Einlage_Orange': ORANGE, 'Einlage_Weiss': WEISS, 'Diffusor': PETG,
            'XIAO_Klemme': SCHWARZ, 'Gitter_Hinterlegung': ORANGE, 'QR_Einlage': ORANGE, 'QR_Schild': GRAU}
def color_for(label, body=None):
    if body:
        if body in BODY_COL: return BODY_COL[body], (0.55 if body == 'Diffusor' else 1)
        if body == 'Taste_A': return ORANGE, 1
        if body == 'Taste_B': return WEISS, 1
        if body.startswith('Einlage'): return ORANGE if 'Orange' in body else WEISS, 1
        return SCHWARZ, 1
    m = re.match(r'Ader_(\d)', label)
    if m: return ADER[int(m.group(1)) - 1], 1
    if label.startswith('Farbring'): return (0.9, 0.5, 0.1), 1
    for k, c in LABEL_COL:
        if label.startswith(k): return (C[c] if isinstance(c, str) else c), 1
    return (0.6, 0.6, 0.6), 1

# ---------- Hilfen ----------
def gpl(obj):
    try: return obj.getGlobalPlacement()
    except Exception: pass
    p, cur = obj.Placement, obj
    while True:
        par = [o for o in cur.InList if o.TypeId in ('App::Part', 'Assembly::AssemblyObject') and cur in getattr(o, 'Group', [])]
        if not par: return p
        cur = par[0]; p = cur.Placement.multiply(p)

def parents(obj):
    """Kette der App::Part-Eltern bis oben (nächster zuerst)."""
    out, cur = [], obj
    while True:
        par = [o for o in cur.InList if o.TypeId in ('App::Part', 'Assembly::AssemblyObject') and cur in getattr(o, 'Group', [])]
        if not par: return out
        cur = par[0]; out.append(cur)

def body_of(o):
    for p in o.InList:
        if p.TypeId == 'PartDesign::Body': return p
    return None

# Kategorien für die Oberfläche
KAUF_NAMES = {
    'Display_auf_Schraege': 'Display 1,3" (Waveshare ST7789)', 'NeoPixel_Stick': 'NeoPixel-Stick 8× WS2812', 'XIAO_ESP32C001': 'XIAO ESP32-C3',
    'WLAN_Antenne': 'WLAN-Antenne (FPC)', 'Taster_A': 'Taster A (6×6 mm)', 'Taster_B': 'Taster B (6×6 mm)', 'Diode_1N4001': 'Diode 1N4001',
    'Widerstand_330R': 'Widerstand 330 Ω', 'Elko_100uF': 'Elko 100 µF', 'USB_C_Stecker_gesteckt': 'USB-C-Stecker (Freiraum)',
    'Normteile': 'Schrauben + Einschmelzmuttern', 'Normteile_Schraege': 'Schrauben + Einschmelzmuttern (Front)',
}
BODY_NAMES = {'Haube': 'Haube (dunkelgrün)', 'Chassis': 'Chassis: Boden + Rückwand (grau)', 'Frontplatte': 'Frontplatte (schwarz)',
              'Einlage_Orange': 'Frontplatte: Einlage orange', 'Einlage_Weiss': 'Frontplatte: Einlage weiß', 'Diffusor': 'Diffusor (Translucent PETG)',
              'Taste_A': 'Tastenkappe A', 'Taste_B': 'Tastenkappe B', 'XIAO_Klemme': 'XIAO-Klemme (schwarz)',
              'Gitter_Hinterlegung': 'Gitter-Hinterlegung (orange)', 'QR_Schild': 'QR-Schild (grau)', 'QR_Einlage': 'QR-Einlage (orange)'}

parts, blob = [], bytearray()
def add_shape(shape, name, group, label, col, alpha, kind):
    if shape.isNull() or not shape.Faces: return
    pos, idx, base = [], [], 0
    for f in shape.Faces:
        try: v, t = f.tessellate(TOL * (3 if kind == 'norm' else 1))
        except Exception: continue
        if not t: continue
        for p in v: pos += [p.x, p.y, p.z]
        for a, b, c in t: idx += [a + base, b + base, c + base]
        base += len(v)
    if not idx: return
    off = len(blob)
    blob.extend(struct.pack('<%df' % len(pos), *pos))
    ioff = len(blob)
    blob.extend(struct.pack('<%dI' % len(idx), *idx))
    bb = shape.BoundBox
    parts.append(dict(name=name, group=group, label=label, kind=kind, color=[round(x, 3) for x in col], alpha=alpha,
                      pos=[off, len(pos)], idx=[ioff, len(idx)], bbox=[round(x, 2) for x in (bb.XMin, bb.YMin, bb.ZMin, bb.XMax, bb.YMax, bb.ZMax)],
                      vol=round(shape.Volume, 1)))

skip_vorlagen = set()
for o in doc.Objects:
    if o.TypeId == 'App::Part' and o.Label.startswith('Vorlage_'): skip_vorlagen.add(o.Name)

for o in doc.Objects:
    t = o.TypeId
    if t == 'PartDesign::Body':
        sh = o.Shape.copy()
        if parents(o): sh.transformShape(gpl(o).multiply(o.Placement.inverse()).toMatrix(), True)
        col, a = color_for(o.Label, o.Name)
        add_shape(sh, o.Name, o.Name, BODY_NAMES.get(o.Name, o.Label), col, a, 'druck')
    elif t.startswith('Part::') and not body_of(o) and o.TypeId != 'Part::Part2DObjectPython':
        chain = parents(o)
        if any(p.Name in skip_vorlagen for p in chain) or not chain: continue
        names = [p.Name for p in chain]
        top = chain[names.index('Kaufteile') - 1] if 'Kaufteile' in names and names.index('Kaufteile') > 0 else chain[-1]
        sh = o.Shape.copy()
        sh.transformShape(gpl(chain[0]).toMatrix(), True)
        col, a = color_for(o.Label)
        add_shape(sh, o.Name, top.Name, KAUF_NAMES.get(top.Name, top.Label), col, a, 'kauf')
    elif t == 'App::Link':
        chain = parents(o)
        if not chain: continue
        lk = o.LinkedObject
        if lk is None: continue
        P = gpl(chain[0]).multiply(o.Placement)
        group = chain[0].Name
        for ch in lk.OutListRecursive if lk.TypeId == 'App::Part' else [lk]:
            if not ch.TypeId.startswith('Part::'): continue
            sh = ch.Shape.copy()
            sh.transformShape(P.toMatrix(), True)
            col, a = color_for(ch.Label)
            add_shape(sh, o.Name + '__' + ch.Name, group, KAUF_NAMES.get(group, group), col, a, 'norm')

# Lose Objekte (nicht in Kaufteile/Baugruppe): nur zur Kontrolle ausgeben
groups = {}
for p in parts: groups.setdefault(p['group'], [p['label'], 0])[1] += 1
for g, (lab, n) in groups.items(): print('GRUPPE', g, lab, n)

# ---------- Anschlusspunkte für die Verkabelung ----------
anchors = {}
def bbc(name):
    o = doc.getObject(name)
    return o
for o in doc.Objects:
    if o.TypeId.startswith('Part::') and not body_of(o):
        lab = o.Label
        if re.match(r'(XIAO_Pads|Pads_Rueckseite|Loetaugen|LCD_Loetaugen)\d*$', lab) or lab.startswith(('Lochraster', 'JST_PH', 'PHR-8', 'Taster_Beine', '1N4001_Draehte', 'R330_Draehte', 'Elko_Draehte')):
            chain = parents(o)
            if not chain or any(p.Name in skip_vorlagen for p in chain): continue
            sh = o.Shape.copy(); sh.transformShape(gpl(chain[0]).toMatrix(), True)
            bb = sh.BoundBox
            anchors[o.Name] = dict(label=lab, parent=chain[0].Label, top=' / '.join(p.Label for p in chain), bbox=[round(x, 3) for x in (bb.XMin, bb.YMin, bb.ZMin, bb.XMax, bb.YMax, bb.ZMax)],
                                   solids=[[round(c, 3) for c in (s.BoundBox.Center.x, s.BoundBox.Center.y, s.BoundBox.Center.z)] for s in sh.Solids][:200])

# Platzierungen der Kaufteil-Gruppen (Lage + Drehung), damit der Viewer lokale Koordinaten umrechnen kann
places = {}
for o in doc.Objects:
    if o.TypeId == 'App::Part':
        g = gpl(o)
        places[o.Name] = dict(label=o.Label, base=[round(x, 4) for x in g.Base], rot=[round(x, 6) for x in g.Rotation.Q])

import gzip
open(os.path.join(OUT, 'model.bin.gz'), 'wb').write(gzip.compress(bytes(blob), 9))
json.dump(dict(source=os.path.basename(SRC), tol=TOL, parts=parts, anchors=anchors, places=places), open(os.path.join(OUT, 'model.json'), 'w'), ensure_ascii=False)
print('TEILE', len(parts), 'BYTES', len(blob))
for p in sorted(parts, key=lambda p: -p['idx'][1])[:12]: print('GROSS', p['name'], p['label'], p['idx'][1] // 3)
