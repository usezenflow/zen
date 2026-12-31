# Draws the C4 diagrams in this folder: python3 docs/architecture/diagrams.py
# Boxes are placed by hand on a loose grid; edges are right-angle polylines through the points given, so they never
# cut through a box. Each edge carries a numbered koi badge; the .md next to the SVG says what each number means.
import os
from xml.sax.saxutils import escape as e

PAPER, WATER, INK, MIST, KOI, LINE, EXTF, EXTS = "#faf9f6", "#f0eee8", "#14223f", "#6b7180", "#ff8a5c", "#9aa0ab", "#efede7", "#b9b5aa"
FONT = "Lexend, 'Be Vietnam Pro', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
HERE = os.path.dirname(os.path.abspath(__file__))


def B(x, y, w, h, title, tag="", desc="", kind="comp", core=False):
    return dict(x=x, y=y, w=w, h=h, title=title, tag=tag, desc=desc, kind=kind, core=core)


def text_block(b, fg, sub):
    x, y, w = b["x"], b["y"], b["w"]
    cx, ty = x + w / 2, y + (52 if b["kind"] == "person" else 24)
    if b["kind"] == "db":
        ty += 8
    out = []
    if b["tag"]:
        tag = b["tag"] if any(ch in b["tag"] for ch in "=+√θ") else b["tag"].upper()  # formulas keep their case
        out.append(f'<text x="{cx}" y="{ty}" class="tag" fill="{sub}">{e(tag)}</text>')
        ty += 20
    out.append(f'<text x="{cx}" y="{ty}" class="ttl" fill="{fg}">{e(b["title"])}</text>')
    for i, line in enumerate([l for l in b["desc"].split("|") if l]):
        out.append(f'<text x="{cx}" y="{ty + 19 + i * 15}" class="dsc" fill="{sub}">{e(line)}</text>')
    return out


def box(b):
    x, y, w, h, k = b["x"], b["y"], b["w"], b["h"], b["kind"]
    out, fg, sub = [], INK, MIST
    if k == "person":
        out.append(f'<circle cx="{x + w / 2}" cy="{y + 14}" r="14" fill="{KOI}"/>')
        out.append(f'<rect x="{x}" y="{y + 24}" width="{w}" height="{h - 24}" rx="{(h - 24) / 2}" fill="#fff" stroke="{INK}" stroke-width="1.4"/>')
    elif k == "system":
        out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="16" fill="{INK}"/>')
        out.append(f'<circle cx="{x + w - 16}" cy="{y + 16}" r="5" fill="{KOI}"/>')
        fg, sub = "#fff", "#c9cfdb"
    elif k == "ext":
        out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="16" fill="{EXTF}" stroke="{EXTS}" stroke-width="1.3" stroke-dasharray="5 4"/>')
        fg = "#4a5162"
    elif k in ("db", "extdb"):
        f, s = ("#fff", INK) if k == "db" else (EXTF, EXTS)
        dash = ' stroke-dasharray="5 4"' if k == "extdb" else ""
        out.append(f'<path d="M{x},{y + 10} V{y + h - 10} A{w / 2},10 0 0 0 {x + w},{y + h - 10} V{y + 10}" fill="{f}" stroke="{s}" stroke-width="1.3"{dash}/>')
        out.append(f'<ellipse cx="{x + w / 2}" cy="{y + 10}" rx="{w / 2}" ry="10" fill="{f}" stroke="{s}" stroke-width="1.3"{dash}/>')
        if k == "extdb":
            fg = "#4a5162"
        b = dict(b, kind="db")
    else:  # comp / container
        stroke, sw = (KOI, 2) if b["core"] else (INK, 1.3)
        out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="16" fill="#fff" stroke="{stroke}" stroke-width="{sw}"/>')
        if b["core"]:
            out.append(f'<circle cx="{x + w - 16}" cy="{y + 16}" r="5" fill="{KOI}"/>')
    return out + text_block(b, fg, sub)


def edge(n, pts, dashed=False):
    r, d = 10, f"M{pts[0][0]},{pts[0][1]}"
    for i in range(1, len(pts) - 1):  # rounded right-angle corners
        (x0, y0), (x1, y1), (x2, y2) = pts[i - 1], pts[i], pts[i + 1]
        def toward(ax, ay, bx, by, t):
            dx, dy = bx - ax, by - ay
            L = max(abs(dx), abs(dy)) or 1
            t = min(t, L / 2)
            return ax + dx / L * t, ay + dy / L * t
        p = toward(x1, y1, x0, y0, r)
        q = toward(x1, y1, x2, y2, r)
        d += f" L{p[0]:.1f},{p[1]:.1f} Q{x1},{y1} {q[0]:.1f},{q[1]:.1f}"
    d += f" L{pts[-1][0]},{pts[-1][1]}"
    dash = ' stroke-dasharray="6 5"' if dashed else ""
    segs = list(zip(pts, pts[1:]))
    (ax, ay), (bx, by) = max(segs, key=lambda s: abs(s[1][0] - s[0][0]) + abs(s[1][1] - s[0][1]))
    mx, my = (ax + bx) / 2, (ay + by) / 2
    return [f'<path d="{d}" fill="none" stroke="{LINE}" stroke-width="1.6"{dash} marker-end="url(#arr)"/>',
            f'<circle cx="{mx}" cy="{my}" r="11" fill="{KOI}" stroke="{PAPER}" stroke-width="3"/>',
            f'<text x="{mx}" y="{my + 4}" class="num">{n}</text>']


def boundary(x, y, w, h, label):
    return [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="22" fill="{WATER}"/>',
            f'<text x="{x + 20}" y="{y + 24}" class="bnd">{e(label.upper())}</text>']


