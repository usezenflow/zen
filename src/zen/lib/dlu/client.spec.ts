import { afterEach, expect, it, vi } from "vitest";

vi.mock("expo-secure-store", () => ({}));
vi.mock("expo/fetch", () => ({ fetch: (u: string, i?: RequestInit) => globalThis.fetch(u, i) }));
import { CampusLoginError, CampusSlowError, checkLogin, fetchExams, fetchLms, fetchWeek, owed, payUrl, type Sessions } from "./client";
import type { Creds } from "./creds";

const C: Creds = { studentId: "1", password: "p", lmsPassword: "q", portalApiKey: "k" };
const NOW = Date.UTC(2026, 8, 1);
const res = (status: number, body = "") => new Response(body, { status });
const stub = (portal: (url: string) => Response | Promise<Response>, lms: () => Response | Promise<Response>) =>
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.includes("portal-api") ? portal(url) : lms())));
const lmsOk = () => new Response('name="logintoken" value="t" "sesskey":"abc"', { status: 200, headers: { "set-cookie": "MoodleSession=s; path=/" } });

afterEach(() => vi.unstubAllGlobals());

it("tells a refused password from a slow campus, per account", async () => {
  stub(() => res(401), () => res(503));
  expect(await checkLogin(C)).toMatchObject({ portal: "wrong", lms: "slow" });
  stub(() => { throw new TypeError("network"); }, lmsOk);
  expect(await checkLogin(C)).toMatchObject({ portal: "slow", lms: "ok" });
  stub(() => res(200, JSON.stringify({ Token: "x" })), () => res(200, "<p>loginerror</p>"));
  expect(await checkLogin(C)).toMatchObject({ portal: "ok", lms: "wrong" });
  stub(() => res(200, JSON.stringify({ Token: "x" })), () => res(200, "<p>signed in, no key</p>"));
  expect((await checkLogin(C)).lms).toBe("slow"); // no sesskey is a hiccup, not a wrong password
  expect(await checkLogin({ ...C, lmsPassword: undefined })).toMatchObject({ lms: "off" }); // blank: not tried, no fallback
});

it("a job's fetch throws refused or slow, and a week is authoritative only inside itself", async () => {
  stub(() => res(401), () => res(502));
  const term = { academicYear: "2026-2027", semester: "HK01" as const };
  await expect(fetchWeek(C, term, "2026-09-07", NOW, {})).rejects.toBeInstanceOf(CampusLoginError);
  await expect(fetchLms(C, NOW, {})).rejects.toBeInstanceOf(CampusSlowError);
  stub((url) => res(200, url.includes("authpsc") ? JSON.stringify({ Token: "x" }) : "[]"), lmsOk);
  const w = await fetchWeek(C, term, "2026-09-07", NOW, {});
  expect([w.failed, w.skipped, w.window]).toEqual([["lms"], ["portal:exam"], [Date.UTC(2026, 8, 6, 17), Date.UTC(2026, 8, 13, 17)]]);
  const first = await fetchWeek(C, { ...term, start: "2026-09-10" }, "2026-09-07", NOW, {}); // the days before belong to the last term
  expect(first.window).toEqual([Date.UTC(2026, 8, 9, 17), Date.UTC(2026, 8, 13, 17)]);
});

it("still lists last term's coming exams once the new term began, and none of its past ones", async () => {
  const exam = (id: string, day: string) => ({ Examination: id, CurriculumName: `Exam ${id}`, NgayThi: day, GioThi: "07g30", ThoiLuong: "90" });
  stub((url) => res(200, url.includes("authpsc") ? JSON.stringify({ Token: "x" }) : JSON.stringify(url.includes("namhoc=2026-2027&hocky=HK01") ? [exam("past", "20/11/2026"), exam("jan", "12/01/2027")] : [])), lmsOk);
  const got = await fetchExams(C, Date.UTC(2026, 11, 31), {});
  expect(got.map((i) => i.externalKey)).toEqual(["portal:exam:jan"]);
  // HK3 starts 31/5, HK2 is examined in June
  stub((url) => res(200, url.includes("authpsc") ? JSON.stringify({ Token: "x" }) : JSON.stringify(url.includes("namhoc=2026-2027&hocky=HK02") ? [exam("jun", "14/06/2027")] : [])), lmsOk);
  expect((await fetchExams(C, Date.UTC(2027, 5, 2), {})).map((i) => i.externalKey)).toEqual(["portal:exam:jun"]);
});

