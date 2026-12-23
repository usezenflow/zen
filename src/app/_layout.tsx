import "@/zen/lib/matchall"; // first: Hermes matchAll loses named groups, fixed before any reader code runs
import { me } from "@/api/auth";
import { BootScreen } from "@/components/brand/boot-screen";
import { HintLoader } from "@/components/brand/hint-loader";
import { DURATION } from "@/lib/motion";
import { ErrorMark } from "@/components/brand/state-marks";
import { PortalHost } from "@/components/primitives/portal";
import { Aurora } from "@/components/ui/glass-kit";
import { StateBlock } from "@/components/ui/state-block";
import { ToastProvider } from "@/components/ui/toast";
import { useConnectivityWatch } from "@/hooks/use-connectivity-watch";
import { useDevOfflineToggle } from "@/hooks/use-dev-offline-toggle";
import { useDeviceCalendarSync } from "@/hooks/use-device-calendar";
import { useCampus } from "@/hooks/use-campus";
import { useIosWidgetSync } from "@/hooks/use-ios-widget-sync";
import { useIntentSync } from "@/hooks/use-intent-sync";
import { useLanguage } from "@/hooks/use-language";
import { useNotificationsSubscription } from "@/hooks/use-notifications";
import { useLocalNotifications } from "@/hooks/use-local-notifications";
import { usePushRegistration } from "@/hooks/use-push-registration";
import { useUserStore } from "@/hooks/use-user-store";
import { setAndroidNavigationBar } from "@/lib/android-navigation-bar";
import { restoreSessionCookie, serverIsReady } from "@/lib/api-client";
import { NAV_THEME } from "@/lib/constants";
import { setLanguage, t } from "@/lib/i18n";
import { routeForSession } from "@/lib/onboarding";
import { loadPreferences } from "@/lib/preferences";
import { cacheSessionUser, clearCachedSessionUser, readCachedSessionUser } from "@/lib/session";
import { sessionIsDead } from "@/lib/session-guard";
import { loadThemePreference } from "@/lib/theme-preference";
import { useColorScheme } from "@/lib/useColorScheme";
import "./global.css";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { isAxiosError } from "axios";
import { useFonts } from "expo-font";
import { type Href, SplashScreen, Stack, type Theme, ThemeProvider, useRouter, useSegments } from "expo-router";
import * as React from "react";
import { StatusBar, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

const NAV_FONT_FAMILY = "Geist";
const LIGHT_THEME: Theme = {
	dark: false,
	// Clear, or navigators paint over the backdrop and its glow.
	colors: { ...NAV_THEME.light, background: "transparent" },
	fonts: {
		regular: { fontFamily: NAV_FONT_FAMILY, fontWeight: "400" },
		medium: { fontFamily: NAV_FONT_FAMILY + "-Medium", fontWeight: "500" },
		bold: { fontFamily: NAV_FONT_FAMILY + "-SemiBold", fontWeight: "600" },
		heavy: { fontFamily: NAV_FONT_FAMILY + "-Bold", fontWeight: "700" },
	},
};
const DARK_THEME: Theme = {
	dark: true,
	colors: { ...NAV_THEME.dark, background: "transparent" },
	fonts: LIGHT_THEME.fonts,
};

/** Catches a crash in the root layout: the koi, upside down, with a retry. */
export function ErrorBoundary({ retry }: { error: Error; retry: () => void }) {
	return (
		<View className="flex-1 items-center justify-center bg-background px-6">
			<StateBlock testID="app.crash" mark={<ErrorMark size={84} />} title={t("Something went wrong")} text={t("Zenflow is having trouble. Try again shortly.")} action={{ label: t("Try again"), onPress: retry }} />
		</View>
	);
}

// A deep link / push tap that cold-starts straight into a modal still gets the
// calendar underneath, so closing it has somewhere to go back to.
export const unstable_settings = { anchor: "(app)" };

SplashScreen.preventAutoHideAsync().catch(() => {});

/**
 * Headless: registers this device for native push while signed in and routes
 * a tapped notification. Rendered as a sibling of <Stack>
 * so its `useRouter()` sits under the mounted navigator.
 */
function PushRegistrar() {
	useLanguage();
	usePushRegistration();
	useLocalNotifications();
	useIntentSync();
	return null;
}

/**
 * Headless: the campus sync, the stats flush, the phone calendar and the widgets, then Settings and Search mounted ahead
 * of their first visit. Mounted once the splash has lifted, so they never compete with the first paint.
 */
function AfterBoot() {
	useCampus();
	useDeviceCalendarSync();
	useIosWidgetSync();
	const router = useRouter();
	const segments = useSegments() as string[];
	const onHome = segments[0] === "(app)" && segments.length === 1;
	const warmed = React.useRef(false);
	React.useEffect(() => {
		// Only from Home: preloading an open screen would drop its params.
		if (warmed.current || !onHome) return;
		const timers = ["/(app)/settings", "/(app)/search"].map((to, i) =>
			setTimeout(() => {
				warmed.current = i === 1;
				router.prefetch(to as Href);
			}, 1000 * (i + 1)),
		);
		return () => timers.forEach(clearTimeout);
	}, [onHome, router]);
	return null;
}

/**
 * Headless: subscribes to live SSE notifications (/notifications/stream),
 * presents foreground tap-to-act toast, and triggers AppState catch-up fetch.
 */
function NotificationsSubscriber() {
	useLanguage();
	useNotificationsSubscription();
	useConnectivityWatch();
	useDevOfflineToggle();
	return null;
}

export default function RootLayout() {
	useLanguage();
	// Geist font family loaded from mobile/assets/fonts:
	const [fontsLoaded, fontError] = useFonts({
		Geist: require("../../assets/fonts/Geist-Regular.ttf"),
		"Geist-Medium": require("../../assets/fonts/Geist-Medium.ttf"),
		"Geist-SemiBold": require("../../assets/fonts/Geist-SemiBold.ttf"),
		"Geist-Bold": require("../../assets/fonts/Geist-Bold.ttf"),
		"Geist-ExtraBold": require("../../assets/fonts/Geist-ExtraBold.ttf"),
		"GeistMono-Regular": require("../../assets/fonts/GeistMono-Regular.ttf"),
		"GeistMono-Medium": require("../../assets/fonts/GeistMono-Medium.ttf"),
	});
	const { colorScheme, isDarkColorScheme } = useColorScheme();
	// The saved theme applies before BootScreen first draws, so it never flips mid splash.
	const [themeLoaded, setThemeLoaded] = React.useState(false);
	React.useEffect(() => {
		loadThemePreference()
			.catch(() => {})
			.finally(() => setThemeLoaded(true));
	}, []);
	const setUser = useUserStore((s) => s.setUser);
	const setLoading = useUserStore((s) => s.setLoading);
	const loading = useUserStore((s) => s.loading);

	React.useEffect(() => {
		setAndroidNavigationBar(colorScheme);
	}, [colorScheme]);

	// Hydrate the session once: show the secure-store cache immediately, then
	// reconcile against `/auth/me` in the background (CLAUDE.md §7 — cookie
	// sessions, no JWT to decode client-side).
	//
	// Everything here is wrapped in one try/finally: `setLoading(false)` must
	// run no matter what throws above it. Previously only the `me()` call was
	// guarded, so a throw from `readCachedSessionUser`/`restoreSessionCookie`
	// (e.g. `expo-secure-store` has no web implementation) skipped the
	// `finally` entirely, leaving `loading` stuck `true` forever — which makes
	// the route guards stuck on the loading state forever.
	React.useEffect(() => {
		(async () => {
			setLoading(true);
			// The cached user is only the offline fallback: read it alongside the
			// preferences / cookie restore and `/auth/me` instead of in front of them.
			const cachedRead = readCachedSessionUser().catch((err) => {
				console.warn("[_layout] Session cache read error:", err);
				return null;
			});
			try {
				// Independent reads; only `me()` below needs the cookie restored.
				const [cachedPrefs] = await Promise.all([loadPreferences(), restoreSessionCookie()]);
				setLanguage(cachedPrefs.language);
			} catch (err) {
				console.warn("[_layout] Session cache read error:", err);
			}

			// Resolve `/auth/me` *before* dropping the splash, so a dead session goes
			// straight to login instead of flashing the cached user's calendar first.
			// The cache is only a fallback for when the server is unreachable.
			try {
				const fresh = await me();
				setUser(fresh);
				// Best effort: a keychain failure must not swap the fresh user for the cached one below.
				void (fresh ? cacheSessionUser(fresh) : clearCachedSessionUser()).catch(() => {});
			} catch (err) {
				const status = isAxiosError(err) ? err.response?.status : undefined;
				const refused = status === 401 || status === 403;
				if (sessionIsDead(status, refused && (await serverIsReady()))) {
					// A healthy server refused the session: it is dead.
					setUser(null);
					void clearCachedSessionUser().catch(() => {});
				} else {
					// Offline / timeout / 5xx, or a 401/403 from a server that is itself
					// unwell: fall back to the cached user and keep the saved calendar.
					const cached = await cachedRead;
					if (cached) setUser(cached);
				}
			} finally {
				setLoading(false);
			}
		})();
	}, []);

	// The session is resolved but the route guards may still have to switch group (e.g. a
	// signed-out launch lands on the "/" calendar first). Keep the splash up
	// until the focused group is the one the gate wants, so the wrong screen
	// never flashes before the redirect.
	const segments = useSegments();
	const sessionUser = useUserStore((s) => s.user);
	const routeSettled = !loading && routeForSession(!!sessionUser, segments[0] as string) === null;
	// Safety net only for a redirect that never settles; it starts once the
	// session has resolved, so a slow `/auth/me` can't trip it early.
	const [splashTimedOut, setSplashTimedOut] = React.useState(false);
	React.useEffect(() => {
		if (loading) return;
		const t = setTimeout(() => setSplashTimedOut(true), 1500);
		return () => clearTimeout(t);
	}, [loading]);

	// The native splash only has to cover font loading: once fonts are in, the
	// `BootScreen` overlay below takes over (same logo, same spot) and carries
	// the wait for the session / redirect. The native splash lifts only after
	// `BootScreen` reports it has painted (`onShown`), so there is no blank frame
	// between the two.
	const [bootDone, setBootDone] = React.useState(false);
	const bootReady = !loading && (routeSettled || splashTimedOut);
	const handleBootDone = React.useCallback(() => setBootDone(true), []);

	// Tips cover the wait after sign-in. A cold launch is not a
	// transition, so the first resolved session is only recorded.
	const [hintStage, setHintStage] = React.useState<1 | null>(null);
	const handleHintDone = React.useCallback(() => setHintStage(null), []);
	const lastSession = React.useRef<boolean | null>(null);
	React.useEffect(() => {
		if (loading) return;
		const signedIn = !!sessionUser;
		const prev = lastSession.current;
		lastSession.current = signedIn;
		if (prev === null) return;
		if (!prev && signedIn) setHintStage(1);
	}, [loading, sessionUser]);
	const hideNativeSplash = React.useCallback(() => {
		SplashScreen.hideAsync().catch((err) => {
			console.warn("[_layout] SplashScreen.hideAsync warning:", err);
		});
	}, []);
	// Safety net: if `BootScreen` never reports (e.g. its layout never fires),
	// do not leave the native splash up forever.
	React.useEffect(() => {
		if (!(fontsLoaded || fontError) || !themeLoaded) return;
		const t = setTimeout(hideNativeSplash, 3000);
		return () => clearTimeout(t);
	}, [fontsLoaded, fontError, themeLoaded, hideNativeSplash]);

	if ((!fontsLoaded && !fontError) || !themeLoaded) {
		return null;
	}

	return (
		// `GestureHandlerRootView` wraps `ToastProvider` (not the other way
		// around) — `Toast`'s swipe-to-dismiss uses `GestureDetector`, which
		// throws a render error without a `GestureHandlerRootView` ancestor,
		// and `ToastProvider` renders its toast stack as a sibling of
		// `children` (outside whatever `children` wraps), so it needs to be
		// *inside* this root, not outside it.
		//
		// `PortalHost` must live inside this root too, not as a sibling of it:
		// `components/primitives/portal.tsx`'s `Portal`/`PortalHost` isn't a
		// true native portal — it just renders the portaled children wherever
		// `PortalHost` sits in the React tree via a shared Zustand store, so
		// that's also where they land in the native view hierarchy. Rendering
		// `PortalHost` as a sibling after `</GestureHandlerRootView>` put any
		// `GestureDetector` inside a portaled component (e.g. `DragToastCard`
		// via `DragToastStack`, see `components/calendar/drag-toast-stack.tsx`)
		// outside the gesture root, which is exactly the
		// "GestureDetector must be used as a descendant of
		// GestureHandlerRootView" crash. Kept last among the root's children so
		// portaled content still paints on top of the Stack.
		<GestureHandlerRootView style={{ flex: 1 }}>
			<ToastProvider>
				<ThemeProvider value={isDarkColorScheme ? DARK_THEME : LIGHT_THEME}>
					<BottomSheetModalProvider>
						{/* Paper and the aurora sit behind every route; screens stay transparent to show them. */}
						<View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: NAV_THEME[isDarkColorScheme ? "dark" : "light"].background }]}>
							<Aurora />
						</View>
						<Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "transparent" } }}>
							{/* Guards, not a post-hoc redirect: a screen outside the current
                  session state is never mounted, so a signed-out or
                  signed-out user can't see the calendar flash before
                  being bounced. No transition between the groups. While the
                  session is still loading every group is mounted (under the
                  splash), so the launch URL "/" resolves to a real screen
                  instead of a 404; the guards narrow once it's known. */}
							<Stack.Screen name="(app)" options={{ animation: "none" }} />
							{/* Add from text: a pasted message becomes reviewed sessions. */}
							{/* Spotlight overlay over the calendar: create. */}
							<Stack.Screen name="create" options={{ presentation: "transparentModal", animation: "fade" }} />
							{/* The inbox fades in, as the other top bar screens do. */}
							<Stack.Screen name="notifications" options={{ animation: "fade", animationDuration: DURATION.base }} />
						</Stack>
						<PushRegistrar />
						{bootDone && <AfterBoot />}
						<NotificationsSubscriber />
						{/* Visible and themed, not `hidden`: on Android a hidden status
                bar still reserves its strip, which showed as an empty band
                above every screen's header.
                `backgroundColor` is gone from this SDK's `StatusBar` type
                entirely (Android's mandatory edge-to-edge display removed
                it, same as `expo-navigation-bar`'s style/color setters --
                see `lib/android-navigation-bar.ts`) -- the status bar is now
                always transparent over whatever's drawn beneath it. Flagged:
                needs a real design pass if Android's status bar area should
                still read as themed (e.g. a themed scrim behind it), not a
                drop-in fix. */}
						<StatusBar barStyle={isDarkColorScheme ? "light-content" : "dark-content"} />
					</BottomSheetModalProvider>
				</ThemeProvider>
			</ToastProvider>

			<PortalHost />
			{/* Our own splash, over everything until the session + redirect settle. */}
			{!bootDone && <BootScreen ready={bootReady} onShown={hideNativeSplash} onDone={handleBootDone} />}
			{hintStage !== null && <HintLoader ready={routeSettled} stage={hintStage} onDone={handleHintDone} />}
		</GestureHandlerRootView>
	);
}