def draw(name, W, H, title, bounds, boxes, edges):
    parts = []
    for bd in bounds:
        parts += boundary(*bd)
    for n, pts, *rest in edges:
        parts += edge(n, pts, *rest)
    for b in boxes:
        parts += box(b)
    lx = W - 430
    legend = (f'<g transform="translate({lx},26)" class="leg">'
              f'<rect x="0" y="-9" width="14" height="12" rx="4" fill="#fff" stroke="{KOI}" stroke-width="1.8"/><text x="20" y="1">core</text>'
              f'<rect x="64" y="-9" width="14" height="12" rx="4" fill="#fff" stroke="{INK}" stroke-width="1.3"/><text x="84" y="1">part of zen</text>'
              f'<rect x="164" y="-9" width="14" height="12" rx="4" fill="{EXTF}" stroke="{EXTS}" stroke-dasharray="3 2"/><text x="184" y="1">outside</text>'
              f'<circle cx="257" cy="-3" r="7" fill="{KOI}"/><text x="257" y="0.5" class="num" style="font-size:9px">1</text><text x="270" y="1">see the table below</text></g>')
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" font-family="{FONT}">
<title>{e(title)}</title>
<style>
.tag{{font-size:9.5px;letter-spacing:.8px;text-anchor:middle}}
.ttl{{font-size:15px;font-weight:600;text-anchor:middle}}
.dsc{{font-size:11.5px;text-anchor:middle}}
.num{{fill:#fff;font-size:11px;font-weight:700;text-anchor:middle}}
.bnd{{fill:{MIST};font-size:10.5px;font-weight:600;letter-spacing:1px}}
.leg text{{fill:{MIST};font-size:11px}}
</style>
<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="{LINE}"/></marker></defs>
<rect width="{W}" height="{H}" fill="{PAPER}"/>
<circle cx="32" cy="27" r="7" fill="{KOI}"/>
<text x="48" y="33" fill="{INK}" font-size="19" font-weight="600">{e(title)}</text>
{legend}
{chr(10).join(parts)}
</svg>
'''
    with open(os.path.join(HERE, name), "w") as f:
        f.write(svg)


# 1 · System context
draw("context.svg", 1000, 540, "zen · system context", [], [
    B(400, 70, 200, 100, "You", "person", "Says or types what needs doing", "person"),
    B(370, 240, 260, 120, "zen", "software system", "Reads intentions, places them|in free time, learns from what|you keep, move and finish", "system"),
    B(40, 255, 230, 90, "Speech recognizer", "iOS · Android", "On device when the|language pack is installed", "ext"),
    B(730, 255, 230, 90, "Calendars and LMS", "optional", "School portal and Moodle today", "ext"),
    B(130, 420, 250, 90, "Phone OS", "iOS · Android", "Share sheet, notifications,|home and lock screen widgets", "ext"),
    B(620, 420, 250, 90, "GitHub Releases", "outside", "New builds and release notes", "ext"),
], [
    (1, [(500, 170), (500, 240)]),
    (2, [(370, 300), (270, 300)]),
    (3, [(630, 300), (730, 300)]),
    (4, [(440, 360), (440, 390), (255, 390), (255, 420)]),
    (5, [(560, 360), (560, 390), (745, 390), (745, 420)]),
])

# 2 · Containers
draw("containers.svg", 1000, 700, "zen · containers", [(30, 190, 750, 490, "zen · software system")], [
    B(350, 60, 160, 90, "You", "person", "", "person"),
    B(60, 230, 190, 90, "Widgets", "expo-widgets", "Next, Talk, Scan, Exam,|Today, lock screen"),
    B(300, 230, 260, 90, "Mobile app", "Expo · React Native", "Capture, understanding, planning,|learning. All thinking on the phone", core=True),
    B(60, 400, 190, 90, "Secure store", "keychain · keystore", "Optional campus login", "db"),
    B(300, 400, 180, 90, "Local store", "expo-sqlite", "Tasks, model, history", "db"),
    B(560, 400, 190, 90, "Background sync", "expo-background-task", "Pulls calendar sources|when the OS allows"),
    B(60, 560, 190, 90, "Stats DB", "cloudflare d1", "No titles, no text", "db"),
    B(300, 560, 180, 90, "Stats sink", "cloudflare worker", "Anonymous rows|and a dashboard"),
    B(800, 75, 180, 80, "GitHub Releases", "outside", "", "ext"),
    B(800, 235, 180, 80, "Speech recognizer", "OS", "", "ext"),
    B(800, 405, 180, 80, "Calendars and LMS", "optional", "", "ext"),
], [
    (1, [(430, 150), (430, 230)]),
    (2, [(300, 275), (250, 275)]),
    (3, [(560, 275), (800, 275)]),
    (4, [(530, 230), (530, 115), (800, 115)]),
    (5, [(390, 320), (390, 400)]),
    (6, [(330, 320), (330, 360), (155, 360), (155, 400)]),
    (7, [(655, 400), (655, 360), (545, 360), (545, 320)]),
    (8, [(750, 445), (800, 445)]),
    (9, [(520, 320), (520, 605), (480, 605)]),
    (10, [(300, 605), (250, 605)]),
])

# 3 · Components of the mobile app
draw("components.svg", 1000, 700, "zen · mobile app components", [(30, 60, 940, 620, "mobile app · container")], [
    B(390, 100, 220, 90, "Screens", "what you see", "Now card, day, week, month,|Mặt hồ, task, settings"),
    B(60, 250, 210, 90, "Capture", "input", "Voice, typing, share sheet,|photo and PDF text"),
    B(390, 250, 220, 90, "Understanding", "words to tasks", "Words to tasks, no model|runtime → nlu.md", core=True),
    B(730, 250, 210, 90, "Calendar sync", "fixed time from outside", "Fixed blocks from outside|→ sync.md"),
    B(390, 400, 220, 90, "Apply", "the single door", "One door for every change:|replan, record, narrate", core=True),
    B(60, 550, 210, 90, "Scheduler", "places and learns", "Places and learns|→ scheduler.md", core=True),
    B(390, 550, 220, 90, "Store", "on the phone", "Tasks, events, model,|learned words, rules"),
    B(730, 550, 210, 90, "Outputs", "what goes out", "Notifications, timelines,|anonymous rows → analytics.md"),
], [
    (1, [(390, 145), (165, 145), (165, 250)]),
    (2, [(270, 295), (390, 295)]),
    (3, [(500, 340), (500, 400)]),
    (4, [(610, 145), (670, 145), (670, 430), (610, 430)]),
    (5, [(835, 340), (835, 465), (610, 465)]),
    (6, [(390, 445), (165, 445), (165, 550)]),
    (7, [(500, 490), (500, 550)]),
    (8, [(580, 490), (580, 520), (835, 520), (835, 550)]),
])

# 4 · Understanding (NLU)
S = 170
draw("nlu.svg", 1050, 760, "zen · understanding", [(30, 200, 990, 190, "rule reader")], [
    B(40, 80, 200, 90, "Capture", "input", "Heard or typed text,|up to 5 hypotheses", "ext"),
    B(290, 75, 220, 100, "think()", "entry point", "Every line makes at least|one task; nothing is lost", core=True),
    B(570, 75, 230, 100, "Commands on tasks", "edits by voice", "“dời họp sang 3h”, “xong bài|tập toán”, phrases on a task"),
    B(55, 250, S, 120, "S0 Repair", "stage 0", "Markup, unicode, PDF|wraps, telex slips,|spoken numbers"),
    B(250, 250, S, 120, "S1 Segment", "stage 1", "Lines, sections, grids,|official notices,|pasted lists"),
    B(445, 250, S, 120, "S2 Mentions", "stage 2", "Dates, clocks, lengths,|places, lunar holidays,|class periods"),
    B(640, 250, S, 120, "S3 Roles", "stage 3", "Before/after anchors,|order, series, “days|I have class”"),
    B(835, 250, S, 120, "S4–6 Assemble", "stages 4 to 6", "Items, relevance,|confidence; best of|the hypotheses", core=True),
    B(40, 440, 200, 90, "Frame · kind · size", "what kind of work", "Verb, stakes, kind,|minutes and sittings"),
    B(290, 440, 220, 90, "Actions", "reader to tasks", "Reader items to creates|with kind, length, due"),
    B(570, 440, 230, 90, "Embed · classify", "meaning of a title", "Static int8 embedding, kind|softmax at ≥ 90% precision"),
    B(290, 600, 220, 100, "Learn and context", "personal memory", "Your corrections, habits by|title, timetable, marks"),
    B(570, 605, 190, 90, "Apply", "the single door", "Saves, plans, records|what you changed", "ext"),
    B(840, 605, 170, 90, "Store", "on the phone", "Learned words,|class logs", "extdb"),
], [
    (1, [(240, 125), (290, 125)]),
    (2, [(510, 125), (570, 125)]),
    (3, [(330, 175), (330, 188), (140, 188), (140, 250)]),
    (4, [(225, 310), (250, 310)]),
    (5, [(420, 310), (445, 310)]),
    (6, [(615, 310), (640, 310)]),
    (7, [(810, 310), (835, 310)]),
    (8, [(920, 370), (920, 410), (400, 410), (400, 440)]),
    (9, [(290, 485), (240, 485)]),
    (10, [(510, 485), (570, 485)]),
    (11, [(480, 530), (480, 565), (665, 565), (665, 605)]),
    (12, [(570, 650), (510, 650)]),
    (13, [(925, 695), (925, 730), (400, 730), (400, 700)]),
    (14, [(400, 600), (400, 530)]),
])

# 5 · Scheduler (planner)
draw("scheduler.svg", 1040, 800, "zen · scheduler", [(30, 160, 980, 470, "scheduler")], [
    B(420, 60, 200, 80, "Apply", "the single door", "New, edited, done, missed", "ext"),
    B(60, 200, 210, 90, "Habits", "your history", "Similar titles: real effort,|slip, what you skip"),
    B(415, 190, 210, 100, "Policy", "the conductor", "plan(): sittings, windows,|ripple, audit. learn()", core=True),
    B(770, 200, 210, 90, "Sittings and prep", "cutting work", "Long work into sittings,|exam prep by format"),
    B(60, 350, 210, 100, "LinUCB", "hour preference", "24 hour arms + part arms,|14-day half-life", core=True),
    B(415, 350, 210, 90, "Features", "describing a slot", "Weekend, load, due, kind,|after, energy, similar, weekday"),
    B(770, 350, 210, 90, "Placement", "the solver", "15-min grid inside your|learned day bounds", core=True),
    B(60, 510, 210, 90, "Model", "saved state", "Arms, priors, habits.|Plain JSON in the store", "db"),
    B(415, 510, 210, 90, "Reasons", "explanations", "Why this day, part, length.|Said only while true"),
    B(770, 510, 210, 90, "Value and zen rules", "other scores", "Deadline aim, move cost;|rest, early, night, balance"),
    B(60, 670, 210, 90, "Insights", "findings", "Weights as things a|friend would notice"),
    B(415, 675, 210, 80, "Screens · Mặt hồ", "component", "Narration, reasons, rhythm", "ext"),
    B(770, 670, 210, 90, "Simulator", "offline checks", "Synthetic users: compare|policies before they ship"),
], [
    (1, [(520, 140), (520, 190)]),
    (2, [(625, 240), (770, 240)]),
    (3, [(590, 290), (590, 320), (830, 320), (830, 350)]),
    (4, [(875, 440), (875, 510)]),
    (5, [(770, 380), (625, 380)]),
    (6, [(415, 395), (270, 395)]),
    (7, [(415, 240), (270, 240)]),
    (8, [(450, 290), (450, 320), (230, 320), (230, 350)]),
    (9, [(165, 450), (165, 510)]),
    (10, [(800, 440), (800, 475), (520, 475), (520, 510)]),
    (11, [(165, 600), (165, 670)]),
    (12, [(270, 715), (415, 715)]),
    (13, [(520, 600), (520, 675)]),
])

# 6 · Calendar sync
draw("sync.svg", 1040, 960, "zen · calendar sync", [(30, 180, 760, 640, "calendar sync")], [
    B(60, 70, 200, 80, "Screens", "what you see", "Connect, sync now", "ext"),
    B(780, 70, 200, 80, "Background task", "container", "Wakes when the OS allows", "ext"),
    B(60, 215, 200, 90, "Secure store", "keychain · keystore", "", "extdb"),
    B(415, 210, 210, 100, "Sync scheduler", "what is due", "Which parts are due: weeks,|exams, LMS, marks, fees", core=True),
    B(60, 370, 200, 90, "Credentials", "logins", "One password per source,|readable after first unlock"),
    B(415, 370, 210, 90, "Job queue", "one at a time", "One at a time, retries alone,|dedups, survives restarts"),
    B(415, 520, 210, 100, "Client", "network", "Signs in, fetches week,|exams, LMS month, marks, fees"),
    B(820, 500, 180, 80, "Portal API", "outside", "", "ext"),
    B(820, 600, 180, 80, "Moodle LMS", "outside", "", "ext"),
    B(415, 690, 210, 100, "Parsers", "payload to blocks", "Payloads to blocks, class|periods to clock, stable keys"),
    B(820, 700, 180, 90, "Sync writes", "blocks to sessions", "Upserts, moves, deletes,|prep, change digest", core=True),
    B(60, 860, 200, 80, "Notices", "what changed", "New exam, class moved, marks", "ext"),
    B(820, 860, 180, 80, "Local store", "sqlite", "Sessions and their plans", "extdb"),
], [
    (1, [(260, 110), (470, 110), (470, 210)]),
    (2, [(780, 110), (570, 110), (570, 210)]),
    (3, [(520, 310), (520, 370)]),
    (4, [(520, 460), (520, 520)]),
    (5, [(415, 570), (160, 570), (160, 460)]),
    (6, [(160, 370), (160, 305)]),
    (7, [(625, 540), (820, 540)]),
    (8, [(625, 600), (720, 600), (720, 640), (820, 640)]),
    (9, [(520, 620), (520, 690)]),
    (10, [(625, 745), (820, 745)]),
    (11, [(910, 790), (910, 860)]),
    (12, [(850, 790), (850, 830), (160, 830), (160, 860)]),
])

# 7 · Analytics
draw("analytics.svg", 1040, 700, "zen · analytics", [(30, 70, 300, 470, "on the phone"), (400, 70, 610, 460, "cloudflare")], [
    B(60, 115, 240, 80, "Apply", "the single door", "Every outcome: done,|moved, missed", "ext"),
    B(60, 250, 240, 100, "Stats client", "on the phone", "Rows: policy, arm, context,|reward, kind. No titles or text", core=True),
    B(60, 420, 240, 90, "Local store", "queue", "Queued rows; undo drops them", "db"),
    B(430, 110, 250, 100, "Ingest", "POST /e", "Checks size and shape,|insert or ignore", core=True),
    B(730, 110, 250, 100, "Stats", "GET /stats", "Aggregates with bootstrap CIs,|cached 5 min per edge"),
    B(430, 280, 250, 90, "rows", "cloudflare d1", "Anonymous, deduplicated", "db"),
    B(730, 280, 250, 90, "Dashboard", "web page", "Static page, inline SVG,|light and dark"),
    B(430, 420, 250, 90, "Export", "offline", "NDJSON for offline|replay tuning"),
    B(760, 570, 190, 100, "Author", "person", "Tunes the planner", "person"),
], [
    (1, [(180, 195), (180, 250)]),
    (2, [(180, 350), (180, 420)]),
    (3, [(300, 300), (365, 300), (365, 160), (430, 160)]),
    (4, [(555, 210), (555, 280)]),
    (5, [(680, 325), (705, 325), (705, 185), (730, 185)]),
    (6, [(855, 280), (855, 210)]),
    (7, [(855, 568), (855, 370)]),
    (8, [(555, 370), (555, 420)]),
    (9, [(760, 625), (555, 625), (555, 510)]),
])
print("ok")


# ───────────── Level 4 · code maps ─────────────
# A code box is one file (or one part of a big file): its path, a plain-words note, and the functions worth opening.
MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, monospace"
CX, CW = [40, 400, 760], 320


def C(col, title, fns=(), note="", kind="code", core=False, w=CW):
    return dict(col=col, title=title, fns=list(fns), note=note, kind=kind, core=core, w=w)


def code_h(c):
    return 30 + (18 if c["note"] else 0) + 18 * len(c["fns"]) + (12 if c["fns"] else 8)


def grid(rows, y0=80, gap=58):
    out, y = [], y0
    for row in rows:
        h = max(code_h(c) for c in row)
        for c in row:
            out.append(dict(c, x=CX[c["col"]], y=y, h=code_h(c)))
        y += h + gap
    return out, y


def code_box(c):
    x, y, w, h = c["x"], c["y"], c["w"], c["h"]
    ext = c["kind"] == "ext"
    stroke = KOI if c["core"] else (EXTS if ext else INK)
    out = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{EXTF if ext else "#fff"}" stroke="{stroke}" '
           f'stroke-width="{1.8 if c["core"] else 1.2}"{" stroke-dasharray=\"5 4\"" if ext else ""}/>']
    if c["core"]:
        out.append(f'<circle cx="{x + w - 14}" cy="{y + 15}" r="4.5" fill="{KOI}"/>')
    out.append(f'<text x="{x + 14}" y="{y + 21}" class="cf" fill="{"#4a5162" if ext else INK}">{e(c["title"])}</text>')
    ty = y + 21
    if c["note"]:
        ty += 18
        out.append(f'<text x="{x + 14}" y="{ty}" class="cn">{e(c["note"])}</text>')
    if c["fns"]:
        out.append(f'<line x1="{x + 14}" y1="{ty + 9}" x2="{x + w - 14}" y2="{ty + 9}" stroke="#e6e3dc"/>')
    nw = max([100] + [len(fn) * 6.95 + 14 for fn, _ in c["fns"]])  # the name column fits the longest name
    for i, (fn, what) in enumerate(c["fns"]):
        yy = ty + 27 + i * 18
        out.append(f'<text x="{x + 14}" y="{yy}" class="fn">{e(fn)}</text><text x="{x + 14 + nw}" y="{yy}" class="fw">{e(what)}</text>')
        if 14 + nw + len(what) * 6.1 > w - 10:
            print("  overflow:", c["title"], "·", fn, "·", what)
    if len(c["title"]) * 7.7 > w - 36:
        print("  long title:", c["title"])
    return out


def link(n, a, b, how="auto", sx=None, tx=None, pts=None):
    """Right-angle edge between two placed boxes. auto: straight when they share a row or a column; bus: down, across, down."""
    if pts:
        return (n, pts)
    ax0, ax1, ay0, ay1 = a["x"], a["x"] + a["w"], a["y"], a["y"] + a["h"]
    bx0, bx1, by0, by1 = b["x"], b["x"] + b["w"], b["y"], b["y"] + b["h"]
    if how == "bus":
        sx = sx if sx is not None else (ax0 + ax1) / 2
        tx = tx if tx is not None else (bx0 + bx1) / 2
        if ay1 <= by0:
            gy = ay1 + 26
            return (n, [(sx, ay1), (sx, gy), (tx, gy), (tx, by0)])
        gy = ay0 - 26
        return (n, [(sx, ay0), (sx, gy), (tx, gy), (tx, by1)])
    ox0, ox1 = max(ax0, bx0), min(ax1, bx1)
    if ox1 - ox0 > 30:
        x = (ox0 + ox1) / 2
        return (n, [(x, ay1), (x, by0)] if ay1 <= by0 else [(x, ay0), (x, by1)])
    oy0, oy1 = max(ay0, by0), min(ay1, by1)
    y = (oy0 + oy1) / 2
    return (n, [(ax1, y), (bx0, y)] if ax1 <= bx0 else [(ax0, y), (bx1, y)])


def side(n, a, b, cx, ya=None, yb=None):
    """Leave a by its side facing channel x=cx, run down or up the channel, enter b by its side facing cx."""
    ya = ya if ya is not None else a["y"] + a["h"] - 16
    yb = yb if yb is not None else b["y"] + 28
    xa = a["x"] if cx < a["x"] else a["x"] + a["w"]
    xb = b["x"] if cx < b["x"] else b["x"] + b["w"]
    return (n, [(xa, ya), (cx, ya), (cx, yb), (xb, yb)])


def draw_code(name, title, rows, edges_of, W=1120, extra_h=0):
    boxes, H = grid(rows)
    by = {b["title"]: b for b in boxes}
    edges = edges_of(by)
    parts = []
    for n, pts in edges:
        parts += edge(n, pts)
    for b in boxes:
        parts += code_box(b)
    write(name, W, H + extra_h, title, parts, code=True)


def write(name, W, H, title, parts, code=False):
    lx = W - 430
    legend = (f'<g transform="translate({lx},26)" class="leg">'
              f'<rect x="0" y="-9" width="14" height="12" rx="4" fill="#fff" stroke="{KOI}" stroke-width="1.8"/><text x="20" y="1">start here</text>'
              f'<rect x="88" y="-9" width="14" height="12" rx="4" fill="#fff" stroke="{INK}" stroke-width="1.2"/><text x="108" y="1">file</text>'
              f'<rect x="146" y="-9" width="14" height="12" rx="4" fill="{EXTF}" stroke="{EXTS}" stroke-dasharray="3 2"/><text x="166" y="1">elsewhere</text>'
              f'<circle cx="245" cy="-3" r="7" fill="{KOI}"/><text x="245" y="0.5" class="num" style="font-size:9px">1</text><text x="258" y="1">reading order</text></g>') if code else ""
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" font-family="{FONT}">
<title>{e(title)}</title>
<style>
.tag{{font-size:9.5px;letter-spacing:.8px;text-anchor:middle}}
.ttl{{font-size:15px;font-weight:600;text-anchor:middle}}
.dsc{{font-size:11.5px;text-anchor:middle}}
.num{{fill:#fff;font-size:11px;font-weight:700;text-anchor:middle}}
.bnd{{fill:{MIST};font-size:10.5px;font-weight:600;letter-spacing:1px}}
.leg text{{fill:{MIST};font-size:11px}}
.cf{{font-family:{MONO};font-size:12.5px;font-weight:700}}
.cn{{fill:{MIST};font-size:11.5px}}
.fn{{fill:{INK};font-family:{MONO};font-size:11.5px}}
.fw{{fill:{MIST};font-size:11.5px}}
.eh{{fill:#fff;font-family:{MONO};font-size:12.5px;font-weight:700}}
.ef{{fill:{INK};font-family:{MONO};font-size:11.5px}}
.et{{fill:{MIST};font-size:11px}}
.key{{fill:{KOI};font-size:9.5px;font-weight:700}}
.card{{fill:{INK};font-size:12px;font-weight:700}}
.rel{{fill:{MIST};font-size:11px;text-anchor:middle;paint-order:stroke;stroke:{PAPER};stroke-width:5px}}
</style>
<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="{LINE}"/></marker></defs>
<rect width="{W}" height="{H}" fill="{PAPER}"/>
<circle cx="32" cy="27" r="7" fill="{KOI}"/>
<text x="48" y="33" fill="{INK}" font-size="19" font-weight="600">{e(title)}</text>
{legend}
{chr(10).join(parts)}
</svg>
'''
    with open(os.path.join(HERE, name), "w") as f:
        f.write(svg)


X = lambda t: C  # noqa: E731 (readability alias unused)

# Screens
draw_code("code-screens.svg", "code · screens", [
    [C(0, "src/app/_layout.tsx", [("RootLayout", "fonts, theme, navigation"), ("notifications", "taps open a task")], "The shell every screen sits in"),
     C(1, "src/app/index.tsx", [("Home()", "the whole home screen"), ("onHeard / submit", "text → think() → apply"), ("useFocusEffect", "reload on return")], "Start here: 1,200 lines, one screen", core=True),
     C(2, "src/app/task/[id].tsx", [("Detail()", "one task: edit, sittings"), ("patch phrases", "“mai 3h chiều 90 phút”")], "Opened from any row or card")],
    [C(0, "components/nowcard.tsx", [("NowCard", "swipe: done or later"), ("Story · MovesPill", "what zen just did")], "The card at the top"),
     C(1, "components/day · week · month", [("Day · DayPull", "the path of the day"), ("Week · Month", "blocks and dots by kind")], "The three time views"),
     C(2, "components/hold.tsx · capture.tsx", [("Hold", "the mic button and wave"), ("TypeBar · PhotoView", "typing, photo, PDF")], "Capture surfaces → capture.md")],
    [C(0, "components/rhythm.tsx · atlas.tsx", [("Rhythm", "Mặt hồ: best hours"), ("Atlas", "learned tastes grid")], "Reads planner insights"),
     C(1, "src/lib (via Home)", [], "think · apply · sync · widgets · store", kind="ext"),
     C(2, "src/app/settings.tsx", [("Settings", "zen rules, school, stats"), ("settings-connect", "campus login")], "Also marks.tsx and fees.tsx")],
], lambda b: (lambda H_: [
    link(1, b["src/app/_layout.tsx"], H_),
    side(2, H_, b["components/nowcard.tsx"], 372, ya=H_["y"] + H_["h"] - 42),
    link(3, H_, b["components/day · week · month"]),
    side(4, H_, b["components/hold.tsx · capture.tsx"], 748, ya=H_["y"] + H_["h"] - 42),
    link(5, H_, b["src/app/task/[id].tsx"]),
    side(6, H_, b["components/rhythm.tsx · atlas.tsx"], 388, ya=H_["y"] + H_["h"] - 16),
    side(7, H_, b["src/app/settings.tsx"], 732, ya=H_["y"] + H_["h"] - 16),
])(b["src/app/index.tsx"]))

# Capture
draw_code("code-capture.svg", "code · capture", [
    [C(0, "components/hold.tsx", [("Hold", "press, hold, release"), ("wave", "follows your voice level")], "The mic button"),
     C(1, "src/lib/ears.ts", [("askMic", "permission once"), ("listenLive", "stream until release"), ("transcripts", "up to 5 guesses"), ("micReset", "always free the mic")], "Speech in, words out", core=True),
     C(2, "expo-speech-recognition", [], "OS recognizer, vi-VN, on device when installed", kind="ext")],
    [C(0, "src/lib/share.ts", [("sharedOf", "what was shared"), ("viaOf", "type, photo or PDF")], "From the share sheet"),
     C(1, "components/capture.tsx", [("TypeBar", "typing with hints"), ("PhotoView · Scan", "OCR sweep over a photo"), ("PdfView", "text page by page")], "Typing, photo, PDF")],
    [C(0, "expo OCR · PDF text", [], "On-device OCR and PDF text", kind="ext"),
     C(1, "src/app/index.tsx · submit", [("think(text, alts)", "hands text to NLU")], "Where every capture ends up"),
     C(2, "Understanding", [], "→ nlu.md", kind="ext")],
], lambda b: [
    link(1, b["components/hold.tsx"], b["src/lib/ears.ts"]),
    link(2, b["src/lib/ears.ts"], b["expo-speech-recognition"]),
    link(3, b["src/lib/share.ts"], b["components/capture.tsx"]),
    link(4, b["components/capture.tsx"], b["expo OCR · PDF text"], "bus", sx=430, tx=200),
    side(5, b["src/lib/ears.ts"], b["src/app/index.tsx · submit"], 740, yb=b["src/app/index.tsx · submit"]["y"] + 18),
    link(6, b["components/capture.tsx"], b["src/app/index.tsx · submit"]),
    (7, [(720, b["src/app/index.tsx · submit"]["y"] + 46), (760, b["src/app/index.tsx · submit"]["y"] + 46)]),
])

# Understanding: the reader path
draw_code("code-nlu.svg", "code · understanding: the reader", [
    [C(0, "src/app/index.tsx", [("submit", "text + alternatives")], "Capture hands over here", kind="ext"),
     C(1, "nlu/commands.ts", [("think", "every line makes a task")], "Start here: 30 lines", core=True),
     C(2, "nlu/intent.ts", [("splitOf", "commands vs new tasks"), ("commandOf", "verb + target task"), ("splitHeard", "speech split")], "Edits by voice")],
    [C(0, "nlu/reader/outline.ts", [("outline", "pasted lists, syllabi"), ("actionsOf", "leaves → creates")], "Lists read by their lines"),
     C(1, "nlu/adapt.ts", [("readActions", "reader → creates"), ("readFull", "pick read or readBest"), ("itemAction", "one item → one action")], "Reader output into tasks"),
     C(2, "nlu/reader/reader.ts", [("readBest", "best of 5 hypotheses"), ("read", "S0 → S6 for one text"), ("readScore", "how good a reading is")], "The pipeline driver", core=True)],
    [C(0, "reader/repair · telex · spoken", [("repair", "S0: clean, keep a char map"), ("decodeTyped", "telex/VNI slips")], "S0 repair"),
     C(1, "reader/segment · table · document", [("segment", "S1: lines and clauses"), ("tables, notices", "read by structure")], "S1 segment"),
     C(2, "reader/mentions · clocks", [("mentionsOf", "S2: dates, clocks, places"), ("holidays", "incl. lunar")], "S2 mentions")],
    [C(0, "reader/sizing.ts", [("sizeItems", "length and sittings")], "After assemble"),
     C(1, "reader/assemble.ts", [("clauseItems", "S4: clause → items"), ("titleOf", "the task's title"), ("resolveDate", "a date from mentions")], "S4–6 assemble (3,000 lines)"),
     C(2, "reader/roles · anchor · series", [("roleOf", "S3: deadline or start"), ("anchors", "before/after a task")], "S3 roles")],
    [C(0, "nlu/frame.ts · size.ts · kind.ts", [("frameOf", "verb, stakes, class"), ("sizeOf", "minutes by class"), ("kindOf", "kind from words")], "What kind of work"),
     C(1, "nlu/classify.ts · embed.ts", [("classify", "softmax over embed"), ("embed", "96-dim title vector")], "Meaning of a title"),
     C(2, "Learning", [], "applyLearnedItem · correctTitle → code-nlu-learning", kind="ext")],
], lambda b: [
    link(1, b["src/app/index.tsx"], b["nlu/commands.ts"]),
    link(2, b["nlu/commands.ts"], b["nlu/intent.ts"]),
    link(3, b["nlu/commands.ts"], b["nlu/adapt.ts"]),
    link(4, b["nlu/adapt.ts"], b["nlu/reader/reader.ts"]),
    link(5, b["nlu/reader/reader.ts"], b["reader/repair · telex · spoken"], "bus", sx=800, tx=200),
    link(6, b["reader/repair · telex · spoken"], b["reader/segment · table · document"]),
    link(7, b["reader/segment · table · document"], b["reader/mentions · clocks"]),
    link(8, b["reader/mentions · clocks"], b["reader/roles · anchor · series"]),
    link(9, b["reader/roles · anchor · series"], b["reader/assemble.ts"]),
    link(10, b["reader/assemble.ts"], b["reader/sizing.ts"]),
    link(11, b["reader/sizing.ts"], b["nlu/frame.ts · size.ts · kind.ts"]),
    link(12, b["nlu/frame.ts · size.ts · kind.ts"], b["nlu/classify.ts · embed.ts"]),
    link(13, b["reader/assemble.ts"], b["Learning"], "bus", sx=690, tx=920),
    link(14, b["src/app/index.tsx"], b["nlu/reader/outline.ts"]),
])

# Understanding: learning
draw_code("code-nlu-learning.svg", "code · understanding: how it learns from you", [
    [C(0, "src/lib/apply.ts · act()", [("edit branch", "which field you changed")], "You fix a task by hand", kind="ext"),
     C(1, "nlu/learn.ts · teaching", [("learnTitle", "word fixes, shorthand"), ("learnDuration", "your real minutes"), ("learnDeadline", "your usual lead"), ("learnLocation", "your places"), ("learnKind", "your kinds")], "Start here: one function per field", core=True),
     C(2, "kv “nlu.learn”", [("lex", "word → word rules"), ("rejected", "repairs you undid"), ("dur · due · dueGate", "ridge arms"), ("locs", "place arms"), ("samples", "last 160 tasks")], "NluLearned, one JSON document", kind="code")],
    [C(1, "nlu/learn.ts · features", [("nluFeatures", "14 numbers per title"), ("contextVec", "96-dim title + note"), ("phrasesOf", "salient words"), ("ensureSample", "one sample per task")], "How a task is described"),
     C(2, "nlu/learn.ts · ridge", [("updateRidge", "A += xxᵀ, b += r·x"), ("adjustRidgeB", "re-teach, don't double"), ("conservative", "mean minus doubt"), ("decayNlu", "45-day half-life")], "Bayesian ridge, like LinUCB")],
    [C(0, "reader/reader.ts · read()", [("opts.learned", "the memory, read-only")], "Every new reading", kind="ext"),
     C(1, "nlu/learn.ts · applying", [("applyLearnedItem", "length, due, place"), ("correctTitle", "active word rules"), ("learnedKindOf", "kind of alike tasks"), ("sampleSim", "who is alike")], "Turns memory into guesses", core=True),
     C(2, "nlu/adapt.ts", [("kindOf", "learned kind first")], "Uses learnedKindOf")],
], lambda b: [
    link(1, b["src/lib/apply.ts · act()"], b["nlu/learn.ts · teaching"]),
    link(2, b["nlu/learn.ts · teaching"], b["nlu/learn.ts · features"]),
    link(3, b["nlu/learn.ts · features"], b["nlu/learn.ts · ridge"]),
    link(4, b["nlu/learn.ts · teaching"], b["kv “nlu.learn”"]),
    link(5, b["reader/reader.ts · read()"], b["nlu/learn.ts · applying"]),
    side(6, b["nlu/learn.ts · applying"], b["nlu/learn.ts · ridge"], 740, ya=b["nlu/learn.ts · applying"]["y"] + 24, yb=b["nlu/learn.ts · ridge"]["y"] + b["nlu/learn.ts · ridge"]["h"] - 20),
    link(7, None, None, pts=[(720, b["nlu/adapt.ts"]["y"] + b["nlu/adapt.ts"]["h"] - 22), (760, b["nlu/adapt.ts"]["y"] + b["nlu/adapt.ts"]["h"] - 22)]),
])

# Apply
draw_code("code-apply.svg", "code · apply", [
    [C(0, "Screens · widgets · sync", [], "Who calls in", kind="ext"),
     C(1, "lib/apply.ts · entry points", [("apply(actions)", "creates and commands"), ("swipeDone · swipeLater", "the card"), ("retime · moveToDay", "drags"), ("ingest · replan", "sync and timetable"), ("keepSweep", "untouched = kept")], "Start here: every change enters", core=True),
     C(2, "Understanding", [], "think() → actions", kind="ext")],
    [C(0, "lib/apply.ts · act()", [("create · edit · done", "one action at a time"), ("w.log(event)", "placed, done, drag, …"), ("learn* hooks", "teach NLU on hand edits")], "What each action does"),
     C(1, "lib/apply.ts · transactRun", [("transact → serial", "one change at a time"), ("mutate(w)", "runs act()"), ("rippleScope", "how far to replan"), ("runPlan", "calls plan()")], "One transaction = one undo", core=True),
     C(2, "lib/apply.ts · stat()", [("learn(model, ev)", "teach the scheduler"), ("outcome → record", "anonymous stats row")], "Learning on every outcome")],
    [C(0, "Scheduler", [], "plan() → scheduler.md", kind="ext"),
     C(1, "lib/store.ts", [("putTasks · putEvents", "what changed"), ("saveModel · kvSet", "model and NLU memory")], "Persist, then widgets refresh"),
     C(2, "lib/reasons.ts · say.ts", [("reasonText", "why, in words"), ("narration", "the thinking lines")], "What zen says")],
], lambda b: [
    link(1, b["Screens · widgets · sync"], b["lib/apply.ts · entry points"]),
    link(2, b["Understanding"], b["lib/apply.ts · entry points"]),
    link(3, b["lib/apply.ts · entry points"], b["lib/apply.ts · transactRun"]),
    link(4, b["lib/apply.ts · transactRun"], b["lib/apply.ts · act()"]),
    link(5, b["lib/apply.ts · transactRun"], b["lib/apply.ts · stat()"]),
    link(6, b["lib/apply.ts · transactRun"], b["Scheduler"], "bus", sx=430, tx=200),
    link(7, b["lib/apply.ts · transactRun"], b["lib/store.ts"]),
    link(8, b["lib/apply.ts · transactRun"], b["lib/reasons.ts · say.ts"], "bus", sx=690, tx=920),
])

# Scheduler
draw_code("code-scheduler.svg", "code · scheduler", [
    [C(0, "lib/apply.ts · runPlan", [], "Asks for a plan", kind="ext"),
     C(1, "planner/policy.ts · plan()", [("plan", "entry, opts: window, only"), ("planOnce", "one full solve"), ("pulled · pinTo", "freed time, pins")], "Start here: 900 lines", core=True),
     C(2, "planner/split.ts · prep.ts", [("split", "sittings of half hours"), ("minSitting", "shortest worth doing"), ("preps", "exam prep by format")], "Cutting work")],
    [C(0, "planner/habits.ts", [("neighbors", "alike past titles"), ("effort", "real minutes"), ("peakHour", "your best hour"), ("slipOf", "how often it slips")], "Your history"),
     C(1, "planner/policy.ts · scoring", [("posteriorOf", "beliefs per hour"), ("primeBatch", "score all cells fast"), ("linUtil · linAll", "LinUCB per cell"), ("explorer", "one test a day")], "Sets up the solve"),
     C(2, "planner/features.ts", [("features", "31 numbers per slot"), ("energy · energyFn", "your energy curve"), ("simAt", "alike tasks near h")], "Describing a slot")],
    [C(0, "planner/linucb.ts", [], "→ linucb.md", kind="ext"),
     C(1, "planner/place.ts · solve()", [("cells", "15-min starts"), ("awake", "inside day bounds"), ("solve", "assign, ripple, audit")], "The solver", core=True),
     C(2, "planner/value.ts · zen.ts", [("startValue", "aim before the due"), ("moveCost", "don't move for free"), ("zenWeights", "rules your data backs")], "Other scores")],
    [C(0, "planner/model.ts", [("newModel · migrateModel", "saved state"), ("afterBuffer", "rest after class")], "The ~500 KB JSON"),
     C(1, "policy.ts · whyOf", [("explainDay/Time/Size", "candidates"), ("grounded", "only true reasons")], "Why this slot"),
     C(2, "insights.ts · mine.ts · atlas.ts", [("insights", "for Mặt hồ"), ("mine", "contrasts with odds")], "Findings")],
], lambda b: [
    link(1, b["lib/apply.ts · runPlan"], b["planner/policy.ts · plan()"]),
    link(2, b["planner/policy.ts · plan()"], b["planner/split.ts · prep.ts"]),
    link(3, b["planner/policy.ts · plan()"], b["planner/policy.ts · scoring"]),
    link(4, b["planner/policy.ts · scoring"], b["planner/habits.ts"]),
    link(5, b["planner/policy.ts · scoring"], b["planner/features.ts"]),
    link(6, b["planner/policy.ts · scoring"], b["planner/linucb.ts"], "bus", sx=430, tx=200),
    link(7, b["planner/policy.ts · scoring"], b["planner/place.ts · solve()"]),
    link(8, b["planner/place.ts · solve()"], b["planner/value.ts · zen.ts"]),
    link(9, b["planner/place.ts · solve()"], b["policy.ts · whyOf"]),
    link(10, b["planner/linucb.ts"], b["planner/model.ts"]),
    side(11, b["planner/model.ts"], b["insights.ts · mine.ts · atlas.ts"], 0, ya=0, yb=0) if False else
    (11, [(200, b["planner/model.ts"]["y"] + b["planner/model.ts"]["h"]), (200, b["planner/model.ts"]["y"] + b["planner/model.ts"]["h"] + 24), (920, b["planner/model.ts"]["y"] + b["planner/model.ts"]["h"] + 24), (920, b["insights.ts · mine.ts · atlas.ts"]["y"] + b["insights.ts · mine.ts · atlas.ts"]["h"])]),
], extra_h=10)

# LinUCB in code
draw_code("code-linucb.svg", "code · LinUCB, inference and update", [
    [C(0, "policy.ts · plan()", [], "Each plan starts here", kind="ext"),
     C(1, "linucb.ts · decayArms", [("decayArms", "fade toward the prior"), ("HALF_LIFE", "14 days")], "1. Forget a little"),
     C(2, "linucb.ts · prior", [("coldArms", "24 hour arms"), ("coldParts", "4 part arms"), ("curve · kindCurve", "default day shape")], "Before any evidence")],
    [C(0, "features.ts · features()", [("x[0..30]", "31 numbers per slot")], "2. Describe a slot"),
     C(1, "linucb.ts · posteriorOf", [("prepare", "θ = A⁻¹b per arm"), ("invert", "Gauss-Jordan, 31×31"), ("LAMBDA_PART", "+0.5 × part's θ")], "3. Beliefs per hour", core=True)],
    [C(0, "linucb.ts · primeBatch", [("mean = X·θ", "all cells at once"), ("q = xᵀA⁻¹x", "doubt per cell")], "4. Score many cells"),
     C(1, "linucb.ts · ucbAt · ucb", [("mean + α·√q", "α 0.12 or 0"), ("ucbAt", "patch “after” in O(1)")], "5. One cell's score", core=True),
     C(2, "place.ts · solve()", [], "Picks the best cells", kind="ext")],
    [C(0, "apply.ts · stat()", [], "An outcome happens", kind="ext"),
     C(1, "policy.ts · learn() · outcome()", [("rewards", "kept, done, later, drag"), ("early/late", "credit the right hour")], "6. Turn it into a reward", core=True),
     C(2, "policy.ts · teach → linucb.update", [("A += w·xxᵀ", "hour arm and part arm"), ("b += w·r·x", "same")], "7. Update")],
], lambda b: [
    link(1, b["policy.ts · plan()"], b["linucb.ts · decayArms"]),
    link(2, b["linucb.ts · decayArms"], b["linucb.ts · prior"]),
    link(3, b["linucb.ts · decayArms"], b["linucb.ts · posteriorOf"]),
    link(4, b["features.ts · features()"], b["linucb.ts · primeBatch"]),
    link(5, b["linucb.ts · posteriorOf"], b["linucb.ts · primeBatch"], "bus", sx=430, tx=300),
    link(6, b["linucb.ts · primeBatch"], b["linucb.ts · ucbAt · ucb"]),
    link(7, b["linucb.ts · ucbAt · ucb"], b["place.ts · solve()"]),
    link(8, b["apply.ts · stat()"], b["policy.ts · learn() · outcome()"]),
    link(9, b["policy.ts · learn() · outcome()"], b["policy.ts · teach → linucb.update"]),
])

# Store
draw_code("code-store.svg", "code · store", [
    [C(1, "apply · sync · widgets · stats", [], "Everyone reads and writes here", kind="ext")],
    [C(0, "store.ts · tasks", [("allTasks", "cached, copied out"), ("putTasks", "upsert, refresh widgets"), ("removeTasks", "hard delete")], "The tasks table"),
     C(1, "lib/store.ts · open()", [("open", "one lazy SQLite handle"), ("migrateVecs", "re-embed old vectors")], "Start here: 215 lines", core=True),
     C(2, "store.ts · events", [("allEvents · putEvents", "the history"), ("keptPlaced", "for the keep sweep")], "The events table")],
    [C(0, "store.ts · model", [("loadModel", "planner JSON"), ("saveModel", "only when it changed")], "The model table"),
     C(1, "store.ts · kv", [("kvGet · kvSet", "small named values")], "nlu.learn, stats.queue, sync.*, …"),
     C(2, "store.ts · backup", [("exportAll · importAll", "move to a new phone"), ("resetAll", "start over")], "Whole database")],
    [C(1, "zen.db (expo-sqlite, WAL)", [], "tasks · events · model · kv → erd.svg", kind="ext")],
], lambda b: [
    link(1, b["apply · sync · widgets · stats"], b["lib/store.ts · open()"]),
    link(2, b["lib/store.ts · open()"], b["store.ts · tasks"]),
    link(3, b["lib/store.ts · open()"], b["store.ts · events"]),
    link(4, b["lib/store.ts · open()"], b["store.ts · model"], "bus", sx=430, tx=200),
    link(5, b["lib/store.ts · open()"], b["store.ts · kv"]),
    link(6, b["lib/store.ts · open()"], b["store.ts · backup"], "bus", sx=690, tx=920),
    link(7, b["store.ts · kv"], b["zen.db (expo-sqlite, WAL)"]),
])

# Calendar sync
draw_code("code-sync.svg", "code · calendar sync", [
    [C(0, "Home · settings", [], "Connect, sync now, foreground", kind="ext"),
     C(1, "server/campus.ts · triggers", [("onForeground · inBackground", "app open, OS"), ("syncNow · connect", "by hand"), ("disconnect", "drops jobs, data")], "Start here", core=True),
     C(2, "dlu/background.ts", [("registerBackgroundSync", "periodic OS task")], "Runs the same code locked")],
    [C(0, "dlu/season.ts", [("resolveTerm", "now + 2 weeks"), ("examMonth · termMondays", "when to ask")], "Calendar math, UTC+7"),
     C(1, "server/campus.ts · schedule()", [("schedule · refresh", "which parts are due"), ("jobsFor", "part → jobs"), ("drain", "run the queue")], "What to fetch"),
     C(2, "zen/lib/queue.ts", [("enqueue", "dedup by key"), ("work · nextDue", "one at a time, retry"), ("dropWhere", "cancel a source")], "Survives restarts")],
    [C(0, "dlu/creds.ts", [("loadCreds · saveCreds", "Keychain / Keystore"), ("forget", "sign out")], "Logins"),
     C(1, "server/campus.ts · run(job)", [("run", "fetch → write → fold"), ("acc.digest", "what changed")], "One job", core=True),
     C(2, "dlu/client.ts", [("fetchWeek · fetchExams", "portal"), ("fetchLms", "Moodle months"), ("fetchMarks · fetchFees", "portal"), ("withPortal · withLms", "sign in, retry")], "Network")],
    [C(0, "ingestion/sync-digest.ts", [("digestNotifications", "notices")], "What changed"),
     C(1, "server/campus.ts · writes", [("rekeyMoved · tickSubmitted", "moved, handed in"), ("retire", "gone at school"), ("upsertAll", "session-writer")], "Blocks into sessions", core=True),
     C(2, "dlu/parse/", [("parseTimetable · parseExams", "portal.ts"), ("parseMonthlyView", "lms.ts"), ("parseMarks", "student.ts"), ("period-map · external-key", "tiết, ids")], "Payload to blocks")],
], lambda b: [
    link(1, b["Home · settings"], b["server/campus.ts · triggers"]),
    link(2, b["dlu/background.ts"], b["server/campus.ts · triggers"]),
    link(3, b["server/campus.ts · triggers"], b["server/campus.ts · schedule()"]),
    link(4, b["server/campus.ts · schedule()"], b["dlu/season.ts"]),
    link(5, b["server/campus.ts · schedule()"], b["zen/lib/queue.ts"]),
    link(6, b["zen/lib/queue.ts"], b["server/campus.ts · run(job)"], "bus", sx=820, tx=690),
    link(7, b["server/campus.ts · run(job)"], b["dlu/creds.ts"]),
    link(8, b["server/campus.ts · run(job)"], b["dlu/client.ts"]),
    link(9, b["dlu/client.ts"], b["dlu/parse/"]),
    link(10, b["dlu/parse/"], b["server/campus.ts · writes"]),
    link(11, b["server/campus.ts · writes"], b["ingestion/sync-digest.ts"]),
])

# Outputs
draw_code("code-outputs.svg", "code · outputs", [
    [C(1, "apply · sync · store writes", [], "After every change and every sync", kind="ext")],
    [C(0, "lib/reminders.ts · nudges.ts", [("pushReminders", "next starts, learned lead"), ("learnedLead", "how early you open"), ("pushNudges", "overdue actions")], "Notifications"),
     C(1, "lib/widgets.ts", [("pushWidgets", "debounced push"), ("listenWidgets", "taps from widgets")], "Start here", core=True),
     C(2, "lib/stats.ts", [("record", "queue a row"), ("flush", "send every 6 hours")], "→ analytics.md")],
    [C(0, "expo-notifications", [], "OS notifications", kind="ext"),
     C(1, "widgets/build.ts", [("widgetData", "per widget"), ("instants · slim", "timeline entries")], "What each widget shows"),
     C(2, "Stats sink", [], "Cloudflare", kind="ext")],
    [C(1, "widgets/Zen*.ios.tsx · *.android.tsx", [("ZenNext · ZenToday", "next, today"), ("ZenTalk · ZenScan", "jump to capture"), ("ZenExam · ZenLock", "countdown, lock screen")], "The widget views (expo-widgets)")],
], lambda b: [
    link(1, b["apply · sync · store writes"], b["lib/widgets.ts"]),
    link(2, b["apply · sync · store writes"], b["lib/reminders.ts · nudges.ts"], "bus", sx=430, tx=200),
    link(3, b["apply · sync · store writes"], b["lib/stats.ts"], "bus", sx=690, tx=920),
    link(4, b["lib/reminders.ts · nudges.ts"], b["expo-notifications"]),
    link(5, b["lib/widgets.ts"], b["widgets/build.ts"]),
    link(6, b["widgets/build.ts"], b["widgets/Zen*.ios.tsx · *.android.tsx"]),
    side(7, b["widgets/Zen*.ios.tsx · *.android.tsx"], b["lib/widgets.ts"], 380, ya=b["widgets/Zen*.ios.tsx · *.android.tsx"]["y"] + 28, yb=b["lib/widgets.ts"]["y"] + b["lib/widgets.ts"]["h"] - 18),
    link(8, b["lib/stats.ts"], b["Stats sink"]),
])

# Analytics
draw_code("code-analytics.svg", "code · analytics", [
    [C(0, "lib/apply.ts · stat()", [], "An outcome happens", kind="ext"),
     C(1, "lib/stats.ts", [("record", "queue a row, no text"), ("installId", "random, per install"), ("forget", "undo drops rows")], "Start here", core=True),
     C(2, "settings.tsx", [("setOptOut", "the stats switch")], "You can turn it off", kind="ext")],
    [C(0, "kv “stats.queue”", [], "Rows wait here", kind="ext"),
     C(1, "lib/sync.ts · onForeground", [("stats.flush", "at most every 6 hours")], "When rows leave")],
    [C(0, "D1 · rows", [], "UNIQUE(install, at, policy, arm, kind)", kind="ext"),
     C(1, "sink/src/index.ts", [("POST /e", "≤ 1 MB, insert or ignore"), ("GET /stats", "cached 5 min"), ("GET /", "the dashboard")], "The Worker", core=True),
     C(2, "sink/src/core.ts", [("validateBatch · validateRow", "shape checks"), ("aggregate", "by policy, kind"), ("bootstrapCI", "error bars")], "Pure logic, tested")],
    [C(0, "sink/export.ts", [("npm run export", "NDJSON for replay")], "Offline tuning"),
     C(1, "sink/src/page.ts", [("page", "inline SVG charts")], "Light and dark")],
], lambda b: [
    link(1, b["lib/apply.ts · stat()"], b["lib/stats.ts"]),
    link(2, b["settings.tsx"], b["lib/stats.ts"]),
    link(3, b["lib/stats.ts"], b["kv “stats.queue”"], "bus", sx=430, tx=200),
    link(4, b["lib/stats.ts"], b["lib/sync.ts · onForeground"], "auto"),
    link(5, b["lib/sync.ts · onForeground"], b["sink/src/index.ts"]),
    link(6, b["sink/src/index.ts"], b["sink/src/core.ts"]),
    link(7, b["sink/src/index.ts"], b["D1 · rows"]),
    link(8, b["sink/src/index.ts"], b["sink/src/page.ts"]),
    link(9, b["D1 · rows"], b["sink/export.ts"]),
])

# LinUCB, in plain words: one loop
draw("linucb-loop.svg", 1000, 470, "LinUCB · the loop", [], [
    B(40, 90, 270, 120, "1 · Describe the slot", "context x", "31 numbers: weekend? how busy?|due soon? which kind? right after|class? your energy? weekday?"),
    B(365, 90, 270, 120, "2 · Each hour's belief", "θ = A⁻¹ b", "24 hours, each with its own|A (evidence) and b (rewards);|parts of the day lend a hand", core=True),
    B(690, 90, 270, 120, "3 · Score the slot", "θ·x + α·√(xᵀA⁻¹x)", "Expected fit, plus a curiosity|bonus for one test a day;|the solver picks the best"),
    B(690, 290, 270, 120, "4 · You act", "outcome", "Kept, done, “later”, dragged|away, deleted. Or nothing:|a passed slot you finished"),
    B(365, 290, 270, 120, "5 · Reward", "r", "kept +0.25 · done +0.5|later −0.5 (×2 if quick)|delete −0.2 · drag −1 / +0.5"),
    B(40, 290, 270, 120, "6 · Learn", "A += x·xᵀ · b += r·x", "On that hour and its part;|everything fades toward the|prior with a 14-day half-life", core=True),
], [
    (1, [(310, 150), (365, 150)]),
    (2, [(635, 150), (690, 150)]),
    (3, [(825, 210), (825, 290)]),
    (4, [(690, 350), (635, 350)]),
    (5, [(365, 350), (310, 350)]),
    (6, [(175, 290), (175, 250), (500, 250), (500, 210)]),
])

# ERD
def entity(x, y, w, name, rows, where="", ext=False):
    h = 36 + 19 * len(rows) + 10
    head = EXTS if ext else INK
    out = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{EXTF if ext else "#fff"}" stroke="{head}" stroke-width="1.3"{" stroke-dasharray=\"5 4\"" if ext else ""}/>',
           f'<path d="M{x},{y + 12} a12,12 0 0 1 12,-12 h{w - 24} a12,12 0 0 1 12,12 v20 h-{w} z" fill="{head}"/>',
           f'<text x="{x + 14}" y="{y + 21}" class="eh">{e(name)}</text>']
    if where:
        out.append(f'<text x="{x + w - 12}" y="{y + 21}" class="et" fill="#dfe3ea" text-anchor="end" style="fill:#dfe3ea">{e(where)}</text>')
    nw = max(len(r[0]) for r in rows) * 6.95 + 40
    for i, (f, t, k) in enumerate(rows):
        yy = y + 52 + i * 19
        if k:
            out.append(f'<text x="{x + 12}" y="{yy}" class="key">{k}</text>')
        out.append(f'<text x="{x + 36}" y="{yy}" class="ef">{e(f)}</text><text x="{x + nw}" y="{yy}" class="et">{e(t)}</text>')
    return out, dict(x=x, y=y, w=w, h=h)


