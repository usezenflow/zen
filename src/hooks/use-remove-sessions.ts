import { removeSession } from "@/api/tasks";
import { useToast } from "@/components/ui/toast";
import { hideSessions } from "@/lib/hidden-sessions";
import { t } from "@/lib/i18n";
import { showErrorToast } from "@/lib/task-toasts";
import { deferCommit, UNDO_WINDOW_MS } from "@/lib/undo";

/** Hides the sessions at once and deletes them when the undo window closes, one toast and one Undo for all. */
export function useRemoveSessions(): (ids: string[], onClose: () => void, title: string) => void {
	const { toast } = useToast();
	return (ids, onClose, title) => {
		const restores = ids.map((id) => hideSessions({ id }));
		const restore = () => restores.forEach((r) => r());
		const cancel = deferCommit(async () => {
			try {
				for (const id of ids) await removeSession(id);
			} catch (error) {
				restore();
				showErrorToast(toast, error, "Couldn't delete");
			}
		});
		toast({
			title: ids.length > 1 ? t("Deleted {count} sessions", { count: ids.length }) : t("Deleted {title}", { title }),
			icon: "trash",
			duration: UNDO_WINDOW_MS,
			action: {
				label: t("Undo"),
				onPress: () => {
					cancel();
					restore();
				},
			},
		});
		onClose();
	};
}
