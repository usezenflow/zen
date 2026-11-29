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
        out.append(f'<text x="{cx}" y="{ty}" class="tag" fill="{sub}">{e(b["tag"].upper())}</text>')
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
    B(390, 100, 220, 90, "Screens", "src/app", "Now card, day, week, month,|Mặt hồ, task, settings"),
    B(60, 250, 210, 90, "Capture", "ears · share · ocr", "Voice, typing, share sheet,|photo and PDF text"),
    B(390, 250, 220, 90, "Understanding", "src/lib/nlu", "Words to tasks, no model|runtime → nlu.md", core=True),
    B(730, 250, 210, 90, "Calendar sync", "lib/dlu · lib/sync", "Fixed blocks from outside|→ sync.md"),
    B(390, 400, 220, 90, "Apply", "src/lib/apply.ts", "One door for every change:|replan, record, narrate", core=True),
    B(60, 550, 210, 90, "Scheduler", "src/planner", "Places and learns|→ scheduler.md", core=True),
    B(390, 550, 220, 90, "Store", "lib/store · sqlite", "Tasks, events, model,|learned words, rules"),
    B(730, 550, 210, 90, "Outputs", "reminders · widgets · stats", "Notifications, timelines,|anonymous rows → analytics.md"),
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
draw("nlu.svg", 1050, 760, "zen · understanding (src/lib/nlu)", [(30, 200, 990, 190, "rule reader · nlu/reader")], [
    B(40, 80, 200, 90, "Capture", "component", "Heard or typed text,|up to 5 hypotheses", "ext"),
    B(290, 75, 220, 100, "think()", "commands.ts", "Every line makes at least|one task; nothing is lost", core=True),
    B(570, 75, 230, 100, "Commands on tasks", "intent.ts · patch.ts", "“dời họp sang 3h”, “xong bài|tập toán”, phrases on a task"),
    B(55, 250, S, 120, "S0 Repair", "repair · telex · spoken", "Markup, unicode, PDF|wraps, telex slips,|spoken numbers"),
    B(250, 250, S, 120, "S1 Segment", "segment · table · outline", "Lines, sections, grids,|official notices,|pasted lists"),
    B(445, 250, S, 120, "S2 Mentions", "mentions · clocks", "Dates, clocks, lengths,|places, lunar holidays,|class periods"),
    B(640, 250, S, 120, "S3 Roles", "roles · anchor · series", "Before/after anchors,|order, series, “days|I have class”"),
    B(835, 250, S, 120, "S4–6 Assemble", "assemble · reader", "Items, relevance,|confidence; best of|the hypotheses", core=True),
    B(40, 440, 200, 90, "Frame · kind · size", "frame · kind · size", "Verb, stakes, kind,|minutes and sittings"),
    B(290, 440, 220, 90, "Actions", "adapt.ts", "Reader items to creates|with kind, length, due"),
    B(570, 440, 230, 90, "Embed · classify", "embed.ts · classify.ts", "Static int8 embedding, kind|softmax at ≥ 90% precision"),
    B(290, 600, 220, 100, "Learn and context", "learn.ts · context.ts", "Your corrections, habits by|title, timetable, marks"),
    B(570, 605, 190, 90, "Apply", "component", "Saves, plans, records|what you changed", "ext"),
    B(840, 605, 170, 90, "Store", "component", "Learned words,|class logs", "extdb"),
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
draw("scheduler.svg", 1040, 800, "zen · scheduler (src/planner)", [(30, 160, 980, 470, "scheduler · src/planner")], [
    B(420, 60, 200, 80, "Apply", "component", "New, edited, done, missed", "ext"),
    B(60, 200, 210, 90, "Habits", "habits.ts", "Similar titles: real effort,|slip, what you skip"),
    B(415, 190, 210, 100, "Policy", "policy.ts", "plan(): sittings, windows,|ripple, audit. learn()", core=True),
    B(770, 200, 210, 90, "Sittings and prep", "split.ts · prep.ts", "Long work into sittings,|exam prep by format"),
    B(60, 350, 210, 100, "LinUCB", "linucb.ts", "24 hour arms + part arms,|14-day half-life", core=True),
    B(415, 350, 210, 90, "Features", "features.ts", "Weekend, load, due, kind,|after, energy, similar, weekday"),
    B(770, 350, 210, 90, "Placement", "place.ts · bounds.ts", "15-min grid inside your|learned day bounds", core=True),
    B(60, 510, 210, 90, "Model", "model.ts", "Arms, priors, habits.|Plain JSON in the store", "db"),
    B(415, 510, 210, 90, "Reasons", "explain.ts · grounded.ts", "Why this day, part, length.|Said only while true"),
    B(770, 510, 210, 90, "Value and zen rules", "value.ts · zen.ts", "Deadline aim, move cost;|rest, early, night, balance"),
    B(60, 670, 210, 90, "Insights", "insights · mine · atlas", "Weights as things a|friend would notice"),
    B(415, 675, 210, 80, "Screens · Mặt hồ", "component", "Narration, reasons, rhythm", "ext"),
    B(770, 670, 210, 90, "Simulator", "sim.ts · bench/", "Synthetic users: compare|policies before they ship"),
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
draw("sync.svg", 1040, 960, "zen · calendar sync (src/lib/dlu, src/lib/sync.ts)", [(30, 180, 760, 640, "calendar sync")], [
    B(60, 70, 200, 80, "Screens", "component", "Connect, sync now", "ext"),
    B(780, 70, 200, 80, "Background task", "container", "Wakes when the OS allows", "ext"),
    B(60, 215, 200, 90, "Secure store", "keychain · keystore", "", "extdb"),
    B(415, 210, 210, 100, "Sync scheduler", "sync.ts · season.ts", "Which parts are due: term,|exam month, LMS, marks, fees", core=True),
    B(60, 370, 200, 90, "Credentials", "dlu/creds.ts", "One password per source,|readable after first unlock"),
    B(415, 370, 210, 90, "Job queue", "lib/queue.ts", "One at a time, retries alone,|dedups, survives restarts"),
    B(415, 520, 210, 100, "Client", "dlu/client.ts", "Signs in, fetches week,|exams, LMS month, marks, fees"),
    B(820, 500, 180, 80, "Portal API", "outside", "", "ext"),
    B(820, 600, 180, 80, "Moodle LMS", "outside", "", "ext"),
    B(415, 690, 210, 100, "Parsers", "dlu/parse", "Payloads to blocks, class|periods to clock, stable keys"),
    B(820, 700, 180, 90, "Materialize", "materialize.ts", "Upserts, deletes, exam|prep, change digest", core=True),
    B(60, 860, 200, 80, "Notices", "reminders · widgets", "New exam, room moved, marks", "ext"),
    B(820, 860, 180, 80, "Apply", "component", "ingest() and replan", "ext"),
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
draw("analytics.svg", 1040, 700, "zen · analytics (src/lib/stats.ts, sink/)", [(30, 70, 300, 470, "on the phone"), (400, 70, 610, 460, "cloudflare")], [
    B(60, 115, 240, 80, "Apply", "component", "Every outcome: done,|moved, missed", "ext"),
    B(60, 250, 240, 100, "Stats client", "stats.ts", "Rows: policy, arm, context,|reward, kind. No titles or text", core=True),
    B(60, 420, 240, 90, "Local store", "expo-sqlite kv", "Queued rows; undo drops them", "db"),
    B(430, 110, 250, 100, "Ingest", "worker · POST /e", "Checks size and shape,|insert or ignore", core=True),
    B(730, 110, 250, 100, "Stats", "worker · GET /stats", "Aggregates with bootstrap CIs,|cached 5 min per edge"),
    B(430, 280, 250, 90, "rows", "cloudflare d1", "Anonymous, deduplicated", "db"),
    B(730, 280, 250, 90, "Dashboard", "page.ts", "Static page, inline SVG,|light and dark"),
    B(430, 420, 250, 90, "Export", "sink/export.ts", "NDJSON for offline|replay tuning"),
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
