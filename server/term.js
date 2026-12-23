import { check, valid, field, date, hash, passwordDefault, leader, can } from './common.js'
import { parseFiles } from './import.js'

export async function importTerm(db, user, b) {
  check(leader(user))
  valid(Array.isArray(b.files) && b.files.length > 0 && b.files.length <= 8, '请选择 1 至 8 份表格')
  let data
  try {
    data = parseFiles(b.files)
  } catch (e) {
    valid(false, e.message)
  }
  const { query, one } = db,
    { preview, courses, teachers, students, rooms } = data
  if (!b.confirm) return preview
  valid(preview.errors.length === 0, '请先修复导入错误')
  const title = field(b.title, '学期名称'),
    start = date(b.starts),
    end = date(b.ends)
  valid(
    end >= start && Date.parse(end) - Date.parse(start) < 366 * 86400000,
    '请核实学期起止日期，最长一年',
  )
  valid(students.length <= 5000 && courses.length <= 500, '请缩小单次导入范围')
  await query('SELECT pg_advisory_xact_lock(202021)')
  valid(!(await one('SELECT id FROM terms WHERE title=$1', [title])), '该学期已经存在，请勿重复导入')
  await query('UPDATE terms SET active=false,survey_open=false WHERE active')
  const { id } = await one(
    'INSERT INTO terms(title,starts,ends,preview) VALUES($1,$2,$3,$4) RETURNING id',
    [title, start, end, JSON.stringify(preview)],
  )
  const all = await query(
    'SELECT id,name,username,role,dual,identity_key,school_no FROM accounts WHERE NOT deleted',
  )
  const used = new Set(all.map((a) => a.username)),
    byKey = new Map(all.filter((a) => a.identity_key).map((a) => [a.identity_key, a])),
    byNo = new Map(all.filter((a) => a.school_no).map((a) => [a.school_no, a]))
  // 按入学届别和班级匹配无学号学生，避免把下一届同班同名学生当成旧账号。
  const year = Number(start.slice(0, 4)) - (Number(start.slice(5, 7)) < 8 ? 1 : 0)
  const previous = await query(
    `SELECT name,head_id FROM rooms WHERE term=(SELECT max(id) FROM terms WHERE id<$1
    AND starts BETWEEN $2::date AND $3::date)`,
    [id, year + '-08-01', year + 1 + '-07-31'],
  )
  const studentKey = (s) =>
    's:' + (year - Number(s.key.split('/')[0]) + 1) + '/' + s.key.slice(s.key.indexOf('/') + 1)
  const pending = [],
    ids = new Map(),
    claimed = new Set()
  function account(name, role, key, no, existing) {
    let found = existing || byNo.get(no) || byKey.get(key)
    if (found && role === 'student') {
      valid(
        !no || !found.school_no || no === found.school_no,
        '同届同班同名学生的学号出现冲突，请核对 ' + name,
      )
      valid(found.name === name && !claimed.has(found.id), '学生学号与既有身份冲突，请核对 ' + name)
    }
    if (found) {
      ids.set(key, found.id)
      if (role === 'student') claimed.add(found.id)
      return
    }
    let username = name
    for (let i = 2; used.has(username); i++) username = name + i
    used.add(username)
    pending.push({ name, username, role, key, no })
  }
  for (const room of rooms) {
    const head = previous.find((r) => r.name === room)?.head_id
    account(
      room + '主任',
      'head',
      'h:' + year + ':' + room,
      null,
      all.find((u) => u.id === head && can(u, 'head')),
    )
  }
  for (const name of teachers) {
    const matches = all.filter((a) => a.name === name && can(a, 'teacher'))
    valid(matches.length < 2, '教师重名，请核实 ' + name)
    account(name, 'teacher', 't:' + name, null, matches[0])
  }
  for (const s of students) {
    const key = studentKey(s)
    if (s.number && byNo.has(s.number) && byKey.has(key))
      valid(
        byNo.get(s.number).id === byKey.get(key).id,
        '同班姓名与学号对应了不同账号，请核对 ' + s.name,
      )
    account(s.name, 'student', key, s.number)
    if (s.number && ids.has(key) && !byNo.has(s.number))
      await query('UPDATE accounts SET school_no=$1 WHERE id=$2', [s.number, ids.get(key)])
  }
  // 每个新账号独立加盐，限制同时运行的密码派生数。
  for (let i = 0; i < pending.length; i += 4) {
    const group = pending.slice(i, i + 4)
    await Promise.all(
      group.map(async (a) => {
        a.pw = await hash(passwordDefault())
      }),
    )
  }
  const inserted = await query(
    `INSERT INTO accounts(name,username,role,identity_key,school_no,password_hash)
    SELECT name,username,role,key,no,pw
    FROM jsonb_to_recordset($1::jsonb) AS a(name text,username text,role text,key text,no text,pw text)
    RETURNING id,username`,
    [JSON.stringify(pending)],
  )
  const newIds = new Map(inserted.map((a) => [a.username, a.id]))
  for (const a of pending) ids.set(a.key, newIds.get(a.username))
  const lookup = new Map(students.map((s) => [s.key, s]))
  for (const room of rooms)
    await query('INSERT INTO rooms VALUES($1,$2,$3)', [id, room, ids.get('h:' + year + ':' + room)])
  for (const c of courses) {
    const course = await one(
      `INSERT INTO courses(term,kind,name,grade,category,schedule,days,location)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [id, c.kind, c.name, c.g, c.category, c.schedule, c.days, c.location],
    )
    for (const t of c.teachers)
      await query('INSERT INTO teaching VALUES($1,$2)', [course.id, ids.get('t:' + t)])
    const list = c.keys.map((key) => ({
      student: ids.get(studentKey(lookup.get(key))),
      room: lookup.get(key).room,
    }))
    await query(
      `INSERT INTO roster SELECT $1,student,room FROM jsonb_to_recordset($2::jsonb) AS r(student int,room text)`,
      [course.id, JSON.stringify(list)],
    )
  }
  return { ...preview, id, created: pending.length }
}

export async function manage({ one, query }, user, b) {
  check(user.role === 'admin')
  const { action } = b
  if (action === 'reset' || action === 'delete') {
    await query('SELECT pg_advisory_xact_lock(202022)')
    const a = await one('SELECT role FROM accounts WHERE id=$1 AND NOT deleted FOR UPDATE', [b.id])
    valid(a, '账号不存在')
    if (action === 'delete') {
      if (a.role === 'admin')
        valid(
          await one("SELECT 1 FROM accounts WHERE role='admin' AND NOT deleted AND id<>$1", [b.id]),
          '必须保留一名管理员',
        )
      await query('UPDATE accounts SET deleted=true WHERE id=$1', [b.id])
    } else {
      await query('UPDATE accounts SET password_hash=$1,initial=true WHERE id=$2', [
        await hash(b.password),
        b.id,
      ])
    }
    await query('DELETE FROM sessions WHERE uid=$1', [b.id])
    return { ok: true }
  }
  valid(['add', 'assign'].includes(action), '无效操作')
  let a
  if (action === 'add') {
    valid(['admin', 'director', 'principal', 'head', 'teacher', 'student'].includes(b.role), '角色无效')
    a = await one(
      `INSERT INTO accounts(name,username,role,password_hash) VALUES($1,$2,$3,$4) RETURNING id,role`,
      [field(b.name, '姓名'), field(b.username, '用户名'), b.role, await hash(b.password)],
    )
  } else {
    a = await one('SELECT id,role FROM accounts WHERE id=$1 AND NOT deleted', [b.id])
    valid(a && ['teacher', 'head'].includes(a.role), '请选择教师')
  }
  if (b.dual && ['head', 'teacher'].includes(a.role))
    await query('UPDATE accounts SET dual=true WHERE id=$1', [a.id])
  if (b.room && (a.role === 'head' || (a.role === 'teacher' && b.dual))) {
    const room = await one(
      'UPDATE rooms SET head_id=$1 WHERE name=$2 AND term=(SELECT id FROM terms WHERE active) RETURNING name',
      [a.id, b.room],
    )
    valid(room, '没有对应的班级')
  }
  if (b.course) {
    valid(
      await one('SELECT 1 FROM courses c JOIN terms t ON c.term=t.id WHERE t.active AND c.id=$1', [
        b.course,
      ]),
      '请选择当前学期课程',
    )
    if (a.role === 'teacher' || (a.role === 'head' && b.dual))
      await query('INSERT INTO teaching VALUES($1,$2) ON CONFLICT DO NOTHING', [b.course, a.id])
    else if (a.role === 'student') {
      valid(
        await one('SELECT 1 FROM rooms JOIN terms ON term=id WHERE active AND name=$1', [b.room]),
        '请指定行政班',
      )
      valid(
        !(await one('SELECT 1 FROM lessons WHERE course=$1 AND version>0', [b.course])),
        '已有课堂记录，不能直接增补学生',
      )
      await query('INSERT INTO roster VALUES($1,$2,$3)', [b.course, a.id, b.room])
    } else valid(false, '请选择任课身份')
  }
  return { id: a.id }
}
