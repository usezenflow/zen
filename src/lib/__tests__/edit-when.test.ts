import { describe, expect, it } from "vitest";
import { whenText } from "@/lib/home/edit-diff";
import { makeSession } from "@/test/fixtures";

const TZ = "Asia/Ho_Chi_Minh";
// 16/12/2026 23:00 local.
const at = (durationMinutes: number) => makeSession({ type: "TASK", scheduledStartTime: "2026-12-16T16:00:00.000Z", durationMinutes });

describe("whenText", () => {
	it("names the day when a sitting ends past midnight, never 24:00", () => {
		expect(whenText(at(60), TZ, "2026-12-16")).toBe("Wed 16/12, 23:00 to 00:00 tomorrow");
		expect(whenText(at(60), TZ, "2026-12-10")).toBe("Wed 16/12, 23:00 to 00:00 Thu");
		expect(whenText(at(30), TZ, "2026-12-16")).toBe("Wed 16/12, 23:00 to 23:30");
	});
});
