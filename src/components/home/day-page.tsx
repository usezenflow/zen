import { zonedDate, zonedWallClockToUtc } from "@/core";
import { isFlexible, isUrgent, type Session } from "@/shared";
import { addMinutes } from "date-fns";
import { View } from "react-native";
import { KoiMark } from "@/components/brand/koi";
import { NowCard } from "@/components/home/now-card";
import { type RowState, SessionRow } from "@/components/home/session-row";
import { Panel } from "@/components/ui/panel";
import { StateBlock } from "@/components/ui/state-block";
import { dueSitting, isDueRow } from "@/lib/home/due-rows";
import { isDueMark, itemMeta, kindOf } from "@/lib/home/kind";
import { hhmm, type NowState } from "@/lib/home/now";
import { t } from "@/lib/i18n";
import { dateKey, isContinuationEntry } from "@/lib/month-date-math";
import { isClosed } from "@/lib/session-complete";

const FIXED = ["lec", "exam", "dnd"];

export interface DayPageProps {
	day: Date;
	isToday: boolean;
	items: Session[];
	siblings: Session[];
	tz: string;
	now: Date;
	run: NowState;
	moved: Set<string>;
	onOpen: (s: Session) => void;
	onDone: (s: Session) => void;
	onRemove: (s: Session) => void;
	onContinue: (s: Session) => void;
}

/** One day: the running session as the now card, what is left, then what is behind (mockups/app.js `dayPage`). */
export function DayPage({ day, isToday, items, siblings, tz, now, run, moved, onOpen, onDone, onRemove, onContinue }: DayPageProps) {
	if (!items.length)
		return <StateBlock testID="home.state" mark={<KoiMark size={44} />} title={t("Nothing on this day")} text={t("Rest, or add a new task")} />;
	const live = isToday && run.kind === "run" && !isDueMark(run.session) ? run : null;
	// Work gets the card; a class or an exam stays in its row, marked as on now.
	const card = live && ["task", "study", "asg"].includes(kindOf(live.session)) ? live : null;
	const key = dateKey(day);
	const rows = items
		.filter((s) => s.id !== card?.session.id)
		.map((s) => {
			const kind = kindOf(s);
			const due = isDueMark(s);
			const fixedDue = isDueRow(s);
			const tail = isContinuationEntry(s);
			const start = zonedDate(s.scheduledStartTime as string, tz);
			const end = addMinutes(start, s.durationMinutes);
			const late =
				!s.completedAt &&
				(kind === "task" || kind === "study" || (kind === "asg" && !due)) &&
				isFlexible(s) &&
				!!s.deadline &&
				Date.parse(s.deadline) < end.getTime();
			const state: RowState = s.completedAt
				? "done"
				: late
					? "late"
					: moved.has(s.id)
						? "moved"
						: s.id === live?.session.id
							? "now"
							: isToday && FIXED.includes(kind) && end <= now
								? "past"
								: "";
			// Nothing to open (a holiday, a due marker with no target): the row is not a button.
				const target = fixedDue ? dueSitting(s, siblings) : isDueMark(s) || kind === "hol" ? undefined : s;
				return { s, kind, tail, start, end, state, fixedDue, target };
		});
	const behind = (r: (typeof rows)[number]) => r.state === "done" || r.state === "past";
	// Today, what is behind is a group of its own: in one list its times ran out of order.
	const groups = (isToday ? [rows.filter((r) => !behind(r)), rows.filter(behind)] : [rows]).filter((g) => g.length);
	return (
		<View style={{ gap: 12 }}>
			{card ? (
				<NowCard
					state={card}
					tz={tz}
					onOpen={() => onOpen(card.session)}
					onDone={() => onDone(card.session)}
					// The server continues tasks only.
					onLater={card.session.type !== "TASK" || isUrgent(card.session.deadline, now) ? undefined : () => onContinue(card.session)}
				/>
			) : null}
			{groups.map((group) => (
				<Panel key={isToday && behind(group[0]) ? "behind" : "left"}>
					{group.map(({ s, kind, tail, start, end, state, fixedDue, target }) => (
						<SessionRow
							key={`${s.id}${tail ? ":tail" : ""}`}
							testID={`day-row.${s.id}`}
							kind={kind}
							title={s.title}
							meta={itemMeta(s, siblings, tz, key)}
							start={kind === "hol" ? `${start.getDate()}/${start.getMonth() + 1}` : tail ? "00:00" : hhmm(start)}
							end={kind === "hol" ? "" : isDueMark(s) ? t("Due") : hhmm(end)}
							state={state}
							pct={state === "now" && live ? live.progress * 100 : 0}
							closed={isClosed(s, zonedWallClockToUtc(now, tz), tz)}
							onOpen={target ? () => onOpen(target) : undefined}
							onDone={fixedDue ? undefined : () => !s.completedAt && onDone(s)}
							onRemove={!fixedDue && kind !== "hol" && !s.completedAt ? () => onRemove(s) : undefined}
						/>
					))}
				</Panel>
			))}
		</View>
	);
}
