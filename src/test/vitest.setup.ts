import { beforeEach } from "vitest";
import { setLanguage } from "@/lib/i18n";

// zenflow's screens default to Vietnamese; its specs assert the English source strings.
beforeEach(() => setLanguage("en"));
