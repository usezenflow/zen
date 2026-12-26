import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
	cancelAnimation,
	Easing,
	Extrapolation,
	interpolate,
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withRepeat,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FullWindowOverlay } from "react-native-screens";
import Svg, { Circle } from "react-native-svg";
import { KoiMark } from "@/components/brand/koi";
import { EmptyMark } from "@/components/brand/state-marks";
import { T } from "@/components/home/t";
import { useLanguage } from "@/hooks/use-language";
import { t } from "@/lib/i18n";
import { useReducedMotion } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";
import {
	AlertTriangle,
	Bell,
	CalendarCheck,
	CalendarClock,
	CalendarPlus,
	CalendarX,
	Check,
	type IconComponent,
	Lightbulb,
	Sparkles,
	Trash2,
} from "../Icons";
import { Button } from "./button";
import { Glass } from "./glass";
import { Text } from "./text";

export interface ToastAction {
	label: string;
	onPress: () => void;
}

/** The old time struck, then the new one, beside the title. */
export interface ToastTimes {
	from: string;
	to: string;
}

/** The conflict form: the title opens the sheet, one button settles it. Mint moves, soft keeps, danger is late. */
export interface ToastAsk {
	label: string;
	look?: "move" | "keep" | "late";
	onPress: () => void;
	onOpen: () => void;
}

/** What a toast is about, for callers that must stay free of React Native imports. Each name is its glyph from Icons. */
export type ToastIconName = "calendar-check" | "calendar-clock" | "calendar-plus" | "calendar-x" | "bell" | "lightbulb" | "sparkles" | "trash";
const TOAST_GLYPH: Record<ToastIconName, IconComponent> = {
	"calendar-check": CalendarCheck,
	"calendar-clock": CalendarClock,
	"calendar-plus": CalendarPlus,
	"calendar-x": CalendarX,
	bell: Bell,
	lightbulb: Lightbulb,
	sparkles: Sparkles,
	trash: Trash2,
};
/** `"empty"` draws the brand no-results mark instead of a glyph. */
export type ToastIcon = IconComponent | ToastIconName | "empty";

/** An explicit `#rrggbb` per color scheme. */
export interface ToastAccent {
	light: string;
	dark: string;
}

type ToastVariant = "default" | "destructive" | "warning" | "success" | "info" | "tip";

/** Confirm toast: a message with a choice, no clock. */
export interface ToastConfirm {
	onConfirm: () => void;
	onCancel?: () => void;
	confirmLabel?: string;
	cancelLabel?: string;
	/** Optional second line under the message. */
	description?: string;
	/** Swiping the toast away. Defaults to `onCancel`. */
	onDismiss?: () => void;
}

export interface ToastConfirmOptions extends ToastConfirm {
	variant?: ToastVariant;
}

// iOS-style stack: newest in front, peeking slivers behind, a pill to expand.
// Only the front card's clock runs (with a progress bar); the cards behind it
// wait their turn, and a confirm or `persistent` toast stays until closed.
const STACK_PEEK_LAYERS = 2;
/** How far each card behind the front one peeks out below it. */
const STACK_PEEK_PX = 7;
/** How much narrower each deeper layer is, per side. */
const STACK_INSET_PX = 10;
const EXPANDED_MAX_HEIGHT = 440;
const SWIPE_DISMISS_THRESHOLD = 72;
const SWIPE_DISMISS_VELOCITY = 600;
const ENTRANCE_DURATION = 220;
const EXIT_DURATION = 180;
/** How long a toast stays in front when the caller gives no `duration`. */
const DEFAULT_DURATION = 6000;
const DEFAULT_ERROR_DURATION = 6000;
/** A conflict waits longer: it asks something. */
const ASK_DURATION = 10000;

const TOAST_BOTTOM_INSET = 110;
const TOAST_MAX_WIDTH = 480;

