/** One element of a core glyph or shape markup string, with camelCase props for react-native-svg. */
export interface SvgElement {
	tag: "path" | "circle" | "rect";
	props: Record<string, string>;
}

const ELEMENT = /<(path|circle|rect)\b([^>]*?)\/?>/g;
const ATTR = /([\w-]+)="([^"]*)"/g;

/** Parses the self-closing `path`, `circle` and `rect` elements of a core glyph into react-native-svg props. */
export function parseSvgMarkup(markup: string): SvgElement[] {
	return [...markup.matchAll(ELEMENT)].map(([, tag, attrs]) => ({
		tag: tag as SvgElement["tag"],
		props: Object.fromEntries([...attrs.matchAll(ATTR)].map(([, name, value]) => [name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()), value])),
	}));
}
