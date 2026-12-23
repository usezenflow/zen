import { expect, it, vi } from "vitest";

vi.mock("expo-secure-store", () => ({ getItemAsync: async () => JSON.stringify({ studentId: "1", password: "p", portalApiKey: "" }) }));
import { forget, hasLms, hasPortal, loadCreds, type Creds } from "./creds";

const C: Creds = { studentId: "1", password: "p", lmsPassword: "q", portalApiKey: "k" };

it("forgetting one account leaves the other working", () => {
  const noPortal = forget(C, "portal");
  expect([hasPortal(noPortal), hasLms(noPortal)]).toEqual([false, true]); 
  const noLms = forget(C, "lms");
  expect([hasPortal(noLms), hasLms(noLms)]).toEqual([true, false]);
  expect(hasLms(forget(noLms, "portal")) || hasPortal(forget(noLms, "portal"))).toBe(false);
  expect(hasLms({ ...C, lmsPassword: undefined })).toBe(false); // no fallback to the portal password
});

it("takes the build's API key over a saved blank one", async () => {
  vi.stubEnv("EXPO_PUBLIC_DLU_API_KEY", "built");
  expect((await loadCreds())?.portalApiKey).toBe("built");
  vi.unstubAllEnvs();
});
