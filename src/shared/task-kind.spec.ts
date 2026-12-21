import { describe, expect, it } from "vitest";

import type { TaskKind } from "./placement";
import type { SessionType } from "./task";
import { taskKindOf } from "./task-kind";

describe("taskKindOf", () => {
  it.each<[string, SessionType, SessionType | undefined, TaskKind]>([
    ["Ôn thi giữa kỳ", "TASK", undefined, "EXAM_PREP"],
    ["Ôn tập", "TASK", "EXAM", "EXAM_PREP"],
    ["Final review", "TASK", undefined, "EXAM_PREP"],
    ["Viết báo cáo", "ASSIGNMENT", undefined, "STUDY"],
    ["Làm thêm", "TASK", undefined, "WORK"],
    ["Họp nhóm", "TASK", undefined, "WORK"],
    ["Đi chơi với bạn", "TASK", undefined, "SOCIAL"],
    ["Party night", "TASK", undefined, "SOCIAL"],
    ["Đi chợ mua rau", "TASK", undefined, "PERSONAL"],
    ["Tập gym", "TASK", undefined, "PERSONAL"],
    ["Nấu ăn", "TASK", undefined, "PERSONAL"],
    ["Bài tập toán", "TASK", undefined, "STUDY"],
    ["Đọc sách", "TASK", undefined, "STUDY"],
  ])("%s (%s, parent %s) is %s", (title, type, parent, kind) => {
    expect(taskKindOf(title, type, parent)).toBe(kind);
  });
});
