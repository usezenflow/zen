"""Made the random requests of src/steward/fixtures/recorded.json, with zenflow's answers.
Not for recording again: zen's own answers replaced those in 2027-01 (RECORD=1 in src/steward/plan.test.ts), so never write over that file.
Run from zenflow/services/bandit: .venv/bin/python <this file> <out.json> [n]"""
import json, sys
import numpy as np
from src.learn import learn
from src.plan import plan
from src.schemas import Learned
from src.schemas_plan import PlanRequest

MIN, HOUR = 60_000, 3_600_000
DAY = 24 * HOUR
MON = 1_788_739_200_000  # Monday 2026-09-07 00:00 UTC
KINDS = ["STUDY", "EXAM_PREP", "WORK", "SOCIAL", "PERSONAL"]

def case(seed):
    r = np.random.default_rng(seed)
    tz = ["Asia/Ho_Chi_Minh", "UTC"][seed % 2]
    now = MON + int(r.integers(0, 7 * 24 * 12)) * 5 * MIN
    a, b = Learned().state()
    updates = []
    for _ in range(int(r.integers(0, 8))):
        kind = KINDS[int(r.integers(5))]
        start = now - int(r.integers(1, 14 * 48)) * 30 * MIN
        sig = ("KEPT", "DONE", "DRAG")[int(r.integers(3))]
        new = start + int(r.integers(-20, 20)) * 30 * MIN
        dur = 30 * int(r.integers(1, 5))
        a, b = learn(a, b, tz, kind, start - DAY, start + DAY, dur, sig, start, new)
        updates.append(dict(timezone=tz, durationMinutes=dur, kind=kind, signal=sig, oldStartMs=start, newStartMs=new, arrivalMs=start - DAY, deadlineMs=start + DAY))
    fixed = []
    for _ in range(int(r.integers(0, 30))):
        s = now + int(r.integers(-8, (12 if r.random() < 0.5 else 5 * 24) * 4)) * 15 * MIN
        fixed.append({"startMs": s, "endMs": s + int(r.integers(1, 20)) * 15 * MIN})
    pieces = []
    n_open = int(r.integers(1, 7))
    for i in range(n_open + int(r.integers(0, 6))):
        kept = i >= n_open
        work = 30 * int(r.integers(1, 10))
        min_sit = int(r.choice([30, 60, work])) if work > 30 else 30
        min_sit = min(min_sit, 120)
        max_sit = max(min_sit, int(r.choice([60, 90, 120, work])))
        due = now + int(r.integers(4 * 4 if not kept else 24 * 4, 10 * 24 * 4)) * 15 * MIN
        if not kept and r.random() < 0.35:
            due = now + int(r.integers(1, 12 * 4)) * 15 * MIN
        p = dict(id=f"p{i}", kind=KINDS[int(r.integers(5))], workMinutes=work, arrivalMs=now - int(r.integers(0, 72)) * HOUR,
                 deadlineMs=due, minSit=min_sit, maxSit=max_sit, open=bool(not kept and r.random() < 0.8), slots=[])
        if kept or r.random() < 0.3:
            s = now + int(r.integers(-4, 48)) * 30 * MIN
            p["slots"] = [{"startMs": s, "durationMinutes": min(work, max_sit)}]
        if r.random() < 0.3:
            lo = 30 * int(r.integers(10, 40))
            p["ranges"] = [[lo, min(1500, lo + 30 * int(r.integers(2, 12)))]]
        if r.random() < 0.15:
            d0 = (now + 7 * HOUR) // DAY
            p["days"] = sorted({int(d0 + r.integers(0, 8)) for _ in range(3)})
        if r.random() < 0.2:
            p["notBeforeMs"] = now + int(r.integers(0, 48)) * 30 * MIN
        if r.random() < 0.2:
            p["preferAfterMs"] = now + int(r.integers(0, 72)) * 30 * MIN
        if r.random() < 0.15:
            p["awayMs"] = now + int(r.integers(0, 24)) * 30 * MIN
        if r.random() < 0.2 and work > 60:
            p["minWorkMinutes"] = 30 * int(r.integers(1, work // 30))
        pieces.append(p)
    req = dict(nowMs=now, timezone=tz, pieces=pieces, fixed=fixed, learned=Learned.of(a, b).model_dump())
    try:
        res = plan(PlanRequest.model_validate(req)).model_dump(by_alias=True)
    except Exception as e:  # Python's own crash cases are skipped
        return None
    learned = req.pop("learned")
    return dict(req=req, res=res, updates=updates, b=learned["b"], aSum=float(np.sum(a)))

n = int(sys.argv[2]) if len(sys.argv) > 2 else 300
cases = [c for c in (case(s) for s in range(n)) if c]
json.dump(cases, open(sys.argv[1], "w"))
print(len(cases), "cases")
