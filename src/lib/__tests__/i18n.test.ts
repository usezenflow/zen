import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { allTranslations, locale, setLanguage, t } from "../i18n";
import commonTranslations from "../i18n-common";
import taskTranslations from "../i18n-task";
import { localizeValidation } from "../i18n-validation";
import vietnamese from "../i18n-vi";

afterEach(() => setLanguage("en"));

describe("allTranslations", () => {
	it("lists a key in every language", () => {
		expect(allTranslations("Assignments")).toEqual(["Assignments", "Bài tập"]);
	});
});

describe("mobile language", () => {
	it("defaults to Vietnamese", async () => {
		vi.resetModules();
		const fresh = await import("../i18n");
		expect(fresh.getLanguage()).toBe("vi");
	});
	it("translates explicit copy and preserves arbitrary user content", () => {
		setLanguage("vi");
		expect(t("Settings")).toBe("Cài đặt");
		expect(t("Synced {time}", { time: "Settings" })).toBe("Đã đồng bộ Settings");
		expect(t("My original note")).toBe("My original note");
		expect(locale()).toBe("vi-VN");
		setLanguage("en");
		expect(t("Settings")).toBe("Settings");
	});
	it("translates shared validation details while keeping dynamic counts", () => {
		setLanguage("vi");
		expect(t("Not enough time for 5 sessions before this deadline\nChoose a later deadline or fewer sessions.")).toContain("5 buổi");
		expect(t("Session name is required")).toBe("Cần nhập tiêu đề");
	});
});

const ROOT = join(__dirname, "../..");
const SOURCE_DIRS = ["app", "api", "components", "hooks", "lib"];
// Vietnamese keys are their own translation, so they need no dictionary entry.
const VIETNAMESE = /[ăâđêôơưĂÂĐÊÔƠƯ\u1EA0-\u1EF9]/;

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sourceFiles(path);
		return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
	});
}

// Quoted literals in the first argument of every t( call, including ones inside ternaries and ??.
function firstArgLiterals(src: string): string[] {
	const out: string[] = [];
	for (const call of src.matchAll(/(?<![\w$.])t\(/g)) {
		let depth = 0;
		for (let i = call.index + call[0].length; i < src.length; i++) {
			const c = src[i];
			if (c === '"' || c === "'") {
				let j = i + 1;
				while (j < src.length && src[j] !== c && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
				const compared = /[=!]==?\s*$/.test(src.slice(Math.max(0, i - 5), i)) || /^"?'?\s*[=!]==?/.test(src.slice(j, j + 6));
				if (!compared) out.push(src.slice(i + 1, j).replace(/\\(.)/g, "$1"));
				i = j;
			} else if (c === "`") {
				i = src.indexOf("`", i + 1); // template literals are dynamic
				if (i < 0) break;
			} else if ("([{".includes(c)) depth++;
			else if (")]}".includes(c)) {
				if (depth-- === 0) break;
			} else if (c === "," && depth === 0) break;
		}
	}
	return out;
}

const dictionary: Record<string, string> = { ...vietnamese, ...taskTranslations, ...commonTranslations };

function scan(find: (src: string) => string[], ext = /\.tsx?$/): string[] {
	const found = new Set<string>();
	for (const dir of SOURCE_DIRS) {
		for (const file of sourceFiles(join(ROOT, dir)).filter((f) => ext.test(f))) {
			for (const text of find(readFileSync(file, "utf8"))) found.add(`${file.slice(ROOT.length + 1)}: ${text}`);
		}
	}
	return [...found];
}

describe("every t() key has a Vietnamese entry", () => {
	it("finds no literal key missing from the dictionaries", () => {
		const missing = scan((src) => firstArgLiterals(src).filter((k) => k && !(k in dictionary) && !VIETNAMESE.test(k)));
		expect(missing).toEqual([]);
	});
});

describe("JSX text goes through t()", () => {
	it("finds no bare English text between tags", () => {
		const bare = scan(
			(src) =>
				[...src.matchAll(/>\s*([A-Z][^<>{}=;]*[A-Za-z.!?])\s*</g)]
					.map((m) => m[1].trim())
					.filter((x) => /[a-z]{2}/i.test(x) && !VIETNAMESE.test(x) && !(x in dictionary)),
			/\.tsx$/,
		);
		expect(bare).toEqual([]);
	});
});

// Internal faults the client never shows.
const INTERNAL = /^(Stored credential row is missing|Encryption key for this credential)/;

// A plausible filled-in value for a `${...}` hole, so the message is matched as the client receives it.
function sample(_: string, expr: string): string {
	if (/label|provider/i.test(expr)) return "portal";
	return /max|count|days|rows|\bn\b/i.test(expr) ? "12" : "x";
}

function backendFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return backendFiles(path);
		return /\.ts$/.test(name) && !/\.(spec|e2e-spec)\.ts$/.test(name) ? [path] : [];
	});
}

const LITERAL = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`([^`]*)`/y;

// Literal messages passed to `new XxxException(...)`: the first argument itself, or its `message:` property at any position.
function exceptionMessages(src: string): string[] {
	const out: string[] = [];
	for (const m of src.matchAll(/new (?!InternalServerError)\w+Exception\(\s*/g)) {
		let i = m.index + m[0].length;
		let text = "";
		if (src[i] === "{") {
			let depth = 0;
			const start = i;
			do {
				if (src[i] === "{") depth++;
				else if (src[i] === "}") depth--;
				i++;
			} while (depth > 0 && i < src.length);
			text = src.slice(start, i);
			const prop = text.match(/\bmessage:\s*/);
			if (!prop) continue;
			text = text.slice(prop.index! + prop[0].length);
		} else text = src.slice(i);
		LITERAL.lastIndex = 0;
		const lit = LITERAL.exec(text);
		if (lit) out.push(lit[1] ?? lit[2] ?? lit[3]);
	}
	return out;
}

describe("localizeValidation provider labels", () => {
	it.each([
		["portal", "Online"],
		["LMS", "LMS"],
	])("translates the %s label", (label, vi) => {
		expect(localizeValidation(`DLU ${label} sync did not complete. Check your account details and try again.`, "vi")).toBe(
			`Chưa đồng bộ được ${vi} DLU. Kiểm tra lại tài khoản rồi thử lại.`,
		);
		expect(localizeValidation(`Could not sign in to your DLU ${label} account. Check your username and password.`, "vi")).toBe(
			`Chưa đăng nhập được tài khoản ${vi} DLU. Kiểm tra lại tên đăng nhập và mật khẩu.`,
		);
		expect(localizeValidation(`This DLU ${label} account doesn't match your student ID 2212345.`, "vi")).toBe(
			`Tài khoản ${vi} DLU này không khớp mã sinh viên 2212345.`,
		);
	});
});

describe("backend exception messages have a Vietnamese entry", () => {
	it("finds no literal message missing from the dictionaries", () => {
		const root = join(ROOT, "server"); // the backend runs on the phone now
		const missing = new Set<string>();
		for (const file of backendFiles(root)) {
			for (const raw of exceptionMessages(readFileSync(file, "utf8"))) {
				const key = raw.replace(/\$\{([^}]*)\}/g, sample).replace(/\\(.)/g, (_, c) => (c === "n" ? "\n" : c));
				if (!(key in dictionary) && !VIETNAMESE.test(key) && !INTERNAL.test(key) && !localizeValidation(key, "vi"))
					missing.add(`${file.slice(root.length + 1)}: ${key}`);
			}
		}
		expect([...missing]).toEqual([]);
	});
});
