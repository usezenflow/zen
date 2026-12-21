import { useEffect } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { ask } from "@/zen/lib/sync";

const PART = { tt: "tt", ex: "ex", lms: "lms" } as const;

/** zen://sync/tt, /ex and /lms: the fallback to the Shortcuts actions, for Tasker, MacroDroid or an "Open URL" step. Queues the part and lands on Home. */
export default function Sync() {
  const { part } = useLocalSearchParams<{ part: string }>();
  useEffect(() => {
    const p = PART[part as keyof typeof PART];
    if (p) void ask(p).catch(() => {});
    router.replace("/");
  }, [part]);
  return null;
}
