import { describe, expect, it } from "vitest";
import { notificationCategory, notificationEventKind } from "./notification";

describe("notification classification", () => {
  it("classifies prep.ready as a ready PLAN notification", () => {
    expect(notificationEventKind("prep.ready")).toBe("READY");
    expect(notificationCategory("prep.ready")).toBe("PLAN");
  });

  it("reads an unknown event as a plain update instead of throwing", () => {
    expect(notificationEventKind("unknown.thing")).toBe("UPDATED");
    expect(notificationCategory("unknown.thing")).toBe("PLAN");
  });
});
