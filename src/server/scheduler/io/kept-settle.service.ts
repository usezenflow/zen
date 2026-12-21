import { runCronJob } from "@/server/observability";
import { SchedulerService } from "../scheduler.service";

/** Settles kept proposals every five minutes, so placement never writes on read. */
export class KeptSettleService {
  constructor(private readonly scheduler: SchedulerService) {}

  async handleCron(): Promise<void> {
    await runCronJob("kept-settle", () => this.scheduler.settleDue(new Date()));
  }
}