interface ToastProps {
	id: number;
	message: string;
	onHide: (id: number) => void;
	variant?: ToastVariant;
	/** Glyph for the badge — what the toast is about (a calendar, a bell, a
	 * trash can…). Falls back to the variant's generic icon. */
	icon?: ToastIcon;
	duration?: number;
	/** Stays up until closed: no clock, no progress bar. */
	persistent?: boolean;
	action?: ToastAction;
	/** Several choices on one toast (e.g. undo or retry), shown
	 * as a button row; takes precedence over `action`'s single button. */
	actions?: ToastAction[];
	confirm?: ToastConfirm;
	times?: ToastTimes;
	ask?: ToastAsk;
	/** Second line under the message. */
	description?: string;
	/** Stop the auto-dismiss clock (the stack is expanded); it resumes where
	 * it left off. */
	paused?: boolean;
	/** Behind the front card of a collapsed stack: mounted but not drawn, and
	 * its clock waits until it reaches the front. */
	hidden?: boolean;
	/** Gap below the card. */
	spacing?: number;
	/** Where the stack sits; a swipe toward the nearest screen edge dismisses
	 * (down for bottom, up for top), sideways swipes always do. */
	stackPosition?: "top" | "bottom";
}
/** The mark's colour; the words still say what happened. */
const MARK_TOKEN = { default: "foreground", info: "foreground", tip: "foreground", destructive: "destructive", warning: "kindTaskInk", success: "success" } as const;
const ASK_VARIANT = { move: "mint", keep: "secondary", late: "destructive" } as const;
/** With no icon: a success is ticked, a destructive or warning is flagged. Only a plain message draws the koi. */
const VARIANT_GLYPH: Partial<Record<ToastVariant, IconComponent>> = { success: Check, destructive: AlertTriangle, warning: AlertTriangle };

