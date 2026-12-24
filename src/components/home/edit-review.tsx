import { Modal, Pressable, ScrollView, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SaveRow } from "@/components/home/edit-bar";
import { T } from "@/components/home/t";
import { UiIcon, type UiIconName } from "@/components/Icons";
import { Backdrop } from "@/components/ui/backdrop";
import { DayHead, ListRow, Panel } from "@/components/ui/panel";
import { SwipeRemove } from "@/components/ui/swipe-remove";
import { TypeBadge } from "@/components/ui/type-badge";
import type { MovedLine } from "@/hooks/use-edit-state";
import type { Change } from "@/lib/home/edit-diff";
import { t } from "@/lib/i18n";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

const FIELD: Record<Change["field"] | "repeat", UiIconName> = { when: "week", due: "later", repeat: "repeat", title: "pencil", place: "pin", note: "page", remind: "bell" };

/** The strike-through of an old value, in the muted ink. */
function Was({ children }: { children: string }) {
	return (
		<T v="meta" style={{ textDecorationLine: "line-through" }}>
			{children}
		</T>
	);
}

/** Every change the line made: the session's fields at their new values, each dropped by a swipe, then each task that moves with it. */
export function EditReview({
	title,
	changes,
	repeat,
	moved,
	onBack,
	onDiscard,
	onSave,
	onDrop,
	droppable,
	loading,
}: {
	title: string;
	changes: Change[];
	repeat: string | null;
	moved: MovedLine[];
	onBack: () => void;
	onDiscard: () => void;
	onSave: () => void;
	onDrop: (field: Change["field"] | "repeat") => void;
	droppable: (field: Change["field"]) => boolean;
	loading?: "preview" | "save" | null;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const insets = useSafeAreaInsets();
	const mine = [...changes.map((c) => ({ field: c.field, now: c.now, was: c.was })), ...(repeat ? [{ field: "repeat" as const, now: repeat, was: null }] : [])];
	const disc = (name: UiIconName) => (
		<View style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: token(dark, "btn") }}>
			<UiIcon name={name} size={22} color={token(dark, "foreground")} />
		</View>
	);
	return (
		<Modal transparent animationType="fade" onRequestClose={onBack}>
			{/* A modal is its own window: gestures need their own root in it on Android. */}
			<GestureHandlerRootView testID="edit.reviewScreen" style={{ flex: 1, paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: Math.max(30, insets.bottom + 12) }}>
				<Backdrop dark={dark} />
				<View style={{ minHeight: 60, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
					<Pressable
						testID="edit.back"
						accessibilityRole="button"
						accessibilityLabel={t("Back")}
						onPress={onBack}
						style={{ width: 56, height: 56, alignItems: "center", justifyContent: "center" }}
					>
						<UiIcon name="left" size={26} color={token(dark, "foreground")} />
					</Pressable>
					<T v="t2" className="min-w-0 flex-1 text-center">{t("{count} changes", { count: mine.length + moved.length })}</T>
					<View style={{ width: 56 }} />
				</View>
				<ScrollView style={{ flex: 1, marginTop: 16 }} showsVerticalScrollIndicator={false}>
					<DayHead name={title} />
					<Panel>
						{mine.map((r) => (
							<SwipeRemove key={r.field} label={[r.now, r.was].filter(Boolean).join(", ")} onRemove={!loading && (r.field === "repeat" || droppable(r.field)) ? () => onDrop(r.field) : undefined}>
								<ListRow testID={`edit.change.${r.field}`} lead={disc(FIELD[r.field])} title={r.now} sub={r.was ? <Was>{r.was}</Was> : undefined} />
							</SwipeRemove>
						))}
					</Panel>
					{moved.length ? (
						<>
							<DayHead name={t("Moved with it")} />
							<Panel>
								{moved.map((m) => (
									<ListRow
										key={m.id}
										testID={`edit.moved.${m.id}`}
										lead={<TypeBadge kind={m.kind} size="mid" />}
										title={m.title}
										sub={
											<T v="meta">
												<T v="meta" style={{ textDecorationLine: "line-through" }}>
													{m.from}
												</T>{" "}
												<T v="meta" w="semibold" className="text-foreground">
													{m.to}
												</T>
											</T>
										}
									/>
								))}
							</Panel>
						</>
					) : null}
				</ScrollView>
				<SaveRow onDiscard={onDiscard} onSave={onSave} loading={loading} />
			</GestureHandlerRootView>
		</Modal>
	);
}
