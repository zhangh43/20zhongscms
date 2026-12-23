import express from 'express'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { check, valid, hash, verify, digest, field, transact } from './common.js'
import { importTerm, manage } from './term.js'
import { lesson, photo, closeTasks, avatar } from './lesson.js'
import { state } from './state.js'
import { answer, deliver, gift, survey, theme } from './activities.js'

const actions = {
  import: importTerm,
  manage,
  lesson,
  upload: (db, u, b) => lesson(db, u, b, true),
  close: closeTasks,
  avatar,
  survey,
  answer,
  gift,
  deliver,
  theme,
}
const attempts = new Map()
export function createApp(pool) {
  const app = express()
  app.disable('x-powered-by')
  const secure = process.env.COOKIE_SECURE === 'true'
  const cookie = { httpOnly: true, sameSite: 'lax', secure, path: '/' }
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
    })
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'private, no-store')
    if (req.method === 'POST') {
      const origin = req.get('origin')
      check(
        req.is('application/json') &&
          (!origin ||
            origin === process.env.APP_ORIGIN ||
            origin === (secure ? 'https://' : 'http://') + req.get('host')),
        '请求来源无效',
      )
    }
    next()
  })
  app.get('/api/health', async (req, res) => {
    await pool.query('SELECT 1')
    res.json({ ok: true })
  })
  app.use('/api', express.json({ limit: '40mb' }))
  app.post('/api/login', async (req, res) => {
    const username = field(req.body?.username, '用户名')
    const key = req.ip + '|' + username
    for (const [k, v] of attempts) if (v.until < Date.now()) attempts.delete(k)
    const count = attempts.get(key) || { n: 0, until: Date.now() + 300000 }
    check(++count.n <= 10, '尝试过多，请 5 分钟后再试', 429)
    attempts.set(key, count)
    const token = randomBytes(32).toString('hex')
    await transact(pool, async ({ one, query }) => {
      const a = await one(
        'SELECT id,password_hash FROM accounts WHERE username=$1 AND NOT deleted FOR SHARE',
        [username],
      )
      check(a, '用户名或密码错误', 401)
      await verify(req.body.password, a.password_hash)
      await query('DELETE FROM sessions WHERE expires<=now()')
      await query("INSERT INTO sessions VALUES($1,$2,now()+interval '7 days')", [digest(token), a.id])
    })
    attempts.delete(key)
    res.cookie('scms', token, { ...cookie, maxAge: 604800000 }).json({ ok: true })
  })
  app.use('/api', async (req, res) => {
    const token = digest(req.headers.cookie?.match(/(?:^|;\s*)scms=([a-f0-9]{64})/)?.[1] || '')
    const result = await transact(pool, async (db) => {
      if (req.path === '/state')
        await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
      const u = await db.one(
        `SELECT a.id,a.name,a.username,a.role,a.dual,a.initial,a.avatar,a.theme FROM sessions s
        JOIN accounts a ON a.id=s.uid WHERE s.token=$1 AND s.expires>now() AND NOT a.deleted`,
        [token],
      )
      check(u, '请重新登录', 401)
      if (req.method === 'GET') {
        if (req.path === '/state') return state(db, u, req.query)
        const file = req.path.match(/^\/photos\/(\d+)$/)
        if (file) return photo(db, u, +file[1], req.query.thumb === '1')
      }
      check(req.method === 'POST', '没有这个接口', 404)
      const b = req.body || {}
      if (req.path === '/logout') {
        await db.query('DELETE FROM sessions WHERE token=$1', [token])
        res.clearCookie('scms', cookie)
        return { ok: true }
      }
      if (req.path === '/password') {
        const a = await db.one('SELECT password_hash FROM accounts WHERE id=$1 FOR UPDATE', [u.id])
        try {
          await verify(b.original, a.password_hash)
        } catch {
          valid(false, '原密码不正确')
        }
        valid(b.password !== b.original, '新密码与原密码相同')
        await db.query('UPDATE accounts SET initial=false,password_hash=$1 WHERE id=$2', [
          await hash(b.password),
          u.id,
        ])
        await db.query('DELETE FROM sessions WHERE uid=$1 AND token<>$2', [u.id, token])
        return { ok: true }
      }
      const action = req.path.slice(1)
      check(Object.hasOwn(actions, action), '没有这个接口', 404)
      return actions[action](db, u, b)
    })
    if (Buffer.isBuffer(result)) res.type('jpg').send(result)
    else res.json(result)
  })
  app.use(express.static(fileURLToPath(new URL('../dist', import.meta.url))))
  app.use((e, req, res, next) => {
    if (e.code === '23505') return res.status(409).json({ error: '账号、学号或学期重复，请核实后再试' })
    if (!e.status) console.error(e.code || e.name, e.stack?.split('\n')[1])
    res.status(e.status || 500).json({
      error: e.status === 413 ? '文件总大小超出限制' : e.status ? e.message : '操作未完成，请稍后重试',
    })
  })
  return app
}
