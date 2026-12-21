import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { contrastRatio, type Scheme, SESSION_TONES, UI } from "@/core";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../../app/global.css", import.meta.url)), "utf8");

/** Custom properties declared in a rule, keyed by camelCase token name (`kind-lec-ink` to `kindLecInk`). */
function tokens(selector: RegExp): Record<string, string> {
	const body = css.match(selector)?.[1] ?? "";
	const out: Record<string, string> = {};
	for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
		out[name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())] = value.trim();
	}
	return out;
}

const SCHEME_CSS: Record<Scheme, Record<string, string>> = {
	light: tokens(/(?<![\w.]):root\s*\{([^}]*)\}/),
	dark: tokens(/\.dark:root\s*\{([^}]*)\}/),
};

/** A CSS value in palette form: "R G B" channels become `#rrggbb`, rgb() passes through. */
function toPalette(value: string): string {
	const ch = value.match(/^(\d+) (\d+) (\d+)$/);
	if (!ch) return value.replace(/\s+/g, " ");
	return `#${ch
		.slice(1)
		.map((v) => Number(v).toString(16).padStart(2, "0"))
		.join("")
		.toUpperCase()}`;
}

describe.each(["light", "dark"] as const)("palette sync (%s)", (scheme) => {
	it("global.css declares every palette token with the same value", () => {
		const css = SCHEME_CSS[scheme];
		expect(Object.keys(css).sort()).toEqual(Object.keys(UI[scheme]).sort());
		for (const [key, value] of Object.entries(UI[scheme])) {
			expect(toPalette(css[key] ?? ""), key).toBe(value.startsWith("#") ? value.toUpperCase() : value.replace(/\s+/g, " "));
		}
	});

	it("every kind ink reaches 4.5:1 on its fill", () => {
		for (const k of ["Lec", "Asg", "Exam", "Study", "Task", "Hol"]) {
			const fill = UI[scheme][`kind${k}` as "kindLec"];
			const ink = UI[scheme][`kind${k}Ink` as "kindLecInk"];
			if (fill.startsWith("#")) expect(contrastRatio(fill, ink), k).toBeGreaterThanOrEqual(4.5);
		}
		for (const [tone, colors] of Object.entries(SESSION_TONES)) {
			expect(contrastRatio(colors.base[scheme], colors.ink[scheme]), tone).toBeGreaterThanOrEqual(4.5);
		}
	});
});
