import { t } from "../i18n";
import type { Notice } from "../types";
import type { ParsedMarks } from "./parse/student";

/** "Điểm vừa cập nhật" with the first course whose score is new or changed, if any. */
export function marksNotice(prev: ParsedMarks | null, next: ParsedMarks | null): Notice {
  const old = new Map((prev?.marks ?? []).map((m) => [m.scheduleStudyUnitId, m.score10]));
  const m = next?.marks.find((k) => k.score10 !== null && old.get(k.scheduleStudyUnitId) !== k.score10);
  return { title: t("noticeMarks"), ...(m ? { sub: `${m.curriculumName}: ${String(m.score10).replace(".", ",")}` } : {}), route: "/marks" };
}
