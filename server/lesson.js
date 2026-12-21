import sharp from 'sharp'
import { check, valid, can, leader, date, today, field } from './common.js'
export async function lesson({ query, one }, u, b, upload = false) {
  check(can(u, 'teacher'))
  const course = await one(
    `SELECT c.id,t.starts::text,t.ends::text FROM courses c
    JOIN teaching a ON c.id=a.course JOIN terms t ON c.term=t.id
    WHERE c.id=$1 AND a.teacher=$2 AND t.active FOR SHARE OF t`,
    [b.course, u.id],
  )
  check(course)
  const day = date(b.day)
  valid(day >= course.starts && day <= course.ends && day <= today(), '请选择学期内已上课的日期')
  const { id, version } = await one(
    `INSERT INTO lessons(course,day) VALUES($1,$2) ON CONFLICT(course,day)
    DO UPDATE SET course=excluded.course RETURNING id,version`,
    [course.id, day],
  )
  if (upload) {
    const bytes = Buffer.from(b.data || '', 'base64')
    valid(bytes.length > 0 && bytes.length <= 12 * 1024 ** 2, '请上传 12 MB 以内的照片')
    let image, thumb
    try {
      const photo = sharp(bytes, { limitInputPixels: 60000000 })
      valid(['jpeg', 'png', 'webp', 'heif'].includes((await photo.metadata()).format), '格式无效')
      image = await photo
        .rotate()
        .resize(2400, 2400, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 87 })
        .toBuffer()
      thumb = await sharp(image).resize(480, 480, { fit: 'inside' }).jpeg({ quality: 78 }).toBuffer()
    } catch {
      valid(false, '无法读取照片，请选择 JPG、PNG 或 WebP')
    }
    return one('INSERT INTO photos(lesson,author,data,thumb) VALUES($1,$2,$3,$4) RETURNING id', [
      id,
      u.id,
      image,
      thumb,
    ])
  }
  check(version === b.version, '这节课已由教师更新，请刷新后核对更改', 409)
  const roster = await query('SELECT student,room FROM roster WHERE course=$1', [b.course])
  valid(
    Array.isArray(b.rows) && b.rows.length && b.rows.length === roster.length,
    '名单发生变化，请刷新',
  )
  const rows = new Map(b.rows.map((a) => [a.student, a]))
  const records = roster.map(({ student, room }) => {
    const r = rows.get(student)
    valid(r && Number.isInteger(r.stars) && r.stars >= 0 && r.stars <= 6, '请核对名单和星级')
    const msg = (v) => (v ? field(v, '留言', 300) : '')
    return { student, room, stars: r.stars, for_head: msg(r.for_head), for_student: msg(r.for_student) }
  })
  await query(
    `INSERT INTO ratings(lesson,student,room,stars,for_head,for_student) SELECT $1,r.* FROM jsonb_to_recordset($2::jsonb)
    AS r(student int,room text,stars int,for_head text,for_student text)
    ON CONFLICT(lesson,student) DO UPDATE SET stars=excluded.stars,
    for_head=excluded.for_head,for_student=excluded.for_student`,
    [id, JSON.stringify(records)],
  )
  // 同类待办保留班主任原处理记录。更正使待办失效或变更类型时才撤回。
  await query(
    `DELETE FROM tasks t USING ratings r WHERE t.lesson=r.lesson AND t.student=r.student
    AND t.lesson=$1 AND t.kind<>CASE WHEN r.stars=0 THEN 'absence' WHEN r.stars<=3 THEN 'low'
    WHEN r.stars=6 THEN 'praise' ELSE '' END`,
    [id],
  )
  await query(
    `INSERT INTO tasks(lesson,student,kind,due)
    SELECT lesson,student,CASE WHEN stars=0 THEN 'absence' WHEN stars<=3 THEN 'low' ELSE 'praise' END,$2::date+1
    FROM ratings WHERE lesson=$1 AND (stars<=3 OR stars=6)
    ON CONFLICT(lesson,student) DO NOTHING`,
    [id, day],
  )
  await query('UPDATE lessons SET version=version+1,updated=now(),author=$1 WHERE id=$2', [u.id, id])
  return { version: version + 1, tasks: records.filter((r) => r.stars <= 3 || r.stars === 6).length }
}

export async function closeTasks({ query }, u, b) {
  check(can(u, 'head'))
  valid(Array.isArray(b.ids) && b.ids.length && b.ids.every(Number.isInteger), '请选择待办')
  const result = field(b.result, '处理情况', 300)
  const rows = await query(
    `UPDATE tasks t SET result=$3,closed=now(),handled_by=$2
    FROM ratings r,lessons l,courses c,rooms h,terms s
    WHERE t.id=ANY($1::int[]) AND t.lesson=r.lesson AND t.student=r.student
    AND l.id=r.lesson AND l.course=c.id AND c.term=h.term AND h.name=r.room AND h.head_id=$2
    AND s.id=c.term AND s.active AND t.closed IS NULL AND ($4 OR t.kind='praise') RETURNING t.id`,
    [b.ids, u.id, result, b.ids.length === 1],
  )
  check(rows.length === b.ids.length, '所选事项包含已变更或无权处理的记录，请刷新', 409)
  return { count: rows.length }
}

export async function photo({ one }, u, id, thumb) {
  const row = await one(
    `SELECT p.${thumb ? 'thumb' : 'data'} AS image FROM photos p JOIN lessons l ON l.id=p.lesson
    WHERE p.id=$1 AND ($2 OR EXISTS(SELECT 1 FROM teaching WHERE course=l.course AND teacher=$3)
    OR EXISTS(SELECT 1 FROM roster WHERE course=l.course AND student=$3))`,
    [id, leader(u), u.id],
  )
  check(row)
  return Buffer.from(row.image)
}
export async function wallet({ one }, id) {
  return one(
    `SELECT (COALESCE((SELECT sum(stars) FROM ratings WHERE student=$1),0)
    - COALESCE(sum(price),0))::int AS balance,COALESCE(array_agg(avatar),'{}') AS owned FROM purchases WHERE student=$1`,
    [id],
  )
}
export async function avatar(db, u, b) {
  check(u.role === 'student')
  const n = b.avatar
  valid(Number.isInteger(n) && n >= 0 && n <= 20, '头像无效')
  await db.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [u.id])
  const { balance, owned } = await wallet(db, u.id)
  if (n && !owned.includes(n)) {
    const cost = Math.ceil(n / 5) * 5
    valid(balance >= cost, '课程星尘不足')
    await db.query('INSERT INTO purchases VALUES($1,$2,$3)', [u.id, n, cost])
  }
  await db.query('UPDATE accounts SET avatar=$1 WHERE id=$2', [n, u.id])
  return wallet(db, u.id)
}
