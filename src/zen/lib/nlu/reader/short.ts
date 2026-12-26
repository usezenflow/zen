// Short forms a person types, as the full words the readers have rules for: "t2-6" is t2-t6, "19h-21" is 19h-21h.
// Only what has one reading is here: "19-21" (clock or day), "2t" (tiếng or tuần) and "dời 30" (minutes or day) stay as typed.

type Rule = [RegExp, (m: RegExpExecArray) => string];
const L = "(?<![\\p{L}\\d./:-])";
/** Not a room, a class code or a count of things. */
const NO_ROOM = "(?<!(?:phòng|phong|lớp|lop|tòa|toà|toa|nhà|xe|mã|ở|tại|unit|bài|trang|tiết)\\s{1,3})";
const UNIT = "(?!\\s*(?:h|g|giờ|gio|tiếng|tieng|phút|phut|p|am|pm|buổi|buoi|lần|lan|ngày|ngay|tuần|tuan|tháng|thang|năm|người|nguoi|bài|bai|môn|mon|câu|cau|trang|chương|chuong|tiết|tiet|rưỡi|ruoi)(?!\\p{L}))";
const END = `(?![\\p{L}\\d:/]|[.,-]\\d|\\s*-\\s*\\d)${UNIT}`;
const re = (s: string) => new RegExp(s, "giu");
const rising = (ds: number[]) => ds.every((d, i) => !i || d > ds[i - 1]);
const days = (m: RegExpExecArray, digits: string, tail = "") => {
  const ds = [...digits].map(Number);
  return rising(ds) ? ds.map((d) => `t${d}`).join(" ") + tail : m[0];
};

/** Minutes, read before any other rule sees the mark or the clock beside them. */
export const MINUTES: Rule[] = [
  // "5'", "90'", "1h30'", with the straight mark or the curly one iPhones put in; not the end of a quote ('chương 5')
  [re("(?<!(?:^|[\\s(,])['‘’′][^'‘’′\\n]*)(?<!\\d)(\\d{1,3}|\\d{1,2}h\\d{1,2})\\s?['‘’′](?![\\p{L}\\d'‘’′])"), (m) => `${m[1]}p`],
  // "9h30p": from seven on the clock 9:30, and "21h 30p" a clock and a length, never so many hours
  [/(?<![\p{L}\d:.,-])(0?[7-9]|1\d|2[0-3])h([0-5]\d)(?:p|\s?phút|\s?phut)(?!\p{L}|\.\p{L})/giu, (m) => `${m[1]}h${m[2]}`],
  [/(?<![\p{L}\d:.,-])(0?[7-9]|1\d|2[0-3])\s*h\s+(\d{1,3})\s*(?:p|phút|phut|mins?)(?!\p{L})/giu, (m) => `lúc ${m[1]}h trong ${m[2]} phút`],
];

/** Read the same in a new line, an edit and a series. Each result reads as itself, so running them twice is safe. */
export const SHORT: Rule[] = [
  ...MINUTES,
  // "t2-6", "t2 - 6", "thứ 2 đến 6"
  [re(`${L}${NO_ROOM}(thứ\\s*|thu\\s+|t)([2-7])(\\s*-\\s*|\\s+(?:đến|tới|den)\\s+)([2-7])${END}`), (m) => (+m[4] > +m[2] ? `${m[1]}${m[2]}${m[3]}${m[1]}${m[4]}` : m[0])],
  // "t246", "t7cn", "t2,4,6", "t2 4 6"
  [re(`${L}${NO_ROOM}t([2-7]{2,6})(?![\\p{L}\\d./:-])`), (m) => days(m, m[1])],
  [re(`${L}t([2-7]*7)cn(?![\\p{L}\\d])`), (m) => days(m, m[1], " cn")],
  [re(`${L}${NO_ROOM}t([2-7](?:,[2-7])+|[2-7](?:(?:\\s*,\\s*|\\s+)[2-7]){2,})(?!\\s*,\\s*\\d)${END}`), (m) => days(m, m[1].replace(/\D/g, ""))],
  // "19h-21", "19h30 đến 21", "7h-9 tối"
  [
    re(`${L}((\\d{1,2})(?:h|g|:)(?:\\d{2})?)(\\s*-\\s*|\\s+(?:đến|tới|den)\\s+)(\\d{1,2})(?![\\d:/.]|\\s*-)(?!\\p{L})${UNIT}`),
    (m) => (+m[4] > +m[2] && +m[4] <= 24 ? `${m[1]}${m[3]}${m[4]}h` : m[0]),
  ],
  // "26/12-28", "26/12-28/12": one range, as "26-28/12"
  [re(`${L}(\\d{1,2})/(\\d{1,2})\\s*-\\s*(\\d{1,2})(?:/(\\d{1,2}))?${END}`), (m) => (+m[3] > +m[1] && +m[3] <= 31 && +m[2] <= 12 && (!m[4] || +m[4] === +m[2]) ? `${m[1]}-${m[3]}/${m[2]}` : m[0])],
  // "ngày 26-28"
  [re(`${L}(?:từ\\s+)?ngày\\s+(\\d{1,2})\\s*-\\s*(\\d{1,2})${END}`), (m) => (+m[2] > +m[1] && +m[2] <= 31 ? `từ ngày ${m[1]} đến ngày ${m[2]}` : m[0])],
];

