import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';

export type OrderStatus = 'Новый' | 'В работе' | 'Ожидает ответа' | 'Завершён' | 'Отменён';
export type Upload = { id: string; orderId: string; originalName: string; storedName: string; mimeType: string; size: number; createdAt: string };
export type ProjectVersion = { id: string; orderId: string; label: string; originalName: string; storedName: string; mimeType: string; size: number; createdAt: string };
export type Order = { id: string; name: string; email: string; country: string; service: string; track: string; brief: string; status: OrderStatus; createdAt: string; uploadToken: string };
type Owner = { salt: string; passwordHash: string; createdAt: string };

const require = createRequire(path.join(process.cwd(), 'package.json'));
const dataDir = process.env.ARTEMLINK_DATA_DIR || path.join(process.cwd(), '.artemlink-data');
const dbFile = path.join(dataDir, 'studio.sqlite');
let dbPromise: Promise<Database> | null = null;

async function getDb(): Promise<Database> {
  if (!dbPromise) dbPromise = (async () => {
    fs.mkdirSync(dataDir, { recursive: true });
    const wasm = process.env.ARTEMLINK_SQL_WASM || require.resolve('sql.js/dist/sql-wasm.wasm');
    const SQL: SqlJsStatic = await initSqlJs({ locateFile: () => wasm });
    const db = fs.existsSync(dbFile) ? new SQL.Database(new Uint8Array(fs.readFileSync(dbFile))) : new SQL.Database();
    db.run(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS owner (id INTEGER PRIMARY KEY CHECK(id=1), salt TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, country TEXT NOT NULL, service TEXT NOT NULL, track TEXT NOT NULL, brief TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL, upload_token TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, original_name TEXT NOT NULL, stored_name TEXT NOT NULL UNIQUE, mime_type TEXT NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS project_versions (id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, label TEXT NOT NULL, original_name TEXT NOT NULL, stored_name TEXT NOT NULL UNIQUE, mime_type TEXT NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_versions_order ON project_versions(order_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
      CREATE INDEX IF NOT EXISTS idx_uploads_order ON uploads(order_id);
    `);
    // One-time compatible import from the previous JSON-based desktop build.
    const legacyFile = path.join(dataDir, 'store.json');
    if (fs.existsSync(legacyFile) && !one(db, 'SELECT id FROM owner WHERE id=1')) {
      try {
        const legacy = JSON.parse(fs.readFileSync(legacyFile, 'utf8')) as { owner?: Owner; sessions?: Array<{tokenHash:string;expiresAt:number}>; orders?: Array<Omit<Order,'uploadToken'>> };
        if (legacy.owner) db.run('INSERT OR IGNORE INTO owner (id,salt,password_hash,created_at) VALUES (1,?,?,?)', [legacy.owner.salt, legacy.owner.passwordHash, legacy.owner.createdAt]);
        for (const session of legacy.sessions || []) db.run('INSERT OR IGNORE INTO sessions (token_hash,expires_at) VALUES (?,?)', [session.tokenHash, session.expiresAt]);
        for (const order of legacy.orders || []) db.run('INSERT OR IGNORE INTO orders (id,name,email,country,service,track,brief,status,created_at,upload_token) VALUES (?,?,?,?,?,?,?,?,?,?)', [order.id,order.name,order.email,order.country,order.service,order.track,order.brief,order.status,order.createdAt,crypto.randomBytes(32).toString('base64url')]);
      } catch (error) { console.error('Не удалось импортировать старое хранилище ARTEMLINK:', error); }
    }
    persist(db);
    return db;
  })().catch(error => { dbPromise = null; throw error; });
  return dbPromise;
}
function persist(db: Database) {
  const tmp = `${dbFile}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, Buffer.from(db.export()), { mode: 0o600 });
  try { fs.chmodSync(tmp, 0o600); } catch {}
  fs.renameSync(tmp, dbFile);
}
function one<T>(db: Database, sql: string, params: unknown[] = []): T | null {
  const stmt = db.prepare(sql);
  try { stmt.bind(params as (string | number | null | Uint8Array)[]); return stmt.step() ? stmt.getAsObject() as T : null; }
  finally { stmt.free(); }
}
function many<T>(db: Database, sql: string, params: unknown[] = []): T[] {
  const stmt = db.prepare(sql); const rows: T[] = [];
  try { stmt.bind(params as (string | number | null | Uint8Array)[]); while (stmt.step()) rows.push(stmt.getAsObject() as T); return rows; }
  finally { stmt.free(); }
}
export async function getOwner(): Promise<Owner | null> { const db = await getDb(); return one<Owner>(db, 'SELECT salt, password_hash AS passwordHash, created_at AS createdAt FROM owner WHERE id=1'); }
export function hashPassword(password: string, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, passwordHash: crypto.scryptSync(password, salt, 64).toString('hex') };
}
export function verifyPassword(password: string, salt: string, expected: string) {
  const actual = crypto.scryptSync(password, salt, 64); const expectedBuffer = Buffer.from(expected, 'hex');
  return actual.length === expectedBuffer.length && crypto.timingSafeEqual(actual, expectedBuffer);
}
export async function createOwner(owner: Owner): Promise<boolean> {
  const db = await getDb();
  try { db.run('INSERT INTO owner (id,salt,password_hash,created_at) VALUES (1,?,?,?)', [owner.salt, owner.passwordHash, owner.createdAt]); persist(db); return true; }
  catch { return false; }
}
export async function createSession() {
  const db = await getDb(); const token = crypto.randomBytes(32).toString('base64url'); const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
  db.run('DELETE FROM sessions WHERE expires_at <= ?', [Date.now()]);
  db.run('INSERT INTO sessions (token_hash,expires_at) VALUES (?,?)', [crypto.createHash('sha256').update(token).digest('hex'), expiresAt]); persist(db);
  return { token, expiresAt };
}
export async function sessionIsValid(token?: string) {
  if (!token) return false; const db = await getDb(); const hash = crypto.createHash('sha256').update(token).digest('hex');
  db.run('DELETE FROM sessions WHERE expires_at <= ?', [Date.now()]);
  const found = one<{ ok: number }>(db, 'SELECT 1 AS ok FROM sessions WHERE token_hash=? AND expires_at>? LIMIT 1', [hash, Date.now()]);
  persist(db); return Boolean(found);
}
export async function deleteSession(token?: string) {
  if (!token) return; const db = await getDb(); const hash = crypto.createHash('sha256').update(token).digest('hex');
  db.run('DELETE FROM sessions WHERE token_hash=?', [hash]); persist(db);
}
export async function addOrder(input: Omit<Order, 'id' | 'status' | 'createdAt' | 'uploadToken'>) {
  const db = await getDb(); const order: Order = { ...input, id: crypto.randomUUID(), uploadToken: crypto.randomBytes(32).toString('base64url'), status: 'Новый', createdAt: new Date().toISOString() };
  db.run('INSERT INTO orders (id,name,email,country,service,track,brief,status,created_at,upload_token) VALUES (?,?,?,?,?,?,?,?,?,?)', [order.id, order.name, order.email, order.country, order.service, order.track, order.brief, order.status, order.createdAt, order.uploadToken]); persist(db); return order;
}
export async function consumeUploadToken(orderId: string, token: string) {
  const db = await getDb();
  const found = one<{ id: string }>(db, 'SELECT id FROM orders WHERE id=? AND upload_token=?', [orderId, token]);
  if (!found) return false;
  db.run('UPDATE orders SET upload_token=? WHERE id=?', [crypto.randomBytes(32).toString('base64url'), orderId]);
  persist(db);
  return true;
}
export async function updateOrder(id: string, status: OrderStatus) {
  const db = await getDb(); db.run('UPDATE orders SET status=? WHERE id=?', [status, id]); const row = one<Order>(db, 'SELECT id,name,email,country,service,track,brief,status,created_at AS createdAt,upload_token AS uploadToken FROM orders WHERE id=?', [id]);
  if (row) persist(db); return row;
}
export async function removeOrder(id: string) {
  const db = await getDb(); db.run('DELETE FROM orders WHERE id=?', [id]); persist(db); return db.getRowsModified() > 0;
}
export async function listOrders() {
  const db = await getDb();
  const orders = many<Omit<Order, 'uploadToken'>>(db, 'SELECT id,name,email,country,service,track,brief,status,created_at AS createdAt FROM orders ORDER BY created_at DESC');
  return orders.map(order => ({ ...order, files: many<Omit<Upload, 'storedName'>>(db, 'SELECT id,order_id AS orderId,original_name AS originalName,mime_type AS mimeType,size,created_at AS createdAt FROM uploads WHERE order_id=? ORDER BY created_at', [order.id]), versions: many<Omit<ProjectVersion, 'storedName'>>(db, 'SELECT id,order_id AS orderId,label,original_name AS originalName,mime_type AS mimeType,size,created_at AS createdAt FROM project_versions WHERE order_id=? ORDER BY created_at DESC', [order.id]) }));
}
export async function addUpload(upload: Upload) {
  const db = await getDb(); db.run('INSERT INTO uploads (id,order_id,original_name,stored_name,mime_type,size,created_at) VALUES (?,?,?,?,?,?,?)', [upload.id, upload.orderId, upload.originalName, upload.storedName, upload.mimeType, upload.size, upload.createdAt]); persist(db);
}
export async function listUploadsForOrder(orderId: string) {
  const db = await getDb(); return many<Omit<Upload, 'storedName'>>(db, 'SELECT id,order_id AS orderId,original_name AS originalName,mime_type AS mimeType,size,created_at AS createdAt FROM uploads WHERE order_id=? ORDER BY created_at', [orderId]);
}
export async function getUpload(id: string) {
  const db = await getDb(); return one<Upload>(db, 'SELECT id,order_id AS orderId,original_name AS originalName,stored_name AS storedName,mime_type AS mimeType,size,created_at AS createdAt FROM uploads WHERE id=?', [id]);
}

export async function getUploadDestination() {
  const db = await getDb();
  return one<{ value: string }>(db, "SELECT value FROM settings WHERE key='upload_destination'")?.value || '';
}
export async function setUploadDestination(value: string) {
  const db = await getDb();
  db.run("INSERT INTO settings (key,value) VALUES ('upload_destination',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [value]);
  persist(db);
}
export async function addProjectVersion(version: ProjectVersion) {
  const db = await getDb();
  db.run('INSERT INTO project_versions (id,order_id,label,original_name,stored_name,mime_type,size,created_at) VALUES (?,?,?,?,?,?,?,?)', [version.id,version.orderId,version.label,version.originalName,version.storedName,version.mimeType,version.size,version.createdAt]);
  persist(db);
}
export async function listProjectVersions(orderId: string) {
  const db = await getDb();
  return many<Omit<ProjectVersion, 'storedName'>>(db, 'SELECT id,order_id AS orderId,label,original_name AS originalName,mime_type AS mimeType,size,created_at AS createdAt FROM project_versions WHERE order_id=? ORDER BY created_at DESC', [orderId]);
}
export async function getProjectVersion(id: string) {
  const db = await getDb();
  return one<ProjectVersion>(db, 'SELECT id,order_id AS orderId,label,original_name AS originalName,stored_name AS storedName,mime_type AS mimeType,size,created_at AS createdAt FROM project_versions WHERE id=?', [id]);
}
