import type { Task, TaskType } from "./types";

const dayStart = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** A repeat's all-day deadline is no deadline. */
export const dueOf = (t: Task) => (t.rrule && t.deadline !== undefined && t.deadline === dayStart(t.deadline) ? undefined : t.deadline);
export const typeOf = (t: Task): TaskType => {
  if (t.fixed) return t.fixed;
  if (t.forId) return t.forId.startsWith("dlu:lms:") ? "assignment_prep" : "exam_prep";
  if (t.source === "dlu") return t.parentId ? "assignment_prep" : "assignment";
  return "plan";
};