const PART = "(sáng|trưa|chiều|tối)";
/** "930" is 9:30 and "1930" 19:30. A 3-digit number is a clock only on a quarter hour and not a whole hour or a multiple of 50: "100", "150", "240" are lengths. */
const clockOf = (h: string, mm: string): string | undefined => {
  const n = +(h + mm), hour = +h, min = +mm;
  if (h.length === 2 ? hour > 23 || min > 59 : ![0, 15, 30, 45].includes(min) || n % 60 === 0 || n % 50 === 0) return undefined;
  return `${hour}h${mm}`;
};
/** Read only as a whole edit, where a bare number can be nothing else. From 25 up a number is no clock; a multiple of 5 may be minutes. */
const EDIT: Rule[] = [
  [/^([+-]\s*\d{1,3})$/gu, (m) => `${m[1]}p`],
  [/^(\d{1,2})(\d{2})$/gu, (m) => clockOf(m[1], m[2]) ?? m[0]],
  [/^(\d{2,3})$/gu, (m) => (+m[1] > 31 && +m[1] % 5 === 0 ? `${m[1]}p` : +m[1] >= 25 && +m[1] <= 31 && +m[1] % 5 ? `ngày ${m[1]}` : m[0])],
  [/^((?:dời|chuyển|đổi)\s+)(\d{2})$/giu, (m) => (+m[2] >= 25 && +m[2] <= 31 && +m[2] % 5 ? `${m[1]}sang ngày ${m[2]}` : m[0])],
  [/^((?:(?:dời|chuyển|đổi|nộp|xong)\s+)?(?:sang|qua|đến|tới|trước|sau)\s+)(\d{2})$/giu, (m) => (+m[2] >= 25 && +m[2] <= 31 ? `${m[1]}ngày ${m[2]}` : m[0])],
  [/^(\d{1,2})\s*-\s*(\d{2})$/gu, (m) => (+m[2] >= 25 && +m[2] <= 31 && +m[1] < +m[2] ? `từ ngày ${m[1]} đến ngày ${m[2]}` : m[0])],
  // "7 tối", "7-9 tối mai"
  [new RegExp(`^(\\d{1,2})(\\s*-\\s*\\d{1,2})?\\s+${PART}(?!\\p{L})`, "giu"), (m) => (+m[1] <= 12 ? `${m[1]}${m[2] ? `h${m[2]}` : ""}h ${m[3]}` : m[0])],
  // no one is reminded at 1 to 3 in the morning: hours before the start
  [/^(nhắc\s+)([1-3])\s*(?:h|giờ)$/giu, (m) => `${m[1]}trước ${m[2]} tiếng`],
  [/^(nhắc(?:\s+trước)?\s+)(\d{1,2})$/giu, (m) => (+m[2] >= 5 ? `${m[1]}${m[2]}p` : m[0])],
];

const run = (text: string, rules: Rule[]) => rules.reduce((t, [r, to]) => t.replace(r, (...a) => to(a as unknown as RegExpExecArray)), text);
/** An edit line with its short forms spelled out. */
export const unshort = (text: string): string => run(run(text.normalize("NFC").trim(), EDIT), SHORT);

/** "t3-t5 19h", "mỗi t3-t5": weekdays with a clock repeat, as "t2-t6 19h" does; with no clock they are the days to do one task in. */
export function repeatRange(text: string): Rule {
  const clock = /(?<![\p{L}\d])\d{1,2}(?:h|g|\s*giờ|:\d{2})/iu.test(text);
  return [
    re(`${L}(?:(mỗi|hàng|hằng|các)\\s+)?(?<!(?:hạn|trước|sau|tuần này|tuần sau|between)\\s+)(?:từ\\s+)?(?:thứ\\s*|thu\\s+|t)([2-7])(?:\\s*-\\s*|\\s+(?:đến|tới|den)\\s+)(?:(?:thứ\\s*|thu\\s+|t)([2-7])|(cn|chủ nhật))(?![\\p{L}\\d./:-])(?!\\s*(?:tuần|tuan|hoặc|or)(?!\\p{L}))`),
    (m) => {
      const from = +m[2], to = m[4] ? 8 : +m[3];
      if ((!clock && !m[1]) || to <= from || (from === 2 && to === 6)) return m[0];
      if (from === 2 && to === 8) return "mỗi ngày";
      return `mỗi ${Array.from({ length: to - from + 1 }, (_, i) => (from + i === 8 ? "cn" : `t${from + i}`)).join(" ")}`;
    },
  ];
}
