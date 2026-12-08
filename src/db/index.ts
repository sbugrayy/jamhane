import { DatabaseSync } from 'node:sqlite';
type SQLInputValue = null | number | bigint | string | Uint8Array;
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { config } from '../config.js';

mkdirSync(dirname(config.dbPath), { recursive: true });

export const db = new DatabaseSync(config.dbPath);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

export function migrate(): void {
  const sql = readFileSync(join(import.meta.dirname, 'schema.sql'), 'utf8');
  db.exec(sql);
  db.prepare('INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (1, datetime(\'now\'))').run();
}

type Params = SQLInputValue[];
export type Row = Record<string, any>;

// İnce veri erişim katmanı: her sorgu parametreli (SQL injection'a karşı).
export const q = {
  get<T = Row>(sql: string, ...p: Params): T | undefined {
    return db.prepare(sql).get(...p) as T | undefined;
  },
  all<T = Row>(sql: string, ...p: Params): T[] {
    return db.prepare(sql).all(...p) as T[];
  },
  run(sql: string, ...p: Params): { changes: number; id: number } {
    const r = db.prepare(sql).run(...p);
    return { changes: Number(r.changes), id: Number(r.lastInsertRowid) };
  },
};

let depth = 0;
/** IMMEDIATE transaction: yazma kilidini en başta alır, eş zamanlı kabul/oylamada yarış durumunu önler. */
export function tx<T>(fn: () => T): T {
  if (depth > 0) return fn();
  db.exec('BEGIN IMMEDIATE');
  depth++;
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    depth--;
  }
}
