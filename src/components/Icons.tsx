import { cssInterop } from "nativewind";
import type { ReactElement } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { PATHS as P } from "@/components/palette/icon-paths";

/**
 * Icons drawn from the mockups' own SVG paths (24 unit viewBox, round caps and joins).
 * Names and props match the former lucide set; where the mockups have no glyph, the nearest one is used.
 */
export type IconProps = {
	size?: number;
	color?: string;
	strokeWidth?: number;
	opacity?: number;
	style?: StyleProp<ViewStyle>;
	className?: string;
};
export type IconComponent = (props: IconProps) => ReactElement;

function Glyph({ d, size = 24, color = "currentColor", strokeWidth = 1.5, opacity, style }: IconProps & { d: readonly string[] }) {
	return (
		<Svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke={color}
			strokeWidth={strokeWidth}
			strokeLinecap="round"
			strokeLinejoin="round"
			opacity={opacity}
			style={style}
		>
			{d.map((path) => (
				<Path key={path} d={path} />
			))}
		</Svg>
	);
}
cssInterop(Glyph, {
	className: {
		target: "style",
		nativeStyleToProp: { color: true, opacity: true },
	},
});

const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const rect = (x: number, y: number, w: number, h: number, r: number) =>
	`M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;

// Paths of mockups/ui.js PATHS, drawn at the same 1.5 stroke.
const U = {
	home: ["M4 11l8-7 8 7v9h-5v-6H9v6H4z"],
	plus: ["M12 5v14M5 12h14"],
	minus: ["M5 12h14"],
	lock: [rect(5, 11, 14, 9, 2.5), "M8 11V8a4 4 0 0 1 8 0v3"],
	undo: ["M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11H9"],
	gear: [
		"M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.6a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.6a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z",
		circle(12, 12, 3),
	],
	search: [circle(11, 11, 7), "M20 20l-4-4"],
	book: ["M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2zM4 21V5M8 8h8"],
	page: ["M5.5 3h8l5 5v13h-13zM13.5 3v5h5M8.5 13h7M8.5 17h5"],
	cap: ["M2 10l10-5 10 5-10 5zM6 12v5c3 2.5 9 2.5 12 0v-5M22 10v6"],
	pencil: ["M4.5 19.5h4l11-11-4-4-11 11zM13.5 6.5l4 4"],
	list: ["M3.5 7l1.8 1.8L8.5 5.5M3.5 16.5l1.8 1.8 3.2-3.3M12 7.5h8.5M12 17h8.5"],
	chart: ["M5 20v-6M12 20V4M19 20v-9"],
	card: [rect(3, 5.5, 18, 13, 2.5), "M3 10h18M7 14.5h4"],
	key: [circle(8, 15, 4), "M11 12l8-8M16 7l3 3"],
	globe: [circle(12, 12, 8.5), "M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17"],
	letters: ["M3 18L7.5 6 12 18M4.5 14h6", circle(17.5, 15, 3), "M20.5 12v6"],
	dnd: [circle(12, 12, 8), "M8 12h8"],
	sun: [circle(12, 12, 4), "M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19"],
	mic: [rect(9, 3, 6, 11, 3), "M5 11a7 7 0 0 0 14 0M12 18v3"],
	micOff: ["M9 9v2a3 3 0 0 0 5 2M15 10V6a3 3 0 0 0-6-1M5 11a7 7 0 0 0 11 6M19 11a7 7 0 0 1-.6 3M12 18v3M4 4l16 16"],
	camera: ["M4 8h3l2-3h6l2 3h3v11H4z", circle(12, 13, 3.5)],
	image: [rect(3, 4, 18, 16, 2.5), circle(8.5, 9.5, 1.5), "M4 18l5-5 3 3 4-4 5 5"],
	keyboard: [rect(2.5, 6, 19, 12, 3), "M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"],
	bell: ["M6 15v-5a6 6 0 0 1 12 0v5l2 2H4zM10 20h4"],
	check: ["M5 12.5l4.5 4.5L19 7"],
	left: ["M15.5 5l-7 7 7 7"],
	right: ["M8.5 5l7 7-7 7"],
	down: ["M5 8.5l7 7 7-7"],
	up: ["M12 19V5M6 11l6-6 6 6"],
	x: ["M6 6l12 12M18 6L6 18"],
	later: [circle(12, 12, 8), "M12 8v4l3 2"],
	week: [rect(4, 5, 16, 15, 2.5), "M4 10h16M9 3v4M15 3v4"],
	trash: ["M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"],
	retry: ["M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4"],
	offline: ["M7 18h10a4 4 0 0 0 1-7.9M9 8.5A5 5 0 0 1 17 10M6 9.5A4.3 4.3 0 0 0 7 18M4 4l16 16"],
	warn: ["M12 4l9 16H3zM12 10v4M12 17h.01"],
	out: ["M10 4H5v16h5M15 8l4 4-4 4M19 12H9"],
	down2: ["M12 4v11M7 11l5 5 5-5M5 20h14"],
	pin: ["M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z", circle(12, 10, 2.5)],
	link: ["M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.6-5.6l-1.2 1.2M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.6 5.6l1.2-1.2"],
	repeat: ["M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"],
} as const;

export { U as UI_PATHS };
export type UiIconName = keyof typeof U;

/** A mockups/ui.js glyph by name, at the 1.5 stroke of the mockups. */
export function UiIcon({ name, size = 24, color, strokeWidth = 1.5 }: IconProps & { name: UiIconName }) {
	return <Glyph d={U[name]} size={size} color={color} strokeWidth={strokeWidth} />;
}

const icon = (...d: string[]): IconComponent =>
	function Icon(props) {
		return <Glyph d={d} {...props} />;
	};

// Shared shapes, from the mockups.
const CALENDAR = [rect(3, 4, 18, 18, 2), "M16 2v4M8 2v4M3 10h18"];
const PERSON = [circle(12, 7, 4), "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"];
const LINK = ["M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7", "M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"];
const SPARK = ["M12 3l1.8 5.6L19.5 10l-5.7 1.6L12 17l-1.8-5.4L4.5 10l5.7-1.4z"];
const BOOK = ["M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z", "M4 19.5V21h16"];
const CHEVRON_UP = "m18 15-6-6-6 6";
const CHEVRON_DOWN = "m6 9 6 6 6-6";
const CHEVRON_RIGHT = "m9 18 6-6-6-6";
const TARGET = [circle(12, 12, 9), circle(12, 12, 4)];
const ALERT_CIRCLE = [circle(12, 12, 10), "M12 8v5M12 16h.01"];
const LIST = ["M9 6h11M9 12h11M9 18h11", circle(4, 6, 1), circle(4, 12, 1), circle(4, 18, 1)];

const WAVE = "M2 12h2M6 8v8M10 5v14M14 8v8M18 10v4M22 12h0";

export const Activity = icon(WAVE);
export const AlarmClockIcon = icon(circle(12, 12, 10), "M12 6v6l4 2");
export const AlertCircle = icon(...ALERT_CIRCLE);
export const AlertTriangle = icon(P.warn);
export const Bell = icon(...U.bell);
export const Bold = icon("M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z");
export const Calendar = icon(...CALENDAR);
export const CalendarCheck = icon(...CALENDAR, "M9 16h6");
export const CalendarClock = icon("M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5M16 2v4M8 2v4M3 10h5", circle(16, 16, 6), "M16 14v2l1 1");
export const CalendarDays = icon(...CALENDAR, "M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01");
export const CalendarPlus = icon(rect(3, 4, 18, 18, 2), "M16 2v4M8 2v4M3 10h18M9 16h6M13 13l3 3-3 3");
export const CalendarX = icon("M21 13V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8", "M16 2v4M8 2v4M3 10h18M17 22l5-5M22 22l-5-5");
export const Check = icon(...U.check);
export const CheckCircle = icon(circle(12, 12, 10), "M5 12.5l4.5 4.5L19 7.5");
export const CheckSquare = icon(rect(3, 3, 18, 18, 5), "m8 12 3 3 5-6");
export const ChevronDown = icon(...U.down);
export const ChevronLeft = icon(...U.left);
export const ChevronRight = icon(...U.right);
export const ChevronUp = icon(...U.up);
export const ChevronsUpDown = icon(CHEVRON_UP, CHEVRON_DOWN);
export const CircleUserRound = icon(circle(12, 12, 9), ...PERSON);
export const ClipboardList = icon("M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2", rect(8, 2, 8, 4, 1), "M8 13h8M8 17h5");
export const Clock = icon(circle(12, 12, 10), "M12 6v6l4 2");
export const Cloud = icon("M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 0 1 0 9z");
export const Code = icon("M15 4 9 20");
export const Copy = icon(rect(9, 9, 13, 13, 2), "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4");
export const Eye = icon(P.eye);
export const EyeOff = icon(P.eye, "M3 3l18 18");
export const FileText = icon(P.file);
export const Globe = icon(P.globe);
export const GraduationCap = icon(P.grad);
export const Hand = icon(P.expand);
export const Highlighter = icon("m9 11-6 6v3h9l3-3", "m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4");
export const Home = icon(...U.home);
export const Info = icon(circle(12, 12, 10), "M12 16v-4M12 8h.01");
export const Italic = icon("M19 4h-9M14 20H5M15 4 9 20");
export const KeyRound = icon(P.lock);
export const Lightbulb = icon(...SPARK);
export const Link2 = icon(...LINK);
export const List = icon(...LIST);
export const ListOrdered = icon("M10 6h11M10 12h11M10 18h11", "M4 6h1v4M4 10h2", "M6 18H4c0-1 2-2 2-3s-1-1.5-2-1");
export const Lock = icon(rect(3, 11, 18, 11, 2), "M7 11V7a5 5 0 0 1 10 0v4");
export const LogOut = icon("M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "M16 17l5-5-5-5M21 12H9");
export const Mail = icon(rect(2, 4, 20, 16, 2), "m22 7-10 6L2 7");
export const Mic = icon(...U.mic);
export const Monitor = icon(rect(3, 4, 18, 16, 2), "M9 21h6");
export const Moon = icon(P.moon);
export const MoreHorizontal = icon("M8 14h.01M12 14h.01M16 14h.01");
export const Notebook = icon(...BOOK);
export const Pencil = icon(...U.pencil);
export const Plus = icon(...U.plus);
export const RefreshCw = icon(...U.retry);
export const Repeat = icon(P.repeat);
export const Scale = icon(P.scale);
export const Search = icon(...U.search);
export const Send = icon(P.arrow);
export const Settings = icon(...U.gear);
export const Sliders = icon(P.tune);
export const Smartphone = icon(rect(5, 2, 14, 20, 3), "M12 18h.01");
export const Sparkles = icon(P.sparkles);
export const Sun = icon(...U.sun);
export const Sunrise = icon(P.sunrise);
export const Table = icon("M3 10h18M8 3v4M16 3v4", "M5 5h14v16H5z");
export const Tag = icon(P.flag);
export const Target = icon(...TARGET);
export const Terminal = icon(CHEVRON_RIGHT);
export const Trash2 = icon(...U.trash);
export const Underline = icon("M6 4v6a6 6 0 0 0 12 0V4", "M4 20h16");
export const Unlink = icon(...LINK, "M3 3l18 18");
export const User = icon(...PERSON);
export const Users = icon(...PERSON);
export const X = icon(...U.x);
export const Strikethrough = icon("M16 4H9a3 3 0 0 0-2.83 4M14 12a4 4 0 0 1 0 8H6M4 12h16");