function Toast({
	id,
	message,
	onHide,
	variant = "default",
	icon,
	duration = DEFAULT_DURATION,
	persistent = false,
	action,
	actions,
	confirm,
	times,
	ask,
	description,
	paused = false,
	hidden = false,
	spacing = 10,
	stackPosition = "bottom",
}: ToastProps) {
	const opacity = useSharedValue(0);
	const translateX = useSharedValue(0);
	const translateY = useSharedValue(0);
	const [dragging, setDragging] = useState(false);
	const progress = useSharedValue(0);
	const dismissedRef = useRef(false);

	useLanguage();
	const { isDarkColorScheme } = useColorScheme();
	const isEmpty = icon === "empty";
	const named = typeof icon === "string" && !isEmpty ? TOAST_GLYPH[icon] : undefined;
	const Custom = typeof icon === "function" ? icon : (named ?? VARIANT_GLYPH[variant]);
	const ink = token(isDarkColorScheme, MARK_TOKEN[variant]);

	const autoDismiss = !confirm && !persistent && duration > 0;
	const buttons = confirm ? [] : (actions ?? (action ? [action] : []));
	const stacked = Boolean(confirm) || buttons.length > 1;
	const subtext = description || confirm?.description;
	const primaryVariant = variant === "destructive" ? "destructive" : "default";
	const primaryAction = buttons[0];
	const mark = <View>{isEmpty ? <EmptyMark size={28} /> : Custom ? <Custom size={28} color={ink} /> : <KoiMark size={28} color={ink} />}</View>;
	const hide = useCallback(() => {
		onHide(id);
	}, [onHide, id]);

	// Shared exit path for both the auto-dismiss timer and a manual swipe —
	// `dismissedRef` guards against both firing (e.g. a swipe landing right as
	// the timer expires) so `onHide` never double-fires for the same toast.
	const dismiss = useCallback(
		(direction: 0 | 1 | -1 = 0, vertical: 0 | 1 | -1 = 0) => {
			if (dismissedRef.current) return;
			dismissedRef.current = true;
			if (direction !== 0) {
				translateX.value = withTiming(direction * 400, {
					duration: EXIT_DURATION,
				});
			}
			if (vertical !== 0) {
				translateY.value = withTiming(vertical * 240, {
					duration: EXIT_DURATION,
				});
			}
			opacity.value = withTiming(0, { duration: EXIT_DURATION }, (finished) => {
				if (finished) runOnJS(hide)();
			});
		},
		[hide, opacity, translateX, translateY],
	);
	/** Runs a button and closes the toast. A second tap while it fades does nothing: Undo is only for once. */
	const ran = useRef(false);
	const runOnce = (run: () => void) => {
		if (ran.current) return;
		ran.current = true;
		run();
		dismiss(0);
	};

	useEffect(() => {
		opacity.value = withTiming(1, { duration: ENTRANCE_DURATION });
		AccessibilityInfo.announceForAccessibility([message, subtext].filter(Boolean).join(". "));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// The clock runs only while this card is in front, collapsed and not under
	// the finger; stopping it freezes the bar, and resuming finishes the time
	// that was left rather than starting over.
	const running = autoDismiss && !paused && !hidden && !dragging;
	useEffect(() => {
		if (!running) return;
		const remaining = Math.max(duration * (1 - progress.value), 100);
		// The exit fade starts from the bar's own UI-thread completion, not only
		// from the JS timer below: after a save the JS thread is busy navigating
		// and refetching, and a late timer left a finished bar sitting on screen.
		// `onHide` is idempotent, so the (later) timer is just the fallback.
		progress.value = withTiming(1, { duration: remaining, easing: Easing.linear }, (finished) => {
			if (!finished) return;
			opacity.value = withTiming(0, { duration: EXIT_DURATION }, (done) => {
				if (done) runOnJS(hide)();
			});
		});
		const timer = setTimeout(() => dismiss(0), remaining + 600);
		return () => {
			clearTimeout(timer);
			cancelAnimation(progress);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [running, duration]);

	// Swiping a toast away dismisses it; for a confirm toast that also counts as
	// pressing Cancel.
	const handleSwipeDismiss = useCallback(
		(direction: 0 | 1 | -1, vertical: 0 | 1 | -1 = 0) => {
			if (confirm && !dismissedRef.current) (confirm.onDismiss ?? confirm.onCancel)?.();
			dismiss(direction, vertical);
		},
		[confirm, dismiss],
	);

	const panGesture = useMemo(() => {
		// +1 = down (bottom stack), -1 = up (top stack).
		const dir = stackPosition === "top" ? -1 : 1;
		const pan = Gesture.Pan().activeOffsetX([-10, 10]);
		// Expanded stack scrolls vertically; keep vertical swipes for the scroll.
		if (paused) pan.failOffsetY([-16, 16]);
		else pan.activeOffsetY([-10, 10]);
		return pan
			.onStart(() => {
				runOnJS(setDragging)(true);
			})
			.onUpdate((e) => {
				translateX.value = e.translationX;
				// Only follow the finger toward the dismiss edge.
				translateY.value = dir * Math.max(0, dir * e.translationY);
			})
			.onEnd((e) => {
				const pastX = Math.abs(e.translationX) > SWIPE_DISMISS_THRESHOLD;
				const towardEdge = dir * e.translationY;
				const pastY = towardEdge > SWIPE_DISMISS_THRESHOLD / 2 && (towardEdge > SWIPE_DISMISS_THRESHOLD || dir * e.velocityY > SWIPE_DISMISS_VELOCITY);
				if (pastY && !(pastX && Math.abs(e.translationX) > towardEdge)) {
					runOnJS(handleSwipeDismiss)(0, dir);
				} else if (pastX) {
					runOnJS(handleSwipeDismiss)(e.translationX > 0 ? 1 : -1);
				} else {
					translateX.value = withTiming(0, { duration: 150 });
					translateY.value = withTiming(0, { duration: 150 });
				}
			})
			.onFinalize(() => {
				runOnJS(setDragging)(false);
			});
	}, [handleSwipeDismiss, translateX, translateY, stackPosition, paused]);

	// The persistent toast's ring turns slowly; still under reduced motion.
	const reduceMotion = useReducedMotion();
	const spin = useSharedValue(0);
	useEffect(() => {
		if (!persistent || reduceMotion) return;
		spin.value = withRepeat(withTiming(360, { duration: 3000, easing: Easing.linear }), -1, false);
		return () => cancelAnimation(spin);
	}, [persistent, reduceMotion, spin]);
	const spinStyle = useAnimatedStyle(() => ({
		transform: [{ rotate: `${spin.value}deg` }],
	}));

	const containerStyle = useAnimatedStyle(() => ({
		opacity: opacity.value,
		transform: [
			{ translateX: translateX.value },
			{
				translateY: translateY.value + interpolate(opacity.value, [0, 1], [14, 0], Extrapolation.CLAMP),
			},
		],
	}));

	return (
		<GestureDetector gesture={panGesture}>
			<Animated.View
				style={[
					{
						width: "100%",
						maxWidth: TOAST_MAX_WIDTH,
						alignSelf: "center",
						marginBottom: spacing,
						display: hidden ? "none" : "flex",
					},
					containerStyle,
				]}
			>
				{stacked ? (
					<Glass radius={28} clear style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, gap: 10 }}>
						<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
							{/* a View, so the mark is positioned and paints above the glass blur on web */}
							{mark}
							<View style={{ flex: 1, minWidth: 0 }}>
								<T w="medium">{message}</T>
								{subtext ? (
									<T v="meta" style={{ marginTop: 2 }}>
										{subtext}
									</T>
								) : null}
							</View>
						</View>

						<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
							{confirm ? (
								<>
									<Button
										variant="secondary"
										size="act"
										accessibilityLabel={confirm.cancelLabel ?? t("Cancel")}
										style={{ minHeight: 48, paddingHorizontal: 18 }}
										onPress={() => {
											confirm.onCancel?.();
											dismiss(0);
										}}
									>
										<Text>{confirm.cancelLabel ?? t("Cancel")}</Text>
									</Button>
									<Button
										variant={variant === "destructive" ? "destructiveSolid" : "default"}
										size="act"
										accessibilityLabel={confirm.confirmLabel ?? t("Confirm")}
										style={{ minHeight: 48, flex: 1 }}
										onPress={() => {
											confirm.onConfirm();
											dismiss(0);
										}}
									>
										<Text>{confirm.confirmLabel ?? t("Confirm")}</Text>
									</Button>
								</>
							) : (
								<>
									{buttons.slice(1).map((b) => (
										<Button
											key={b.label}
											variant="secondary"
											size="act"
											accessibilityLabel={b.label}
											style={{ minHeight: 48, paddingHorizontal: 18 }}
											onPress={() => {
												runOnce(b.onPress);
											}}
										>
											<Text>{b.label}</Text>
										</Button>
									))}
									{primaryAction ? (
										<Button
											variant={primaryVariant}
											size="act"
											accessibilityLabel={primaryAction.label}
											style={{ minHeight: 48, flex: 1 }}
											onPress={() => {
												runOnce(primaryAction.onPress);
											}}
										>
											<Text>{primaryAction.label}</Text>
										</Button>
									) : null}
								</>
							)}
						</View>
					</Glass>
				) : (
					<Glass
						radius={31}
						clear
						style={{
							// The button drops under the words when both do not fit on one line.
							flexDirection: "row",
							flexWrap: "wrap",
							alignItems: "center",
							gap: 8,
							paddingLeft: 12,
							paddingRight: ask || buttons.length ? 6 : 18,
							paddingVertical: 6,
							minHeight: 62,
						}}
					>
						<View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexGrow: 1, flexShrink: 1, minHeight: 48 }}>
							{/* a View, so the mark is positioned and paints above the glass blur on web */}
							{mark}
							<Pressable
								accessibilityRole={ask || (action && !actions) ? "button" : undefined}
								className="active:opacity-70"
								style={{ flexGrow: 1, flexShrink: 1, minWidth: 0 }}
								disabled={!ask && (!action || Boolean(actions))}
								onPress={() => {
									if (ask) ask.onOpen();
									else if (action && !actions) {
										runOnce(action.onPress);
									}
								}}
							>
								<T>{message}</T>
								{subtext ? <T v="meta">{subtext}</T> : null}
								{times ? (
									<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
										<T v="meta" style={{ textDecorationLine: "line-through" }}>
											{times.from}
										</T>
										<T v="meta" w="semibold" className="text-foreground">
											{times.to}
										</T>
									</View>
								) : null}
							</Pressable>
							{persistent ? (
								// Offline and other persistent toasts: a spinning arc, no timer.
								<Animated.View style={[{ width: 22, height: 22 }, spinStyle]}>
									<Svg width={22} height={22} viewBox="0 0 22 22">
										<Circle cx={11} cy={11} r={9.5} stroke={ink} strokeOpacity={0.22} strokeWidth={1.8} fill="none" />
										<Circle
											cx={11}
											cy={11}
											r={9.5}
											stroke={ink}
											strokeWidth={1.8}
											strokeLinecap="round"
											fill="none"
											strokeDasharray="16 65"
											transform="rotate(-90 11 11)"
										/>
									</Svg>
								</Animated.View>
							) : null}
						</View>

						{ask ? (
							<Button
								variant={ASK_VARIANT[ask.look ?? "keep"]}
								size="act"
								accessibilityLabel={ask.label}
								style={{ minHeight: 48, paddingHorizontal: 18, marginLeft: "auto" }}
								onPress={() => {
									runOnce(ask.onPress);
								}}
							>
								<Text>{ask.label}</Text>
							</Button>
						) : null}

						{primaryAction ? (
							<Button
								variant="secondary"
								size="act"
								accessibilityLabel={primaryAction.label}
								style={{ minHeight: 48, paddingHorizontal: 18, marginLeft: "auto" }}
								onPress={() => {
									runOnce(primaryAction.onPress);
								}}
							>
								<Text>{primaryAction.label}</Text>
							</Button>
						) : null}
					</Glass>
				)}
			</Animated.View>
		</GestureDetector>
	);
}

