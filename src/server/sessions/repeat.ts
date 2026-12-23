import { minutesToUtc } from "../common/utils";
import type { Prisma, User } from "../generated/prisma";
import { BadRequestException } from "../nest";
import type { PrismaService } from "../prisma/prisma.service";
import { FLEX_CAP_DAYS } from "../scheduler/constants";
import { expandRrule } from "../scheduler/recurrence";
import { DAY_MS, addDaysStr, localDateStr } from "../scheduler/time";
import type { CreateSessionDto } from "./dto/session.dto";

/**
 * A repeating task as one dto per local day the rule lands on within `FLEX_CAP_DAYS` (30), each bounded to its day.
 * Days spanning 2 local days or fewer make one task of every day's work, in sittings of one day's length,
 * allowed on those days and due at the end of the last.
 */
export function repeatDays(
  dto: CreateSessionDto,
  now: Date,
  tz: string,
): CreateSessionDto[] {
  if (!dto.rrule) return [dto];
  // A task repeats by day; its hours come from windows and clocks, so BYHOUR never skips today.
  const rule = dto.rrule
    .split(";")
    .filter((part) => !/^BY(HOUR|MINUTE|SECOND)=/i.test(part))
    .join(";");
  // Walk whole local days from today's midnight, so the clock time never drops today or an UNTIL day.
  // zen: a repeat said to begin later walks from that day.
  const from = dto.notBefore ? new Date(Math.max(+now, Date.parse(dto.notBefore))) : now;
  const todayStart = minutesToUtc(localDateStr(from, tz), 0, tz);
  const days = expandRrule(
    rule,
    todayStart,
    todayStart,
    new Date(todayStart.getTime() + FLEX_CAP_DAYS * DAY_MS),
    tz,
  );
  if (days.length === 0)
    throw new BadRequestException("rrule ends before the block starts");
  const local = [...new Set(days.map((d) => localDateStr(d, tz)))].sort();
  const last = local[local.length - 1];
  if (last <= addDaysStr(local[0], 1))
    return [
      {
        ...dto,
        rrule: null,
        days: local,
        ...(local.length > 1 && {
          durationMinutes: local.length * dto.durationMinutes,
          sittingMinutes: dto.sittingMinutes ?? dto.durationMinutes,
        }),
        deadline: minutesToUtc(addDaysStr(last, 1), 0, tz).toISOString(),
      },
    ];
  return local.map((day) => ({
    ...dto,
    rrule: null,
    days: undefined,
    notBefore: minutesToUtc(day, 0, tz).toISOString(),
    deadline: minutesToUtc(addDaysStr(day, 1), 0, tz).toISOString(),
  }));
}

/** Soft-deletes the prep sessions matching `where`; returns their ids. */
export async function removePrep(
  prisma: PrismaService,
  where: Prisma.SessionWhereInput,
  user: User,
): Promise<string[]> {
  const preps = await prisma.session.findMany({
    where: { ...where, userId: user.id, deleted: false },
    select: { id: true },
  });
  const ids = preps.map((p) => p.id);
  await prisma.session.updateMany({
    where: { id: { in: ids } },
    data: { deleted: true },
  });
  return ids;
}
