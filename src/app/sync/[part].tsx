import { useEffect } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { ask } from "@/zen/lib/sync";

const PARTS = ["tt", "ex", "lms"] as const;

/** zen://sync/tt, /ex and /lms: the fallback to the Shortcuts actions, for Tasker, MacroDroid or an "Open URL" step. Queues the part and lands on Home. */
export default function Sync() {
  const { part } = useLocalSearchParams<{ part: string }>();
  useEffect(() => {
    const p = PARTS.find((x) => x === part);
    if (p) void ask(p).catch(() => {});
    router.dismissTo("/"); // a replace would mount a second Home over the one already underneath
  }, [part]);
  return null;
}
