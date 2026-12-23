import { can, check, field, leader, valid } from './common.js'
import { wallet } from './lesson.js'
import { themes, gifts, questions, comments } from '../shared/catalog.js'

export async function theme({ query }, u, b) {
  valid(typeof b.theme === 'string' && Object.hasOwn(themes, b.theme), '请选择背景')
  await query('UPDATE accounts SET theme=$1 WHERE id=$2', [b.theme, u.id])
  return { theme: b.theme }
}

export async function survey({ one }, u, b) {
  check(leader(u))
  valid(Number.isInteger(b.term) && typeof b.open === 'boolean', '请选择学期和问卷状态')
  const term = await one(
    'UPDATE terms SET survey_open=$2 WHERE id=$1 AND active RETURNING survey_open',
    [b.term, b.open],
  )
  check(term, '只能设置当前学期的问卷，请刷新后再试', 409)
  return term
}

export async function answer({ one }, u, b) {
  check(u.role === 'student')
  valid(Number.isInteger(b.course), '请选择课程')
  const enrolled = await one(
    `SELECT r.student FROM roster r JOIN courses c ON c.id=r.course
    JOIN terms t ON t.id=c.term WHERE r.course=$1 AND r.student=$2 AND t.active AND t.survey_open
    FOR SHARE OF t`,
    [b.course, u.id],
  )
  check(enrolled, '问卷未开放或你未报名这门课')
  valid(
    Array.isArray(b.scores) &&
      b.scores.length === questions.length &&
      b.scores.every((n) => Number.isInteger(n) && n >= 1 && n <= 5),
    '请为六道题分别选择 1 至 5 颗星',
  )
  const comment = (k) => {
    const value = b[k] ?? ''
    valid(typeof value === 'string' && value.length <= 500, comments[k] + '请控制在 500 字以内')
    return value.trim()
  }
  const row = await one(
    `INSERT INTO survey_answers(course,student,scores,suggestion,message)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING course`,
    [b.course, u.id, b.scores, comment('suggestion'), comment('message')],
  )
  check(row, '这门课的问卷已经提交过了', 409)
  return row
}

export async function gift(db, u, b) {
  check(u.role === 'student')
  valid(typeof b.gift === 'string' && Object.hasOwn(gifts, b.gift), '请选择礼品')
  const request = field(b.request, '兑换编号', 100)
  // 和头像兑换共用学生行锁。重复发送同一张确认单只扣一次星尘。
  await db.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [u.id])
  const previous = await db.one('SELECT id,gift FROM gift_orders WHERE student=$1 AND request_id=$2', [
    u.id,
    request,
  ])
  if (previous) {
    check(previous.gift === b.gift, '兑换编号已使用', 409)
    return previous
  }
  const rooms = await db.query(
    `SELECT h.name,h.term FROM rooms h
    JOIN terms t ON t.id=h.term JOIN accounts a ON a.id=h.head_id
    WHERE t.active AND NOT a.deleted AND (a.role='head' OR a.dual)
    AND EXISTS(SELECT 1 FROM roster r JOIN courses c ON c.id=r.course
      WHERE r.student=$1 AND c.term=h.term AND r.room=h.name)
    FOR SHARE OF h,t`,
    [u.id],
  )
  valid(rooms.length === 1 && rooms[0].term === b.term, '请核对本学期班级和班主任分配，刷新后再兑换')
  const { price } = gifts[b.gift]
  valid((await wallet(db, u.id)).balance >= price, '课程星尘不足')
  return db.one(
    `INSERT INTO gift_orders(student,term,room,gift,price,request_id)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING id,gift`,
    [u.id, b.term, rooms[0].name, b.gift, price, request],
  )
}

export async function deliver({ one }, u, b) {
  check(can(u, 'head'))
  valid(Number.isInteger(b.id), '请选择发放记录')
  const order = await one(
    `UPDATE gift_orders g SET delivered_at=now(),delivered_by=$2
    FROM rooms h WHERE g.id=$1 AND g.term=h.term AND g.room=h.name AND h.head_id=$2
    AND g.delivered_at IS NULL RETURNING g.id`,
    [b.id, u.id],
  )
  check(order, '礼品已发放或不在所带班级，请刷新', 409)
  return order
}

export async function orders({ query }, u, role, term) {
  const head = role === 'head'
  return query(
    `SELECT g.id,g.gift,g.room,g.price,t.title,
      to_char(g.created AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD HH24:MI') AS created,
      to_char(g.delivered_at AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD HH24:MI') AS delivered
      ${head ? ',a.name,g.student' : ''}
    FROM gift_orders g JOIN terms t ON t.id=g.term JOIN rooms h ON h.term=g.term AND h.name=g.room
    JOIN accounts a ON a.id=g.student
    WHERE ${head ? 'h.head_id=$1 AND (g.term=$2 OR g.delivered_at IS NULL)' : 'g.student=$1'}
    ORDER BY g.id DESC`,
    head ? [u.id, term] : [u.id],
  )
}
