import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
const derive = promisify(scrypt)
export function check(ok, message = '无权操作', status = 403) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
export const valid = (ok, message) => check(ok, message, 400)
export function field(value, label, max = 50) {
  valid(
    typeof value === 'string' && value.trim() && value.trim().length <= max,
    '请填写' + label + '（不超过 ' + max + ' 字）',
  )
  return value.trim()
}
export function date(value) {
  valid(
    /^\d{4}-\d\d-\d\d$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, 10) === value,
    '日期无效',
  )
  return value
}
export const today = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10)
export const passwordDefault = () => process.env.INITIAL_PASSWORD || '12345678'
export async function hash(pass, salt = randomBytes(16).toString('hex')) {
  valid(
    typeof pass === 'string' && [...pass].length >= 8 && pass.length <= 256,
    '密码至少 8 位，最多 256 位',
  )
  return salt + ':' + (await derive(pass, salt, 32)).toString('hex')
}
export async function verify(pass, stored) {
  const candidate = await hash(pass, stored.split(':')[0])
  check(timingSafeEqual(Buffer.from(candidate), Buffer.from(stored)), '用户名或密码错误', 401)
}
export const digest = (v) => createHash('sha256').update(v).digest('hex')
export const can = (u, role) => u.role === role || (['teacher', 'head'].includes(role) && u.dual)
export const leader = (u) => ['principal', 'director'].includes(u.role)
export const helpers = (client) => {
  const query = async (sql, args = []) => (await client.query(sql, args)).rows
  return { query, one: async (...args) => (await query(...args))[0] }
}
export async function transact(pool, work) {
  const c = await pool.connect()
  try {
    await c.query('BEGIN')
    const body = await work(helpers(c))
    await c.query('COMMIT')
    return body
  } catch (e) {
    await c.query('ROLLBACK')
    throw e
  } finally {
    c.release()
  }
}
