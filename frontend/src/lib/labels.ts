/**
 * Label tables keyed by server enums. The server may add a value before the SPA knows it, so every lookup
 * goes through rowOf(): an unknown key (or a prototype name like "constructor") gives undefined instead of
 * a crash or a function, and the caller shows the raw value in a neutral tone.
 */

export type Bilingual = { readonly ru: string; readonly en: string };

export function rowOf<V>(table: Readonly<Record<string, V>>, key: string): V | undefined {
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}

/** The row for `key`, or a row that repeats the key in both languages. */
export function bilingualOf<V extends Bilingual>(table: Readonly<Record<string, V>>, key: string, fallback: Omit<V, "ru" | "en">): V {
  return rowOf(table, key) ?? ({ ...fallback, ru: key, en: key } as V);
}