/** A card-shaped sliver behind the front toast — one per hidden toast, up to
 * {@link STACK_PEEK_LAYERS}. Tapping it expands the stack. */
function StackLayer({
	depth,
	layers,
	onPress,
}: {
	depth: number;
	/** How many layers are drawn — the container reserves `layers` peeks. */
	layers: number;
	onPress: () => void;
}) {
	useLanguage();
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole="button"
			accessibilityLabel={t("Show all notifications")}
			style={{
				position: "absolute",
				top: 0,
				left: STACK_INSET_PX * depth,
				right: STACK_INSET_PX * depth,
				// Layer `depth` ends `depth` peeks below the front card.
				bottom: STACK_PEEK_PX * (layers - depth),
				borderRadius: 27,
				opacity: depth === 2 ? 0.75 : 1,
			}}
		>
			<Glass radius={27} clear intensity={45} style={StyleSheet.absoluteFill} />
		</Pressable>
	);
}

interface ToastMessage {
	id: number;
	text: string;
	variant: ToastVariant;
	icon?: ToastIcon;
	duration?: number;
	persistent?: boolean;
	position?: string;
	action?: ToastAction;
	actions?: ToastAction[];
	confirm?: ToastConfirm;
	times?: ToastTimes;
	ask?: ToastAsk;
	description?: string;
}
/**
 * Object form of `toast()`. Copy rule: `title` is at most 5 words, verb-first,
 * no trailing period; the explanation or next step goes in `description`.
 * Give it an `icon` for what it's about; `variant` only sets the tone.
 */