it("a term before that cannot answer costs none of this term's exams, and deletes nothing", async () => {
  const row = { Examination: "a", CurriculumName: "Exam a", NgayThi: "12/05/2027", GioThi: "07g30", ThoiLuong: "90" };
  stub((url) => (url.includes("hocky=HK01") ? res(500) : res(200, url.includes("authpsc") ? JSON.stringify({ Token: "x" }) : JSON.stringify([row]))), lmsOk);
  const got = await fetchExams(C, Date.UTC(2027, 0, 20), {});
  expect([got.map((i) => i.externalKey), got.skipped]).toEqual([["portal:exam:a"], ["portal:lecture", "portal:exam"]]);
});

it("an undated exam of the term before holds back only itself, one of this term every delete", async () => {
  const undated = { Examination: "project", CurriculumName: "Đồ án", NgayThi: "", GioThi: "", ThoiLuong: "" };
  const skipped = async (semester: string) => {
    stub((url) => res(200, url.includes("authpsc") ? JSON.stringify({ Token: "x" }) : JSON.stringify(url.includes(`hocky=${semester}`) ? [undated] : [])), lmsOk);
    return (await fetchExams(C, Date.UTC(2027, 0, 20), {})).skipped;
  };
  expect(await skipped("HK01")).toEqual(["portal:lecture", "portal:exam:project"]);
  expect(await skipped("HK02")).toEqual(["portal:lecture", "portal:exam"]);
});

it("names a quiz that closes after the fetched months as not answered, so it is not read as removed", async () => {
  const quiz = { id: 1, name: "Quiz mở", modulename: "quiz", instance: 5, eventtype: "open", timestart: NOW / 1000 + 86400, url: "" };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.includes("service.php") ? res(200, JSON.stringify([{ data: { weeks: [{ days: [{ events: [quiz] }] }] } }])) : lmsOk())));
  const got = await fetchLms(C, NOW, {});
  expect(got).toHaveLength(0);
  expect(got.skipped).toContain("lms:quiz:5");
});

/** The LMS answering each month (`2026-9`) with these events; returns the months asked. */
const lmsMonths = (months: Record<string, unknown[]>, pages: Record<string, () => Response> = {}) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const id = /^https:\/\/lms\.dlu\.edu\.vn\/mod\/assign\/view\.php\?id=(\d+)$/.exec(url)?.[1];
    if (id) { asked.push(`page ${id}`); return (pages[id] ?? (() => res(200)))(); }
    if (!url.includes("service.php")) return lmsOk();
    const { year, month } = JSON.parse(String(init?.body))[0].args;
    asked.push(`${year}-${month}`);
    return res(200, JSON.stringify([{ data: { weeks: [{ days: [{ events: months[`${year}-${month}`] ?? [] }] }] } }]));
  }));
  return asked;
};
const DAY = 86_400_000;
const due = (instance: number | null, at: number, open = true) => ({ id: 9, name: "Báo cáo", modulename: "assign", instance, eventtype: "due", timestart: at / 1000, url: `https://lms.dlu.edu.vn/mod/assign/view.php?id=${instance}`, ...(open ? { action: { name: "Thêm bài nộp" } } : {}) });

it("asks last month too for an assignment due there that may have been handed in since", async () => {
  const now = Date.UTC(2027, 0, 2), at = Date.UTC(2026, 11, 31, 16);
  const asked = lmsMonths({ "2026-12": [due(1, at, false), due(2, at)] });
  const got = await fetchLms(C, now, {}, new Map([["lms:assign:1", at], ["lms:assign:2", at]]));
  expect(asked).toEqual(["2026-12", "2027-1", "2027-2", "page 1"]);
  expect(got.map((i) => [i.externalKey, i.submitted])).toEqual([["lms:assign:1", true]]);
});

const status = (cls: string) => () => res(200, `<div class="submissionstatustable"><table><td class="${cls}">…</td></table></div>`);

it("believes an assignment's own page over the calendar, which also drops the action of one only viewed", async () => {
  const at = NOW + 5 * DAY, events = [1, 2, 3, 4].map((n) => due(n, at, false));
  const asked = lmsMonths({ "2026-9": events }, { 1: status("submissionstatussubmitted cell c1"), 2: status("cell c1"), 3: status("submissionstatusdraft cell c1") });
  const got = await fetchLms(C, NOW, {}, new Map(), new Set(["lms:assign:4"]));
  expect(got.map((i) => [i.externalKey, i.submitted])).toEqual([["lms:assign:1", true], ["lms:assign:2", false], ["lms:assign:3", false], ["lms:assign:4", true]]);
  expect(asked).toEqual(["2026-9", "2026-10", "page 1", "page 2", "page 3"]); // the fourth was believed before
});

