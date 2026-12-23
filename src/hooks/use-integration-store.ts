import type { IntegrationProvider, IntegrationStatus } from "@/shared";
import { create } from "zustand";
import { useUserStore } from "@/hooks/use-user-store";

type State = {
	integrations: IntegrationStatus[];
	loading: boolean;
};

type Action = {
	setIntegrations: (integrations: IntegrationStatus[]) => void;
	setLoading: (loading: boolean) => void;
	updateIntegration: (provider: IntegrationProvider, status: Partial<IntegrationStatus>) => void;
};

export const useIntegrationStore = create<State & Action>((set) => ({
	integrations: [],
	loading: true,
	setIntegrations: (integrations) => set({ integrations, loading: false }),
	setLoading: (loading) => set({ loading }),
	updateIntegration: (provider, status) =>
		set((state) => ({
			// Added when the list never loaded, or an account just connected would keep reading "Not connected".
			integrations: state.integrations.some((i) => i.provider === provider)
				? state.integrations.map((i) => (i.provider === provider ? { ...i, ...status } : i))
				: [...state.integrations, { provider, connected: false, lastSyncedAt: null, lastSyncStatus: null, lastSuccessAt: null, failing: false, ...status }],
		})),
}));

// Per-user, like the notifications store: reset when the signed-in user changes.
useUserStore.subscribe((state, prev) => {
	if (state.user?.id !== prev.user?.id) {
		useIntegrationStore.setState({ integrations: [], loading: true });
	}
});
