// Creating new tasks: weekday lists, English repeats, counts after a comma, spans, sittings, "trừ" clauses.
import { describe, expect, it } from "vitest";
import { read } from "./reader";

// Tuesday 17/11/2026 10:00
const ref = { y: 2026, m: 11, d: 17, h: 10, mi: 0 };
const run = (text: string) => read(text, { ref, source: "typed" }).items;

describe("weekday lists with a clock", () => {
  it.each([
    "gym mỗi t2 t4 t6 18h",
    "gym moi t2 t4 t6 18h",
    "gym thứ 2 thứ 4 thứ 6 hàng tuần 18h",
  ])("%s", (text) => {
    const items = run(text);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      title: "Gym",
      startsAt: "2026-11-18 18:00",
      rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR",
    });
  });

  it("starts on the next listed day still ahead", () => {
    expect(run("gym mỗi t2 t4 18h")[0]).toMatchObject({
      startsAt: "2026-11-18 18:00",
      rrule: "FREQ=WEEKLY;BYDAY=MO,WE",
    });
  });

  it("skips today's clock when it has passed", () => {
    expect(run("gym mỗi t3 t5 9h")[0]).toMatchObject({
      startsAt: "2026-11-19 09:00",
    });
  });

  it("keeps a start day said after the list", () => {
    expect(run("gym mỗi t2 t4 t6 18h bắt đầu từ thứ 2")[0]).toMatchObject({
      startsAt: "2026-11-23 18:00",
    });
    expect(run("gym mỗi t2 t4 t6 18h từ tuần sau")[0]).toMatchObject({ startsAt: "2026-11-23 18:00" });
  });
});

describe("English weekday lists", () => {
  it.each([
    "gym every mon wed fri at 6pm",
    "gym every mon, wed and fri at 6pm",
  ])("%s", (text) => {
    const items = run(text);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      title: "Gym",
      startsAt: "2026-11-18 18:00",
      rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR",
    });
  });
});

describe("a count after a comma", () => {
  it.each([
    ["bơi mỗi cn 7h, 4 buổi", "Bơi", "FREQ=WEEKLY;BYDAY=SU;COUNT=4"],
    ["bơi mỗi cn 7h 4 buổi", "Bơi", "FREQ=WEEKLY;BYDAY=SU;COUNT=4"],
    ["bơi mỗi cn 7h sáng, 4 buổi", "Bơi", "FREQ=WEEKLY;BYDAY=SU;COUNT=4"],
    ["chạy bộ mỗi ngày 6h, 10 lần", "Chạy bộ", "FREQ=DAILY;COUNT=10"],
    ["tập đàn mỗi t7 lúc 9h, 5 buổi", "Tập đàn", "FREQ=WEEKLY;BYDAY=SA;COUNT=5"],
  ])("%s", (text, title, rrule) => {
    expect(run(text)[0]).toMatchObject({ title, rrule });
  });
});

describe("a weekly list for a span of weeks", () => {
  it("makes one repeat with the count of the weeks", () => {
    const items = run("gym t2 t4 t6 18h trong 2 tuần");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6",
      startsAt: "2026-11-18 18:00",
    });
  });

  it("keeps the same days as one-off items without a repeat word", () => {
    const items = run("gym t2 t4 t6 18h");
    expect(items).toHaveLength(3);
    expect(items.every((i) => !i.rrule)).toBe(true);
  });
});

describe("a daily repeat with a span", () => {
  it.each([
    "ôn toán từ mai đến t6 mỗi ngày 2 tiếng",
    "ôn toán mỗi ngày 2 tiếng từ mai đến t6",
  ])("%s", (text) => {
    const items = run(text);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      title: "Ôn toán",
      rrule: "FREQ=DAILY;UNTIL=20261120T235959",
      durationMinutes: 120,
    });
    // no clock is said, so the series is due from its first day
    expect(items[0].deadline?.slice(0, 10)).toBe("2026-11-18");
  });
});