it("a page that bounces to the login signs in again before it is believed", async () => {
  const at = NOW + 5 * DAY;
  let n = 0;
  lmsMonths({ "2026-9": [due(1, at, false)] }, { 1: () => (n++ ? status("cell c1")() : new Response("", { status: 303, headers: { location: "https://lms.dlu.edu.vn/login/index.php" } })) });
  const got = await fetchLms({ ...C, lmsSession: { sesskey: "old", cookie: "MoodleSession=old", exp: NOW + DAY } }, NOW, {});
  expect([got[0].submitted, n]).toEqual([false, 2]);
});

it("asks no month more for an assignment long overdue, or due after the months it covers", async () => {
  const asked = lmsMonths({});
  await fetchLms(C, Date.UTC(2027, 0, 12), {}, new Map([["lms:assign:1", Date.UTC(2026, 11, 31)], ["lms:assign:2", Date.UTC(2027, 3, 1)]]));
  expect(asked).toEqual(["2027-1", "2027-2"]);
});

it.each([503, 403, 404, 303])("a page that answers %i leaves its assignment as it is, and the others come", async (code) => {
  const at = NOW + 5 * DAY;
  lmsMonths({ "2026-9": [due(1, at, false), due(2, at)] }, { 1: () => res(code) });
  const got = await fetchLms(C, NOW, {}, new Map([["lms:assign:1", at]]));
  expect([got.map((i) => i.externalKey), got.skipped]).toEqual([["lms:assign:2"], ["lms:assign:1"]]);
});

it("a past assignment only viewed is no hand-in, and is not listed as due again", async () => {
  const at = NOW - 3_600_000;
  const asked = lmsMonths({ "2026-9": [due(1, at, false), due(2, at, false)] }, { 1: status("cell c1") });
  expect((await fetchLms(C, NOW, {}, new Map([["lms:assign:1", at]]))).map((i) => i.externalKey)).toEqual(["lms:assign:2"]);
  expect(asked).toEqual(["2026-9", "2026-10", "page 1"]); // the second has nothing open here to tick off
});

it("looks for an unlisted assignment in later months, and takes nothing else from them", async () => {
  const at = NOW + 5 * DAY, later = Date.UTC(2026, 11, 5);
  const moved = lmsMonths({ "2026-12": [due(1, later), due(3, later)] });
  expect((await fetchLms(C, NOW, {}, new Map([["lms:assign:1", at]]))).map((i) => [i.externalKey, +i.scheduledStartTime])).toEqual([["lms:assign:1", later]]);
  expect(moved).toEqual(["2026-9", "2026-10", "2026-11", "2026-12"]);
  const listed = lmsMonths({ "2026-9": [due(1, at)] });
  await fetchLms(C, NOW, {}, new Map([["lms:assign:1", at]]));
  expect(listed).toEqual(["2026-9", "2026-10"]);
});

it("an assignment event with no id may be any of them, so none is read as removed", async () => {
  lmsMonths({ "2026-9": [due(null, NOW + DAY)] });
  expect((await fetchLms(C, NOW, {})).skipped).toEqual(["lms:assign"]);
});

it("carries the cookie a good LMS login sets, without following its redirect", async () => {
  const seen: Record<string, string | undefined> = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes("portal-api")) return res(200, JSON.stringify({ Token: "x" }));
    const cookie = (init?.headers as Record<string, string> | undefined)?.cookie;
    expect([init?.credentials, init?.redirect]).toEqual(["omit", "manual"]);
    if (init?.method === "POST") {
      seen.post = cookie;
      return new Response("", { status: 303, headers: { location: "https://lms.dlu.edu.vn/login/index.php?testsession=7", "set-cookie": "MoodleSession=new; path=/" } });
    }
    if (url.endsWith("/my/")) { seen.my = cookie; return res(200, '"sesskey":"abc"'); }
    return new Response('name="logintoken" value="t"', { status: 200, headers: { "set-cookie": "MoodleSession=anon; path=/" } });
  }));
  const r = await checkLogin(C);
  expect(r.lms).toBe("ok");
  expect(seen).toEqual({ post: "MoodleSession=anon", my: "MoodleSession=new" });
  expect(r.sessions.lmsSession?.cookie).toBe("MoodleSession=new");
});

