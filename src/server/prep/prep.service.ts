import { Logger, } from "../nest";
import { uuid as randomUUID } from "@/server/prisma/store";
import { type PrepKind, prepDue, taskKindOf } from "@/shared";
import type { User } from "../generated/prisma";
import { PrismaService } from "../prisma/prisma.service";
import { type Job, PREP_QUEUE, QueueService } from "../queue/queue";
import type { PrepJobData } from "../queue/types";
import { SCAN_CAP_DAYS, SIT_MIN } from "../scheduler/constants";
import { SchedulerService } from "../scheduler/scheduler.service";
import { DAY_MS, MS_PER_MINUTE } from "../scheduler/time";
import { fitSize, prepSize } from "./sizing";
import { prepTitles } from "./titles";

/** An exam or assignment row, or an LMS assignment plan (`id` null, keyed by `externalKey`). A synced row's key tells an LMS quiz. */
export interface PrepParent {
  id: string | null;
  externalKey?: string;
  title: string;
  kind: PrepKind;
  /** The exam's start, or the assignment's deadline. */
  deadline: Date;
  lmsCourseId?: number | null;
  /** LMS description, HTML. */
  note?: string | null;
  /** An assignment's link. */
  location?: string | null;
  /** The exam's format, one of `EXAM_FORMATS`. */
  examFormat?: string | null;
  /** The section's credits; the default when unknown. */
  credits?: number | null;
  /** zen: the student's own level in the course, from their marks; 1 when unknown. */
  mult?: number | null;
}

export type PrepPlanOutcome =
  | { status: "PLACED"; sessionId: string; startsAt: Date }
  /** A moved exam's open sittings were planned again. */
  | { status: "REPLANNED" }
  /** A plan for this parent exists, or was deleted by the student. */
  | { status: "SKIPPED_EXISTS" };

const isUniqueViolation = (err: unknown) =>
  (err as { code?: string }).code === "P2002";

/** The time a plan's sittings must end by: an exam's `prepDue`, an assignment's deadline. */
export function pieceDue(kind: PrepKind, due: Date, now: Date): Date {
  return kind === "EXAM" ? prepDue(due, now) : due;
}

/** The earliest a plan's sittings may start: `startDays` before the parent is due. */
const earliestOf = (due: Date, startDays: number) =>
  new Date(due.getTime() - startDays * DAY_MS);

