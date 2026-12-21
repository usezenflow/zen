/** `hex` over `base` at `share` of the colour kept, as CSS color-mix(in srgb, hex share, base). */
export function mix(hex: string, share: number, base: string): string {
	const a = parseInt(hex.slice(1, 7), 16);
	const b = parseInt(base.slice(1, 7), 16);
	const ch = (shift: number) => Math.round(((a >> shift) & 255) * share + ((b >> shift) & 255) * (1 - share));
	return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

/** `hex` at `alpha`, as color-mix(in srgb, hex alpha, transparent). */
export const alpha = (hex: string, a: number): string =>
	`${hex.slice(0, 7)}${Math.round(a * 255)
		.toString(16)
		.padStart(2, "0")}`;