export interface ToastInput {
	title: string;
	description?: string;
	variant?: ToastVariant;
	icon?: ToastIcon;
	/** Time in front before it fades (ms); the default depends on `variant`. */
	duration?: number;
	/** A decision that must not time out — stays until closed. */
	persistent?: boolean;
	position?: "top" | "bottom";
	action?: ToastAction;
	actions?: ToastAction[];
	/** Two big choices that stay until one is taken: a decision, not a notice. */
	confirm?: ToastConfirm;
	/** One line: the old time struck and the new one beside the title. */
	times?: ToastTimes;
	/** A conflict: tappable title and one button, 10 s unless `duration` says otherwise. */
	ask?: ToastAsk;
}
type ToastPositionalArgs = [message: string, variant?: ToastVariant, opts?: Omit<ToastInput, "title" | "variant">];
export interface ToastFn {
	(input: ToastInput): void;
	(...args: ToastPositionalArgs): void;
}

/** Normalise either `toast()` call shape to one object. */
export function normalizeToastArgs(args: [ToastInput] | ToastPositionalArgs): ToastInput {
	const first = args[0];
	if (typeof first === "object") return first;
	const [message, variant, opts] = args as ToastPositionalArgs;
	return { ...opts, title: message, variant };
}
interface ToastContextProps {
	toast: ToastFn;
	/** Blocking yes/no rendered as a toast — resolves via its callbacks, not a
	 * return value. See {@link ToastConfirmOptions}. */
	confirm: (message: string, options: ToastConfirmOptions) => void;
	removeToast: (id: number) => void;
}
const ToastContext = createContext<ToastContextProps | undefined>(undefined);

// Monotonic counter rather than `Date.now()` — two `toast()` calls in the
// same millisecond (confirmed live: two off-screen month-pager pages failing
// their fetch in the same tick, see `components/calendar/month-page.tsx`)
// used to collide on one id and make React throw a duplicate-key warning.
let toastIdCounter = 0;

