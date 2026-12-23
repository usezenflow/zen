/** An in-memory store with the slice of Prisma's client API the ported zenflow services use, for one user on one phone.
 *  Rows persist through a `Storage` (expo-sqlite in the app, memory in tests). shortcut: every row lives in memory,
 *  fine for one student's few thousand sessions; move to SQL queries if a table grows past ~50k rows. */

export type Row = Record<string, any>;
type Where = Record<string, any>;

export interface Storage {
  load(): Promise<{ model: string; json: string }[]>;
  save(puts: { model: string; key: string; json: string }[], dels: { model: string; key: string }[]): Promise<void>;
}

export const memoryStorage = (): Storage & { rows: Map<string, string> } => {
  const rows = new Map<string, string>();
  return {
    rows,
    async load() { return [...rows].map(([k, json]) => ({ model: k.split("|")[0], json })); },
    async save(puts, dels) { for (const p of puts) rows.set(`${p.model}|${p.key}`, p.json); for (const d of dels) rows.delete(`${d.model}|${d.key}`); },
  };
};

/** Prisma's known request error: P2002 unique clash, P2025 record not found. */
export class PrismaClientKnownRequestError extends Error {
  constructor(message: string, readonly code: string, readonly meta?: Row) { super(message); }
}

interface Rel { model: string; local: string; foreign: string; many: boolean }
export interface ModelDef {
  key: string[];
  dates: string[];
  defaults: () => Row;
  unique?: string[][];
  autoId?: "uuid" | "int";
  relations?: Record<string, Rel>;
}

const OPS = new Set(["equals", "in", "notIn", "not", "lt", "lte", "gt", "gte", "contains", "startsWith", "endsWith", "has", "hasSome", "hasEvery", "isEmpty", "mode", "some", "every", "none", "is", "isNot"]);
const plain = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date);
const val = (x: unknown) => (x instanceof Date ? x.getTime() : x);
const same = (a: unknown, b: unknown): boolean =>
  Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => same(x, b[i])) : val(a) === val(b);

export function uuid(): string {
  const h = "0123456789abcdef";
  let s = "";
  for (let i = 0; i < 36; i++) s += i === 8 || i === 13 || i === 18 || i === 23 ? "-" : i === 14 ? "4" : h[i === 19 ? 8 + Math.floor(Math.random() * 4) : Math.floor(Math.random() * 16)];
  return s;
}

export class Store {
  readonly tables = new Map<string, Map<string, Row>>();
  private seq = new Map<string, number>();
  private dirty = new Map<string, Set<string>>();
  private flushing: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(readonly models: Record<string, ModelDef>, private readonly storage: Storage) {
    for (const m of Object.keys(models)) this.tables.set(m, new Map());
  }

  async open(): Promise<void> {
    for (const { model, json } of await this.storage.load()) {
      const def = this.models[model];
      if (!def) continue;
      let row: Row;
      // One damaged row must not keep the app from opening.
      try { row = JSON.parse(json) as Row; } catch (e) { console.warn(`store: skipped a damaged ${model} row`, e); continue; }
      for (const d of def.dates) if (row[d] != null) row[d] = new Date(row[d]);
      this.tables.get(model)!.set(this.keyOf(model, row), row);
      if (def.autoId === "int") this.seq.set(model, Math.max(this.seq.get(model) ?? 0, Number(row.id)));
    }
  }

  keyOf(model: string, row: Row) { return this.models[model].key.map((k) => String(val(row[k]))).join("|"); }

  touch(model: string, key: string) {
    let s = this.dirty.get(model);
    if (!s) this.dirty.set(model, (s = new Set()));
    s.add(key);
    this.timer ??= setTimeout(() => void this.flush(), 30);
  }

