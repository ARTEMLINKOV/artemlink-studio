import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import { backupSqliteBeforeWrite } from './database-backup';

export type OrderStatus = 'Новый' | 'В работе' | 'Ожидает ответа' | 'Завершён' | 'Отменён' | 'В очереди' | 'В эфире' | 'Прослушан' | 'Отклонён';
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
      CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE, salt TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL, avatar_path TEXT);
      CREATE TABLE IF NOT EXISTS customer_sessions (token_hash TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS customer_benefits (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, benefit_type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'available', reservation_order_id TEXT, created_at TEXT NOT NULL, used_at TEXT, UNIQUE(customer_id,benefit_type));
      CREATE TABLE IF NOT EXISTS achievement_claims (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, achievement_id TEXT NOT NULL, points INTEGER NOT NULL, created_at TEXT NOT NULL, UNIQUE(customer_id,achievement_id));
      CREATE TABLE IF NOT EXISTS points_ledger (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, delta INTEGER NOT NULL, reason TEXT NOT NULL, reference_id TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(customer_id,reason,reference_id));
      CREATE TABLE IF NOT EXISTS owner_track_ratings (order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 10), comment TEXT NOT NULL DEFAULT '', rated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS stream_submissions (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, title TEXT NOT NULL, artist TEXT NOT NULL, genre TEXT NOT NULL DEFAULT '', profile_url TEXT NOT NULL DEFAULT '', comment TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'В очереди', created_at TEXT NOT NULL, upload_token TEXT NOT NULL, owner_score INTEGER, owner_comment TEXT NOT NULL DEFAULT '', owner_rated_at TEXT, priority INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS stream_uploads (id TEXT PRIMARY KEY, submission_id TEXT NOT NULL REFERENCES stream_submissions(id) ON DELETE CASCADE, original_name TEXT NOT NULL, stored_name TEXT NOT NULL UNIQUE, mime_type TEXT NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS stream_track_ratings (submission_id TEXT NOT NULL REFERENCES stream_submissions(id) ON DELETE CASCADE, rater_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 5), created_at TEXT NOT NULL, PRIMARY KEY(submission_id,rater_id));
      CREATE TABLE IF NOT EXISTS stream_chat (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, body TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_stream_submissions_queue ON stream_submissions(status,priority,created_at);
      CREATE INDEX IF NOT EXISTS idx_stream_chat_created ON stream_chat(created_at);

      CREATE TABLE IF NOT EXISTS community_ratings (rater_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, target_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 5), created_at TEXT NOT NULL, PRIMARY KEY(rater_id,target_id), CHECK(rater_id <> target_id));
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
      CREATE TABLE IF NOT EXISTS direct_messages (id TEXT PRIMARY KEY, sender_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, recipient_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, body TEXT NOT NULL, created_at TEXT NOT NULL, read_at TEXT);
      CREATE INDEX IF NOT EXISTS idx_direct_messages_pair ON direct_messages(sender_id,recipient_id,created_at);
      CREATE TABLE IF NOT EXISTS customer_friendships (id TEXT PRIMARY KEY, requester_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, recipient_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(requester_id,recipient_id), CHECK(requester_id<>recipient_id));
      CREATE INDEX IF NOT EXISTS idx_friendships_recipient ON customer_friendships(recipient_id,status,created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_friendships_requester ON customer_friendships(requester_id,status,created_at DESC);
      CREATE TABLE IF NOT EXISTS customer_blocks (blocker_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, blocked_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, created_at TEXT NOT NULL, PRIMARY KEY(blocker_id,blocked_id), CHECK(blocker_id<>blocked_id));
      CREATE TABLE IF NOT EXISTS customer_social_settings (customer_id TEXT PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE, show_presence INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS owner_awards (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, award_id TEXT NOT NULL, title TEXT NOT NULL, rarity TEXT NOT NULL DEFAULT 'rare', points INTEGER NOT NULL DEFAULT 0, icon TEXT NOT NULL DEFAULT 'trophy', granted_at TEXT NOT NULL, revoked_at TEXT);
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
    const customerColumns = many<{ name: string }>(db, 'PRAGMA table_info(customers)');
    if (!customerColumns.some(c => c.name === 'avatar_path')) db.run('ALTER TABLE customers ADD COLUMN avatar_path TEXT');
    if (!customerColumns.some(c => c.name === 'bio')) db.run("ALTER TABLE customers ADD COLUMN bio TEXT NOT NULL DEFAULT ''");
    if (!customerColumns.some(c => c.name === 'displayed_rewards')) db.run("ALTER TABLE customers ADD COLUMN displayed_rewards TEXT NOT NULL DEFAULT ''");
    const orderColumns = many<{ name: string }>(db, 'PRAGMA table_info(orders)');
    if (!orderColumns.some(c => c.name === 'gift_applied')) db.run('ALTER TABLE orders ADD COLUMN gift_applied INTEGER NOT NULL DEFAULT 0');
    if (!orderColumns.some(c => c.name === 'points_used')) db.run('ALTER TABLE orders ADD COLUMN points_used INTEGER NOT NULL DEFAULT 0');
    if (!orderColumns.some(c => c.name === 'user_id')) db.run('ALTER TABLE orders ADD COLUMN user_id TEXT');
    if (!orderColumns.some(c => c.name === 'payment_status')) db.run("ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'Ожидает оплаты'");
    if (!orderColumns.some(c => c.name === 'price')) db.run("ALTER TABLE orders ADD COLUMN price TEXT NOT NULL DEFAULT ''");
    if (!orderColumns.some(c => c.name === 'due_date')) db.run("ALTER TABLE orders ADD COLUMN due_date TEXT NOT NULL DEFAULT ''");
    if (!orderColumns.some(c => c.name === 'archived_at')) db.run('ALTER TABLE orders ADD COLUMN archived_at TEXT');
    // One-time compatible import from the previous JSON-based desktop build.
    // Move legacy stream submissions out of studio orders without losing audio or ratings.
    db.run(`INSERT OR IGNORE INTO stream_submissions (id,customer_id,title,artist,genre,profile_url,comment,status,created_at,upload_token,owner_score,owner_comment,owner_rated_at,priority)
      SELECT o.id,o.user_id,o.track,
        COALESCE(json_extract(o.brief,'$.artist'),'Исполнитель'),
        COALESCE(json_extract(o.brief,'$.genre'),''),
        COALESCE(json_extract(o.brief,'$.profile'),''),
        COALESCE(json_extract(o.brief,'$.comment'),''),
        CASE WHEN o.status IN ('В очереди','В эфире','Прослушан','Отклонён') THEN o.status ELSE 'В очереди' END,
        o.created_at,o.upload_token,r.score,COALESCE(r.comment,''),r.rated_at,0
      FROM orders o LEFT JOIN owner_track_ratings r ON r.order_id=o.id
      WHERE o.service='Стрим-прослушка' AND o.user_id IS NOT NULL`);
    db.run(`INSERT OR IGNORE INTO stream_uploads (id,submission_id,original_name,stored_name,mime_type,size,created_at)
      SELECT u.id,u.order_id,u.original_name,u.stored_name,u.mime_type,u.size,u.created_at
      FROM uploads u JOIN stream_submissions s ON s.id=u.order_id`);
    db.run(`INSERT OR IGNORE INTO stream_track_ratings (submission_id,rater_id,score,created_at)
      SELECT r.order_id,r.customer_id,MIN(5,MAX(1,ROUND(r.score/2.0))),r.rated_at FROM owner_track_ratings r JOIN stream_submissions s ON s.id=r.order_id WHERE 1=0`);
    db.run("DELETE FROM owner_track_ratings WHERE order_id IN (SELECT id FROM orders WHERE service='Стрим-прослушка')");
    db.run("DELETE FROM orders WHERE service='Стрим-прослушка'");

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
  const bytes = Buffer.from(db.export());
  backupSqliteBeforeWrite(dbFile, 'studio');
  const tmp = `${dbFile}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, bytes, { mode: 0o600 });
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
  const before=one<any>(db,'SELECT user_id AS userId,gift_applied AS giftApplied FROM orders WHERE id=?',[id]);
  db.run('UPDATE orders SET status=? WHERE id=?', [status, id]);
  if(status==='Отменён' && before?.userId && before.giftApplied) {
    db.run("UPDATE customer_benefits SET status='available',reservation_order_id=NULL WHERE customer_id=? AND benefit_type='first_distribution' AND reservation_order_id=? AND status='reserved'",[before.userId,id]);
    if(db.getRowsModified()>0) db.run('UPDATE orders SET gift_applied=0 WHERE id=?',[id]);
  }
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
  const existing=one<any>(db, 'SELECT id,user_id AS userId FROM orders WHERE id=?', [id]);
  if (!existing) return false;
  db.run('BEGIN TRANSACTION');
  try {
    if(existing.userId) db.run("UPDATE customer_benefits SET status='available',reservation_order_id=NULL WHERE customer_id=? AND benefit_type='first_distribution' AND reservation_order_id=? AND status='reserved'",[existing.userId,id]);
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
  const orders = many<any>(db, `SELECT id,name,email,country,service,track,brief,status,created_at AS createdAt,payment_status AS paymentStatus,price,due_date AS dueDate,archived_at AS archivedAt,gift_applied AS giftApplied,points_used AS pointsUsed,(SELECT score FROM owner_track_ratings WHERE order_id=orders.id) AS hostScore,(SELECT comment FROM owner_track_ratings WHERE order_id=orders.id) AS hostComment FROM orders WHERE archived_at ${archiveClause} AND service<>'Стрим-прослушка' ORDER BY created_at DESC`);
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


export type Customer = { id: string; name: string; email: string; createdAt: string; avatarUrl?: string|null };
export async function createCustomer(name: string, email: string, password: string) {
  const db = await getDb(); const id = crypto.randomUUID(); const hashed = hashPassword(password); const now = new Date().toISOString();
  db.run('BEGIN TRANSACTION');
  try {
    db.run('INSERT INTO customers (id,name,email,salt,password_hash,created_at) VALUES (?,?,?,?,?,?)', [id,name,email,hashed.salt,hashed.passwordHash,now]);
    db.run('INSERT INTO customer_benefits (id,customer_id,benefit_type,status,created_at) VALUES (?,?,?,?,?)', [crypto.randomUUID(),id,'first_distribution','available',now]);
    db.run('COMMIT'); persist(db); return { id,name,email };
  } catch { try { db.run('ROLLBACK'); } catch {} return null; }
}
export async function authenticateCustomer(email: string, password: string) {
  const db = await getDb(); const user = one<{id:string;name:string;email:string;salt:string;passwordHash:string;createdAt:string}>(db,'SELECT id,name,email,salt,password_hash AS passwordHash,created_at AS createdAt FROM customers WHERE email=? COLLATE NOCASE',[email]);
  if (!user || !verifyPassword(password,user.salt,user.passwordHash)) return null;
  return { id:user.id,name:user.name,email:user.email,createdAt:user.createdAt };
}
export async function changeCustomerPassword(customerId:string,currentPassword:string,newPassword:string) {
  const db=await getDb();
  const customer=one<{salt:string;passwordHash:string}>(db,'SELECT salt,password_hash AS passwordHash FROM customers WHERE id=?',[customerId]);
  if(!customer||!verifyPassword(currentPassword,customer.salt,customer.passwordHash))return false;
  const credentials=hashPassword(newPassword);
  db.run('BEGIN TRANSACTION');
  try {
    db.run('UPDATE customers SET salt=?,password_hash=? WHERE id=?',[credentials.salt,credentials.passwordHash,customerId]);
    db.run('DELETE FROM customer_sessions WHERE customer_id=?',[customerId]);
    db.run('DELETE FROM customer_presence WHERE customer_id=?',[customerId]);
    db.run('COMMIT');persist(db);return true;
  } catch(error) {
    try { db.run('ROLLBACK'); } catch {}
    throw error;
  }
}
export async function getCustomer(id: string) { const db=await getDb(); return one<any>(db,`SELECT id,name,email,created_at AS createdAt,CASE WHEN avatar_path IS NOT NULL THEN '/api/customer/avatar/'||id ELSE NULL END AS avatarUrl,COALESCE(bio,'') AS bio,COALESCE(displayed_rewards,'') AS displayedRewards FROM customers WHERE id=?`,[id]); }
export async function updateCustomerProfile(id:string,name:string,avatarPath?:string,bio?:string,displayedRewards?:string){const db=await getDb();if(avatarPath)db.run('UPDATE customers SET name=?,avatar_path=?,bio=?,displayed_rewards=? WHERE id=?',[name,String(bio||'').slice(0,240),String(displayedRewards||'').slice(0,500),id]);else db.run('UPDATE customers SET name=?,bio=?,displayed_rewards=? WHERE id=?',[name,String(bio||'').slice(0,240),String(displayedRewards||'').slice(0,500),id]);const ok=db.getRowsModified()>0;if(ok)persist(db);return getCustomer(id);}
export async function getCustomerAvatar(id:string){const db=await getDb();return one<{avatarPath:string}>(db,'SELECT avatar_path AS avatarPath FROM customers WHERE id=?',[id]);}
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
  const db=await getDb(); return many<any>(db,`SELECT id,name,email,country,service,track,brief,status,created_at AS createdAt,payment_status AS paymentStatus,price,due_date AS dueDate,gift_applied AS giftApplied,points_used AS pointsUsed FROM orders WHERE user_id=? AND service<>'Стрим-прослушка' ORDER BY created_at DESC`,[customerId]).map(o=>({...o,files:many<any>(db,'SELECT id,original_name AS originalName,size,created_at AS createdAt FROM uploads WHERE order_id=? ORDER BY created_at',[o.id]),versions:many<any>(db,'SELECT id,label,original_name AS originalName,size,created_at AS createdAt FROM project_versions WHERE order_id=? ORDER BY created_at DESC',[o.id])}));
}
export async function addCustomerOrder(input: Omit<Order,'id'|'status'|'createdAt'|'uploadToken'> & { userId: string }) {
  const db = await getDb();
  const token = crypto.randomBytes(32).toString('base64url');
  const order: Order = { ...input, id: crypto.randomUUID(), uploadToken: token, status: 'Новый', createdAt: new Date().toISOString(), paymentStatus: 'Ожидает оплаты' };
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  db.run('BEGIN TRANSACTION');
  try {
    let giftApplied = 0;
    if (input.service === 'Дистрибуция') {
      db.run("UPDATE customer_benefits SET status='reserved',reservation_order_id=? WHERE customer_id=? AND benefit_type='first_distribution' AND status='available'", [order.id,input.userId]);
      giftApplied = db.getRowsModified() === 1 ? 1 : 0;
    }
    db.run('INSERT INTO orders (id,name,email,country,service,track,brief,status,created_at,upload_token,user_id,payment_status,gift_applied,points_used) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0)', [order.id,order.name,order.email,order.country,order.service,order.track,order.brief,order.status,order.createdAt,tokenHash,input.userId,'Ожидает оплаты',giftApplied]);
    db.run('COMMIT'); persist(db);
    return { ...order, giftApplied: Boolean(giftApplied) };
  } catch (error) { try { db.run('ROLLBACK'); } catch {} throw error; }
}
export async function getOrderForCustomer(orderId:string, customerId:string) { const db=await getDb(); return one<any>(db,'SELECT id,name,email,country,service,track,brief,status,created_at AS createdAt,payment_status AS paymentStatus,price,due_date AS dueDate,user_id AS userId,archived_at AS archivedAt FROM orders WHERE id=? AND user_id=?',[orderId,customerId]); }
export async function getOrderById(orderId:string) { const db=await getDb(); return one<any>(db,'SELECT id,name,email,country,service,track,brief,status,created_at AS createdAt,payment_status AS paymentStatus,price,due_date AS dueDate,user_id AS userId,archived_at AS archivedAt FROM orders WHERE id=?',[orderId]); }
export async function setOrderPayment(orderId:string, paymentStatus:'Оплачен'|'Ожидает оплаты'|'Возврат', price?:string, dueDate?:string) { const db=await getDb(); db.run('UPDATE orders SET payment_status=?,price=COALESCE(?,price),due_date=COALESCE(?,due_date) WHERE id=?',[paymentStatus,price ?? null,dueDate ?? null,orderId]); persist(db); return getOrderById(orderId); }
export async function saveContract(orderId:string, input:{price:string;currency:string;dueDate:string;scope:string;revisions:string}) {
  const db=await getDb();
  const order=one<any>(db,'SELECT gift_applied AS giftApplied,user_id AS userId,points_used AS pointsUsed FROM orders WHERE id=?',[orderId]);
  const previous=one<any>(db,'SELECT version_hash AS versionHash FROM order_contracts WHERE order_id=?',[orderId]);
  const finalInput=order?.giftApplied ? {...input,price:'0',scope:'Первая дистрибуция предоставлена бесплатно при регистрации.\n'+input.scope} : input;
  const payload=JSON.stringify(finalInput); const hash=crypto.createHash('sha256').update(payload).digest('hex');
  db.run('BEGIN TRANSACTION');
  try {
    if(order?.pointsUsed>0 && order.userId && previous?.versionHash) db.run('INSERT OR IGNORE INTO points_ledger (id,customer_id,delta,reason,reference_id,created_at) VALUES (?,?,?,?,?,?)',[crypto.randomUUID(),order.userId,order.pointsUsed,'contract-revision-refund',previous.versionHash,new Date().toISOString()]);
    db.run(`INSERT INTO order_contracts (order_id,price,currency,due_date,scope,revisions,version_hash,accepted_at,accepted_by,signature_data,signature_hash) VALUES (?,?,?,?,?,?,?,NULL,NULL,NULL,NULL) ON CONFLICT(order_id) DO UPDATE SET price=excluded.price,currency=excluded.currency,due_date=excluded.due_date,scope=excluded.scope,revisions=excluded.revisions,version_hash=excluded.version_hash,accepted_at=NULL,accepted_by=NULL,signature_data=NULL,signature_hash=NULL`,[orderId,finalInput.price,finalInput.currency,finalInput.dueDate,finalInput.scope,finalInput.revisions,hash]);
    db.run('UPDATE orders SET price=?,due_date=?,points_used=0 WHERE id=?',[finalInput.price+' '+finalInput.currency,finalInput.dueDate,orderId]);
    db.run('COMMIT'); persist(db); return { ...finalInput, versionHash:hash, acceptedAt:null, signatureData:null };
  } catch(error) { try { db.run('ROLLBACK'); } catch {} throw error; }
}
export async function getContract(orderId:string) { const db=await getDb(); return one<any>(db,'SELECT price,currency,due_date AS dueDate,scope,revisions,version_hash AS versionHash,accepted_at AS acceptedAt,accepted_by AS acceptedBy,signature_data AS signatureData,signature_hash AS signatureHash FROM order_contracts WHERE order_id=?',[orderId]); }
export async function acceptContract(orderId:string, customerId:string, versionHash:string, signatureData:string, pointsToUse=0) {
  const db=await getDb();
  const c=one<any>(db,'SELECT version_hash AS versionHash,accepted_at AS acceptedAt,price,currency FROM order_contracts WHERE order_id=?',[orderId]);
  const order=one<any>(db,'SELECT gift_applied AS giftApplied,points_used AS pointsUsed FROM orders WHERE id=? AND user_id=?',[orderId,customerId]);
  if(!c || c.acceptedAt || c.versionHash!==versionHash || !order || !Number.isInteger(pointsToUse) || pointsToUse<0 || pointsToUse>50 || order.pointsUsed>0)return false;
  const balance=one<{balance:number}>(db,'SELECT COALESCE(SUM(delta),0) AS balance FROM points_ledger WHERE customer_id=?',[customerId])?.balance||0;
  const basePrice=Number(String(c.price).replace(',','.'));
  if(pointsToUse>balance || order.giftApplied && pointsToUse>0 || pointsToUse>0 && (!Number.isFinite(basePrice)||basePrice<=0))return false;
  const signatureHash=crypto.createHash('sha256').update(signatureData).digest('hex');
  db.run('BEGIN TRANSACTION');
  try {
    if(pointsToUse>0) db.run('INSERT INTO points_ledger (id,customer_id,delta,reason,reference_id,created_at) VALUES (?,?,?,?,?,?)',[crypto.randomUUID(),customerId,-pointsToUse,'contract-redemption',orderId,new Date().toISOString()]);
    const finalPrice=pointsToUse>0 ? (basePrice*(1-pointsToUse/100)).toFixed(2)+' '+c.currency : null;
    if(finalPrice) db.run('UPDATE orders SET points_used=?,price=? WHERE id=? AND user_id=?',[pointsToUse,finalPrice,orderId,customerId]);
    else db.run('UPDATE orders SET points_used=? WHERE id=? AND user_id=?',[pointsToUse,orderId,customerId]);
    db.run('UPDATE order_contracts SET accepted_at=?,accepted_by=?,signature_data=?,signature_hash=? WHERE order_id=? AND version_hash=?',[new Date().toISOString(),customerId,signatureData,signatureHash,orderId,versionHash]);
    if(order.giftApplied) db.run("UPDATE customer_benefits SET status='used',used_at=? WHERE customer_id=? AND benefit_type='first_distribution' AND reservation_order_id=?",[new Date().toISOString(),customerId,orderId]);
    if(order.giftApplied) db.run("UPDATE orders SET payment_status='Оплачен' WHERE id=? AND user_id=?",[orderId,customerId]);
    db.run('COMMIT'); persist(db); return true;
  } catch { try { db.run('ROLLBACK'); } catch {} return false; }
}

const STREAM_ACHIEVEMENTS = [
  { id:'stream_1', count:1, title:'Первый пошёл', description:'Первый трек уже в деле.', rarity:'common', icon:'disc' },
  { id:'stream_5', count:5, title:'Уже знакомы', description:'Пять треков — это уже не случайность.', rarity:'common', icon:'mic' },
  { id:'stream_10', count:10, title:'Свой человек', description:'Десять заходов. Ты знаешь дорогу.', rarity:'rare', icon:'headphones' },
  { id:'stream_25', count:25, title:'Голос эфира', description:'Двадцать пять треков в активной ротации.', rarity:'rare', icon:'trophy' },
  { id:'stream_50', count:50, title:'Ты здесь прописался', description:'Пятьдесят треков. Можно выдавать ключи от студии.', rarity:'epic', icon:'crown' },
  { id:'stream_100', count:100, title:'Сотня треков', description:'Сто треков. Это уже музыкальная биография.', rarity:'epic', icon:'vinyl' },
  { id:'stream_500', count:500, title:'Машина', description:'Пятьсот. У тебя отдельная полка в очереди.', rarity:'legendary', icon:'trophy' },
  { id:'stream_1000', count:1000, title:'Что же дальше...?', description:'Ты прошёл игру. Или только начал?', rarity:'mythic', icon:'crown' }
];
export async function getCustomerRewards(customerId:string) {
  const db=await getDb();
  const submitted=one<{count:number}>(db,"SELECT COUNT(*) AS count FROM stream_submissions WHERE customer_id=?",[customerId])?.count||0;
  const votes=one<{count:number}>(db,"SELECT COUNT(*) AS count FROM stream_track_ratings WHERE rater_id=?",[customerId])?.count||0;
  const chatMessages=one<{count:number}>(db,"SELECT COUNT(*) AS count FROM stream_chat WHERE customer_id=?",[customerId])?.count||0;
  const balance=one<{balance:number}>(db,'SELECT COALESCE(SUM(delta),0) AS balance FROM points_ledger WHERE customer_id=?',[customerId])?.balance||0;
  const claimed=many<any>(db,'SELECT achievement_id AS id,points,created_at AS createdAt FROM achievement_claims WHERE customer_id=?',[customerId]);
  const benefit=one<any>(db,"SELECT status,reservation_order_id AS reservationOrderId,created_at AS createdAt,used_at AS usedAt FROM customer_benefits WHERE customer_id=? AND benefit_type='first_distribution'",[customerId]);
  const ownerAwards=many<any>(db,'SELECT id,award_id AS awardId,title,rarity,points,icon,granted_at AS grantedAt FROM owner_awards WHERE customer_id=? AND revoked_at IS NULL ORDER BY granted_at DESC',[customerId]);
  // LEGEND is deliberately purchase-only: only paid studio orders that reached the completed state count.
  const purchases=one<{count:number}>(db,"SELECT COUNT(*) AS count FROM orders WHERE user_id=? AND service<>'Стрим-прослушка' AND payment_status='Оплачен' AND status='Завершён'",[customerId])?.count||0;
  const purchaseTiers=[
    {id:'newcomer',name:'Новичок',count:0,perks:'Старт в ARTEMLINK STUDIO'},
    {id:'regular',name:'Свой человек',count:3,perks:'Особая отметка в профиле и персональные новости'},
    {id:'regular_plus',name:'Постоянный',count:7,perks:'Приоритетный ответ по вопросам новых проектов'},
    {id:'vip',name:'VIP',count:15,perks:'Персональные предложения и ранний доступ к новым возможностям'},
    {id:'legend',name:'LEGEND',count:30,perks:'Максимальный статус клиента и особые привилегии студии'}
  ];
  const purchaseTier=[...purchaseTiers].reverse().find(t=>purchases>=t.count)||purchaseTiers[0];
  const nextPurchaseTier=purchaseTiers.find(t=>t.count>purchases)||null;
  const activityScore=submitted+votes+chatMessages;
  const activityTiers=[
    {id:'listener',name:'Слушатель',count:0},
    {id:'participant',name:'Участник',count:5},
    {id:'regular_listener',name:'Завсегдатай',count:15},
    {id:'community',name:'Опора комьюнити',count:30},
    {id:'air_voice',name:'Голос эфира',count:60}
  ];
  const activityTier=[...activityTiers].reverse().find(t=>activityScore>=t.count)||activityTiers[0];
  const nextActivityTier=activityTiers.find(t=>t.count>activityScore)||null;
  return {
    balance,submitted,votes,chatMessages,benefit,purchases,
    purchaseTier,nextPurchaseTier,
    purchaseProgress:nextPurchaseTier?Math.min(100,Math.round(purchases/nextPurchaseTier.count*100)):100,
    activityScore,activityTier,nextActivityTier,
    activityProgress:nextActivityTier?Math.min(100,Math.round(activityScore/nextActivityTier.count*100)):100,
    ownerAwards,
    achievements:STREAM_ACHIEVEMENTS.map(a=>({...a,unlocked:submitted>=a.count,claimed:claimed.some(c=>c.id===a.id),points:a.count}))
  };
}
export async function claimCustomerAchievement(customerId:string, achievementId:string) {
  const db=await getDb(); const achievement=STREAM_ACHIEVEMENTS.find(a=>a.id===achievementId); if(!achievement)return {ok:false as const,error:'Ачивка не найдена.'};
  const submitted=one<{count:number}>(db,"SELECT COUNT(*) AS count FROM stream_submissions WHERE customer_id=?",[customerId])?.count||0;
  if(submitted<achievement.count)return {ok:false as const,error:'Ачивка пока не открыта.'};
  db.run('BEGIN TRANSACTION');
  try {
    const now=new Date().toISOString();
    db.run('INSERT INTO achievement_claims (id,customer_id,achievement_id,points,created_at) VALUES (?,?,?,?,?)',[crypto.randomUUID(),customerId,achievement.id,achievement.count,now]);
    db.run('INSERT INTO points_ledger (id,customer_id,delta,reason,reference_id,created_at) VALUES (?,?,?,?,?,?)',[crypto.randomUUID(),customerId,achievement.count,'achievement',achievement.id,now]);
    db.run('COMMIT'); persist(db); return {ok:true as const,points:achievement.count};
  } catch { try { db.run('ROLLBACK'); } catch {} return {ok:false as const,error:'Награда уже получена.'}; }
}
export async function getCommunityLeaderboard() {
  const db=await getDb();
  const rows=many<any>(db,`SELECT c.id,c.name,CASE WHEN c.avatar_path IS NOT NULL THEN '/api/customer/avatar/'||c.id ELSE NULL END AS avatarUrl,
    (SELECT COUNT(*) FROM stream_submissions s WHERE s.customer_id=c.id) AS submitted,
    (SELECT ROUND(AVG(s.owner_score),1) FROM stream_submissions s WHERE s.customer_id=c.id AND s.owner_score IS NOT NULL) AS hostScore,
    (SELECT COUNT(*) FROM stream_submissions s WHERE s.customer_id=c.id AND s.owner_score IS NOT NULL) AS hostRatings,
    (SELECT ROUND(AVG(r.score),1) FROM stream_track_ratings r JOIN stream_submissions s ON s.id=r.submission_id WHERE s.customer_id=c.id) AS communityScore,
    (SELECT COUNT(*) FROM stream_track_ratings r JOIN stream_submissions s ON s.id=r.submission_id WHERE s.customer_id=c.id) AS communityRatings,
    (SELECT COUNT(*) FROM stream_track_ratings r WHERE r.rater_id=c.id) AS ratings,
    (SELECT COUNT(*) FROM stream_chat m WHERE m.customer_id=c.id) AS chatMessages,
    (SELECT COALESCE(SUM(delta),0) FROM points_ledger p WHERE p.customer_id=c.id) AS points
    FROM customers c WHERE EXISTS (SELECT 1 FROM stream_submissions s WHERE s.customer_id=c.id)
    ORDER BY COALESCE((SELECT AVG(s.owner_score) FROM stream_submissions s WHERE s.customer_id=c.id AND s.owner_score IS NOT NULL),0) DESC,
    COALESCE((SELECT AVG(r.score) FROM stream_track_ratings r JOIN stream_submissions s ON s.id=r.submission_id WHERE s.customer_id=c.id),0) DESC, submitted DESC LIMIT 50`);
  return rows.map(addCommunityTier);
}
function addCommunityTier(person:any) {
  const activity=(Number(person.submitted)||0)+(Number(person.ratings)||0)+(Number(person.chatMessages)||0);
  const tiers=[{count:60,name:'Голос эфира'},{count:30,name:'Опора комьюнити'},{count:15,name:'Завсегдатай'},{count:5,name:'Участник'},{count:0,name:'Слушатель'}];
  const tier=tiers.find(item=>activity>=item.count)||tiers[tiers.length-1];
  return {...person,activityScore:activity,activityTier:tier.name};
}
export async function rateCommunityMember(raterId:string,targetId:string,score:number) {
  if(raterId===targetId || !Number.isInteger(score) || score<1 || score>5)return false;
  const db=await getDb();
  const target=one<any>(db,"SELECT id FROM customers WHERE id=? AND EXISTS(SELECT 1 FROM orders WHERE user_id=? AND service='Стрим-прослушка')",[targetId,targetId]);
  const rater=one<any>(db,"SELECT id FROM customers WHERE id=? AND EXISTS(SELECT 1 FROM orders WHERE user_id=? AND service='Стрим-прослушка')",[raterId,raterId]);
  if(!target||!rater)return false;
  db.run('INSERT INTO community_ratings (rater_id,target_id,score,created_at) VALUES (?,?,?,?) ON CONFLICT(rater_id,target_id) DO UPDATE SET score=excluded.score,created_at=excluded.created_at',[raterId,targetId,score,new Date().toISOString()]);
  persist(db); return true;
}
export async function createStreamSubmission(input:{customerId:string;title:string;artist:string;genre:string;profileUrl:string;comment:string;priority?:boolean}) {
  const db=await getDb(); const id=crypto.randomUUID(); const token=crypto.randomBytes(32).toString('base64url');
  const tokenHash=crypto.createHash('sha256').update(token).digest('hex'); const createdAt=new Date().toISOString();
  db.run('INSERT INTO stream_submissions (id,customer_id,title,artist,genre,profile_url,comment,status,created_at,upload_token,priority) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    [id,input.customerId,input.title,input.artist,input.genre,input.profileUrl,input.comment,'Загружается',createdAt,tokenHash,input.priority?1:0]);
  persist(db); return {id,uploadToken:token,createdAt,status:'В очереди'};
}
export async function streamUploadTokenIsValid(id:string,token:string) {
  if(!token||token.length>128)return false;const hash=crypto.createHash('sha256').update(token).digest('hex');const db=await getDb();
  return Boolean(one<any>(db,'SELECT id FROM stream_submissions WHERE id=? AND upload_token=?',[id,hash]));
}
export async function consumeStreamUploadToken(id:string,token:string) {
  if(!token||token.length>128)return false;const db=await getDb();const hash=crypto.createHash('sha256').update(token).digest('hex');
  const next=crypto.createHash('sha256').update(crypto.randomBytes(32).toString('base64url')).digest('hex');
  db.run('UPDATE stream_submissions SET upload_token=? WHERE id=? AND upload_token=?',[next,id,hash]);const ok=db.getRowsModified()===1;if(ok)persist(db);return ok;
}
export async function addStreamUpload(upload:{id:string;submissionId:string;originalName:string;storedName:string;mimeType:string;size:number;createdAt:string}) {
  const db=await getDb();db.run('INSERT INTO stream_uploads (id,submission_id,original_name,stored_name,mime_type,size,created_at) VALUES (?,?,?,?,?,?,?)',[upload.id,upload.submissionId,upload.originalName,upload.storedName,upload.mimeType,upload.size,upload.createdAt]);persist(db);
}
export async function getStreamUpload(id:string) {
  const db=await getDb();return one<any>(db,'SELECT id,submission_id AS submissionId,original_name AS originalName,stored_name AS storedName,mime_type AS mimeType,size,created_at AS createdAt FROM stream_uploads WHERE id=?',[id]);
}
export async function listCustomerStreamSubmissions(customerId:string) {
  const db=await getDb();return many<any>(db,`SELECT s.id,s.title,s.artist,s.genre,s.status,s.created_at AS createdAt,s.owner_score AS hostScore,s.owner_comment AS hostComment,u.original_name AS originalName,u.size AS audioSize,
    (SELECT ROUND(AVG(r.score),1) FROM stream_track_ratings r WHERE r.submission_id=s.id) AS communityScore
    FROM stream_submissions s LEFT JOIN stream_uploads u ON u.submission_id=s.id WHERE s.customer_id=? ORDER BY s.created_at DESC`,[customerId]);
}
export async function listStreamSubmissions() {
  const db=await getDb();return many<any>(db,`SELECT s.id,s.customer_id AS customerId,c.name AS name,c.email AS email,s.title,s.artist,s.genre,s.profile_url AS profileUrl,s.comment,s.status,s.created_at AS createdAt,s.owner_score AS hostScore,s.owner_comment AS hostComment,s.owner_rated_at AS ratedAt,s.priority,u.id AS audioFileId,u.original_name AS originalName,u.size AS audioSize,
    (SELECT ROUND(AVG(r.score),1) FROM stream_track_ratings r WHERE r.submission_id=s.id) AS communityScore,
    (SELECT COUNT(*) FROM stream_track_ratings r WHERE r.submission_id=s.id) AS communityRatings
    FROM stream_submissions s JOIN customers c ON c.id=s.customer_id LEFT JOIN stream_uploads u ON u.submission_id=s.id
    ORDER BY CASE s.status WHEN 'В эфире' THEN 0 WHEN 'В очереди' THEN 1 WHEN 'Прослушан' THEN 2 ELSE 3 END,s.priority DESC,s.created_at ASC`);
}
export async function completeStreamSubmissionUpload(id:string){const db=await getDb();db.run("UPDATE stream_submissions SET status='В очереди' WHERE id=? AND status='Загружается' AND EXISTS(SELECT 1 FROM stream_uploads WHERE submission_id=?)",[id,id]);const ok=db.getRowsModified()>0;if(ok)persist(db);return ok;}
export async function updateStreamSubmissionStatus(id:string,status:'В очереди'|'В эфире'|'Прослушан'|'Отклонён') {
  const db=await getDb();db.run('UPDATE stream_submissions SET status=? WHERE id=?',[status,id]);const ok=db.getRowsModified()>0;if(ok)persist(db);return ok;
}
export async function setStreamOwnerRating(id:string,score:number,comment='') {
  if(!Number.isInteger(score)||score<1||score>10)return false;const db=await getDb();
  db.run('UPDATE stream_submissions SET owner_score=?,owner_comment=?,owner_rated_at=? WHERE id=?',[score,String(comment).slice(0,300),new Date().toISOString(),id]);
  const ok=db.getRowsModified()>0;if(ok)persist(db);return ok;
}
export async function getPublicStreamQueue(customerId?:string) {
  const db=await getDb();return many<any>(db,`SELECT s.id,s.title AS track,s.artist,s.genre,s.status,s.created_at AS createdAt,s.owner_score AS hostScore,s.owner_comment AS hostComment,s.owner_rated_at AS ratedAt,s.customer_id AS customerId,u.id AS audioFileId,my.score AS myScore,
    (SELECT ROUND(AVG(r.score),1) FROM stream_track_ratings r WHERE r.submission_id=s.id) AS communityScore,
    (SELECT COUNT(*) FROM stream_track_ratings r WHERE r.submission_id=s.id) AS communityRatings
    FROM stream_submissions s LEFT JOIN stream_uploads u ON u.submission_id=s.id LEFT JOIN stream_track_ratings my ON my.submission_id=s.id AND my.rater_id=?
    WHERE s.status IN ('В очереди','В эфире','Прослушан') ORDER BY CASE s.status WHEN 'В эфире' THEN 0 WHEN 'В очереди' THEN 1 ELSE 2 END,s.priority DESC,s.created_at ASC LIMIT 100`,[customerId||'']);
}
export async function rateStreamTrack(submissionId:string,raterId:string,score:number) {
  if(!Number.isInteger(score)||score<1||score>5)return {ok:false,reason:'invalid'};const db=await getDb();
  const track=one<any>(db,"SELECT id,customer_id AS customerId,owner_score AS ownerScore FROM stream_submissions WHERE id=? AND status IN ('В эфире','Прослушан')",[submissionId]);
  if(!track||track.customerId===raterId||track.ownerScore===null)return {ok:false,reason:'unavailable'};
  const existing=one<any>(db,'SELECT score FROM stream_track_ratings WHERE submission_id=? AND rater_id=?',[submissionId,raterId]);
  db.run('INSERT INTO stream_track_ratings (submission_id,rater_id,score,created_at) VALUES (?,?,?,?) ON CONFLICT(submission_id,rater_id) DO UPDATE SET score=excluded.score,created_at=excluded.created_at',[submissionId,raterId,score,new Date().toISOString()]);
  if(!existing)db.run('INSERT OR IGNORE INTO points_ledger (id,customer_id,delta,reason,reference_id,created_at) VALUES (?,?,?,?,?,?)',[crypto.randomUUID(),raterId,1,'stream-rating',submissionId+':'+raterId,new Date().toISOString()]);
  persist(db);return {ok:true,earned:existing?0:1};
}
export async function getStreamLeaderboard(mode:'artists'|'listeners'='artists') {
  const db=await getDb();
  if(mode==='listeners')return many<any>(db,`SELECT c.id,c.name,CASE WHEN c.avatar_path IS NOT NULL THEN '/api/customer/avatar/'||c.id ELSE NULL END AS avatarUrl,(SELECT COALESCE(SUM(delta),0) FROM points_ledger p WHERE p.customer_id=c.id) AS points,(SELECT COUNT(*) FROM stream_track_ratings r WHERE r.rater_id=c.id) AS ratings,(SELECT COUNT(*) FROM stream_submissions s WHERE s.customer_id=c.id) AS submitted,(SELECT COUNT(*) FROM stream_chat m WHERE m.customer_id=c.id) AS chatMessages FROM customers c WHERE EXISTS(SELECT 1 FROM stream_track_ratings r WHERE r.rater_id=c.id) ORDER BY points DESC,ratings DESC LIMIT 50`).map(addCommunityTier);
  return getCommunityLeaderboard();
}
export async function addStreamChatMessage(customerId:string,body:string) {
  const db=await getDb();const id=crypto.randomUUID();const createdAt=new Date().toISOString();db.run('INSERT INTO stream_chat (id,customer_id,body,created_at) VALUES (?,?,?,?)',[id,customerId,body.slice(0,500),createdAt]);persist(db);return {id,customerId,body:body.slice(0,500),createdAt};
}
export async function listStreamChatMessages(after='') {
  const db=await getDb();return many<any>(db,`SELECT m.id,m.customer_id AS customerId,c.name,CASE WHEN c.avatar_path IS NOT NULL THEN '/api/customer/avatar/'||c.id ELSE NULL END AS avatarUrl,m.body,m.created_at AS createdAt,(SELECT COUNT(*) FROM stream_submissions s WHERE s.customer_id=c.id) AS submitted,(SELECT COUNT(*) FROM stream_track_ratings r WHERE r.rater_id=c.id) AS ratings,(SELECT COUNT(*) FROM stream_chat own WHERE own.customer_id=c.id) AS chatMessages FROM stream_chat m JOIN customers c ON c.id=m.customer_id ${after?'WHERE m.created_at>?':''} ORDER BY m.created_at DESC LIMIT 100`,after?[after]:[]).reverse().map(addCommunityTier);
}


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
export async function getPublicCustomerProfile(customerId:string, viewerId?:string) {
  const db=await getDb();
  const profile=one<any>(db,`SELECT c.id,c.name,c.created_at AS createdAt,CASE WHEN c.avatar_path IS NOT NULL THEN '/api/customer/avatar/'||c.id ELSE NULL END AS avatarUrl,COALESCE(c.bio,'') AS bio,COALESCE(c.displayed_rewards,'') AS displayedRewards FROM customers c WHERE c.id=?`,[customerId]);
  if(!profile)return null;
  const submitted=one<{count:number}>(db,'SELECT COUNT(*) AS count FROM stream_submissions WHERE customer_id=?',[customerId])?.count||0;
  const ratings=one<{count:number}>(db,'SELECT COUNT(*) AS count FROM stream_track_ratings WHERE rater_id=?',[customerId])?.count||0;
  const chatMessages=one<{count:number}>(db,'SELECT COUNT(*) AS count FROM stream_chat WHERE customer_id=?',[customerId])?.count||0;
  const points=one<{balance:number}>(db,'SELECT COALESCE(SUM(delta),0) AS balance FROM points_ledger WHERE customer_id=?',[customerId])?.balance||0;
  const presence=one<any>(db,'SELECT last_seen AS lastSeen FROM customer_presence WHERE customer_id=?',[customerId]);
  const showPresence=one<any>(db,'SELECT show_presence AS visible FROM customer_social_settings WHERE customer_id=?',[customerId])?.visible!==0;
  const online=showPresence&&Boolean(presence&&presence.lastSeen>=Date.now()-90_000);
  const blockedByMe=Boolean(viewerId&&one<any>(db,'SELECT 1 AS ok FROM customer_blocks WHERE blocker_id=? AND blocked_id=?',[viewerId,customerId]));
  const blockedByThem=Boolean(viewerId&&one<any>(db,'SELECT 1 AS ok FROM customer_blocks WHERE blocker_id=? AND blocked_id=?',[customerId,viewerId]));
  let friendStatus='none';
  if(viewerId&&viewerId!==customerId){
    if(one<any>(db,"SELECT 1 AS ok FROM customer_friendships WHERE status='accepted' AND ((requester_id=? AND recipient_id=?) OR (requester_id=? AND recipient_id=?))",[viewerId,customerId,customerId,viewerId]))friendStatus='friends';
    else if(one<any>(db,"SELECT 1 AS ok FROM customer_friendships WHERE status='pending' AND requester_id=? AND recipient_id=?",[viewerId,customerId]))friendStatus='outgoing';
    else if(one<any>(db,"SELECT 1 AS ok FROM customer_friendships WHERE status='pending' AND requester_id=? AND recipient_id=?",[customerId,viewerId]))friendStatus='incoming';
  }
  const rewards=many<any>(db,'SELECT award_id AS id,title,rarity,points,icon FROM owner_awards WHERE customer_id=? AND revoked_at IS NULL ORDER BY granted_at DESC',[customerId]);
  const achieved=many<any>(db,'SELECT achievement_id AS id,points,created_at AS createdAt FROM achievement_claims WHERE customer_id=?',[customerId]);
  return {...profile,online,lastSeen:showPresence?presence?.lastSeen||null:null,showPresence,blockedByMe,blockedByThem,friendStatus,submitted,ratings,chatMessages,points,rewards,achieved};
}
export async function listDirectConversations(customerId:string, search='') {
  const db=await getDb();
  const blocked="EXISTS(SELECT 1 FROM customer_blocks b WHERE (b.blocker_id=? AND b.blocked_id=c.id) OR (b.blocker_id=c.id AND b.blocked_id=?))";
  return many<any>(db,`SELECT c.id,c.name,CASE WHEN c.avatar_path IS NOT NULL THEN '/api/customer/avatar/'||c.id ELSE NULL END AS avatarUrl,
    CASE WHEN ${blocked} THEN NULL ELSE (SELECT body FROM direct_messages d WHERE (d.sender_id=c.id AND d.recipient_id=?) OR (d.sender_id=? AND d.recipient_id=c.id) ORDER BY created_at DESC LIMIT 1) END AS lastBody,
    CASE WHEN ${blocked} THEN NULL ELSE (SELECT created_at FROM direct_messages d WHERE (d.sender_id=c.id AND d.recipient_id=?) OR (d.sender_id=? AND d.recipient_id=c.id) ORDER BY created_at DESC LIMIT 1) END AS lastAt,
    CASE WHEN ${blocked} THEN 0 ELSE (SELECT COUNT(*) FROM direct_messages d WHERE d.sender_id=c.id AND d.recipient_id=? AND d.read_at IS NULL) END AS unread,
    CASE WHEN COALESCE(ss.show_presence,1)=1 THEN p.last_seen ELSE NULL END AS lastSeen,COALESCE(ss.show_presence,1) AS showPresence,CASE WHEN COALESCE(ss.show_presence,1)=1 AND p.last_seen>=? THEN 1 ELSE 0 END AS online,
    CASE WHEN ${blocked} THEN 1 ELSE 0 END AS isBlocked
    FROM customers c LEFT JOIN customer_presence p ON p.customer_id=c.id LEFT JOIN customer_social_settings ss ON ss.customer_id=c.id
    WHERE c.id<>? AND (c.name LIKE ? OR c.email LIKE ?) GROUP BY c.id ORDER BY COALESCE(lastAt,'') DESC,c.name LIMIT 100`,
    [customerId,customerId,customerId,customerId,customerId,customerId,customerId,customerId,customerId,customerId,customerId,Date.now()-90_000,customerId,customerId,customerId,`%${search.slice(0,80)}%`,`%${search.slice(0,80)}%`]);
}
export async function listDirectMessages(customerId:string,otherId:string) {
  const db=await getDb();
  if(one<any>(db,'SELECT 1 AS ok FROM customer_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)',[customerId,otherId,otherId,customerId]))return [];
  db.run('UPDATE direct_messages SET read_at=? WHERE sender_id=? AND recipient_id=? AND read_at IS NULL',[new Date().toISOString(),otherId,customerId]);
  if(db.getRowsModified()>0) persist(db);
  return many<any>(db,`SELECT id,sender_id AS senderId,recipient_id AS recipientId,body,created_at AS createdAt,read_at AS readAt FROM direct_messages
    WHERE (sender_id=? AND recipient_id=?) OR (sender_id=? AND recipient_id=?) ORDER BY created_at ASC LIMIT 200`,
    [customerId,otherId,otherId,customerId]);
}
export async function sendDirectMessage(senderId:string,recipientId:string,body:string) {
  if(senderId===recipientId)return null;
  const db=await getDb();
  if(!one<any>(db,'SELECT id FROM customers WHERE id=?',[recipientId]))return null;
  if(one<any>(db,'SELECT 1 AS ok FROM customer_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)',[senderId,recipientId,recipientId,senderId]))return null;
  const id=crypto.randomUUID();const clean=body.trim().slice(0,2000);if(!clean)return null;
  db.run('INSERT INTO direct_messages (id,sender_id,recipient_id,body,created_at) VALUES (?,?,?,?,?)',[id,senderId,recipientId,clean,new Date().toISOString()]);
  persist(db);return listDirectMessages(senderId,recipientId);
}

export async function getCustomerSocialData(customerId:string, search='') {
  const db=await getDb();
  const friends=many<any>(db,`SELECT c.id,c.name,CASE WHEN c.avatar_path IS NOT NULL THEN '/api/customer/avatar/'||c.id ELSE NULL END AS avatarUrl,CASE WHEN COALESCE(ss.show_presence,1)=1 THEN p.last_seen ELSE NULL END AS lastSeen,COALESCE(ss.show_presence,1) AS showPresence,
    CASE WHEN COALESCE(ss.show_presence,1)=1 AND p.last_seen>=? THEN 1 ELSE 0 END AS online
    FROM customer_friendships f JOIN customers c ON c.id=CASE WHEN f.requester_id=? THEN f.recipient_id ELSE f.requester_id END
    LEFT JOIN customer_presence p ON p.customer_id=c.id LEFT JOIN customer_social_settings ss ON ss.customer_id=c.id
    WHERE f.status='accepted' AND (f.requester_id=? OR f.recipient_id=?) AND NOT EXISTS(SELECT 1 FROM customer_blocks b WHERE (b.blocker_id=? AND b.blocked_id=c.id) OR (b.blocker_id=c.id AND b.blocked_id=?))
    ORDER BY c.name LIMIT 200`,[Date.now()-90_000,customerId,customerId,customerId,customerId,customerId]);
  const incoming=many<any>(db,`SELECT c.id,c.name,CASE WHEN c.avatar_path IS NOT NULL THEN '/api/customer/avatar/'||c.id ELSE NULL END AS avatarUrl,f.created_at AS createdAt
    FROM customer_friendships f JOIN customers c ON c.id=f.requester_id WHERE f.recipient_id=? AND f.status='pending' ORDER BY f.created_at DESC LIMIT 100`,[customerId]);
  const outgoing=many<any>(db,`SELECT c.id,c.name,CASE WHEN c.avatar_path IS NOT NULL THEN '/api/customer/avatar/'||c.id ELSE NULL END AS avatarUrl,f.created_at AS createdAt
    FROM customer_friendships f JOIN customers c ON c.id=f.recipient_id WHERE f.requester_id=? AND f.status='pending' ORDER BY f.created_at DESC LIMIT 100`,[customerId]);
  const people=many<any>(db,`SELECT c.id,c.name,CASE WHEN c.avatar_path IS NOT NULL THEN '/api/customer/avatar/'||c.id ELSE NULL END AS avatarUrl,CASE WHEN COALESCE(ss.show_presence,1)=1 THEN p.last_seen ELSE NULL END AS lastSeen,COALESCE(ss.show_presence,1) AS showPresence,
    CASE WHEN COALESCE(ss.show_presence,1)=1 AND p.last_seen>=? THEN 1 ELSE 0 END AS online,
    CASE WHEN EXISTS(SELECT 1 FROM customer_friendships f WHERE f.status='accepted' AND ((f.requester_id=? AND f.recipient_id=c.id) OR (f.requester_id=c.id AND f.recipient_id=?))) THEN 'friends'
         WHEN EXISTS(SELECT 1 FROM customer_friendships f WHERE f.status='pending' AND f.requester_id=? AND f.recipient_id=c.id) THEN 'outgoing'
         WHEN EXISTS(SELECT 1 FROM customer_friendships f WHERE f.status='pending' AND f.requester_id=c.id AND f.recipient_id=?) THEN 'incoming' ELSE 'none' END AS friendStatus
    FROM customers c LEFT JOIN customer_presence p ON p.customer_id=c.id LEFT JOIN customer_social_settings ss ON ss.customer_id=c.id
    WHERE c.id<>? AND (c.name LIKE ? OR c.email LIKE ?) AND NOT EXISTS(SELECT 1 FROM customer_blocks b WHERE (b.blocker_id=? AND b.blocked_id=c.id) OR (b.blocker_id=c.id AND b.blocked_id=?))
    ORDER BY c.name LIMIT 50`,[Date.now()-90_000,customerId,customerId,customerId,customerId,customerId,`%${search.slice(0,80)}%`,`%${search.slice(0,80)}%`,customerId,customerId]);
  const showPresence=one<any>(db,'SELECT show_presence AS visible FROM customer_social_settings WHERE customer_id=?',[customerId])?.visible!==0;
  const blocks=many<any>(db,`SELECT c.id,c.name,CASE WHEN c.avatar_path IS NOT NULL THEN '/api/customer/avatar/'||c.id ELSE NULL END AS avatarUrl,b.created_at AS createdAt FROM customer_blocks b JOIN customers c ON c.id=b.blocked_id WHERE b.blocker_id=? ORDER BY b.created_at DESC LIMIT 200`,[customerId]);
  return {friends,incoming,outgoing,people,blocks,showPresence};
}

export async function updateCustomerSocial(customerId:string,action:string,targetId?:string,showPresence?:boolean) {
  const db=await getDb(); const now=new Date().toISOString();
  if(action==='set_privacy'&&typeof showPresence==='boolean'){
    db.run('INSERT INTO customer_social_settings (customer_id,show_presence) VALUES (?,?) ON CONFLICT(customer_id) DO UPDATE SET show_presence=excluded.show_presence',[customerId,showPresence?1:0]);persist(db);return true;
  }
  if(!targetId||targetId===customerId||!one<any>(db,'SELECT id FROM customers WHERE id=?',[targetId]))return false;
  if(action==='friend_request'){
    if(one<any>(db,'SELECT 1 AS ok FROM customer_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)',[customerId,targetId,targetId,customerId]))return false;
    const existing=one<any>(db,'SELECT status,requester_id AS requesterId,recipient_id AS recipientId FROM customer_friendships WHERE (requester_id=? AND recipient_id=?) OR (requester_id=? AND recipient_id=?)',[customerId,targetId,targetId,customerId]);
    if(existing?.status==='accepted')return true;
    if(existing?.status==='pending'&&existing.requesterId===targetId){db.run("UPDATE customer_friendships SET status='accepted',updated_at=? WHERE requester_id=? AND recipient_id=?",[now,targetId,customerId]);persist(db);return true;}
    if(existing)return false;
    db.run("INSERT INTO customer_friendships (id,requester_id,recipient_id,status,created_at,updated_at) VALUES (?,?,?,'pending',?,?)",[crypto.randomUUID(),customerId,targetId,now,now]);persist(db);return true;
  }
  if(action==='accept_request'){
    db.run("UPDATE customer_friendships SET status='accepted',updated_at=? WHERE requester_id=? AND recipient_id=? AND status='pending'",[now,targetId,customerId]);const changed=db.getRowsModified();if(changed>0)persist(db);return changed>0;
  }
  if(action==='decline_request'||action==='remove_friend'){
    db.run("DELETE FROM customer_friendships WHERE status IN ('pending','accepted') AND ((requester_id=? AND recipient_id=?) OR (requester_id=? AND recipient_id=?))",[customerId,targetId,targetId,customerId]);const changed=db.getRowsModified();if(changed>0)persist(db);return changed>0;
  }
  if(action==='block'){
    db.run('BEGIN TRANSACTION');
    try{db.run('INSERT OR IGNORE INTO customer_blocks (blocker_id,blocked_id,created_at) VALUES (?,?,?)',[customerId,targetId,now]);db.run('DELETE FROM customer_friendships WHERE (requester_id=? AND recipient_id=?) OR (requester_id=? AND recipient_id=?)',[customerId,targetId,targetId,customerId]);db.run('COMMIT');persist(db);return true;}catch(error){try{db.run('ROLLBACK');}catch{}throw error;}
  }
  if(action==='unblock'){db.run('DELETE FROM customer_blocks WHERE blocker_id=? AND blocked_id=?',[customerId,targetId]);const changed=db.getRowsModified();if(changed>0)persist(db);return changed>0;}
  return false;
}
export async function grantOwnerAward(customerId:string,input:{awardId:string;title:string;rarity:string;points:number;icon:string}) {
  const db=await getDb();
  if(!one<any>(db,'SELECT id FROM customers WHERE id=?',[customerId]))return false;
  const rarity=['common','rare','epic','legendary','mythic'].includes(input.rarity)?input.rarity:'rare';
  db.run('INSERT INTO owner_awards (id,customer_id,award_id,title,rarity,points,icon,granted_at) VALUES (?,?,?,?,?,?,?,?)',
    [crypto.randomUUID(),customerId,String(input.awardId).slice(0,80),String(input.title).slice(0,80),rarity,Math.max(0,Math.min(1000,Math.floor(input.points))),String(input.icon).slice(0,30),new Date().toISOString()]);
  persist(db);return true;
}
export async function revokeOwnerAward(customerId:string,awardId:string) {
  const db=await getDb();
  db.run("UPDATE owner_awards SET revoked_at=? WHERE customer_id=? AND (id=? OR award_id=?)",[new Date().toISOString(),customerId,awardId,awardId]);
  const changed=db.getRowsModified();if(changed>0)persist(db);return changed>0;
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
