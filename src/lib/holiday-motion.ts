import { HOLIDAY_MOTION, type HolidayMotion, type HolidayShape } from "@/core";

/** Keyframe stops per motion, as `[fraction of the cycle, value]`, from `mockups/calendar-holidays.html`. Worklets: run on the UI thread. */
type Stops = ReadonlyArray<readonly [number, number]>;
interface Frames {
	opacity: Stops;
	x: Stops;
	y: Stops;
	rotate: Stops;
	scale: Stops;
	/** Cubic bezier per segment, as `[x1, y1, x2, y2]`. */
	ease: readonly [number, number, number, number];
}
const LINEAR = [0, 0, 1, 1] as const;
const FLAT: Stops = [
	[0, 0],
	[1, 0],
];
const FRAMES: Record<"fall" | "rise" | "twinkle" | "pop", Frames> = {
	fall: {
		opacity: [
			[0, 0],
			[0.12, 1],
			[0.88, 1],
			[1, 0],
		],
		x: [
			[0, 0],
			[0.35, -7],
			[0.65, 5],
			[1, -3],
		],
		y: [
			[0, 0],
			[0.35, 26],
			[0.65, 50],
			[1, 78],
		],
		rotate: [
			[0, 0],
			[0.35, 110],
			[0.65, 220],
			[1, 320],
		],
		scale: [
			[0, 1],
			[1, 1],
		],
		ease: LINEAR,
	},
	rise: {
		opacity: [
			[0, 0],
			[0.15, 1],
			[0.85, 1],
			[1, 0],
		],
		x: [
			[0, 0],
			[0.5, 6],
			[1, -4],
		],
		y: [
			[0, 0],
			[0.5, -34],
			[1, -72],
		],
		rotate: FLAT,
		scale: [
			[0, 0.6],
			[0.5, 1],
			[1, 1.15],
		],
		ease: LINEAR,
	},
	twinkle: {
		opacity: [
			[0, 0.25],
			[0.5, 1],
			[1, 0.25],
		],
		x: FLAT,
		y: FLAT,
		rotate: [
			[0, 0],
			[0.5, 45],
			[1, 0],
		],
		scale: [
			[0, 0.45],
			[0.5, 1.25],
			[1, 0.45],
		],
		ease: [0.42, 0, 0.58, 1],
	},
	pop: {
		opacity: [
			[0, 1],
			[0.55, 1],
			[1, 0],
		],
		x: FLAT,
		y: FLAT,
		rotate: FLAT,
		scale: [
			[0, 0],
			[0.55, 1.5],
			[1, 2.1],
		],
		ease: [0, 0, 0.58, 1],
	},
};

export interface ParticleTiming {
	/** Milliseconds per cycle. */
	duration: number;
	/** Fraction of a cycle already run at mount: the mockup's negative animation delay. */
	phase: number;
}

/** Cycle length and start phase of one particle, as the mockup's `nth-child` and delay rules. */
export function particleTiming(index: number, shape: HolidayShape, motion: HolidayMotion = HOLIDAY_MOTION[shape]): ParticleTiming {
	const child = index + 1;
	const even = child % 2 === 0;
	let duration: number;
	if (motion === "twinkle") duration = even ? 2600 : 1900;
	else if (motion === "pop") duration = even ? 2300 : 1700;
	else duration = child % 3 === 0 ? 3600 : even ? 5400 : 4200;
	const phase = ((index * 730) % duration) / duration;
	return { duration, phase };
}

/** Bezier y at x = u, by bisection; `u` in 0..1. */
export function bezierAt(x1: number, y1: number, x2: number, y2: number, u: number): number {
	"worklet";
	let lo = 0;
	let hi = 1;
	for (let i = 0; i < 24; i++) {
		const s = (lo + hi) / 2;
		const x = 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s;
		if (x < u) lo = s;
		else hi = s;
	}
	const s = (lo + hi) / 2;
	return 3 * (1 - s) * (1 - s) * s * y1 + 3 * (1 - s) * s * s * y2 + s * s * s;
}

/** Value at cycle fraction `t`, interpolated within the keyframe segment and eased per segment. */
function sample(stops: Stops, t: number, ease: Frames["ease"]): number {
	"worklet";
	for (let i = 1; i < stops.length; i++) {
		const [a, va] = stops[i - 1];
		const [b, vb] = stops[i];
		const end = b;
		if (t <= end) {
			const start = a;
			const u = end === start ? 1 : (t - start) / (end - start);
			return va + (vb - va) * bezierAt(ease[0], ease[1], ease[2], ease[3], u);
		}
	}
	return stops[stops.length - 1][1];
}

export interface ParticleFrame {
	opacity: number;
	x: number;
	y: number;
	/** Degrees. */
	rotate: number;
	scale: number;
}

/** The particle's transform and opacity at cycle fraction `t` (0 to 1) for its motion. */
export function particleFrame(motion: keyof typeof FRAMES, t: number): ParticleFrame {
	"worklet";
	const f = FRAMES[motion];
	return {
		opacity: sample(f.opacity, t, f.ease),
		x: sample(f.x, t, f.ease),
		y: sample(f.y, t, f.ease),
		rotate: sample(f.rotate, t, f.ease),
		scale: sample(f.scale, t, f.ease),
	};
}
