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
	const running =
		isToday && run.kind === "run" && (["task", "study"].includes(kindOf(run.session)) || (run.session.type === "ASSIGNMENT" && !isDueMark(run.session)))
			? run.session.id
			: null;
	const key = dateKey(day);
	const rows = items
		.filter((s) => s.id !== running)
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
					: moved.has(s.id) || (!!s.planGroupId && moved.has(s.planGroupId))
						? "moved"
						: isToday && FIXED.includes(kind) && end <= now
							? "past"
							: "";
			return { s, kind, tail, start, end, state, fixedDue };
		});
	const behind = (r: (typeof rows)[number]) => r.state === "done" || r.state === "past";
	const order = isToday ? [...rows.filter((r) => !behind(r)), ...rows.filter(behind)] : rows;
	return (
		<View>
			{isToday && run.kind === "run" ? (
				<NowCard
					state={run}
					tz={tz}
					onOpen={() => onOpen(run.session)}
					onDone={() => onDone(run.session)}
					onLater={isUrgent(run.session.deadline, now) ? undefined : () => onContinue(run.session)}
				/>
			) : null}
			{order.length ? (
				<View style={{ marginTop: isToday && run.kind === "run" ? 20 : 0 }}>
					<Panel>
						{order.map(({ s, kind, tail, start, end, state, fixedDue }) => (
							<SessionRow
								key={`${s.id}${tail ? ":tail" : ""}`}
								testID={`day-row.${s.id}`}
								kind={kind}
								title={s.title}
								meta={itemMeta(s, siblings, tz, key)}
								start={kind === "hol" ? `${start.getDate()}/${start.getMonth() + 1}` : tail ? "00:00" : hhmm(start)}
								end={kind === "hol" ? "" : isDueMark(s) ? t("Due time") : hhmm(end)}
								state={state}
								closed={isClosed(s, zonedWallClockToUtc(now, tz), tz)}
								onOpen={() => {
									const target = fixedDue ? dueSitting(s, siblings) : isDueMark(s) || kind === "hol" ? undefined : s;
									if (target) onOpen(target);
								}}
								onDone={fixedDue ? undefined : () => !s.completedAt && onDone(s)}
								onRemove={!fixedDue && kind !== "hol" && !s.completedAt ? () => onRemove(s) : undefined}
							/>
						))}
					</Panel>
				</View>
			) : null}
		</View>
	);
}