/** Plans an exam or assignment as flexible sittings. A plan never moves a chosen session. */
export class PrepService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduler: SchedulerService,
  ) {}

  async planFor(
    user: User,
    parent: PrepParent,
    now: Date,
  ): Promise<PrepPlanOutcome> {
    if (parent.id === null && !parent.externalKey)
      throw new Error("An assignment plan needs an externalKey");
    // Any row for this parent, deleted or not, means the plan was made already.
    const own =
      parent.id === null
        ? { externalKey: parent.externalKey }
        : { prepForSessionId: parent.id };
    const existing = await this.prisma.session.findFirst({
      where: { userId: user.id, ...own },
      select: { id: true },
    });
    if (existing) return { status: "SKIPPED_EXISTS" };

    return this.write(user, parent, now, {
      planGroupId: randomUUID(),
      anchorKey: parent.id === null ? parent.externalKey : undefined,
    });
  }

  /**
   * Re-plans an assignment after its LMS deadline moved: future sittings the student has not
   * done or edited are deleted, then the work the others do not cover is written again under the
   * same planGroupId. A plan with a moved sitting, or one the student deleted, is left alone.
   */
  async replanPlan(
    user: User,
    externalKey: string,
    newDeadline: Date,
    now: Date,
    title?: string,
  ): Promise<PrepPlanOutcome> {
    const anchor = await this.prisma.session.findFirst({
      where: { userId: user.id, externalKey },
      select: {
        id: true,
        deleted: true,
        planGroupId: true,
        title: true,
        note: true,
        location: true,
        lmsCourseId: true,
      },
    });
    if (!anchor || anchor.deleted || !anchor.planGroupId)
      return { status: "SKIPPED_EXISTS" };
    const group = await this.prisma.session.findMany({
      where: {
        userId: user.id,
        planGroupId: anchor.planGroupId,
        deleted: false,
      },
      select: {
        id: true,
        source: true,
        lastMovedAt: true,
        scheduledStartTime: true,
        completedAt: true,
        detached: true,
        durationMinutes: true,
      },
    });
    // zen: sittings that stay take the new due date too, or every sync would read the old one as moved again.
    const redate = (ids: string[]) =>
      this.prisma.session.updateMany({
        where: { id: { in: ids } },
        data: { deadline: newDeadline },
      });
    if (group.some((s) => s.lastMovedAt)) {
      await redate(group.map((s) => s.id));
      return { status: "SKIPPED_EXISTS" };
    }

    // Done, begun, hand-placed and hand-added sittings stay, and count toward the work.
    const replaced = group.filter(
      (s) =>
        s.source === "LMS" &&
        !s.completedAt &&
        !s.detached &&
        s.scheduledStartTime &&
        s.scheduledStartTime > now,
    );
    const ids = replaced.map((s) => s.id);
    const kept = group.filter((s) => !ids.includes(s.id));
    await this.prisma.session.updateMany({
      where: { id: { in: ids } },
      data: { deleted: true },
    });
    const heir = kept.find((s) => s.source === "LMS") ?? kept[0];
    if (ids.includes(anchor.id)) await this.handKey(externalKey, anchor.id, heir?.id);
    const outcome = await this.write(
      user,
      {
        id: null,
        externalKey,
        title: title || anchor.title,
        kind: "ASSIGNMENT",
        deadline: newDeadline,
        note: anchor.note,
        location: anchor.location,
        lmsCourseId: anchor.lmsCourseId,
      },
      now,
      {
        planGroupId: anchor.planGroupId,
        anchorKey: heir ? undefined : externalKey,
        done: {
          sittings: kept.length,
          minutes: kept.reduce((n, s) => n + s.durationMinutes, 0),
        },
      },
    );
    // Last: until the plan is written, the old date on the keyed row makes the next sync try again.
    await redate(kept.map((s) => s.id));
    return outcome;
  }

  /** zen: the key moves to a sitting that stays, so a run killed here or one with nothing to write still finds the plan. */
  private async handKey(externalKey: string, from: string, to?: string) {
    await this.prisma.session.updateMany({
      where: { id: from },
      data: { externalKey: null },
    });
    if (to)
      await this.prisma.session.update({
        where: { id: to },
        data: { externalKey },
      });
  }

  /**
   * Re-runs a moved exam's prep. Its open sittings take the new deadline and earliest start, then
   * the steward plans them again. Done sittings are not open, so they still count toward the work.
   */
  async replanExam(
    user: User,
    parent: PrepParent & { id: string },
    now: Date,
  ): Promise<PrepPlanOutcome> {
    const open = await this.prisma.session.findMany({
      where: {
        userId: user.id,
        prepForSessionId: parent.id,
        deleted: false,
        completedAt: null,
      },
      select: { id: true },
    });
    if (!open.length) return { status: "SKIPPED_EXISTS" };
    await this.prisma.session.updateMany({
      where: { id: { in: open.map((r) => r.id) } },
      data: {
        deadline: pieceDue(parent.kind, parent.deadline, now),
        notBefore: earliestOf(parent.deadline, prepSize(parent).startDays),
      },
    });
    const res = await this.scheduler.plan(user, now, {
      open: open.map((r) => r.id),
    });
    await this.scheduler.commit(user, res);
    await this.dropPast(user, parent, open.map((r) => r.id));
    return { status: "REPLANNED" };
  }

  /** zen: an exam moved so near that a sitting found no time before it needs that sitting no more. The link is cut, so moving the exam back plans prep again. */
  private async dropPast(
    user: User,
    exam: PrepParent,
    ids: string[],
  ): Promise<void> {
    const rows = await this.prisma.session.findMany({
      where: {
        id: { in: ids },
        userId: user.id,
        source: "AUTO",
        deleted: false,
        detached: false,
      },
    });
    const past = rows.filter(
      (r) =>
        r.scheduledStartTime &&
        r.scheduledStartTime.getTime() + r.durationMinutes * MS_PER_MINUTE >
          exam.deadline.getTime(),
    );
    await this.prisma.session.updateMany({
      where: { id: { in: past.map((r) => r.id) } },
      data: { deleted: true, prepForSessionId: null },
    });
  }

  /** Sizes, places and writes one plan. Callers have checked that it may be written. */
  private async write(
    user: User,
    parent: PrepParent,
    now: Date,
    opts: {
      planGroupId: string;
      anchorKey?: string;
      /** The plan's sittings that stay through a replan. */
      done?: { sittings: number; minutes: number };
    },
  ): Promise<PrepPlanOutcome> {
    const deadline = pieceDue(parent.kind, parent.deadline, now);
    const leftMin = Math.floor(
      (deadline.getTime() - now.getTime()) / MS_PER_MINUTE,
    );
    const full = prepSize(parent);
    // A finished sitting may be cut to an odd length; what is left rounds back to the grid.
    const work =
      Math.round((full.workMinutes - (opts.done?.minutes ?? 0)) / SIT_MIN) * SIT_MIN;
    if (work <= 0) return { status: "REPLANNED" };
    const size = fitSize({ ...full, workMinutes: work }, leftMin);
    const notBefore = earliestOf(parent.deadline, size.startDays);
    // Under 30 min left: one block from now, not placed.
    const short = leftMin < SIT_MIN;
    const lms = parent.kind === "ASSIGNMENT";

    // The plan is one piece of work: the planner sizes its sittings and gives each a start.
    const kind = taskKindOf(
      parent.title,
      lms ? "ASSIGNMENT" : "TASK",
      parent.kind,
    );
    const groupId = randomUUID();
    let sittings: { start: Date; durationMinutes: number }[] = [
      { start: now, durationMinutes: SIT_MIN },
    ];
    if (!short) {
      const res = await this.scheduler.plan(user, now, {
        adds: [
          {
            id: groupId,
            kind,
            durationMinutes: size.workMinutes,
            deadline,
            preferAfter: notBefore,
            maxSit: size.maxSit,
          },
        ],
      });
      const slots = this.scheduler.slotsOf(res, groupId);
      if (!slots.length)
        throw new Error("No free time before the prep deadline");
      await this.scheduler.commit(user, res);
      sittings = slots.map((s) => ({
        start: new Date(s.startMs),
        durationMinutes: s.durationMinutes,
      }));
    }
    const titles = prepTitles(user.lang, parent, sittings.length, opts.done?.sittings);
    let rows: { id: string }[];
    try {
      rows = await this.prisma.$transaction(
        sittings.map(({ durationMinutes, start }, i) =>
          this.prisma.session.create({
            data: {
              // An assignment's sittings are flexible LMS assignments themselves.
              id: i === 0 ? groupId : randomUUID(),
              type: lms ? "ASSIGNMENT" : "TASK",
              scheduledStartTime: start,
              proposedStartTime: short ? null : start,
              source: lms ? "LMS" : "AUTO",
              title: titles[i],
              durationMinutes,
              deadline,
              notBefore,
              note: parent.note ?? null,
              location: parent.location ?? null,
              prepForSessionId: parent.id,
              externalKey: i === 0 ? opts.anchorKey : undefined,
              lmsCourseId: parent.lmsCourseId ?? null,
              planGroupId: opts.planGroupId,
              userId: user.id,
            },
            select: { id: true },
          }),
        ),
      );
    } catch (err) {
      // The unique index lost a race with a parallel job.
      if (isUniqueViolation(err)) return { status: "SKIPPED_EXISTS" };
      throw err;
    }

    // Two jobs can pass the check above together: the plan with the lowest row id stays.
    // A plan is guarded by its unique externalKey, so only an exam plan needs this.
    const ids = rows.map((r) => r.id);
    const rival =
      parent.id === null
        ? null
        : await this.prisma.session.findFirst({
            where: {
              userId: user.id,
              prepForSessionId: parent.id,
              id: { notIn: ids },
            },
            orderBy: { id: "asc" },
            select: { id: true },
          });
    if (rival && rival.id < [...ids].sort()[0]) {
      await this.prisma.session.deleteMany({ where: { id: { in: ids } } });
      return { status: "SKIPPED_EXISTS" };
    }

    return {
      status: "PLACED",
      sessionId: rows[0].id,
      startsAt: sittings[0].start,
    };
  }
}

