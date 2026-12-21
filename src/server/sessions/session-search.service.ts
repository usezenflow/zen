import {
  STUDENT_ABBREVIATIONS,
  type SessionsSearchResponse,
} from "@/shared";
import type { User } from "../generated/prisma";
import { PrismaService } from "../prisma/prisma.service";
import { toSessionDto } from "./session-mapper";

const MAX_RESULTS = 50;

/** Lowercase, accent-free, `đ` as `d`: the same fold as SQL `search_fold`. */
const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();

const words = (s: string) => fold(s).split(/\s+/).filter(Boolean);

const EXPANSIONS = new Map(
  Object.entries(STUDENT_ABBREVIATIONS).map(([k, v]) => [fold(k), words(v)]),
);

/** Folded query words, each abbreviation replaced by the words of its course name. */
export function searchWords(q: string): string[] {
  return words(q).flatMap((w) => EXPANSIONS.get(w) ?? [w]);
}

export class SessionSearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(q: string, user: User): Promise<SessionsSearchResponse> {
    const terms = searchWords(q);
    if (!terms.length) return { sessions: [] };
    const rows = await this.prisma.session.findMany({ where: { userId: user.id, deleted: false, scheduledStartTime: { not: null } } });
    const scored = rows.flatMap((row) => {
      const text = words(`${row.title} ${row.location ?? ""} ${(row.note ?? "").replace(/<[^>]*>/g, " ")}`);
      const sims = terms.map((t) => Math.max(0, ...text.map((w) => (w.includes(t) ? 1 : similarity(t, w)))));
      return sims.every((x) => x >= THRESHOLD) ? [{ row, score: sims.reduce((a, b) => a + b, 0) }] : [];
    });
    scored.sort((a, b) => b.score - a.score || b.row.scheduledStartTime!.getTime() - a.row.scheduledStartTime!.getTime());
    return { sessions: scored.slice(0, MAX_RESULTS).map((s) => toSessionDto(s.row)) };
  }
}

// One typo in a four-letter word ("tihc" vs "tich") scores 0.4, as Postgres' trigram threshold the server set.
const THRESHOLD = 0.4;
const trigrams = (w: string) => { const p = `  ${w} `, out = new Set<string>(); for (let i = 0; i + 3 <= p.length; i++) out.add(p.slice(i, i + 3)); return out; };
/** pg_trgm word_similarity of a query word to a text word: shared trigrams over the query word's trigrams. */
export function similarity(a: string, b: string): number {
  const x = trigrams(a), y = trigrams(b);
  let both = 0;
  for (const t of x) if (y.has(t)) both++;
  return both / x.size;
}