def rel(pts, a_card, b_card, label):
    out = [f'<path d="M{" L".join(f"{px},{py}" for px, py in pts)}" fill="none" stroke="{LINE}" stroke-width="1.6"/>']
    (x0, y0), (x1, y1) = pts[0], pts[1]
    (xn, yn), (xm, ym) = pts[-1], pts[-2]
    def mark(px, py, qx, qy, c):
        dx, dy = (qx - px), (qy - py)
        L = max(abs(dx), abs(dy)) or 1
        tx, ty = px + dx / L * 14, py + dy / L * 14
        ox, oy = (8, -6) if dy == 0 else (8, 4)
        return f'<text x="{tx + ox}" y="{ty + oy}" class="card">{c}</text>'
    out.append(mark(x0, y0, x1, y1, a_card))
    out.append(mark(xn, yn, xm, ym, b_card))
    segs = list(zip(pts, pts[1:]))
    (ax, ay), (bx, by) = max(segs, key=lambda s: abs(s[1][0] - s[0][0]) + abs(s[1][1] - s[0][1]))
    out.append(f'<text x="{(ax + bx) / 2}" y="{(ay + by) / 2 + 4}" class="rel">{e(label)}</text>')
    return out


def draw_erd():
    parts, W, H = [], 1200, 900
    parts += boundary(20, 100, 1110, 560, "zen.db · sqlite on the phone")
    parts += boundary(400, 690, 730, 195, "cloudflare d1 · the stats sink")
    P = {}
    for key, args in {
        "tasks": (40, 140, 330, "tasks", [("id", "text", "PK"), ("title", "text", ""), ("vec", "blob · 96 floats", ""), ("kind", "study, work, errand, …", ""),
                  ("effort", "minutes", ""), ("deadline · notBefore", "epoch ms", ""), ("rrule", "repeat rule", ""), ("start · end", "placed time", ""),
                  ("doneAt", "epoch ms", ""), ("meta", "JSON: the rest of Task", ""), ("  parentId", "→ tasks.id (sitting)", "FK"), ("  forId", "→ tasks.id (prep)", "FK"),
                  ("  source · upstreamKey", "user or dlu, sync key", ""), ("  fixed · pinned", "never moved", "")]),
        "events": (440, 140, 300, "events", [("id", "text", "PK"), ("taskId", "→ tasks.id", "FK"), ("type", "placed kept done drag later delete edit", ""), ("at", "epoch ms", ""), ("data", "JSON: drag times, arm, x", "")]),
        "model": (440, 330, 300, "model", [("key", "'planner'", "PK"), ("json", "→ Model document", "")]),
        "kv": (440, 450, 300, "kv", [("key", "text", "PK"), ("value", "text or JSON", ""), ("", "nlu.learn · stats.queue · stats.install", ""), ("", "sync.* · marks · fees.* · moves · warn", ""), ("", "zen.rules · areas · theme · …", "")]),
        "Model": (790, 140, 320, "Model (JSON)", [("arms[24]", "A, b per hour", ""), ("parts[4]", "per part of day", ""), ("placed{taskId}", "arm, x, start, why", "FK"),
                  ("hist · efforts", "alike-title memory", ""), ("doneHours · moved", "where you work", ""), ("slip · lead", "habits", ""), ("rules · hyps", "what you told zen", "")]),
        "Nlu": (790, 400, 320, "NluLearned (JSON)", [("lex{from}", "word → word rules", ""), ("rejected", "undone repairs", ""), ("dur · due · dueGate", "ridge arms", ""),
                ("locs{label}", "place arms", ""), ("samples[≤160]", "taskId, vec, minutes…", "FK")]),
        "rows": (440, 730, 300, "rows", [("id", "integer", "PK"), ("install · at · policy", "unique with arm, kind", "UQ"), ("arm · kind", "hour, task kind", ""), ("x · theta", "JSON numbers", ""), ("reward · zero_edit", "outcome", "")]),
        "creds": (40, 730, 330, "Secure store (not in zen.db)", [("portal · lms", "user, password", ""), ("tokens · session", "short-lived", ""), ("", "Keychain / Keystore, on the phone", "")], ),
    }.items():
        ext = key == "creds"
        out, P[key] = entity(*args, ext=ext)
        parts += out
    t, ev, mo, kv, M, N, r = P["tasks"], P["events"], P["model"], P["kv"], P["Model"], P["Nlu"], P["rows"]
    y = ev["y"] + 40
    parts += rel([(t["x"] + t["w"], y), (ev["x"], y)], "1", "N", "has history")
    y = mo["y"] + 45
    parts += rel([(mo["x"] + mo["w"], y), (M["x"], y)], "1", "1", "json")
    y = N["y"] + 45
    parts += rel([(kv["x"] + kv["w"], y), (N["x"], y)], "1", "1", "nlu.learn")
    parts += rel([(t["x"] + 250, t["y"]), (t["x"] + 250, 80), (M["x"] + 270, 80), (M["x"] + 270, M["y"])], "1", "0..1", "placement of a task (placed{taskId})")
    parts += rel([(t["x"] + 290, t["y"]), (t["x"] + 290, 64), (W - 40, 64), (W - 40, N["y"] + 140), (N["x"] + N["w"], N["y"] + 140)], "1", "N", "NLU samples")
    parts += rel([(kv["x"] + 250, kv["y"] + kv["h"]), (kv["x"] + 250, r["y"])], "N", "N", "stats.queue rows, sent every 6 hours")
    write("erd.svg", W, H, "zen · data (ERD)", parts)


