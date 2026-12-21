import { readFile, readdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import pg from 'pg'
import { hash, passwordDefault, digest, transact } from './common.js'

export function createPool() {
  if (!process.env.DATABASE_URL && !process.env.PGDATABASE)
    throw Error('请配置 DATABASE_URL 或 PGDATABASE')
  return new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 12 })
}
export async function migrate(pool) {
  const dir = new URL('../migrations/', import.meta.url)
  await transact(pool, async ({ query, one }) => {
    await query('SELECT pg_advisory_xact_lock(202020)')
    await query(
      'CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY,checksum text NOT NULL,applied timestamptz DEFAULT now())',
    )
    for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) {
      const sql = await readFile(new URL(name, dir), 'utf8')
      const old = await one('SELECT checksum FROM migrations WHERE name=$1', [name])
      if (old && old.checksum !== digest(sql)) throw Error('已执行的迁移不能修改 ' + name)
      if (old) continue
      await query(sql)
      if (name === '001_init.sql') {
        for (const [role, user, pass] of [
          ['admin', 'admin', process.env.ADMIN_PASSWORD || 'xindu123321!'],
          ['principal', '张万祥', passwordDefault()],
          ['director', '苗禾', passwordDefault()],
        ]) {
          await query('INSERT INTO accounts(username,name,role,password_hash) VALUES($1,$1,$2,$3)', [
            user,
            role,
            await hash(pass),
          ])
        }
      }
      await query('INSERT INTO migrations(name,checksum) VALUES($1,$2)', [name, digest(sql)])
    }
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = createPool()
  try {
    await migrate(pool)
  } finally {
    await pool.end()
  }
}