describe("English daily repeats", () => {
  it("reads every other day", () => {
    expect(run("yoga every other day 7am")[0]).toMatchObject({
      title: "Yoga",
      rrule: "FREQ=DAILY;INTERVAL=2",
    });
  });

  it.each([
    "read for 30 minutes every night",
    "read 30 min every night",
    "read for 30 minutes every morning",
    "read for 30 minutes every afternoon",
    "read for 30 minutes every evening",
  ])("%s", (text) => {
    const items = run(text);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: "Read", durationMinutes: 30, rrule: "FREQ=DAILY" });
  });

  it("reads the evening window of every night", () => {
    expect(run("read for 30 minutes every night")[0].windows).toEqual(
      run("đọc sách mỗi tối 30p")[0].windows,
    );
  });

  it("reads daily without a time of day", () => {
    expect(run("read 30 min daily")[0]).toMatchObject({
      title: "Read",
      durationMinutes: 30,
      rrule: "FREQ=DAILY",
    });
  });

  it("reads a title with an article and an end date", () => {
    expect(run("read a book daily 30 min until dec 20")[0]).toMatchObject({
      title: "Read a book",
      durationMinutes: 30,
      rrule: "FREQ=DAILY;UNTIL=20261220T235959",
    });
  });
});

describe("sittings", () => {
  // Not covered: "học bài 3 buổi" (sizing.ts SIT_COUNT reads "bài 3 buổi" as a label)
  // and "viết luận …, mỗi buổi 1 tiếng" (repair.ts drops "mỗi buổi", so the sitting length is lost).
  it("keeps the hours said and the deadline", () => {
    expect(run("viết luận 5 tiếng, mỗi buổi 1 tiếng, hạn t6")[0]).toMatchObject({
      durationMinutes: 300,
      deadline: "2026-11-20 23:59",
    });
  });
});

describe("parts of the day in a count", () => {
  it("keeps the title free of the word buổi, and three sessions", () => {
    const items = run("học 2 buổi sáng 1 buổi tối toán");
    expect(items.map((i) => i.title)).toEqual(["Học toán", "Học toán"]);
    expect(items.reduce((s, i) => s + (i.durationMinutes ?? 0), 0)).toBe(180);
  });
});

describe("a trừ clause after a weekly list", () => {
  it("drops the clause from the title and never lands on a Sunday", () => {
    const items = run("gym t2 t4 t6 18h trừ tuần sau");
    expect(items.length).toBeGreaterThan(0);
    for (const it of items) {
      expect(it.title).toBe("Gym");
      expect(new Date(`${it.startsAt!.slice(0, 10)}T00:00:00Z`).getUTCDay()).not.toBe(0);
    }
  });
});

// Second batch: sittings, exclusions, parts, relative days, clocks, reminders, titles.
const at = (text: string, r = ref) => read(text, { ref: r, source: "typed" }).items;
const day = (it: { startsAt?: string; deadline?: string }) => (it.startsAt ?? it.deadline ?? "").slice(0, 10);
const hm = (it: { startsAt?: string; deadline?: string }) => (it.startsAt ?? it.deadline ?? "").slice(11, 16);

describe("sittings and exclusions", () => {
  it("A: a study verb makes 'bài N buổi' a count", () => {
    expect(run("học bài 3 buổi trước t6")[0]).toMatchObject({ durationMinutes: 180, sittingMinutes: 60, deadline: "2026-11-20 23:59" });
  });
  it("A: a said sitting length", () => {
    expect(run("viết luận 5 tiếng, mỗi buổi 1 tiếng, hạn t6")[0]).toMatchObject({ durationMinutes: 300, sittingMinutes: 60 });
  });
  it("B: a repeat from next week keeps its rule", () => {
    expect(run("gym mỗi t2 t4 t6 18h từ tuần sau")[0]).toMatchObject({
      startsAt: "2026-11-23 18:00",
      rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR",
    });
  });
  it("B: a weekly list minus next week carries EXDATE", () => {
    const it = run("lớp toán mỗi thứ 2 7h30 trừ tuần sau")[0];
    expect(it).toMatchObject({ title: "Lớp toán", rrule: expect.stringMatching(/^FREQ=WEEKLY;BYDAY=MO;EXDATE=20261123/) });
    expect(hm(it)).toBe("07:30");
    expect(day(it)).not.toBe("2026-11-23");
  });
  it("B: a one-off list drops the excluded week", () => {
    const items = run("gym t2 t4 t6 18h trừ tuần sau");
    expect(items.map(day)).toEqual(["2026-11-18", "2026-11-20"]);
    expect(items.every((i) => i.title === "Gym")).toBe(true);
  });
  it("C: an evening weekly job until a date", () => {
    expect(run("đi làm thêm mỗi tối thứ 7 đến 15/1")[0]).toMatchObject({
      title: "Đi làm thêm",
      rrule: "FREQ=WEEKLY;BYDAY=SA;UNTIL=20270115T235959",
      windows: ["NIGHT"],
    });
  });
  it("D: a weekly class with a range until a date", () => {
    expect(run("lớp kĩ năng mềm thứ 4 từ 13h đến 15h cho đến 20/12")[0]).toMatchObject({
      rrule: "FREQ=WEEKLY;BYDAY=WE;UNTIL=20261220T235959",
      durationMinutes: 120,
      startsAt: "2026-11-18 13:00",
    });
  });
});