draw_erd()

# ───────────── The proving ground: simulation, benchmarks, evals ─────────────
draw("eval.svg", 1000, 640, "zen · proving ground", [(20, 60, 960, 570, "dev only · never ships in the app")], [
    B(40, 90, 260, 100, "Personas", "synthetic users", "Night owl, crammer, early bird,|student, chaotic, … each with|habits and moods", "ext"),
    B(370, 90, 260, 100, "Scheduler bench", "simulation", "Runs the real planner for weeks|of a persona's life; paired gates|against a saved baseline", core=True),
    B(700, 90, 260, 100, "Scheduler", "real code", "plan() and learn()", "ext"),
    B(40, 230, 260, 100, "Golden cases", "1,500 lines", "Reader, commands, probes,|blends; plus hard cases|and must-not-read texts", "ext"),
    B(370, 230, 260, 100, "Reader eval", "scorecard", "Pass rates by family, typo/OCR/|ASR mutations, speed budget,|no-regression gate", core=True),
    B(700, 230, 260, 100, "Understanding", "real code", "read() and think()", "ext"),
    B(40, 370, 260, 100, "Word lists and a teacher", "outside data", "Viet74K, word frequencies,|English 10k, multilingual e5", "ext"),
    B(370, 370, 260, 100, "Model build", "offline training", "Distil the teacher into a|96-dim int8 table; train the|kind classifier", core=True),
    B(700, 370, 260, 100, "embed.json · heads.json", "shipped files", "What the app loads", "db"),
    B(40, 510, 260, 100, "Recordings", "your device", "Clips with what you said|and the task you meant", "ext"),
    B(370, 510, 260, 100, "Speech bench", "scoring", "Word error rate and whether|the right task came out"),
    B(700, 510, 260, 100, "Baselines", "json in the repo", "What “no worse than before”|is measured against", "db"),
], [
    (1, [(300, 140), (370, 140)]),
    (2, [(630, 140), (700, 140)]),
    (3, [(300, 280), (370, 280)]),
    (4, [(630, 280), (700, 280)]),
    (5, [(300, 420), (370, 420)]),
    (6, [(630, 420), (700, 420)]),
    (7, [(300, 560), (370, 560)]),
    (8, [(630, 560), (700, 560)]),
])
# the bench and the reader eval also read and write the baselines: said in eval.md, not drawn, so no arrow crosses a row

