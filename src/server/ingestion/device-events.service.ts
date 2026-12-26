import { BadRequestException, } from "../nest";
import type { SyncDeviceEventsResponse } from "@/shared";
import type { Prisma, User } from "../generated/prisma";
import { PrismaService } from "../prisma/prisma.service";
import { SyncDeviceEventsDto } from "../sessions/dto/sync-device-events.dto";
import { SyncConflictsService } from "./sync-conflicts.service";

export class DeviceEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conflicts: SyncConflictsService,
  ) {}

  /** Mirrors non-Zenflow phone calendar events in `[from, to]` as `source: "DEVICE"` rows. */
  async sync(
    dto: SyncDeviceEventsDto,
    user: User,
    now = new Date(),
  ): Promise<SyncDeviceEventsResponse> {
    const from = new Date(dto.from);
    const to = new Date(dto.to);
    if (from > to) throw new BadRequestException("from must be before to");
    const byKey = new Map(dto.events.map((e) => [e.externalKey, e]));
    const events = [...byKey.values()];
    const keys = [...byKey.keys()];
    const since = new Date(now);
    let hasDndChanges = false;

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = keys.length
        ? await tx.session.findMany({
            where: { userId: user.id, externalKey: { in: keys } },
          })
        : [];
      const existingByKey = new Map(
        existing.map((r) => [r.externalKey as string, r]),
      );
      const toCreate: Prisma.SessionCreateManyInput[] = [];
      // Rows that get identical data share one updateMany.
      const updateGroups = new Map<
        string,
        { ids: string[]; data: Prisma.SessionUpdateManyMutationInput }
      >();
      let updated = 0;

      for (const ev of events) {
        const start = new Date(ev.scheduledStartTime);
        const location = ev.location ?? null;
        const note = ev.note ?? null;
        const prev = existingByKey.get(ev.externalKey);
        if (!prev) {
          toCreate.push({
            userId: user.id,
            externalKey: ev.externalKey,
            source: "DEVICE",
            type: ev.type,
            title: ev.title,
            scheduledStartTime: start,
            durationMinutes: ev.durationMinutes,
            deadline: null,
            location,
            note,
            reminderMinutes: [],
            updatedAt: since,
          });
          if (ev.type === "DND") hasDndChanges = true;
          continue;
        }
        // zen: a row this sync removed comes back with its event; one the student deleted does not.
        if (prev.source !== "DEVICE" || prev.dismissed) continue;
        const changed =
          prev.deleted ||
          prev.type !== ev.type ||
          prev.title !== ev.title ||
          prev.scheduledStartTime?.getTime() !== start.getTime() ||
          prev.durationMinutes !== ev.durationMinutes ||
          prev.location !== location ||
          prev.note !== note;
        if (!changed) continue;
        const data = {
          deleted: false,
          type: ev.type,
          title: ev.title,
          scheduledStartTime: start,
          durationMinutes: ev.durationMinutes,
          deadline: null,
          location,
          note,
          updatedAt: since,
        };
        const group = updateGroups.get(JSON.stringify(data));
        if (group) group.ids.push(prev.id);
        else updateGroups.set(JSON.stringify(data), { ids: [prev.id], data });
        updated++;
        if (ev.type === "DND") hasDndChanges = true;
      }

      if (toCreate.length) {
        await tx.session.createMany({ data: toCreate, skipDuplicates: true });
      }
      for (const { ids, data } of updateGroups.values()) {
        await tx.session.updateMany({
          where: { id: { in: ids }, userId: user.id, source: "DEVICE" },
          data,
        });
      }
      const removed = await tx.session.updateMany({
        where: {
          userId: user.id,
          source: "DEVICE",
          deleted: false,
          externalKey: {
            startsWith: "device:",
            ...(keys.length ? { notIn: keys } : {}),
          },
          scheduledStartTime: { gte: from, lte: to },
        },
        data: { deleted: true },
      });
      return { upserted: toCreate.length + updated, removed: removed.count };
    });

    if (hasDndChanges) {
      await this.conflicts.detectAndNotify({
        userId: user.id,
        source: "DEVICE",
        type: "DND",
        since,
        now,
      });
    }
    return result;
  }
}