/** How long a prep job parked by the kill switch waits before checking the flag again. */

/** Consumer of the `prep-plan` queue. A parent that is gone, or no longer an exam or assignment, is dropped without an attempt. */
export class PrepProcessor {
  /** zen: how much prep a course needs for this student, from their marks. The app sets it (lib/local-api.ts); 1 elsewhere. */
  static markMult: (title: string) => Promise<number> = async () => 1;

  private readonly logger = new Logger(PrepProcessor.name);

  constructor(
    workers: QueueService,
    private readonly prisma: PrismaService,
    private readonly prep: PrepService,
  ) {
    workers.register(PREP_QUEUE, (job) => this.process(job));
  }

  async process(
    job: Job<PrepJobData>,
  ): Promise<PrepPlanOutcome | null> {
    const { userId, parentSessionId, assignment } = job.data;
    if (assignment) return this.processAssignment(userId, assignment);
    if (!parentSessionId) return null;
    const parent = await this.prisma.session.findFirst({
      where: {
        id: parentSessionId,
        userId,
        deleted: false,
        type: { in: ["EXAM", "ASSIGNMENT"] },
        prepForSessionId: null,
      },
      select: {
        id: true,
        title: true,
        type: true,
        scheduledStartTime: true,
        deadline: true,
        note: true,
        lmsCourseId: true,
        scheduleStudyUnitId: true,
        externalKey: true,
      },
    });
    if (!parent) return null;
    // An exam is due at its start, an assignment at its deadline; one already under way or over gets no plan.
    const due =
      parent.type === "EXAM" ? parent.scheduledStartTime : parent.deadline;
    // zen: nor does an exam sooner than the shortest sitting, which would run into it.
    const least = parent.type === "EXAM" ? SIT_MIN * MS_PER_MINUTE : 0;
    if (!due || due <= new Date() || due.getTime() - Date.now() < least) return null;
    // zen: an exam past the planner's span waits: each app open asks again for the exams with no prep.
    if (parent.type === "EXAM" && !job.data.replan && due.getTime() - Date.now() > SCAN_CAP_DAYS * DAY_MS) return null;
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) return null;

