import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** Keep the last ten valid local SQLite snapshots for each database. */
export function backupSqliteBeforeWrite(dbFile: string, prefix: string) {
  if (!/^[a-z0-9-]{1,40}$/i.test(prefix) || !fs.existsSync(dbFile)) return;
  try {
    const header = Buffer.alloc(16);
    const fd = fs.openSync(dbFile, 'r');
    try { fs.readSync(fd, header, 0, header.length, 0); } finally { fs.closeSync(fd); }
    if (header.toString('binary') !== 'SQLite format 3\0') return;

    const backupDir = path.join(path.dirname(dbFile), 'backups');
    fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
    try { fs.chmodSync(backupDir, 0o700); } catch {}
    const backupName = `${prefix}-${new Date().toISOString().replace(/[:.]/g, '-')}-${process.pid}-${crypto.randomBytes(3).toString('hex')}.sqlite`;
    const backupPath = path.join(backupDir, backupName);
    fs.copyFileSync(dbFile, backupPath, fs.constants.COPYFILE_EXCL);
    try { fs.chmodSync(backupPath, 0o600); } catch {}

    const backups = fs.readdirSync(backupDir)
      .filter(name => name.startsWith(`${prefix}-`) && name.endsWith('.sqlite'))
      .map(name => ({ name, mtime: fs.statSync(path.join(backupDir, name)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    for (const stale of backups.slice(10)) fs.rmSync(path.join(backupDir, stale.name), { force: true });
  } catch (error) {
    console.error(`[database-backup:${prefix}] Could not create a rolling backup:`, error);
  }
}