draw_code("code-bench.svg", "code · scheduler bench and simulator", [
    [C(0, "bench/personas.ts", [("PERSONAS", "8 synthetic users"), ("NEUTRAL", "no traits at all"), ("traits", "wake, opens, pref, spread")], "Who is being simulated"),
     C(1, "bench/bench.test.ts", [("per persona", "one test, many seeds"), ("gateFails", "fail on a paired drop"), ("BENCH_WRITE=1", "rewrite the baseline")], "Start here: pnpm bench", core=True),
     C(2, "bench/focus.ts · focus.test.ts", [("FOCUS", "one trait per scenario"), ("doubt, missed, parts…", "its own metric")], "Isolated checks")],
    [C(0, "bench/rng.ts", [("rng", "seeded, repeatable"), ("gauss", "normal noise")], "Same seed, same run"),
     C(1, "bench/sim.ts · run()", [("opens", "the planner runs per open"), ("replies", "keep, tick, drag, later"), ("days", "weeks of a life")], "Drives the real planner", core=True),
     C(2, "planner · plan() · learn()", [], "The code under test", kind="ext")],
    [C(0, "bench/score.ts", [("keptRate", "kept without a change"), ("score", "lates, drags, balance…")], "The metrics"),
     C(1, "bench/stats.ts", [("summarize", "per seed rows"), ("paired", "after minus before"), ("gateFails", "how much drop is too much")], "Fair comparison"),
     C(2, "baseline.json · focus.baseline.json", [], "Saved per seed", kind="ext")],
    [C(0, "planner/sim.ts", [("simulate", "30 days, 3 policies"), ("report", "the ADR-0001 table")], "The original one-shot comparison")],
], lambda b: [
    link(1, b["bench/bench.test.ts"], b["bench/personas.ts"]),
    link(2, b["bench/bench.test.ts"], b["bench/sim.ts · run()"]),
    link(3, b["bench/sim.ts · run()"], b["bench/rng.ts"]),
    link(4, b["bench/sim.ts · run()"], b["planner · plan() · learn()"]),
    link(5, b["bench/sim.ts · run()"], b["bench/score.ts"], "bus", sx=430, tx=200),
    link(6, b["bench/score.ts"], b["bench/stats.ts"]),
    link(7, b["bench/stats.ts"], b["baseline.json · focus.baseline.json"]),
    link(8, b["bench/focus.ts · focus.test.ts"], b["bench/sim.ts · run()"], "bus", sx=820, tx=690),
])

