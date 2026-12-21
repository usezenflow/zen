/** A stretch of a note's text, bold or not. */
export interface Run {
	text: string;
	bold: boolean;
}

export type NoteBlock = { kind: "p"; runs: Run[] } | { kind: "list"; ordered: boolean; items: Run[][] };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ENTITIES[e]);

/** The server's sanitized note HTML (paragraphs, lists, bold) as blocks to draw. */
export function noteBlocks(html: string): NoteBlock[] {
	const blocks: NoteBlock[] = [];
	let runs: Run[] = [];
	let bold = 0;
	let list: Extract<NoteBlock, { kind: "list" }> | null = null;
	const flush = () => {
		if (runs.some((r) => r.text.trim())) {
			if (list) list.items.push(runs);
			else blocks.push({ kind: "p", runs });
		}
		runs = [];
	};
	for (const m of html.matchAll(/<(\/?)([a-z0-9]+)[^>]*>|([^<]+)/gi)) {
		if (m[3] !== undefined) {
			runs.push({ text: decode(m[3]), bold: bold > 0 });
			continue;
		}
		const tag = m[2].toLowerCase();
		const close = !!m[1];
		if (tag === "b" || tag === "strong") bold = Math.max(0, bold + (close ? -1 : 1));
		else if (tag === "ul" || tag === "ol") {
			flush();
			if (close && list) blocks.push(list);
			list = close ? null : { kind: "list", ordered: tag === "ol", items: [] };
		} else if (tag === "p" || tag === "li" || tag === "br") flush();
	}
	flush();
	if (list) blocks.push(list);
	return blocks;
}

/** A note as plain lines to edit: a list item gets its bullet or number. */
export function noteText(html: string): string {
	const text = (runs: Run[]) => runs.map((r) => r.text).join("");
	return noteBlocks(html)
		.flatMap((b) => (b.kind === "p" ? [text(b.runs)] : b.items.map((item, n) => `${b.ordered ? `${n + 1}.` : "•"} ${text(item)}`)))
		.join("\n");
}
