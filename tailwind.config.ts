// @ts-expect-error - no types
import nativewind from "nativewind/preset";
import { hairlineWidth } from "nativewind/theme";

const ch = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
	darkMode: "class",
	// `./lib` matters: `lib/task-card.ts` holds the Month View's per-state pill
	// class maps (`MONTH_PILL_CLASSES`/`MONTH_PILL_TEXT_CLASSES`). Class strings
	// that live outside these globs are never seen by the scanner, so the
	// utilities are never generated and the classes silently no-op at runtime —
	// which left overdue pills with RN's default black border and no background.
	// `@zenflow/core` matters for the same reason: `session-type.ts`'s
	// `SESSION_TYPE_META` holds the per-type `dotClass`/`badgeClass`/`textClass`
	// strings (`bg-session-lecture`, …) that the week-header dot row and the
	// type badge render; without it those dots are invisible. The web app scans it the same way (`@source` in `index.css`).
	content: ["./src/**/*.{ts,tsx}"],
	presets: [require("nativewind/preset")],
	theme: {
		extend: {
			colors: {
				border: ch("border"),
				input: ch("input"),
				ring: ch("ring"),
				background: ch("background"),
				foreground: ch("foreground"),
				primary: { DEFAULT: ch("primary"), foreground: ch("primary-foreground") },
				secondary: { DEFAULT: ch("secondary"), foreground: ch("secondary-foreground") },
				destructive: { DEFAULT: ch("destructive"), foreground: ch("destructive-foreground") },
				muted: { DEFAULT: ch("muted"), foreground: ch("muted-foreground") },
				accent: { DEFAULT: ch("accent"), foreground: ch("accent-foreground") },
				popover: { DEFAULT: ch("popover"), foreground: ch("popover-foreground") },
				card: { DEFAULT: ch("card"), foreground: ch("card-foreground") },
				// Alpha is part of the token, so these map without <alpha-value>.
				glass: { DEFAULT: "var(--glass)", edge: "var(--glass-edge)", floating: "var(--glass-floating)" },
				btn: "var(--btn)",
				line: "var(--line)",
				dim: "var(--dim)",
				glow1: "var(--glow1)",
				glow2: "var(--glow2)",
				bar: ch("bar"),
				live: ch("live"),
				hit: ch("hit"),
				kind: {
					lec: ch("kind-lec"),
					"lec-ink": ch("kind-lec-ink"),
					asg: ch("kind-asg"),
					"asg-ink": ch("kind-asg-ink"),
					exam: ch("kind-exam"),
					"exam-ink": ch("kind-exam-ink"),
					study: ch("kind-study"),
					"study-ink": ch("kind-study-ink"),
					task: ch("kind-task"),
					"task-ink": ch("kind-task-ink"),
					hol: ch("kind-hol"),
					"hol-ink": ch("kind-hol-ink"),
					danger: ch("kind-danger"),
				},
				// Session tones reuse the kind tokens: late and conflict take the exam kind.
				session: {
					lecture: { DEFAULT: ch("kind-lec"), ink: ch("kind-lec-ink") },
					exam: { DEFAULT: ch("kind-exam"), ink: ch("kind-exam-ink") },
					assignment: { DEFAULT: ch("kind-asg"), ink: ch("kind-asg-ink") },
					task: { DEFAULT: ch("kind-task"), ink: ch("kind-task-ink") },
					dnd: { DEFAULT: ch("kind-study"), ink: ch("kind-study-ink") },
					holiday: { DEFAULT: ch("kind-hol"), ink: ch("kind-hol-ink") },
					done: { DEFAULT: ch("kind-study"), ink: ch("kind-study-ink") },
					late: { DEFAULT: ch("kind-exam"), ink: ch("kind-exam-ink") },
					conflict: { DEFAULT: ch("kind-exam"), ink: ch("kind-exam-ink") },
				},
				success: ch("success"),
				mint: {
					DEFAULT: ch("mint"),
					foreground: ch("mint-foreground"),
					tint: ch("mint-tint"),
					ink: ch("mint-ink"),
				},
			},
			borderWidth: {
				hairline: hairlineWidth(),
			},
			keyframes: {
				"accordion-down": {
					from: { height: "0" },
					to: { height: "var(--radix-accordion-content-height)" },
				},
				"accordion-up": {
					from: { height: "var(--radix-accordion-content-height)" },
					to: { height: "0" },
				},
			},
			animation: {
				"accordion-down": "accordion-down 0.2s ease-out",
				"accordion-up": "accordion-up 0.2s ease-out",
			},
		},
	},
	plugins: [require("tailwindcss-animate")],
} satisfies import("tailwindcss").Config;