  /** Writes every changed row; resolves when they are stored. */
  flush(): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const puts: { model: string; key: string; json: string }[] = [], dels: { model: string; key: string }[] = [];
    for (const [model, keys] of this.dirty) for (const key of keys) {
      const row = this.tables.get(model)!.get(key);
      if (row) puts.push({ model, key, json: JSON.stringify(row) });
      else dels.push({ model, key });
    }
    this.dirty.clear();
    if (puts.length || dels.length) this.flushing = this.flushing.then(() => this.storage.save(puts, dels)).catch((e) => {
      console.warn("store flush", e);
      // Still unsaved: the next write or flush tries these rows again.
      for (const r of [...puts, ...dels]) { let s = this.dirty.get(r.model); if (!s) this.dirty.set(r.model, (s = new Set())); s.add(r.key); }
    });
    return this.flushing;
  }

  /** Every table as it is, to restore when a transaction throws. A stored row is replaced, never edited in place, so the rows are shared. */
  snapshot() { return new Map([...this.tables].map(([m, t]) => [m, new Map(t)])); }
  restore(snap: Map<string, Map<string, Row>>) {
    for (const [m, t] of snap) {
      const now = this.tables.get(m)!;
      for (const k of new Set([...t.keys(), ...now.keys()])) if (now.get(k) !== t.get(k)) this.touch(m, k);
      this.tables.set(m, t);
    }
  }

  rows(model: string) { return [...this.tables.get(model)!.values()]; }

  match(model: string, row: Row, where: Where | undefined): boolean {
    if (!where) return true;
    const def = this.models[model];
    for (const [k, v] of Object.entries(where)) {
      if (v === undefined) continue;
      if (k === "AND") { if (!(Array.isArray(v) ? v : [v]).every((w) => this.match(model, row, w))) return false; continue; }
      if (k === "OR") { if (!(v as Where[]).some((w) => this.match(model, row, w))) return false; continue; }
      if (k === "NOT") { if ((Array.isArray(v) ? v : [v]).some((w) => this.match(model, row, w))) return false; continue; }
      const rel = def.relations?.[k];
      if (rel) { if (!this.matchRel(rel, row, v)) return false; continue; }
      if (!(k in row) && plain(v) && !Object.keys(v).some((o) => OPS.has(o))) { if (!this.match(model, row, v)) return false; continue; } // compound unique
      if (!this.matchValue(row[k], v)) return false;
    }
    return true;
  }

  private related(rel: Rel, row: Row): Row[] {
    const key = this.models[rel.model].key;
    if (key.length === 1 && key[0] === rel.foreign) {
      const hit = row[rel.local] == null ? undefined : this.tables.get(rel.model)!.get(String(row[rel.local]));
      return hit ? [hit] : [];
    }
    return this.rows(rel.model).filter((r) => r[rel.foreign] != null && same(r[rel.foreign], row[rel.local]));
  }

  private matchRel(rel: Rel, row: Row, v: any): boolean {
    const rs = this.related(rel, row);
    if (v === null) return rs.length === 0;
    if (rel.many) {
      if (v.some) return rs.some((r) => this.match(rel.model, r, v.some));
      if (v.every) return rs.every((r) => this.match(rel.model, r, v.every));
      if (v.none) return !rs.some((r) => this.match(rel.model, r, v.none));
      return true;
    }
    if ("is" in v) return v.is === null ? !rs.length : rs.some((r) => this.match(rel.model, r, v.is));
    if ("isNot" in v) return v.isNot === null ? rs.length > 0 : !rs.some((r) => this.match(rel.model, r, v.isNot));
    return rs.some((r) => this.match(rel.model, r, v));
  }

  matchValue(x: any, v: any): boolean {
    if (v === null) return x == null;
    if (!plain(v)) return same(x, v);
    if (Array.isArray(v.path)) x = v.path.reduce((o: any, k: string) => o?.[k], x); // a filter inside a JSON column
    const ci = v.mode === "insensitive", s = (a: unknown) => (ci ? String(a).toLowerCase() : String(a));
    for (const [op, a] of Object.entries(v)) {
      if (a === undefined || op === "mode" || op === "path") continue;
      switch (op) {
        case "equals": if (!this.matchValue(x, a)) return false; break;
        case "not": if (this.matchValue(x, a)) return false; break;
        case "in": if (!(a as unknown[]).some((y) => same(x, y))) return false; break;
        case "notIn": if (x == null || (a as unknown[]).some((y) => same(x, y))) return false; break;
        case "lt": if (x == null || !(val(x)! < val(a)!)) return false; break;
        case "lte": if (x == null || !(val(x)! <= val(a)!)) return false; break;
        case "gt": if (x == null || !(val(x)! > val(a)!)) return false; break;
        case "gte": if (x == null || !(val(x)! >= val(a)!)) return false; break;
        case "contains": if (x == null || !s(x).includes(s(a))) return false; break;
        case "startsWith": if (x == null || !s(x).startsWith(s(a))) return false; break;
        case "endsWith": if (x == null || !s(x).endsWith(s(a))) return false; break;
        case "has": if (!Array.isArray(x) || !x.some((y) => same(y, a))) return false; break;
        case "hasSome": if (!Array.isArray(x) || !(a as unknown[]).some((y) => x.some((z) => same(z, y)))) return false; break;
        case "hasEvery": if (!Array.isArray(x) || !(a as unknown[]).every((y) => x.some((z) => same(z, y)))) return false; break;
        case "isEmpty": if (!Array.isArray(x) || (x.length === 0) !== a) return false; break;
        default: throw new Error(`store: unsupported filter ${op}`);
      }
    }
    return true;
  }

  order(rows: Row[], orderBy: any): Row[] {
    const keys = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []).flatMap((o: Row) => Object.entries(o));
    if (!keys.length) return rows;
    return [...rows].sort((a, b) => {
      for (const [f, spec] of keys) {
        const dir = typeof spec === "string" ? spec : spec.sort;
        const nulls = typeof spec === "object" && spec.nulls ? spec.nulls : dir === "asc" ? "last" : "first";
        const x = val(a[f]), y = val(b[f]);
        if (x == null || y == null) { if (x == null && y == null) continue; return (x == null) === (nulls === "first") ? -1 : 1; }
        if (x < y) return dir === "asc" ? -1 : 1;
        if (x > y) return dir === "asc" ? 1 : -1;
      }
      return 0;
    });
  }

  shape(model: string, row: Row, args: Row | undefined): Row {
    const out: Row = { ...row };
    for (const k of Object.keys(out)) if (Array.isArray(out[k])) out[k] = [...out[k]];
    const rels = { ...(args?.include ?? {}), ...Object.fromEntries(Object.entries(args?.select ?? {}).filter(([k]) => this.models[model].relations?.[k])) };
    for (const [k, spec] of Object.entries(rels)) {
      if (!spec) continue;
      const rel = this.models[model].relations![k];
      let rs = this.related(rel, row);
      if (plain(spec)) { rs = this.order(rs.filter((r) => this.match(rel.model, r, (spec as Row).where)), (spec as Row).orderBy); }
      out[k] = rel.many ? rs.map((r) => this.shape(rel.model, r, plain(spec) ? spec : undefined)) : rs[0] ? this.shape(rel.model, rs[0], plain(spec) ? spec : undefined) : null;
    }
    if (args?.select) for (const k of Object.keys(out)) if (!args.select[k]) delete out[k];
    return out;
  }

  write(model: string, row: Row, data: Row): Row {
    const def = this.models[model];
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      const rel = def.relations?.[k];
      if (rel && plain(v)) {
        if (v.connect) row[rel.local] = v.connect[rel.foreign] ?? Object.values(v.connect)[0];
        else if (v.disconnect) row[rel.local] = null;
        continue;
      }
      if (plain(v) && "set" in v) row[k] = v.set;
      else if (plain(v) && "increment" in v) row[k] = (row[k] ?? 0) + v.increment;
      else if (plain(v) && "decrement" in v) row[k] = (row[k] ?? 0) - v.decrement;
      else if (plain(v) && "push" in v) row[k] = [...(row[k] ?? []), ...(Array.isArray(v.push) ? v.push : [v.push])];
      else row[k] = Array.isArray(v) ? [...v] : v;
    }
    return row;
  }

  /** `was`: the row being changed, which cannot clash while its unique fields stay. */
  checkUnique(model: string, row: Row, was?: Row) {
    for (const u of this.models[model].unique ?? []) {
      if (u.some((f) => row[f] == null) || (was && u.every((f) => same(was[f], row[f])))) continue;
      if (this.rows(model).some((r) => r !== was && u.every((f) => same(r[f], row[f])))) throw new PrismaClientKnownRequestError(`Unique constraint failed on ${u.join(", ")}`, "P2002", { target: u });
    }
  }

  insert(model: string, data: Row): Row {
    const def = this.models[model], now = new Date();
    const row = this.write(model, { ...def.defaults(), createdAt: now, updatedAt: now }, data);
    if (row.id == null) {
      if (def.autoId === "int") { const n = (this.seq.get(model) ?? 0) + 1; this.seq.set(model, n); row.id = n; }
      else if (def.key.includes("id")) row.id = uuid();
    }
    for (const d of def.dates) if (typeof row[d] === "string") row[d] = new Date(row[d]);
    const key = this.keyOf(model, row);
    if (this.tables.get(model)!.has(key)) throw new PrismaClientKnownRequestError(`Unique constraint failed on ${def.key.join(", ")}`, "P2002", { target: def.key });
    this.checkUnique(model, row);
    this.tables.get(model)!.set(key, row);
    this.touch(model, key);
    return row;
  }

  change(model: string, row: Row, data: Row): Row {
    const before = this.keyOf(model, row), next = this.write(model, { ...row }, data);
    if ("updatedAt" in row) next.updatedAt = data.updatedAt ?? new Date();
    for (const d of this.models[model].dates) if (typeof next[d] === "string") next[d] = new Date(next[d]);
    this.checkUnique(model, next, row);
    const t = this.tables.get(model)!, key = this.keyOf(model, next);
    t.delete(before);
    t.set(key, next);
    this.touch(model, before);
    this.touch(model, key);
    return next;
  }

  remove(model: string, row: Row) {
    const key = this.keyOf(model, row);
    this.tables.get(model)!.delete(key);
    this.touch(model, key);
  }
}

