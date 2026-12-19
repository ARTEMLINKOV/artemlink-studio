import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import { backupSqliteBeforeWrite } from './database-backup';

export type PriorityPayment = {
  id: string;
  publicToken: string;
  label: string;
  provider: 'rrb' | 'yoomoney';
  amount: string;
  currency: 'BYN' | 'RUB';
  customerId: string | null;
  customerName: string;
  contact: string;
  trackTitle: string;
  artist: string;
  status: 'Ожидает оплаты' | 'Оплачен' | 'Отменён';
  createdAt: string;
  paidAt: string | null;
};

const dataDir = process.env.ARTEMLINK_DATA_DIR || path.join(process.cwd(), '.artemlink-data');
const dbFile = path.join(dataDir, 'priority-payments.sqlite');
let dbPromise: Promise<Database> | null = null;

function persist(db: Database) {
  backupSqliteBeforeWrite(dbFile, 'priority-payments');
  const tmp = `${dbFile}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, Buffer.from(db.export()), { mode: 0o600 });
  try { fs.chmodSync(tmp, 0o600); } catch {}
  fs.renameSync(tmp, dbFile);
}
function row<T>(db: Database, sql: string, params: unknown[] = []): T | null {
  const stmt = db.prepare(sql);
  try { stmt.bind(params as (string | number | null)[]); return stmt.step() ? stmt.getAsObject() as T : null; }
  finally { stmt.free(); }
}
function rows<T>(db: Database, sql: string, params: unknown[] = []): T[] {
  const stmt = db.prepare(sql); const out: T[] = [];
  try { stmt.bind(params as (string | number | null)[]); while (stmt.step()) out.push(stmt.getAsObject() as T); return out; }
  finally { stmt.free(); }
}
async function getDb() {
  if (!dbPromise) dbPromise = (async () => {
    fs.mkdirSync(dataDir, { recursive: true });
    const wasm = process.env.ARTEMLINK_SQL_WASM || path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
    const SQL: SqlJsStatic = await initSqlJs({ locateFile: () => wasm });
    const db = fs.existsSync(dbFile) ? new SQL.Database(new Uint8Array(fs.readFileSync(dbFile))) : new SQL.Database();
    db.run(`
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS priority_payments (
        id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, label TEXT NOT NULL UNIQUE,
        provider TEXT NOT NULL, amount TEXT NOT NULL, currency TEXT NOT NULL,
        customer_id TEXT, customer_name TEXT NOT NULL, contact TEXT NOT NULL,
        track_title TEXT NOT NULL, artist TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Ожидает оплаты',
        created_at TEXT NOT NULL, paid_at TEXT, provider_operation_id TEXT UNIQUE
      );
      CREATE INDEX IF NOT EXISTS idx_priority_payments_created ON priority_payments(created_at DESC);
    `);
    persist(db);
    return db;
  })();
  return dbPromise;
}
const tokenHash = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
function mapPayment(p: any): PriorityPayment {
  return { id:p.id, publicToken:p.publicToken, label:p.label, provider:p.provider, amount:p.amount, currency:p.currency, customerId:p.customerId, customerName:p.customerName, contact:p.contact, trackTitle:p.trackTitle, artist:p.artist, status:p.status, createdAt:p.createdAt, paidAt:p.paidAt };
}
export async function createPriorityPayment(input: {
  provider:'rrb'|'yoomoney'; amount:string; currency:'BYN'|'RUB';
  customerId?:string|null; customerName:string; contact:string; trackTitle:string; artist:string;
}) {
  const db=await getDb();
  const id=crypto.randomUUID();
  const publicToken=crypto.randomBytes(32).toString('base64url');
  const label=`AL-${crypto.randomBytes(7).toString('hex').toUpperCase()}`;
  const createdAt=new Date().toISOString();
  db.run('INSERT INTO priority_payments (id,token_hash,label,provider,amount,currency,customer_id,customer_name,contact,track_title,artist,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [id,tokenHash(publicToken),label,input.provider,input.amount,input.currency,input.customerId||null,input.customerName,input.contact,input.trackTitle,input.artist,'Ожидает оплаты',createdAt]);
  persist(db);
  return mapPayment({id,publicToken,label,...input,customerId:input.customerId||null,status:'Ожидает оплаты',createdAt,paidAt:null});
}
export async function getPriorityPayment(id:string, token:string) {
  if(!id||!token||token.length>128)return null;
  const db=await getDb();
  const p=row<any>(db,'SELECT id,label,provider,amount,currency,customer_id AS customerId,customer_name AS customerName,contact,track_title AS trackTitle,artist,status,created_at AS createdAt,paid_at AS paidAt FROM priority_payments WHERE id=? AND token_hash=?',[id,tokenHash(token)]);
  return p;
}
export async function listPriorityPayments() {
  const db=await getDb();
  return rows<any>(db,'SELECT id,label,provider,amount,currency,customer_id AS customerId,customer_name AS customerName,contact,track_title AS trackTitle,artist,status,created_at AS createdAt,paid_at AS paidAt FROM priority_payments ORDER BY created_at DESC LIMIT 500');
}
export async function confirmPriorityPayment(id:string) {
  const db=await getDb();
  db.run("UPDATE priority_payments SET status='Оплачен',paid_at=? WHERE id=? AND status='Ожидает оплаты'",[new Date().toISOString(),id]);
  const changed=db.getRowsModified()===1;
  if(changed)persist(db);
  return changed;
}
function encodeRFC3986(value:string) {
  return encodeURIComponent(value).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}
export function verifyYooMoneyNotification(params:Record<string,string>, secret:string) {
  if(!secret || !params.sign)return false;
  const canonical=Object.keys(params).filter(k=>k!=='sign').sort().map(k=>`${k}=${encodeRFC3986(params[k]??'')}`).join('&');
  const expected=crypto.createHmac('sha256',secret).update(canonical,'utf8').digest('hex');
  const actual=params.sign.toLowerCase();
  if(!/^[a-f0-9]{64}$/.test(actual))return false;
  const a=Buffer.from(expected,'hex'), b=Buffer.from(actual,'hex');
  return a.length===b.length && crypto.timingSafeEqual(a,b);
}
export async function applyYooMoneyNotification(params:Record<string,string>) {
  const db=await getDb();
  const label=String(params.label||'');
  const operationId=String(params.operation_id||'');
  if(!label||!operationId||!['p2p-incoming','card-incoming'].includes(params.notification_type)||params.test_notification==='true'||params.unaccepted==='true'||params.codepro==='true')return false;
  if(row<any>(db,'SELECT provider_operation_id FROM priority_payments WHERE provider_operation_id=?',[operationId]))return false;
  const payment=row<any>(db,'SELECT id,amount,currency,status FROM priority_payments WHERE label=? AND provider=?',[label,'yoomoney']);
  if(!payment || payment.status!=='Ожидает оплаты' || payment.currency!=='RUB' || params.currency!=='643')return false;
  if(Number(params.amount)!==Number(payment.amount))return false;
  db.run('BEGIN TRANSACTION');
  try {
    db.run("UPDATE priority_payments SET status='Оплачен',paid_at=?,provider_operation_id=? WHERE id=? AND status='Ожидает оплаты' AND provider_operation_id IS NULL",
      [new Date().toISOString(),operationId,payment.id]);
    const changed=db.getRowsModified()===1;
    db.run('COMMIT');
    if(changed)persist(db);
    return changed;
  } catch(error) { try{db.run('ROLLBACK');}catch{} throw error; }
}
