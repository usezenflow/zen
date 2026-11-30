import { describe, expect, it, vi } from "vitest";
import { handle } from "./intents";

vi.mock("expo-app-intents", () => ({}));
const inv = (id: string, name: string) => ({ id, name, params: {}, createdAt: 0 });

describe("shortcut sync intents", () => {
  it("queues the part each action names and clears it", async () => {
    const ask = vi.fn(async () => {}), remove = vi.fn(async () => {});
    await handle([inv("1", "syncTt"), inv("2", "syncEx"), inv("3", "syncLms"), inv("4", "other")], ask, remove);
    expect(ask.mock.calls).toEqual([["tt"], ["ex"], ["lms"]]);
    expect(remove.mock.calls).toEqual([["1"], ["2"], ["3"]]);
  });
});
