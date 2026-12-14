import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';

export type OrderStatus = 'Новый' | 'В работе' | 'Ожидает ответа' | 'Завершён' | 'Отменён';
export type Upload = { id: string; orderId: string; originalName: string; storedName: string; mimeType: string; size: number; createdAt: string };
export type ProjectVersion = { id: string; orderId: string; label: string; originalName: string; storedName: string; mimeType: string; size: number; createdAt: string };
export type Order = { id: string; name: string; email: string; country: string; service: string; track: string; brief: string; status: OrderStatus; createdAt: string; uploadToken: string; userId?: string | null; paymentStatus?: 'Ожидает оплаты' | 'Оплачен' | 'Возврат'; price?: string; dueDate?: string };
type Owner = { salt: string; passwordHash: string; createdAt: string };

const dataDir = process.env.ARTEMLINK_DATA_DIR || path.join(process.cwd(), '.artemlink-data');
const dbFile = path.join(dataDir, 'studio.sqlite');
let dbPromise: Promise<Database> | null = null;

async function getDb(): Promise<Database> {
  if (!dbPromise) dbPromise = (async () => {
    fs.mkdirSync(dataDir, { recursive: true });
    const wasm = process.env.ARTEMLINK_SQL_WASM || path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
    const SQL: SqlJsStatic = await initSqlJs({ locateFile: () => wasm });
    const db = fs.existsSync(dbFile) ? new SQL.Database(new Uint8Array(fs.readFileSync(dbFile))) : new SQL.Database();
    db.run(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS owner (id INTEGER PRIMARY KEY CHECK(id=1), salt TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE, salt TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS customer_sessions (token_hash TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS customer_presence (customer_id TEXT PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE, last_seen INTEGER NOT NULL, current_page TEXT NOT NULL DEFAULT '');
      CREATE TABLE IF NOT EXISTS password_reset_requests (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, created_at TEXT NOT NULL, handled_at TEXT, token_hash TEXT, token_expires_at INTEGER);
      CREATE TABLE IF NOT EXISTS portfolio_samples (id TEXT PRIMARY KEY, title TEXT NOT NULL, artist TEXT NOT NULL, genre TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', original_path TEXT, mixed_path TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS social_links (id TEXT PRIMARY KEY, platform TEXT NOT NULL, url TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, order_id TEXT, customer_id TEXT, thread_id TEXT, sender_role TEXT NOT NULL, sender_name TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL, is_read INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS audit_log (id TEXT PRIMARY KEY, actor_type TEXT NOT NULL, actor_id TEXT, action TEXT NOT NULL, entity_type TEXT, entity_id TEXT, details TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);
      CREATE TABLE IF NOT EXISTS support_threads (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, access_token_hash TEXT NOT NULL DEFAULT '', access_expires_at INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS order_contracts (order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE, price TEXT NOT NULL DEFAULT '', currency TEXT NOT NULL DEFAULT '', due_date TEXT NOT NULL DEFAULT '', scope TEXT NOT NULL DEFAULT '', revisions TEXT NOT NULL DEFAULT '1', version_hash TEXT NOT NULL DEFAULT '', accepted_at TEXT, accepted_by TEXT, signature_data TEXT, signature_hash TEXT);
      CREATE INDEX IF NOT EXISTS idx_messages_order ON messages(order_id,created_at);
      CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(thread_id,created_at);
      CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, country TEXT NOT NULL, service TEXT NOT NULL, track TEXT NOT NULL, brief TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL, upload_token TEXT NOT NULL, user_id TEXT, payment_status TEXT NOT NULL DEFAULT 'Ожидает оплаты', price TEXT NOT NULL DEFAULT '', due_date TEXT NOT NULL DEFAULT '', archived_at TEXT);
      CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, original_name TEXT NOT NULL, stored_name TEXT NOT NULL UNIQUE, mime_type TEXT NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS push_subscriptions (endpoint TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_push_subscriptions_customer ON push_subscriptions(customer_id);
      CREATE TABLE IF NOT EXISTS customer_notifications (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, title TEXT NOT NULL, body TEXT NOT NULL, target_url TEXT NOT NULL DEFAULT '/', created_at TEXT NOT NULL, read_at TEXT);
      CREATE INDEX IF NOT EXISTS idx_customer_notifications_customer ON customer_notifications(customer_id,created_at DESC);
      CREATE TABLE IF NOT EXISTS project_versions (id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, label TEXT NOT NULL, original_name TEXT NOT NULL, stored_name TEXT NOT NULL UNIQUE, mime_type TEXT NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_versions_order ON project_versions(order_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
      CREATE INDEX IF NOT EXISTS idx_uploads_order ON uploads(order_id);
    `);
    // Schema upgrades for existing installations.
    const supportColumns = many<{ name: string }>(db, 'PRAGMA table_info(support_threads)');
    if (!supportColumns.some(c => c.name === 'access_token_hash')) db.run("ALTER TABLE support_threads ADD COLUMN access_token_hash TEXT NOT NULL DEFAULT ''");
    if (!supportColumns.some(c => c.name === 'access_expires_at')) db.run('ALTER TABLE support_threads ADD COLUMN access_expires_at INTEGER NOT NULL DEFAULT 0');
    db.run('UPDATE support_threads SET access_expires_at=? WHERE access_expires_at=0', [Date.now() + 30 * 24 * 60 * 60 * 1000]);
    const contractColumns = many<{ name: string }>(db, 'PRAGMA table_info(order_contracts)');
    if (!contractColumns.some(c => c.name === 'signature_data')) db.run('ALTER TABLE order_contracts ADD COLUMN signature_data TEXT');
    if (!contractColumns.some(c => c.name === 'signature_hash')) db.run('ALTER TABLE order_contracts ADD COLUMN signature_hash TEXT');
    const orderColumns = many<{ name: string }>(db, 'PRAGMA table_info(orders)');
    if (!orderColumns.some(c => c.name === 'user_id')) db.run('ALTER TABLE orders ADD COLUMN user_id TEXT');
    if (!orderColumns.some(c => c.name === 'payment_status')) db.run("ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'Ожидает оплаты'");
    if (!orderColumns.some(c => c.name === 'price')) db.run("ALTER TABLE orders ADD COLUMN price TEXT NOT NULL DEFAULT ''");
    if (!orderColumns.some(c => c.name === 'due_date')) db.run("ALTER TABLE orders ADD COLUMN due_date TEXT NOT NULL DEFAULT ''");
    if (!orderColumns.some(c => c.name === 'archived_at')) db.run('ALTER TABLE orders ADD COLUMN archived_at TEXT');
    // One-time compatible import from the previous JSON-based desktop build.
    const legacyFile = path.join(dataDir, 'store.json');
    if (fs.existsSync(legacyFile) && !one(db, 'SELECT id FROM owner WHERE id=1')) {
      try {
        const legacy = JSON.parse(fs.readFileSync(legacyFile, 'utf8')) as { owner?: Owner; sessions?: Array<{tokenHash:string;expiresAt:number}>; orders?: Array<Omit<Order,'uploadToken'>> };
        db.run('BEGIN TRANSACTION');
        try {
          if (legacy.owner) db.run('INSERT OR IGNORE INTO owner (id,salt,password_hash,created_at) VALUES (1,?,?,?)', [legacy.owner.salt, legacy.owner.passwordHash, legacy.owner.createdAt]);
          for (const session of legacy.sessions || []) db.run('INSERT OR IGNORE INTO sessions (token_hash,expires_at) VALUES (?,?)', [session.tokenHash, session.expiresAt]);
          for (const order of legacy.orders || []) db.run('INSERT OR IGNORE INTO orders (id,name,email,country,service,track,brief,status,created_at,upload_token) VALUES (?,?,?,?,?,?,?,?,?,?)', [order.id,order.name,order.email,order.country,order.service,order.track,order.brief,order.status,order.createdAt,crypto.createHash('sha256').update(crypto.randomBytes(32).toString('base64url')).digest('hex')]);
          db.run('COMMIT');
        } catch (error) {
          try { db.run('ROLLBACK'); } catch {}
          throw error;
        }
      } catch (error) { console.error('Не удалось импортировать старое хранилище ARTEMLINK:', error); }
    }
    // Older builds stored one-time upload bearer tokens in plaintext. Convert them to SHA-256 hashes.
    const existingUploadTokens = many<{ id: string; uploadToken: string }>(db, 'SELECT id,upload_token AS uploadToken FROM orders');
    for (const row of existingUploadTokens) {
      if (row.uploadToken && !/^[a-f0-9]{64}$/i.test(row.uploadToken)) {
        const tokenHash = crypto.createHash('sha256').update(row.uploadToken).digest('hex');
        db.run('UPDATE orders SET upload_token=? WHERE id=?', [tokenHash, row.id]);
      }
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

export async function updateOwnerPassword(credentials: { salt: string; passwordHash: string }): Promise<boolean> {
  const db = await getDb();
  if (!one<{ id: number }>(db, 'SELECT id FROM owner WHERE id=1')) return false;
  db.run('BEGIN TRANSACTION');
  try {
    db.run('UPDATE owner SET salt=?, password_hash=? WHERE id=1', [credentials.salt, credentials.passwordHash]);
    db.run('DELETE FROM sessions');
    db.run('COMMIT');
    persist(db);
    return true;
  } catch (error) {
    try { db.run('ROLLBACK'); } catch {}
    throw error;
  }
}
export async function createSession() {
  const db = await getDb(); const token = crypto.randomBytes(32).toString('base64url'); const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
  db.run('DELETE FROM sessions WHERE expires_at <= ?', [Date.now()]);
  db.run('INSERT INTO sessions (token_hash,expires_at) VALUES (?,?)', [crypto.createHash('sha256').update(token).digest('hex'), expiresAt]); persist(db);
  return { token, expiresAt };
}
export async function sessionIsValid(token?: string) {
  if (!token) return false;
  const db = await getDb();
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  db.run('DELETE FROM sessions WHERE expires_at <= ?', [Date.now()]);
  const expiredCount = db.getRowsModified();
  const found = one<{ ok: number }>(db, 'SELECT 1 AS ok FROM sessions WHERE token_hash=? AND expires_at>? LIMIT 1', [hash, Date.now()]);
  // Avoid exporting and rewriting the entire SQLite database on every authenticated request.
  if (expiredCount > 0) persist(db);
  return Boolean(found);
}
export async function deleteSession(token?: string) {
  if (!token) return; const db = await getDb(); const hash = crypto.createHash('sha256').update(token).digest('hex');
  db.run('DELETE FROM sessions WHERE token_hash=?', [hash]); persist(db);
}
export async function addOrder(input: Omit<Order, 'id' | 'status' | 'createdAt' | 'uploadToken'>) {
  const db = await getDb();
  const token = crypto.randomBytes(32).toString('base64url');
  const order: Order = { ...input, id: crypto.randomUUID(), uploadToken: token, status: 'Новый', createdAt: new Date().toISOString() };
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  db.run('INSERT INTO orders (id,name,email,country,service,track,brief,status,created_at,upload_token) VALUES (?,?,?,?,?,?,?,?,?,?)', [order.id, order.name, order.email, order.country, order.service, order.track, order.brief, order.status, order.createdAt, tokenHash]);
  persist(db);
  return order;
}
export async function uploadTokenIsValid(orderId: string, token: string) {
  if (!token || token.length > 128) return false;
  const db = await getDb();
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  return Boolean(one<{ id: string }>(db, 'SELECT id FROM orders WHERE id=? AND upload_token=?', [orderId, tokenHash]));
}

export async function consumeUploadToken(orderId: string, token: string) {
  if (!token || token.length > 128) return false;
  const db = await getDb();
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const nextTokenHash = crypto.createHash('sha256').update(crypto.randomBytes(32).toString('base64url')).digest('hex');
  db.run('UPDATE orders SET upload_token=? WHERE id=? AND upload_token=?', [nextTokenHash, orderId, tokenHash]);
  const consumed = db.getRowsModified() === 1;
  if (consumed) persist(db);
  return consumed;
}
export async function updateOrder(id: string, status: OrderStatus) {
  const db = await getDb();
  db.run('UPDATE orders SET status=? WHERE id=?', [status, id]);
  const row = one<Omit<Order, 'uploadToken'>>(db, 'SELECT id,name,email,country,service,track,brief,status,created_at AS createdAt FROM orders WHERE id=?', [id]);
  if (row) persist(db);
  return row;
}
export async function setOrderArchived(id: string, archived: boolean) {
  const db = await getDb();
  db.run('UPDATE orders SET archived_at=? WHERE id=?', [archived ? new Date().toISOString() : null, id]);
  const changed = db.getRowsModified() > 0;
  if (changed) persist(db);
  return changed;
}
export async function removeOrder(id: string) {
  const db = await getDb();
  if (!one<{ id: string }>(db, 'SELECT id FROM orders WHERE id=?', [id])) return false;
  db.run('BEGIN TRANSACTION');
  try {
    // messages do not have a foreign-key cascade because support messages use the same table.
    db.run('DELETE FROM messages WHERE order_id=?', [id]);
    db.run('DELETE FROM orders WHERE id=?', [id]);
    const removed = db.getRowsModified() > 0;
    db.run('COMMIT');
    persist(db);
    return removed;
  } catch (error) {
    try { db.run('ROLLBACK'); } catch {}
    throw error;
  }
}
export async function listOrders(includeArchived = false) {
  const db = await getDb();
  const archiveClause = includeArchived ? 'IS NOT NULL' : 'IS NULL';
  const orders = many<any>(db, `SELECT id,name,email,country,service,track,brief,status,created_at AS createdAt,payment_status AS paymentStatus,price,due_date AS dueDate,archived_at AS archivedAt FROM orders WHERE archived_at ${archiveClause} ORDER BY created_at DESC`);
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


export type Customer = { id: string; name: string; email: string; createdAt: string };
export async function createCustomer(name: string, email: string, password: string) {
  const db = await getDb(); const id = crypto.randomUUID(); const hashed = hashPassword(password);
  try { db.run('INSERT INTO customers (id,name,email,salt,password_hash,created_at) VALUES (?,?,?,?,?,?)', [id,name,email,hashed.salt,hashed.passwordHash,new Date().toISOString()]); persist(db); return { id,name,email }; }
  catch { return null; }
}
export async function authenticateCustomer(email: string, password: string) {
  const db = await getDb(); const user = one<{id:string;name:string;email:string;salt:string;passwordHash:string;createdAt:string}>(db,'SELECT id,name,email,salt,password_hash AS passwordHash,created_at AS createdAt FROM customers WHERE email=? COLLATE NOCASE',[email]);
  if (!user || !verifyPassword(password,user.salt,user.passwordHash)) return null;
  return { id:user.id,name:user.name,email:user.email,createdAt:user.createdAt };
}
export async function getCustomer(id: string) { const db=await getDb(); return one<Customer>(db,'SELECT id,name,email,created_at AS createdAt FROM customers WHERE id=?',[id]); }
export async function listCustomers() { const db=await getDb(); return many<Customer>(db,'SELECT id,name,email,created_at AS createdAt FROM customers ORDER BY created_at DESC'); }
export async function createCustomerSession(customerId: string) {
  const db=await getDb(); const token=crypto.randomBytes(32).toString('base64url'); const expiresAt=Date.now()+30*24*60*60*1000;
  db.run('DELETE FROM customer_sessions WHERE expires_at<=?',[Date.now()]); db.run('INSERT INTO customer_sessions (token_hash,customer_id,expires_at) VALUES (?,?,?)',[crypto.createHash('sha256').update(token).digest('hex'),customerId,expiresAt]); persist(db); return {token,expiresAt};
}
export async function customerFromSession(token?: string) {
  if (!token) return null;
  const db = await getDb();
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  db.run('DELETE FROM customer_sessions WHERE expires_at <= ?', [Date.now()]);
  const expiredCount = db.getRowsModified();
  const row = one<{ customerId: string }>(db, 'SELECT customer_id AS customerId FROM customer_sessions WHERE token_hash=? AND expires_at>?', [hash, Date.now()]);
  if (expiredCount > 0) persist(db);
  return row ? getCustomer(row.customerId) : null;
}
export async function deleteCustomerSession(token?: string) { if(!token)return; const db=await getDb(); const hash=crypto.createHash('sha256').update(token).digest('hex'); const row=one<{customerId:string}>(db,'SELECT customer_id AS customerId FROM customer_sessions WHERE token_hash=?',[hash]); db.run('DELETE FROM customer_sessions WHERE token_hash=?',[hash]); if(row)db.run('DELETE FROM customer_presence WHERE customer_id=?',[row.customerId]); persist(db); }
export async function createPasswordResetRequest(email: string) {
  const db = await getDb();
  const customer = one<{ id: string }>(db, 'SELECT id FROM customers WHERE email=? COLLATE NOCASE', [email.trim().toLowerCase()]);
  if (!customer) return null;
  const id = crypto.randomUUID();
  db.run('INSERT INTO password_reset_requests (id,customer_id,created_at) VALUES (?,?,?)', [id, customer.id, new Date().toISOString()]);
  persist(db);
  return id;
}
export async function listPasswordResetRequests() {
  const db = await getDb();
  return many<any>(db, `SELECT r.id,r.customer_id AS customerId,c.name,c.email,r.created_at AS createdAt,r.token_expires_at AS tokenExpiresAt,CASE WHEN r.token_hash IS NOT NULL AND r.token_expires_at>? THEN 1 ELSE 0 END AS linkIssued FROM password_reset_requests r JOIN customers c ON c.id=r.customer_id WHERE r.handled_at IS NULL ORDER BY r.created_at DESC`, [Date.now()]);
}
export async function issueCustomerPasswordResetToken(requestId: string) {
  const db = await getDb();
  const request = one<{ id: string }>(db, 'SELECT id FROM password_reset_requests WHERE id=? AND handled_at IS NULL', [requestId]);
  if (!request) return null;
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = Date.now() + 30 * 60 * 1000;
  db.run('UPDATE password_reset_requests SET token_hash=?,token_expires_at=? WHERE id=?', [tokenHash, expiresAt, requestId]);
  persist(db);
  return { token, expiresAt };
}
export async function resetCustomerPassword(token: string, password: string) {
  const db = await getDb();
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const request = one<{ id: string; customerId: string }>(db, 'SELECT id,customer_id AS customerId FROM password_reset_requests WHERE token_hash=? AND token_expires_at>? AND handled_at IS NULL', [tokenHash, Date.now()]);
  if (!request) return false;
  const credentials = hashPassword(password);
  db.run('BEGIN TRANSACTION');
  try {
    db.run('UPDATE customers SET salt=?,password_hash=? WHERE id=?', [credentials.salt, credentials.passwordHash, request.customerId]);
    db.run('DELETE FROM customer_sessions WHERE customer_id=?', [request.customerId]);
    db.run('DELETE FROM customer_presence WHERE customer_id=?', [request.customerId]);
    db.run('UPDATE password_reset_requests SET handled_at=?,token_hash=NULL,token_expires_at=NULL WHERE id=?', [new Date().toISOString(), request.id]);
    db.run('COMMIT');
    persist(db);
    return true;
  } catch (error) {
    try { db.run('ROLLBACK'); } catch {}
    throw error;
  }
}
export async function touchCustomerPresence(customerId: string, currentPage: string) {
  const db = await getDb();
  db.run('INSERT INTO customer_presence (customer_id,last_seen,current_page) VALUES (?,?,?) ON CONFLICT(customer_id) DO UPDATE SET last_seen=excluded.last_seen,current_page=excluded.current_page', [customerId, Date.now(), currentPage.slice(0, 80)]);
  persist(db);
}
export async function removeCustomerPresence(customerId: string) {
  const db = await getDb(); db.run('DELETE FROM customer_presence WHERE customer_id=?', [customerId]); persist(db);
}
export async function listOnlineCustomers() {
  const db = await getDb();
  return many<any>(db, 'SELECT c.id,c.name,c.email,p.last_seen AS lastSeen,p.current_page AS currentPage FROM customer_presence p JOIN customers c ON c.id=p.customer_id WHERE p.last_seen>=? ORDER BY p.last_seen DESC', [Date.now() - 90_000]);
}
export async function listCustomerOrders(customerId: string) {
  const db=await getDb(); return many<any>(db,`SELECT id,name,email,country,service,track,brief,status,created_at AS createdAt,payment_status AS paymentStatus,price,due_date AS dueDate FROM orders WHERE user_id=? ORDER BY created_at DESC`,[customerId]).map(o=>({...o,files:many<any>(db,'SELECT id,original_name AS originalName,size,created_at AS createdAt FROM uploads WHERE order_id=? ORDER BY created_at',[o.id]),versions:many<any>(db,'SELECT id,label,original_name AS originalName,size,created_at AS createdAt FROM project_versions WHERE order_id=? ORDER BY created_at DESC',[o.id])}));
}
export async function addCustomerOrder(input: Omit<Order,'id'|'status'|'createdAt'|'uploadToken'> & { userId: string }) {
  const db = await getDb();
  const token = crypto.randomBytes(32).toString('base64url');
  const order: Order = { ...input, id: crypto.randomUUID(), uploadToken: token, status: 'Новый', createdAt: new Date().toISOString(), paymentStatus: 'Ожидает оплаты' };
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  db.run('INSERT INTO orders (id,name,email,country,service,track,brief,status,created_at,upload_token,user_id,payment_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', [order.id,order.name,order.email,order.country,order.service,order.track,order.brief,order.status,order.createdAt,tokenHash,input.userId,'Ожидает оплаты']);
  persist(db);
  return order;
}
export async function getOrderForCustomer(orderId:string, customerId:string) { const db=await getDb(); return one<any>(db,'SELECT id,name,email,country,service,track,brief,status,created_at AS createdAt,payment_status AS paymentStatus,price,due_date AS dueDate,user_id AS userId FROM orders WHERE id=? AND user_id=?',[orderId,customerId]); }
export async function getOrderById(orderId:string) { const db=await getDb(); return one<any>(db,'SELECT id,name,email,country,service,track,brief,status,created_at AS createdAt,payment_status AS paymentStatus,price,due_date AS dueDate,user_id AS userId FROM orders WHERE id=?',[orderId]); }
export async function setOrderPayment(orderId:string, paymentStatus:'Оплачен'|'Ожидает оплаты'|'Возврат', price?:string, dueDate?:string) { const db=await getDb(); db.run('UPDATE orders SET payment_status=?,price=COALESCE(?,price),due_date=COALESCE(?,due_date) WHERE id=?',[paymentStatus,price ?? null,dueDate ?? null,orderId]); persist(db); return getOrderById(orderId); }
export async function saveContract(orderId:string, input:{price:string;currency:string;dueDate:string;scope:string;revisions:string}) { const db=await getDb(); const payload=JSON.stringify(input); const hash=crypto.createHash('sha256').update(payload).digest('hex'); db.run(`INSERT INTO order_contracts (order_id,price,currency,due_date,scope,revisions,version_hash,accepted_at,accepted_by,signature_data,signature_hash) VALUES (?,?,?,?,?,?,?,NULL,NULL,NULL,NULL) ON CONFLICT(order_id) DO UPDATE SET price=excluded.price,currency=excluded.currency,due_date=excluded.due_date,scope=excluded.scope,revisions=excluded.revisions,version_hash=excluded.version_hash,accepted_at=NULL,accepted_by=NULL,signature_data=NULL,signature_hash=NULL`,[orderId,input.price,input.currency,input.dueDate,input.scope,input.revisions,hash]); db.run('UPDATE orders SET price=?,due_date=? WHERE id=?',[input.price+' '+input.currency,input.dueDate,orderId]); persist(db); return { ...input, versionHash:hash, acceptedAt:null, signatureData:null }; }
export async function getContract(orderId:string) { const db=await getDb(); return one<any>(db,'SELECT price,currency,due_date AS dueDate,scope,revisions,version_hash AS versionHash,accepted_at AS acceptedAt,accepted_by AS acceptedBy,signature_data AS signatureData,signature_hash AS signatureHash FROM order_contracts WHERE order_id=?',[orderId]); }
export async function acceptContract(orderId:string, customerId:string, versionHash:string, signatureData:string) { const db=await getDb(); const c=one<any>(db,'SELECT version_hash AS versionHash FROM order_contracts WHERE order_id=?',[orderId]); if(!c || c.versionHash!==versionHash)return false; const signatureHash=crypto.createHash('sha256').update(signatureData).digest('hex'); db.run('UPDATE order_contracts SET accepted_at=?,accepted_by=?,signature_data=?,signature_hash=? WHERE order_id=? AND version_hash=?',[new Date().toISOString(),customerId,signatureData,signatureHash,orderId,versionHash]); const saved=db.getRowsModified()===1; if(saved)persist(db); return saved; }
export async function listPortfolio(activeOnly=true) { const db=await getDb(); return many<any>(db,`SELECT id,title,artist,genre,description,original_path AS originalPath,mixed_path AS mixedPath,active,created_at AS createdAt FROM portfolio_samples ${activeOnly?'WHERE active=1':''} ORDER BY created_at DESC`,[]).map(({originalPath,mixedPath,...x})=>({...x,hasOriginal:Boolean(originalPath),hasMixed:Boolean(mixedPath)})); }
export async function addPortfolioSample(item:{id:string;title:string;artist:string;genre:string;description:string;originalPath:string|null;mixedPath:string|null}) { const db=await getDb(); db.run('INSERT INTO portfolio_samples (id,title,artist,genre,description,original_path,mixed_path,active,created_at) VALUES (?,?,?,?,?,?,?,1,?)',[item.id,item.title,item.artist,item.genre,item.description,item.originalPath,item.mixedPath,new Date().toISOString()]); persist(db); }
export async function updatePortfolioSample(id:string,item:{title:string;artist:string;genre:string;description:string;active:boolean;originalPath?:string|null;mixedPath?:string|null}) {
  const db = await getDb();
  db.run('UPDATE portfolio_samples SET title=?,artist=?,genre=?,description=?,active=?,original_path=COALESCE(?,original_path),mixed_path=COALESCE(?,mixed_path) WHERE id=?', [item.title,item.artist,item.genre,item.description,item.active?1:0,item.originalPath??null,item.mixedPath??null,id]);
  const changed = db.getRowsModified();
  if (changed > 0) persist(db);
  return changed > 0;
}
export async function getPortfolioStoredFiles(id:string) { const db=await getDb(); return one<any>(db,'SELECT original_path AS originalPath,mixed_path AS mixedPath FROM portfolio_samples WHERE id=?',[id]); }
export async function deletePortfolioSample(id:string) { const db=await getDb(); db.run('DELETE FROM portfolio_samples WHERE id=?',[id]); persist(db); }
export async function getPortfolioFile(id:string,kind:'original'|'mixed') { const db=await getDb(); return one<any>(db,`SELECT ${kind==='original'?'original_path':'mixed_path'} AS filePath,title FROM portfolio_samples WHERE id=? AND active=1`,[id]); }
export async function getSocialLinks() { const db=await getDb(); return many<any>(db,'SELECT id,platform,url FROM social_links ORDER BY sort_order,id',[]); }
export async function replaceSocialLinks(items:Array<{id:string;platform:string;url:string}>) { const db=await getDb(); db.run('DELETE FROM social_links'); items.forEach((x,i)=>db.run('INSERT INTO social_links (id,platform,url,sort_order) VALUES (?,?,?,?)',[x.id,x.platform,x.url,i])); persist(db); }
export async function addMessage(input:{id:string;orderId?:string|null;customerId?:string|null;threadId?:string|null;senderRole:'customer'|'owner'|'guest';senderName:string;body:string}) { const db=await getDb(); db.run('INSERT INTO messages (id,order_id,customer_id,thread_id,sender_role,sender_name,body,created_at,is_read) VALUES (?,?,?,?,?,?,?,?,0)',[input.id,input.orderId||null,input.customerId||null,input.threadId||null,input.senderRole,input.senderName,input.body,new Date().toISOString()]); if(input.threadId)db.run('UPDATE support_threads SET updated_at=? WHERE id=?',[new Date().toISOString(),input.threadId]); persist(db); }
export async function listOrderMessages(orderId:string) { const db=await getDb(); return many<any>(db,'SELECT id,order_id AS orderId,sender_role AS senderRole,sender_name AS senderName,body,created_at AS createdAt FROM messages WHERE order_id=? ORDER BY created_at',[orderId]); }
export type AuditEventInput = {
  actorType: 'owner' | 'customer' | 'system';
  actorId?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  details?: Record<string, unknown>;
};

export async function recordAuditEvent(event: AuditEventInput) {
  try {
    const db = await getDb();
    const details = JSON.stringify(event.details || {}).slice(0, 4000);
    db.run(
      'INSERT INTO audit_log (id,actor_type,actor_id,action,entity_type,entity_id,details,created_at) VALUES (?,?,?,?,?,?,?,?)',
      [crypto.randomUUID(), event.actorType, event.actorId || null, event.action.slice(0, 100), event.entityType || null, event.entityId || null, details, new Date().toISOString()]
    );
    db.run('DELETE FROM audit_log WHERE id IN (SELECT id FROM audit_log ORDER BY created_at DESC LIMIT -1 OFFSET 10000)');
    persist(db);
  } catch (error) {
    // Audit logging must never turn a completed customer action into a misleading API failure.
    console.error('[audit-log] Could not persist event:', error);
  }
}

export async function listAuditEvents(limit = 100) {
  const db = await getDb();
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  return many<any>(
    db,
    'SELECT id,actor_type AS actorType,actor_id AS actorId,action,entity_type AS entityType,entity_id AS entityId,details,created_at AS createdAt FROM audit_log ORDER BY created_at DESC LIMIT ?',
    [safeLimit]
  );
}

export async function listSupportThreads() { const db=await getDb(); return many<any>(db,'SELECT id,name,email,created_at AS createdAt,updated_at AS updatedAt FROM support_threads ORDER BY updated_at DESC',[]); }
export async function createSupportThread(name:string,email:string,body:string) { const db=await getDb(); const id=crypto.randomUUID(); const token=crypto.randomBytes(32).toString('base64url'); const tokenHash=crypto.createHash('sha256').update(token).digest('hex'); const now=new Date().toISOString(); const expiresAt=Date.now()+30*24*60*60*1000; db.run('INSERT INTO support_threads (id,name,email,access_token_hash,access_expires_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',[id,name,email,tokenHash,expiresAt,now,now]); db.run('INSERT INTO messages (id,thread_id,sender_role,sender_name,body,created_at,is_read) VALUES (?,?,?,?,?,?,0)',[crypto.randomUUID(),id,'guest',name,body,now]); persist(db); return {id,token,expiresAt}; }
export async function supportTokenIsValid(threadId:string,token?:string) { if(!token)return false; const db=await getDb(); const hash=crypto.createHash('sha256').update(token).digest('hex'); return Boolean(one<any>(db,'SELECT id FROM support_threads WHERE id=? AND access_token_hash=? AND access_expires_at>?',[threadId,hash,Date.now()])); }
export async function getSupportThread(threadId:string) { const db=await getDb(); return one<any>(db,'SELECT id,name,email,created_at AS createdAt,updated_at AS updatedAt FROM support_threads WHERE id=?',[threadId]); }
export async function listSupportMessages(threadId:string) { const db=await getDb(); return many<any>(db,'SELECT id,thread_id AS threadId,sender_role AS senderRole,sender_name AS senderName,body,created_at AS createdAt FROM messages WHERE thread_id=? ORDER BY created_at',[threadId]); }
export async function addSupportReply(threadId:string,senderRole:'owner'|'guest',senderName:string,body:string) { const db=await getDb(); const thread=one<any>(db,'SELECT id FROM support_threads WHERE id=?',[threadId]); if(!thread)return false; const now=new Date().toISOString(); db.run('INSERT INTO messages (id,thread_id,sender_role,sender_name,body,created_at,is_read) VALUES (?,?,?,?,?,?,0)',[crypto.randomUUID(),threadId,senderRole,senderName,body,now]); db.run('UPDATE support_threads SET updated_at=? WHERE id=?',[now,threadId]); persist(db); return true; }

export async function addUploads(uploads: Upload[]) {
  if (!uploads.length) return;
  const db = await getDb();
  db.run('BEGIN TRANSACTION');
  try {
    for (const upload of uploads) {
      db.run(
        'INSERT INTO uploads (id,order_id,original_name,stored_name,mime_type,size,created_at) VALUES (?,?,?,?,?,?,?)',
        [upload.id, upload.orderId, upload.originalName, upload.storedName, upload.mimeType, upload.size, upload.createdAt]
      );
    }
    db.run('COMMIT');
    persist(db);
  } catch (error) {
    try { db.run('ROLLBACK'); } catch {}
    throw error;
  }
}

export async function removeUploads(ids: string[]) {
  if (!ids.length) return;
  const db = await getDb();
  db.run('BEGIN TRANSACTION');
  try {
    for (const id of ids) db.run('DELETE FROM uploads WHERE id=?', [id]);
    db.run('COMMIT');
    persist(db);
  } catch (error) {
    try { db.run('ROLLBACK'); } catch {}
    throw error;
  }
}

export async function getOrderStoredFiles(orderId: string): Promise<string[]> {
  const db = await getDb();
  const uploads = many<{ storedName: string }>(db, 'SELECT stored_name AS storedName FROM uploads WHERE order_id=?', [orderId]);
  const versions = many<{ storedName: string }>(db, 'SELECT stored_name AS storedName FROM project_versions WHERE order_id=?', [orderId]);
  return [...uploads, ...versions].map(item => item.storedName).filter(Boolean);
}


export type PushSubscriptionInput = { endpoint: string; keys: { p256dh: string; auth: string } };
export async function getOrCreateVapidKeys() {
  const db = await getDb();
  const existing = one<{ publicKey: string; privateKey: string }>(db, "SELECT (SELECT value FROM settings WHERE key='push_vapid_public') AS publicKey,(SELECT value FROM settings WHERE key='push_vapid_private') AS privateKey");
  if (existing?.publicKey && existing.privateKey) return existing;
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const publicKey = ecdh.getPublicKey().toString('base64url');
  const privateKey = ecdh.getPrivateKey().toString('hex');
  db.run("INSERT INTO settings (key,value) VALUES ('push_vapid_public',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [publicKey]);
  db.run("INSERT INTO settings (key,value) VALUES ('push_vapid_private',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [privateKey]);
  persist(db);
  return { publicKey, privateKey };
}
export async function savePushSubscription(customerId: string, subscription: PushSubscriptionInput) {
  const db = await getDb();
  const now = new Date().toISOString();
  db.run('INSERT INTO push_subscriptions (endpoint,customer_id,p256dh,auth,created_at,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET customer_id=excluded.customer_id,p256dh=excluded.p256dh,auth=excluded.auth,updated_at=excluded.updated_at', [subscription.endpoint,customerId,subscription.keys.p256dh,subscription.keys.auth,now,now]);
  persist(db);
}
export async function removePushSubscription(customerId: string, endpoint?: string) {
  const db = await getDb();
  if (endpoint) db.run('DELETE FROM push_subscriptions WHERE customer_id=? AND endpoint=?', [customerId,endpoint]);
  else db.run('DELETE FROM push_subscriptions WHERE customer_id=?', [customerId]);
  const changed = db.getRowsModified() > 0;
  if (changed) persist(db);
  return changed;
}
export async function listPushSubscriptions(customerId?: string) {
  const db = await getDb();
  return many<any>(db, `SELECT endpoint,customer_id AS customerId,p256dh,auth FROM push_subscriptions ${customerId ? 'WHERE customer_id=?' : ''}`, customerId ? [customerId] : []);
}
export async function countPushSubscriptions() {
  const db = await getDb();
  return one<{ count: number }>(db,'SELECT COUNT(*) AS count FROM push_subscriptions')?.count || 0;
}
export async function createCustomerNotifications(customerIds: string[], input: { title: string; body: string; url: string }) {
  if (!customerIds.length) return [];
  const db = await getDb();
  const now = new Date().toISOString();
  const rows = customerIds.map(customerId => ({ id: crypto.randomUUID(), customerId, title: input.title, body: input.body, url: input.url, createdAt: now }));
  db.run('BEGIN TRANSACTION');
  try {
    for (const row of rows) db.run('INSERT INTO customer_notifications (id,customer_id,title,body,target_url,created_at) VALUES (?,?,?,?,?,?)', [row.id,row.customerId,row.title,row.body,row.url,row.createdAt]);
    db.run('COMMIT');
    persist(db);
    return rows;
  } catch (error) {
    try { db.run('ROLLBACK'); } catch {}
    throw error;
  }
}
export async function listCustomerNotifications(customerId: string, limit = 30) {
  const db = await getDb();
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  return many<any>(db,'SELECT id,title,body,target_url AS url,created_at AS createdAt,read_at AS readAt FROM customer_notifications WHERE customer_id=? ORDER BY created_at DESC LIMIT ?', [customerId,safeLimit]);
}
export async function markCustomerNotificationRead(customerId: string, notificationId?: string) {
  const db = await getDb();
  if (notificationId) db.run('UPDATE customer_notifications SET read_at=? WHERE id=? AND customer_id=? AND read_at IS NULL', [new Date().toISOString(),notificationId,customerId]);
  else db.run('UPDATE customer_notifications SET read_at=? WHERE customer_id=? AND read_at IS NULL', [new Date().toISOString(),customerId]);
  const changed = db.getRowsModified();
  if (changed > 0) persist(db);
  return changed;
}
