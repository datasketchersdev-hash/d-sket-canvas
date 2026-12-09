export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue | undefined };
const same = (a: any, b: any): boolean => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.prototype.hasOwnProperty.call(b, key) && same(a[key], b[key]));
};

/** Three-way merge: independent fields merge; overlapping edits retain local and report paths. */
export function mergeCanvasVersions<T>(base: T, local: T, remote: T): { value: T; conflicts: string[] } {
  const conflicts: string[] = [];
  const walk = (b: any, l: any, r: any, path: string): any => {
    if (same(l, b)) return r;
    if (same(r, b) || same(l, r)) return l;
    if ([b, l, r].every(v => Array.isArray(v)) &&
        [b, l, r].every(v => v.every((item: any) => item && typeof item.id === 'string'))) {
      const byId = (items: any[]) => new Map(items.map(item => [item.id, item]));
      const bm = byId(b), lm = byId(l), rm = byId(r);
      const ids = new Set([...r.map((item: any) => item.id), ...l.map((item: any) => item.id), ...b.map((item: any) => item.id)]);
      return [...ids].map(id => walk(bm.get(id), lm.get(id), rm.get(id), path + '/' + id)).filter(v => v !== undefined);
    }
    if ([b, l, r].every(v => v && !Array.isArray(v) && typeof v === 'object')) {
      const result: Record<string, unknown> = {};
      for (const key of new Set([...Object.keys(b), ...Object.keys(l), ...Object.keys(r)])) {
        const value = walk(b[key], l[key], r[key], path + '/' + key);
        if (value !== undefined) result[key] = value;
      }
      return result;
    }
    conflicts.push(path);
    return l;
  };
  return { value: walk(base, local, remote, '') as T, conflicts };
}
export const sameCanvasValue = same;
