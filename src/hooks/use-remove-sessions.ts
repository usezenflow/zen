import { removeSession } from "@/api/tasks";
import { useToast } from "@/components/ui/toast";
import { hideSessions } from "@/lib/hidden-sessions";
import { t } from "@/lib/i18n";
import { showErrorToast } from "@/lib/task-toasts";
import { deferCommit, UNDO_WINDOW_MS } from "@/lib/undo";

/** Hides the sessions now and deletes them when the undo window closes; the returned function puts them back. */
export function removeLater(ids: string[], onFail: (error: unknown) => void): () => void {
	const hidden = new Map(ids.map((id) => [id, hideSessions({ id })]));
	const restore = () => hidden.forEach((show) => show());
	const cancel = deferCommit(async () => {
		try {
			for (const id of ids) {
				await removeSession(id);
				hidden.delete(id); // gone: a later failure must not show it again
			}
		} catch (error) {
			restore();
			onFail(error);
		}
	});
	return () => {
		cancel();
		restore();
	};
}

/** Hides the sessions at once and deletes them when the undo window closes, one toast and one Undo for all. */
export function useRemoveSessions(): (ids: string[], onClose: () => void, title: string) => void {
	const { toast } = useToast();
	return (ids, onClose, title) => {
		const undo = removeLater(ids, (error) => showErrorToast(toast, error, "Couldn't delete"));
		toast({
			title: ids.length > 1 ? t("Deleted {count} sessions", { count: ids.length }) : t("Deleted {title}", { title }),
			icon: "trash",
			duration: UNDO_WINDOW_MS,
			action: {
				label: t("Undo"),
				onPress: undo,
			},
		});
		onClose();
	};
}
