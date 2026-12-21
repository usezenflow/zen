import { MAX_TASK_MINUTES } from "@/shared";
import { DAILY_HORIZON } from "../../common/constants";

const MAX_DEVICE_EVENTS = 1000;
const MAX_HOLIDAY_MINUTES = 30 * DAILY_HORIZON;
const DEVICE_KEY_PATTERN = /^device:/;

export class DeviceCalendarEventDto {
  externalKey!: string;

  type!: "HOLIDAY" | "DND";

  title!: string;

  scheduledStartTime!: string;

  durationMinutes!: number;

  location?: string | null;

  note?: string | null;
}

export class SyncDeviceEventsDto {
  from!: string;

  to!: string;

  events!: DeviceCalendarEventDto[];
}
