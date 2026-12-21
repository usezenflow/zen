import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import { pushRecent } from "@/lib/search";

const KEY = "zf.recent-searches";

/** The last searches on this device, newest first. */
export function useRecentSearches() {
	const [recent, setRecent] = useState<string[]>([]);

	useEffect(() => {
		AsyncStorage.getItem(KEY)
			.then((raw) => {
				const parsed: unknown = raw ? JSON.parse(raw) : [];
				if (Array.isArray(parsed)) setRecent(parsed.filter((r): r is string => typeof r === "string"));
			})
			.catch(() => {});
	}, []);

	const remember = useCallback(
		(query: string) => {
			const next = pushRecent(recent, query);
			if (next === recent) return;
			setRecent(next);
			AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
		},
		[recent],
	);

	const clear = useCallback(() => {
		setRecent([]);
		AsyncStorage.removeItem(KEY).catch(() => {});
	}, []);

	return { recent, remember, clear };
}