    const prep: PrepParent = {
      id: parent.id,
      externalKey: parent.externalKey ?? undefined,
      title: parent.title,
      kind: parent.type as PrepKind,
      deadline: due,
      note: parent.note,
      lmsCourseId: parent.lmsCourseId,
      ...(await this.sectionOf(parent.scheduleStudyUnitId)),
      ...(parent.type === "EXAM" ? { mult: await PrepProcessor.markMult(parent.title).catch(() => 1) } : {}),
    };
    const outcome = job.data.replan
      ? await this.prep.replanExam(user, { ...prep, id: parent.id }, new Date())
      : await this.prep.planFor(user, prep, new Date());
    this.logger.log(`prep for ${parent.id}: ${outcome.status}`);
    return outcome;
  }

  /** The credits and exam format of a portal section; null where unknown. */
  private async sectionOf(
    scheduleStudyUnitId: string | null,
  ): Promise<Pick<PrepParent, "credits" | "examFormat">> {
    const none = { credits: null, examFormat: null };
    if (!scheduleStudyUnitId) return none;
    const section = await this.prisma.portalSection.findUnique({
      where: { scheduleStudyUnitId },
      select: { credits: true, examFormat: true },
    });
    return section ?? none;
  }

  /** Plans an LMS assignment, or re-plans it to a moved deadline. */
  private async processAssignment(
    userId: string,
    assignment: NonNullable<PrepJobData["assignment"]>,
  ): Promise<PrepPlanOutcome | null> {
    const deadline = new Date(assignment.deadline);
    if (deadline <= new Date()) return null;
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) return null;
    const outcome = assignment.replan
      ? await this.prep.replanPlan(
          user,
          assignment.externalKey,
          deadline,
          new Date(),
          assignment.title,
        )
      : await this.prep.planFor(
          user,
          {
            id: null,
            externalKey: assignment.externalKey,
            title: assignment.title,
            kind: "ASSIGNMENT",
            deadline,
            lmsCourseId: assignment.lmsCourseId,
            note: assignment.note,
            location: assignment.location,
          },
          new Date(),
        );
    this.logger.log(`prep for ${assignment.externalKey}: ${outcome.status}`);
    return outcome;
  }
}

