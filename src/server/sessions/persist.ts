import { DAILY_HORIZON } from "../common/constants";
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "../nest";
import { uuid as randomUUID } from "@/server/prisma/store";
import { Prisma, type Session, type User } from "../generated/prisma";
import type { PrismaService } from "../prisma/prisma.service";
import { SCAN_CAP_DAYS } from "../scheduler/constants";
import { expandRrule } from "../scheduler/recurrence";
import { DAY_MS, localMinutesOfDay } from "../scheduler/time";
import type { CreateSessionDto, UpdateSessionDto } from "./dto/session.dto";
import { insertFixedSession } from "./fixed-session-writer";

/** Bound columns of a flexible row; `clocks` stores JSON. */
export const bounds = (x: Partial<CreateSessionDto> | UpdateSessionDto) => ({
  ...(x.notBefore !== undefined && {
    notBefore: x.notBefore ? new Date(x.notBefore) : null,
  }),
  ...(x.windows && { windows: x.windows }),
  ...(x.clocks !== undefined && {
    clocks: x.clocks?.length
      ? (x.clocks as unknown as Prisma.InputJsonArray)
      : Prisma.DbNull,
  }),
  ...(x.days && { days: x.days }),
});

export async function findSession(
  prisma: Pick<PrismaService, "session">,
  where: Prisma.SessionWhereInput,
  user: User,
  id: string,
): Promise<Session> {
  const row = await prisma.session.findFirst({
    where: { ...where, userId: user.id, deleted: false },
    orderBy: { createdAt: "asc" },
  });
  if (!row) throw new NotFoundException(`Cannot find session with id ${id}`);
  return row;
}

export async function insertTask(
  prisma: Pick<PrismaService, "session">,
  dto: CreateSessionDto,
  user: User,
  deadline: Date,
  start: Date,
  id?: string,
  proposed = false,
  planGroupId: string | null = null,
  seriesId: string | null = null,
  detached = false,
): Promise<Session> {
  const prep =
    dto.type === "TASK" && dto.prepForSessionId
      ? await prepTarget(prisma, user, dto.prepForSessionId)
      : null;
  return prisma.session.create({
    data: {
      id,
      type: dto.type === "ASSIGNMENT" ? "ASSIGNMENT" : "TASK",
      source: "USER",
      title: dto.title,
      note: dto.note ?? null,
      location: dto.location ?? null,
      reminderMinutes: dto.reminderMinutes ?? [],
      durationMinutes: dto.durationMinutes,
      deadline,
      scheduledStartTime: start,
      proposedStartTime: proposed ? start : null,
      prepForSessionId: prep?.id ?? null,
      planGroupId,
      seriesId,
      detached,
      guessed: !!dto.durationGuessed,
      ...bounds(dto),
      userId: user.id,
    },
  });
}

/** The real row a prep `TASK` links to. One live prep per target. */
export async function prepTarget(
  prisma: Pick<PrismaService, "session">,
  user: User,
  ref: string,
): Promise<{ id: string }> {
  const target = await findSession(prisma, { id: ref }, user, ref);
  if (!["LECTURE", "EXAM", "ASSIGNMENT"].includes(target.type))
    throw new BadRequestException("Prep needs a lecture, exam or assignment");
  const taken = await prisma.session.findFirst({
    where: { userId: user.id, deleted: false, prepForSessionId: target.id },
    select: { id: true },
  });
  if (taken) throw new ConflictException("Prep already exists");
  return { id: target.id };
}

/** The start a fixed session is saved at, to the minute. Throws for a full day that starts at midnight. */
export function fixedStart(dto: CreateSessionDto, tz: string): Date {
  const start = new Date(dto.scheduledStartTime as string);
  start.setUTCSeconds(0, 0);
  if (
    !dto.rrule &&
    dto.durationMinutes === DAILY_HORIZON &&
    localMinutesOfDay(start, tz) === 0
  )
    throw new BadRequestException(
      "Span two or more days, or start after midnight.",
    );
  return start;
}

/**
 * An `EXAM`, `LECTURE` or `DND`: pinned at its start, never placed. A `DND`
 * or `LECTURE` with an rrule is one row per occurrence over `SCAN_CAP_DAYS`
 * from its start.
 */
export async function createFixed(
  prisma: PrismaService,
  dto: CreateSessionDto,
  user: User,
  now: Date,
): Promise<Session[]> {
  const start = fixedStart(dto, user.timezone);
  const from = dto.rrule && now > start ? now : start;
  const seriesId = dto.rrule ? randomUUID() : null;
  const starts = dto.rrule
    ? expandRrule(
        dto.rrule,
        start,
        from,
        new Date(from.getTime() + SCAN_CAP_DAYS * DAY_MS),
        user.timezone,
      )
    : [start];
  if (starts.length === 0)
    throw new BadRequestException("rrule ends before the block starts");
  return prisma.$transaction(async (tx) => {
    const rows: Session[] = [];
    for (const scheduledStartTime of starts)
      rows.push(
        await insertFixedSession(tx, {
          userId: user.id,
          type: dto.type as Exclude<Session["type"], "TASK">,
          source: "USER",
          title: dto.title,
          note: dto.note,
          location: dto.location,
          reminderMinutes: dto.reminderMinutes,
          durationMinutes: dto.durationMinutes,
          scheduledStartTime,
          seriesId,
        }),
      );
    return rows;
  });
}