// TODO: refactor to pass position to Toast instead of ToastProvider
function ToastProvider({ children, position = "top" }: { children: React.ReactNode; position?: "top" | "bottom" }) {
	const [messages, setMessages] = useState<ToastMessage[]>([]);
	const insets = useSafeAreaInsets();

	// Stable identities (they only touch `setMessages`): the context value below
	// must not change per render, or every `useToast()` consumer — and every
	// effect/callback listing `toast` as a dependency — re-runs on each toast.
	const toast = useCallback(
		((...args: [ToastInput] | ToastPositionalArgs): void => {
			const {
				title,
				variant = "default",
				icon,
				times,
				ask,
				duration = ask ? ASK_DURATION : variant === "destructive" ? DEFAULT_ERROR_DURATION : DEFAULT_DURATION,
				persistent,
				position = "top",
				action,
				actions,
				description,
				confirm: confirmChoice,
			} = normalizeToastArgs(args);
			setMessages((prev) => [
				...prev,
				{
					id: ++toastIdCounter,
					text: title,
					variant,
					icon,
					duration,
					persistent,
					position,
					action,
					actions,
					description,
					times,
					ask,
					confirm: confirmChoice,
				},
			]);
		}) as ToastFn,
		[],
	);

	const confirm = useCallback<ToastContextProps["confirm"]>((message, options) => {
		const { variant = "warning", ...rest } = options;
		setMessages((prev) => [
			...prev,
			{
				id: ++toastIdCounter,
				text: message,
				variant,
				duration: 0,
				confirm: rest,
			},
		]);
	}, []);

	const removeToast = useCallback((id: number) => {
		setMessages((prev) => prev.filter((message) => message.id !== id));
	}, []);
	const contextValue = useMemo(() => ({ toast, confirm, removeToast }), [toast, confirm, removeToast]);

	const [expanded, setExpanded] = useState(false);

	// Newest first; confirms always in front (stable sort).
	const ordered = [...messages].reverse().sort((a, b) => (b.confirm ? 1 : 0) - (a.confirm ? 1 : 0));
	const count = ordered.length;
	const peekLayers = Math.min(count - 1, STACK_PEEK_LAYERS);

	// Nothing left to expand — fall back to the collapsed stack.
	useEffect(() => {
		if (count <= 1 && expanded) setExpanded(false);
	}, [count, expanded]);

	const renderToast = (message: ToastMessage, hidden: boolean) => (
		<Toast
			key={message.id}
			id={message.id}
			message={message.text}
			variant={message.variant}
			icon={message.icon}
			duration={message.duration}
			persistent={message.persistent}
			action={message.action}
			actions={message.actions}
			confirm={message.confirm}
			times={message.times}
			ask={message.ask}
			description={message.description}
			onHide={removeToast}
			paused={expanded}
			hidden={hidden}
			spacing={expanded ? 8 : 0}
			stackPosition={position}
		/>
	);

	const layer = (
		<View
			pointerEvents="box-none"
			style={{
				position: "absolute",
				left: 0,
				right: 0,
				paddingHorizontal: 10,
				alignItems: "center",
				// Above every sibling screen/sheet host (Android orders by elevation).
				zIndex: 9999,
				elevation: 9999,
				...(position === "top" ? { top: Math.max(60, insets.top + 1) } : { bottom: TOAST_BOTTOM_INSET }),
			}}
		>
			<View pointerEvents="box-none" style={{ width: "100%", maxWidth: TOAST_MAX_WIDTH }}>
				{expanded ? (
					<ScrollView style={{ maxHeight: EXPANDED_MAX_HEIGHT }} showsVerticalScrollIndicator={false}>
						{ordered.map((message) => renderToast(message, false))}
					</ScrollView>
				) : (
					<View pointerEvents="box-none" style={{ paddingBottom: STACK_PEEK_PX * peekLayers }}>
						{/* Deepest layer first, so shallower ones paint over it. */}
						{Array.from({ length: peekLayers }, (_, i) => peekLayers - i).map((depth) => (
							<StackLayer key={`layer-${depth}`} depth={depth} layers={peekLayers} onPress={() => setExpanded(true)} />
						))}
						{ordered.map((message, index) => renderToast(message, index > 0))}
					</View>
				)}
			</View>
		</View>
	);

	return (
		<ToastContext.Provider value={contextValue}>
			{children}
			{/* iOS: a native modal / sheet is its own view controller, so only a
          full-window overlay can paint over it. Mounted while a toast is up. */}
			{Platform.OS === "ios"
				? count > 0 && (
						<FullWindowOverlay>
							<GestureHandlerRootView style={StyleSheet.absoluteFill} pointerEvents="box-none">
								{layer}
							</GestureHandlerRootView>
						</FullWindowOverlay>
					)
				: layer}
		</ToastContext.Provider>
	);
}

function useToast() {
	const context = useContext(ToastContext);
	if (!context) {
		throw new Error("useToast must be used within ToastProvider");
	}
	return context;
}

export type { ToastVariant };
export { Toast, ToastProvider, useToast };