draw_code("code-eval.svg", "code · reader eval", [
    [C(0, "eval/golden/*.jsonl", [("reader.jsonl", "952 read cases"), ("commands.jsonl", "299 command lines"), ("probes · blends", "255 more"), ("baseline.json", "what passed before")], "The answers, one per line", kind="ext"),
     C(1, "eval/run.ts", [("loadCases", "parse the jsonl"), ("runCase", "read() one case"), ("matches", "compare to expected"), ("held", "phases that must pass")], "Start here: the runner", core=True),
     C(2, "reader · read() · readBest()", [], "The code under test", kind="ext")],
    [C(0, "eval/*.spec.ts", [("golden · gate", "pass, no regression"), ("mutate", "noise families"), ("negatives · collisions", "must not read"), ("property · speed", "invariants, time")], "What `pnpm test` runs"),
     C(1, "eval/metrics.ts", [("metrics", "rates by source, family"), ("scorecard", "what pnpm eval prints"), ("write/readBaseline", "pnpm eval:write")], "The scorecard", core=True),
     C(2, "eval/hard.ts · hard-score.ts", [("EVAL_CASES", "hard real-world texts"), ("scoreResult", "partial credit")], "Hard cases")],
    [C(0, "eval/mutate.ts", [("FAMILIES", "typo, OCR, ASR, …"), ("mutate", "seeded rewrite"), ("score", "clean vs noisy")], "Robustness"),
     C(1, "eval/cmdscore.ts", [("commandScore", "clean vs typo lines"), ("passes", "per line")], "Edits by voice"),
     C(2, "nlu/commands.ts · think()", [], "Commands under test", kind="ext")],
    [C(0, "eval/mine.ts", [("mine", "dev log → candidates")], "New cases from real use")],
], lambda b: [
    link(1, b["eval/golden/*.jsonl"], b["eval/run.ts"]),
    link(2, b["eval/run.ts"], b["reader · read() · readBest()"]),
    link(3, b["eval/*.spec.ts"], b["eval/metrics.ts"]),
    link(4, b["eval/metrics.ts"], b["eval/run.ts"]),
    link(5, b["eval/metrics.ts"], b["eval/hard.ts · hard-score.ts"]),
    link(6, b["eval/metrics.ts"], b["eval/mutate.ts"], "bus", sx=430, tx=200),
    link(7, b["eval/metrics.ts"], b["eval/cmdscore.ts"]),
    link(8, b["eval/cmdscore.ts"], b["nlu/commands.ts · think()"]),
])