describe("relative days and clocks", () => {
  it.each<[string, string]>([
    ["sau 3 ngày học bơi 9h", "2026-11-20"],
    ["nộp slide sau 2 ngày", "2026-11-19"],
    ["sau 3 ngày nộp bài", "2026-11-20"],
    ["hai hôm nữa thi", "2026-11-19"],
  ])("E: %s", (text, d) => expect(day(run(text)[0])).toBe(d));
  it("E: a count of days with a clock", () => expect(run("sau 3 ngày học bơi 9h")[0].startsAt).toBe("2026-11-20 09:00"));
  it.each<[string, string]>([
    ["họp 1h15 thứ 4", "13:15"],
    ["họp 1h30 thứ 4", "13:30"],
    ["họp 2h15 thứ 4", "14:15"],
    ["họp 3h45 thứ 4", "15:45"],
  ])("F: %s", (text, t) => expect(hm(run(text)[0])).toBe(t));
  it("G: a 4-digit clock", () => expect(run("1730 mai gym")[0]).toMatchObject({ title: "Gym", startsAt: "2026-11-18 17:30" }));
  it("H: a second bare clock ends the first", () => {
    expect(run("đi làm thêm ca tối mai 18h 22h")[0]).toMatchObject({ startsAt: "2026-11-18 18:00", durationMinutes: 240 });
  });
  const late = { y: 2026, m: 11, d: 17, h: 21, mi: 45 };
  const night = { y: 2026, m: 11, d: 17, h: 23, mi: 50 };
  it("I: hours from now", () => expect(at("2 tiếng nữa họp", late)[0]).toMatchObject({ title: "Họp", startsAt: "2026-11-17 23:45" }));
  it("I: minutes from now", () => {
    const it = at("30p nữa đi ngủ", late)[0];
    expect(it.title).toBe("Đi ngủ");
    expect(day(it)).toBe("2026-11-17");
    expect(hm(it)).toBe("22:15");
  });
  it("I: a count of hours with a verb", () => expect(run("học 1h nữa")[0].title).toBe("Học"));
  it.each(["7r mai học tiếng anh", "7rưỡi mai học tiếng anh"])("J: %s", (text) => {
    const it = run(text)[0];
    expect(it).toMatchObject({ startsAt: "2026-11-18 07:30", title: "Học tiếng anh" });
  });
  it("K: two clauses joined by a spaced plus", () => {
    // a bare 9h reads as the next 9 o'clock by the clock rule, so only the titles are fixed here
    expect(run("đi khám 9h + mua thuốc 10h").map((i) => i.title)).toEqual(["Đi khám", "Mua thuốc"]);
  });
  it("K: a plus inside one task stays one", () => expect(run("toán + lý tối nay")).toHaveLength(1));
  it("L: sát is no Saturday", () => {
    // the exam and its prep task both sit on 17/11, none on a Saturday
    const items = run("thi thu sat 3 tieng toi nay");
    expect(items[0]).toMatchObject({ type: "EXAM", startsAt: "2026-11-17 19:00" });
    expect(items.every((i) => day(i) === "2026-11-17")).toBe(true);
  });
});

