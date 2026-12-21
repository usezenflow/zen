import type { Widget } from "expo-widgets";

import type { WidgetData, WidgetName } from "./data";
import ZenExam from "./ZenExam.ios";
import ZenLive from "./ZenLive.ios";
import ZenLock from "./ZenLock.ios";
import ZenNext from "./ZenNext.ios";
import ZenScan from "./ZenScan.ios";
import ZenTalk from "./ZenTalk.ios";
import ZenToday from "./ZenToday.ios";

export const widgets: Partial<Record<WidgetName, Widget<WidgetData>>> = { ZenNext, ZenTalk, ZenScan, ZenExam, ZenToday, ZenLock };
/** The Live Activity for the running block (live.ts keeps it in step). */
export const live = ZenLive;