draw_code("code-embed.svg", "code · model build and speech bench", [
    [C(0, "Word lists", [], "Viet74K, word frequencies, English 10k", kind="ext"),
     C(1, "scripts/embed/build_vocab.py", [("vocab.json", "18k folded keys"), ("teacher.npy", "e5 vector per key")], "Start here: README.md", core=True),
     C(2, "multilingual-e5-small", [], "The teacher, 384 dims", kind="ext")],
    [C(0, "scripts/embed/build_model.py", [("PCA → 96", "58% of the variance"), ("SIF weights", "rare words count more"), ("int8 + trigrams", "small, handles new words")], "Distil", core=True),
     C(1, "scripts/embed/gen.ts · noise.ts", [("gen", "training phrasings"), ("typo · noised", "variants")], "Training titles"),
     C(2, "scripts/embed/features.ts", [("embed()", "the runtime one")], "Titles to vectors")],
    [C(0, "src/lib/nlu/model/embed.json", [], "2.85 MB, loaded by embed.ts", kind="ext"),
     C(1, "scripts/embed/train_heads.py", [("softmax", "31 classes + none"), ("threshold", "≥ 90% precision")], "The kind classifier", core=True),
     C(2, "src/lib/nlu/model/heads.json", [], "34 KB, loaded by classify.ts", kind="ext")],
    [C(0, "scripts/stt-bench/score.ts", [("edits", "word errors"), ("matches", "the task came out right"), ("score", "per engine")], "Speech bench"),
     C(1, "manifest.json · run.json", [], "Clips recorded on the device", kind="ext")],
], lambda b: [
    link(1, b["Word lists"], b["scripts/embed/build_vocab.py"]),
    link(2, b["multilingual-e5-small"], b["scripts/embed/build_vocab.py"]),
    link(3, b["scripts/embed/build_vocab.py"], b["scripts/embed/build_model.py"], "bus", sx=430, tx=200),
    link(4, b["scripts/embed/build_model.py"], b["src/lib/nlu/model/embed.json"]),
    link(5, b["scripts/embed/gen.ts · noise.ts"], b["scripts/embed/features.ts"]),
    link(6, b["scripts/embed/features.ts"], b["scripts/embed/train_heads.py"], "bus", sx=820, tx=690),
    link(7, b["scripts/embed/train_heads.py"], b["src/lib/nlu/model/heads.json"]),
    link(8, b["manifest.json · run.json"], b["scripts/stt-bench/score.ts"]),
])