describe("reminders and titles", () => {
  it("M: a reminder hour before a meeting", () => expect(run("nhắc 1 tiếng trước họp 2h chiều mai")[0]).toMatchObject({ title: "Họp", reminderMinutes: [60] }));
  it("M: a reminder before leaving", () => expect(run("nhắc tôi 30p trước khi đi học")[0]).toMatchObject({ title: "Đi học", reminderMinutes: [30] }));
  it("M: an English reminder", () => expect(run("presentation next tue 10am reminder 1h before")[0]).toMatchObject({ title: "Presentation", reminderMinutes: [60] }));
  it("N: a weekday clause is not a title word", () => expect(run("gặp giáo viên lúc 2h chiều thứ 3 tuần sau")[0].title).toBe("Gặp giáo viên"));
  it("O: a comma decimal length", () => expect(run("họp nhóm 1,5 tiếng")[0]).toMatchObject({ title: "Họp nhóm", durationMinutes: 90 }));
  it("P: giving flowers on 8/3 is a task on that day", () => expect(run("ngày 8/3 tặng hoa").map((i) => [i.title, day(i)])).toEqual([["Tặng hoa", "2027-03-08"]]));
  it("Q: each weekday clause is its own task with its own clock", () => {
    const got = (text: string) => run(text).map((i) => [i.title, i.startsAt ?? day(i)]);
    expect(got("thứ 2 9h học toán thứ 3 10h học lý")).toEqual([["Học lý", "2026-11-17 10:00"], ["Học toán", "2026-11-23 09:00"]]);
    expect(got("thứ 2 học toán thứ 3 học lý thứ 4 học hóa").map(([title]) => title)).toEqual(["Học lý", "Học hóa", "Học toán"]);
  });
  it("English exams are exams; studying for one is not", () => {
    expect(run("midterm math 25/11 8am")[0]).toMatchObject({ type: "EXAM", title: "Midterm math", startsAt: "2026-11-25 08:00" });
    expect(run("study for math exam fri")).toHaveLength(1);
    expect(run("study for math exam fri")[0].type).not.toBe("EXAM");
  });
  it("a bus is no meal", () => expect(run("đi bus 7h mai")[0].title).toBe("Đi bus"));
  it.each(["đọc sách mỗi ngày 21h 30p", "đọc sách mỗi ngày 21h, 30p"])("an evening clock and a length: %s", (text) => {
    const items = run(text);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ startsAt: "2026-11-17 21:00", durationMinutes: 30, rrule: "FREQ=DAILY" });
  });
  it("a part of the day after a comma is the task's", () => expect(run("học toán 2 tiếng mai, tối")[0].windows).toEqual(run("học toán 2 tiếng mai tối")[0].windows));
});

describe("the minute mark of a phone's number keys", () => {
  it.each(["'", "’", "‘", "′"])("%s reads as p", (q) => {
    const same = (text: string) => {
      const pick = (t: string) => run(t).map(({ title, startsAt, deadline, durationMinutes, sittingMinutes, reminderMinutes, rrule }) => ({ title, startsAt, deadline, durationMinutes, sittingMinutes, reminderMinutes, rrule }));
      expect(pick(text.replace(/§/g, q)), text).toEqual(pick(text.replace(/§/g, "p")));
    };
    ["gym 45§", "gym 5§", "gym 45 §", "học 1h30§ mai", "học 1 tiếng 30§", "đọc sách mỗi ngày 21h 30§", "học lý 3 buổi mỗi buổi 45§", "họp mai 9h nhắc trước 10§", "họp mai 9h 45§, gọi mẹ 5§ tối", "30§ nữa đi học", "họp mai 9h30§"].forEach(same);
  });
  it("a clock and a length, or one clock", () => {
    expect(run("họp mai 9h 45'")[0]).toMatchObject({ startsAt: "2026-11-18 09:00", durationMinutes: 45 });
    expect(run("họp mai 9h30'")[0]).toMatchObject({ startsAt: "2026-11-18 09:30" });
    expect(run("học 5h 30'")[0].durationMinutes).toBe(330);
  });
  it.each(["đọc 'chương 5' tối nay", "đọc ‘chương 12’ tối nay"])("the end of a quote is no minute: %s", (text) => expect(run(text)[0].title).toMatch(/^Đọc 'chương \d+'$/));
});