it("a refused LMS login bounces to the bare form", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes("portal-api")) return res(200, JSON.stringify({ Token: "x" }));
    if (init?.method === "POST") return new Response("", { status: 303, headers: { location: "https://lms.dlu.edu.vn/login/index.php" } });
    return lmsOk();
  }));
  expect((await checkLogin(C)).lms).toBe("wrong");
});

it("reuses a kept portal token instead of logging in, and logs in again when it is refused", async () => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(url.replace(/^https:\/\/[^/]+/, ""));
    if (url.includes("authpsc")) return res(200, JSON.stringify({ Token: "new", Expire: "2099-01-01T00:00:00.1234567+07:00" }));
    const ok = (init?.headers as Record<string, string>)?.authorization === "Bearer new";
    return ok ? res(200, "[]") : res(401);
  }));
  const kept = { t: "old", exp: NOW + 3_600_000 };
  const out: Sessions = {};
  await fetchExams({ ...C, lmsPassword: undefined, portalToken: kept }, NOW, out);
  expect(calls.filter((x) => x.includes("authpsc"))).toHaveLength(1); // the kept one was refused once, then a fresh login
  expect(out.portalToken?.t).toBe("new");
  calls.length = 0;
  await fetchExams({ ...C, lmsPassword: undefined, portalToken: { t: "new", exp: NOW + 3_600_000 } }, NOW, {});
  expect(calls.some((x) => x.includes("authpsc"))).toBe(false);
});

it("sums what is owed across terms and links the pay page", () => {
  expect(owed([{ ConNo: 0, PaidLeft: 0 }, { ConNo: 1_590_000 }, { ConNo: null, PaidLeft: 683_100 }, { ConNo: -5 }])).toBe(2_273_100);
  expect(payUrl("2123456")).toBe("https://e-bills.vn/pay/dlu?customer=2123456");
});

it("a data request refused right after a good login is a retry, not a wrong password", async () => {
  stub((url) => (url.includes("authpsc") ? res(200, JSON.stringify({ Token: "x" })) : res(403)), lmsOk);
  const term = { academicYear: "2026-2027", semester: "HK01" as const };
  const e = await fetchWeek(C, term, "2026-09-07", NOW, {}).catch((x) => x);
  expect(e).toBeInstanceOf(Error);
  expect(e).not.toBeInstanceOf(CampusLoginError);
});

it("a reply that is not a list fails the fetch instead of reading as an empty week", async () => {
  stub((url) => res(200, url.includes("authpsc") ? JSON.stringify({ Token: "x" }) : JSON.stringify({ Message: "bảo trì" })), lmsOk);
  await expect(fetchWeek(C, { academicYear: "2026-2027", semester: "HK01" }, "2026-09-07", NOW, {})).rejects.toThrow(/not a list/);
});

it("keeps the LMS session as long as the page's M.cfg sessiontimeout says, minus 5 min; 55 min without it", async () => {
  const lms = (page: string) => new Response(page, { status: 200, headers: { "set-cookie": "MoodleSession=s; path=/" } });
  for (const [page, life] of [['name="logintoken" value="t" "sesskey":"abc","sessiontimeout":"3600"', 55], ['name="logintoken" value="t" "sesskey":"abc"', 55], ['name="logintoken" value="t" "sesskey":"abc","sessiontimeout":"7200"', 115]] as const) {
    stub(() => res(200, JSON.stringify({ Token: "x" })), () => lms(page));
    const r = await checkLogin({ ...C, password: "" });
    expect(r.sessions.lmsSession!.exp - Date.now()).toBeGreaterThan((life - 1) * 60_000);
    expect(r.sessions.lmsSession!.exp - Date.now()).toBeLessThanOrEqual(life * 60_000);
  }
});

it("sends the online portal's Origin on every portal request", async () => {
  const origins: (string | undefined)[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes("portal-api")) origins.push((init?.headers as Record<string, string>)?.origin);
    return url.includes("authpsc") ? res(200, JSON.stringify({ Token: "x" })) : res(200, "[]");
  }));
  await fetchExams(C, NOW, {});
  expect(origins.length).toBeGreaterThan(1);
  expect(new Set(origins)).toEqual(new Set(["https://online.dlu.edu.vn"]));
});