# ───────────── The 24-hour kernels, plotted from the same formulas as the code ─────────────
import math

cdist = lambda a, b: min(abs(a - b) % 24, 24 - abs(a - b) % 24)  # features.ts cdist: the day is a circle


def panel(x, y, w, h, title, sub, series, lo, hi, marks=()):
    out = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="#fff" stroke="#e6e3dc"/>',
           f'<text x="{x + 16}" y="{y + 24}" fill="{INK}" font-size="14" font-weight="600">{e(title)}</text>',
           f'<text x="{x + 16}" y="{y + 42}" fill="{MIST}" font-size="11.5">{e(sub)}</text>']
    px0, px1, py0, py1 = x + 36, x + w - 16, y + h - 30, y + 58
    X = lambda t: px0 + (px1 - px0) * t / 24
    Y = lambda v: py0 - (py0 - py1) * (v - lo) / (hi - lo)
    for t in (0, 6, 12, 18, 24):
        out.append(f'<line x1="{X(t)}" y1="{py1}" x2="{X(t)}" y2="{py0}" stroke="#f0eee8"/>')
        out.append(f'<text x="{X(t)}" y="{py0 + 16}" fill="{MIST}" font-size="10.5" text-anchor="middle">{t:02d}:00</text>')
    if lo < 0 < hi:
        out.append(f'<line x1="{px0}" y1="{Y(0)}" x2="{px1}" y2="{Y(0)}" stroke="#c9c5bb"/>')
    for t, label in marks:
        out.append(f'<line x1="{X(t)}" y1="{py1}" x2="{X(t)}" y2="{py0}" stroke="{KOI}" stroke-dasharray="2 3"/>'
                   f'<text x="{X(t) + 4}" y="{py1 + 10}" fill="{KOI}" font-size="10.5">{e(label)}</text>')
    for f, color, dash, name, lx, *disc in series:
        ts = list(range(24)) if disc else [i / 4 for i in range(97)]  # discrete: one value per hour arm
        pts = " ".join(f"{X(t):.1f},{Y(f(t)):.1f}" for t in ts)
        if disc:
            out += [f'<circle cx="{X(t):.1f}" cy="{Y(f(t)):.1f}" r="2.6" fill="{color}"/>' for t in ts]
        out.append(f'<polyline points="{pts}" fill="none" stroke="{color}" stroke-width="2"{" stroke-dasharray=\"5 4\"" if dash else ""}/>')
        if name:
            out.append(f'<text x="{X(lx)}" y="{y + 24}" fill="{color}" font-size="11.5" font-weight="600" text-anchor="end">{e(name)}</text>')
    return out


def draw_kernels():
    bumps = lambda h: 0.5 * max(math.exp(-((h - 10) ** 2) / 18), math.exp(-((h - 16) ** 2) / 18)) - 0.1
    dip = lambda h: 0.15 if 11.5 <= h < 12.5 else 0.1 if 17.5 <= h < 18.5 else 0
    g = lambda h, c, s=6: math.exp(-((h - c) ** 2) / s)
    done = [9, 9.5, 10, 21.5, 23.5, 0.5]  # an example week: mornings and late nights, two of them across midnight
    dens = lambda h: sum(math.exp(-(cdist(x, h) ** 2) / (2 * 1.5 ** 2)) for x in done)
    top = max(dens(t / 2) for t in range(48))
    nb = [(1.0, 20, 1), (0.8, 14, -1), (0.6, 21, 1)]  # (weight, hour, reward) of alike past tasks
    sim = lambda h: sum(w * math.exp(-(cdist(hr, h) ** 2) / 2) * r for w, hr, r in nb) / sum(w for w, _, _ in nb)
    k = lambda a, c, s=0.75: math.exp(-(cdist(a, c) ** 2) / (2 * s * s))
    parts = []
    parts += panel(40, 70, 540, 230, "1 · The prior, per hour arm", "linucb.ts curve, kindCurve · before any evidence",
                   [(lambda h: bumps(h) - (0.15 if h == 12 else 0.1 if h == 18 else 0), INK, False, "every task (bias)", 18.5, 1), (lambda h: 0.3 * max(g(h, 7), g(h, 17)), KOI, True, "+ exercise", 24, 1)], -0.25, 0.5)
    parts += panel(600, 70, 540, 230, "2 · Energy", "features.ts energy (σ 3 h, the planner) and energyFn (σ 1.5 h, Mặt hồ)",
                   [(lambda h: math.exp(-(cdist(h, 10) ** 2) / 18), INK, False, "planner", 19.5), (lambda h: dens(h) / top, KOI, False, "Mặt hồ", 24)], 0, 1.05,
                   marks=[(10, "your peak")])
    parts += panel(40, 320, 540, 230, "3 · Similar tasks near this hour", "features.ts simAt (σ 1 h) · alike titles' rewards, by hour",
                   [(sim, INK, False, "", 0)], -0.6, 0.8, marks=[(14, "pushed off"), (20, "done"), (21, "")])
    parts += panel(600, 320, 540, 230, "4 · A drag teaches the hours around it", "policy.ts kernel (σ 0.75 h, ×3) · 14:00 → 21:00",
                   [(lambda h: -3 * k(h, 14) + 1.5 * k(h, 21), INK, False, "", 0)], -3.3, 1.8, marks=[(14, "from"), (21, "to")])
    parts.append(f'<text x="40" y="582" fill="{MIST}" font-size="12">Every distance is measured on a 24-hour circle (cdist), so 23:30 and 00:30 are one hour apart: see the two late-night ticks in panel 2.</text>')
    write("kernels.svg", 1180, 600, "zen · the 24-hour kernels", parts)


draw_kernels()