/** Prisma-style delegate over one model. */
export function delegate<T extends Row = Row>(store: Store, model: string) {
  const find = (a: Row = {}) => {
    // A lookup by id reads its one row instead of the whole table.
    const def = store.models[model], id = def.key.length === 1 ? a.where?.[def.key[0]] : undefined;
    const hit = typeof id === "string" ? store.tables.get(model)!.get(id) : undefined;
    const from = typeof id === "string" ? (hit ? [hit] : []) : store.rows(model);
    let rs = store.order(from.filter((r) => store.match(model, r, a.where)), a.orderBy);
    if (a.distinct) { const seen = new Set<string>(); rs = rs.filter((r) => { const k = JSON.stringify((a.distinct as string[]).map((f) => val(r[f]))); return !seen.has(k) && !!seen.add(k); }); }
    if (a.skip) rs = rs.slice(a.skip);
    if (a.take != null) rs = a.take < 0 ? rs.slice(a.take) : rs.slice(0, a.take);
    return rs;
  };
  const one = (a: Row) => find({ ...a, take: 1 })[0];
  const missing = () => new PrismaClientKnownRequestError(`No ${model} found`, "P2025");
  return {
    findMany: async (a?: Row): Promise<T[]> => find(a).map((r) => store.shape(model, r, a) as T),
    findFirst: async (a?: Row): Promise<T | null> => { const r = one(a ?? {}); return r ? store.shape(model, r, a) as T : null; },
    findUnique: async (a: Row): Promise<T | null> => { const r = one(a); return r ? store.shape(model, r, a) as T : null; },
    findFirstOrThrow: async (a?: Row): Promise<T> => { const r = one(a ?? {}); if (!r) throw missing(); return store.shape(model, r, a) as T; },
    findUniqueOrThrow: async (a: Row): Promise<T> => { const r = one(a); if (!r) throw missing(); return store.shape(model, r, a) as T; },
    count: async (a?: Row) => (a?.where ? find({ where: a.where }).length : store.tables.get(model)!.size),
    create: async (a: Row): Promise<T> => store.shape(model, store.insert(model, a.data), a) as T,
    createMany: async (a: Row) => {
      let count = 0;
      for (const d of a.data as Row[]) {
        try { store.insert(model, d); count++; } catch (e) { if (!(a.skipDuplicates && e instanceof PrismaClientKnownRequestError)) throw e; }
      }
      return { count };
    },
    update: async (a: Row): Promise<T> => { const r = one(a); if (!r) throw missing(); return store.shape(model, store.change(model, r, a.data), a) as T; },
    updateMany: async (a: Row) => { const rs = find({ where: a.where }); for (const r of rs) store.change(model, r, a.data); return { count: rs.length }; },
    upsert: async (a: Row): Promise<T> => {
      const r = one({ where: a.where });
      if (r) return store.shape(model, store.change(model, r, a.update), a) as T;
      const keys = Object.fromEntries(Object.entries(a.where).flatMap(([k, v]) => (plain(v) && !Object.keys(v).some((o) => OPS.has(o)) ? Object.entries(v) : [[k, v]])));
      return store.shape(model, store.insert(model, { ...keys, ...a.create }), a) as T;
    },
    delete: async (a: Row): Promise<T> => { const r = one(a); if (!r) throw missing(); store.remove(model, r); return store.shape(model, r, a) as T; },
    deleteMany: async (a?: Row) => { const rs = find({ where: a?.where }); for (const r of rs) store.remove(model, r); return { count: rs.length }; },
  };
}
export type Delegate = ReturnType<typeof delegate>;
