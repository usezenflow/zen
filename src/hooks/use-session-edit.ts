import type { UpdateSessionInput } from "@/shared";
import * as Haptics from "expo-haptics";
import { updateSession } from "@/api/tasks";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { showErrorToast } from "@/lib/task-toasts";
import { UNDO_WINDOW_MS } from "@/lib/undo";

/** One row a save writes, with what Undo puts back. */
export interface RowChange {
	id: string;
	now: UpdateSessionInput;
	was: UpdateSessionInput;
}

/**
 * Saves rows in order. A failure puts back the rows already saved and shows the error; otherwise one toast
 * whose Undo patches every row back.
 */
export function useEditSave(): (changes: RowChange[], say: { title: string; times?: { from: string; to: string } }) => Promise<boolean> {
	const { toast } = useToast();
	const revert = (rows: RowChange[]) => Promise.all(rows.map((r) => updateSession(r.id, r.was)));
	return async (changes, say) => {
		const done: RowChange[] = [];
		try {
			for (const change of changes) {
				await updateSession(change.id, change.now);
				done.push(change);
			}
		} catch (error) {
			await revert(done).catch(() => {});
			showErrorToast(toast, error, "Couldn't save");
			return false;
		}
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
		toast({
			title: say.title,
			times: say.times,
			icon: "calendar-clock",
			duration: UNDO_WINDOW_MS,
			action: { label: t("Undo"), onPress: () => void revert(done).catch(() => toast({ title: t("Couldn't save"), variant: "destructive" })) },
		});
		return true;
	};
}
