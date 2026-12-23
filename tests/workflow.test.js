import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { testApp } from './db.js'
import { parseFiles } from '../server/import.js'
const fixtures = process.env.SCMS_FIXTURES_DIR || '.'
const files = fs
  .readdirSync(fixtures)
  .filter((x) => /^2026.*申报表.xlsx$|^初[一二]选修课名单.*\.xls$/.test(x))
  .map((name) => ({ name, data: fs.readFileSync(join(fixtures, name)).toString('base64') }))
const ok = async (client, path, b) => {
  const r = await client(path, b)
  assert.equal(r.status, 200, path + ' ' + r.data?.error)
  return r.data
}
test('真实申报表与旧版按班名单', { skip: files.length !== 3 }, () => {
  const preview = parseFiles(files).preview
  assert.deepEqual(
    [
      preview.clubs,
      preview.electives,
      preview.teachers,
      preview.rooms,
      preview.students,
      preview.enrolled,
      preview.errors.length,
    ],
    [18, 27, 33, 17, 624, 994, 0],
  )
  const partial = parseFiles(files.slice(0, 1)).preview
  assert.equal(partial.enrolled, 405)
  assert.equal(partial.students, 376)
  assert.equal(partial.warnings.filter((w) => w.includes('暂无学生')).length, 27)
})
test('账号、学期、合教、待办、图片权限、星尘与更正', async (t) => {
  const { db, browser } = await testApp()
  t.after(() => db.close())
  const login = async (username, password = '12345678') => {
    const c = browser()
    await ok(c, 'login', { username, password })
    return c
  }
  const admin = await login('admin', 'xindu123321!'),
    director = await login('苗禾'),
    principal = await login('张万祥')
  assert.equal((await browser()('state')).status, 401)
  assert.equal((await director('manage', {})).status, 403)
  assert.equal((await admin('manage', { action: 'delete', id: 1 })).status, 400)
  const add = async (name, role, opts = {}) =>
    (
      await ok(admin, 'manage', {
        action: 'add',
        name,
        username: name,
        password: '12345678',
        role,
        ...opts,
      })
    ).id
  const tmp = await add('临时', 'director')
  const other = await login('临时')
  await ok(admin, 'manage', { id: tmp, action: 'reset', password: '88888888' })
  assert.equal((await other('state')).status, 401)
  const temp = await login('临时', '88888888')
  assert.equal((await temp('password', { original: '11111111', password: '22222222' })).status, 400)
  await ok(temp, 'password', { original: '88888888', password: '22222222' })
  await ok(admin, 'manage', { id: tmp, action: 'delete' })
  assert.equal((await temp('state')).status, 401)
  const { today } = await ok(director, 'state')
  const prior = new Date(Date.parse(today) - 86400000 * 4).toISOString().slice(0, 10)
  if (files.length === 3) {
    const b = { title: '本地测试', starts: prior, ends: today, files }
    const preview = await ok(director, 'import', b)
    assert.equal(preview.enrolled, 994)
    assert.equal((await ok(principal, 'state')).courses.length, 0)
    await ok(director, 'import', { ...b, confirm: true })
    assert.equal((await ok(principal, 'state')).courses.length, 45)
    assert.equal((await director('import', { ...b, confirm: true })).status, 400)
    const before = await ok(admin, 'state')
    const imported = before.users.find((u) => u.role === 'teacher')
    const modified = await login(imported.username)
    await ok(modified, 'password', { original: '12345678', password: '87654321' })
    const duplicate = await add(imported.name + '同名', 'teacher')
    await db.query('UPDATE accounts SET name=$1 WHERE id=$2', [imported.name, duplicate])
    const next = { ...b, title: '第二学期测试', confirm: true }
    assert.equal((await director('import', next)).status, 400)
    const rolledBack = await ok(director, 'state')
    assert.equal(rolledBack.term.title, b.title)
    assert.equal(rolledBack.terms.length, 1)
    await ok(admin, 'manage', { action: 'delete', id: duplicate })
    const repeated = await ok(director, 'import', next)
    assert.equal(repeated.created, 0)
    assert.equal((await ok(await login(imported.username, '87654321'), 'state')).user.id, imported.id)
    assert.equal((await ok(principal, 'state?term=1')).courses.length, 45)
    assert.equal((await ok(admin, 'state')).users.length, before.users.length)
  } else {
    await db.query("INSERT INTO terms(title,starts,ends,preview) VALUES('测试',$1,$2,'{}')", [
      prior,
      today,
    ])
    await db.exec(
      "INSERT INTO rooms VALUES(1,'一班',NULL); INSERT INTO courses(term,kind,name,grade,category,schedule,days,location) VALUES(1,'club','排球',0,'体育','周一','{1}','操场')",
    )
  }
  const state = await ok(principal, 'state')
  const course = state.courses[0].id,
    room = state.rooms[0].name
  await add('合教甲', 'teacher', { course, room, dual: true })
  await add('合教乙', 'teacher', { course })
  await add('其他班主任', 'head')
  const ids = []
  for (let i = 0; i < 5; i++) ids.push(await add('测试生' + i, 'student', { room, course }))
  const teacher = await login('合教甲'),
    teacher2 = await login('合教乙'),
    head = teacher,
    otherHead = await login('其他班主任'),
    student = await login('测试生0')
  const outsider = await add('课外', 'student'),
    outside = await login('课外')
  assert.ok(outsider)
  assert.equal((await teacher2('state?view=head')).status, 403)
  const snap = await ok(teacher, 'state')
  assert.equal(snap.courses.length, 1)
  let rows = snap.roster.map(({ student }) => ({
    student,
    stars: [6, 0, 3, 6, 5][ids.indexOf(student)] ?? 5,
    for_head: '班主任专属',
    for_student: '个人留言',
  }))
  const rec = { course, day: prior, rows, version: 0 }
  assert.equal((await student('lesson', rec)).status, 403)
  assert.equal((await ok(teacher, 'lesson', rec)).tasks, 4)
  assert.equal((await teacher2('lesson', rec)).status, 409)
  await ok(teacher2, 'lesson', { ...rec, day: today })
  const h = await ok(head, 'state?view=head')
  assert.equal(h.tasks.length, 8)
  assert.equal(h.tasks.filter((a) => a.repeated).length, 2)
  assert.equal(h.tasks.filter((a) => a.late).length, 4)
  const batch = {
    ids: h.tasks.filter((a) => a.kind === 'praise').map((a) => a.id),
    result: '已当面表扬',
  }
  assert.equal((await principal('close', batch)).status, 403)
  assert.equal((await otherHead('close', batch)).status, 409)
  await ok(head, 'close', batch)
  assert.equal((await ok(director, 'state')).tasks.filter((t) => t.closed).length, 4)
  const absent = h.tasks.find((a) => a.kind === 'absence')
  assert.equal((await head('close', { ids: [absent.id], result: '  ' })).status, 400)
  await ok(head, 'close', { ids: [absent.id], result: '病假，已核实' })
  const s = await ok(student, 'state')
  assert.equal(s.ratings.length, 2)
  assert.equal(s.wallet.balance, 6)
  assert.equal(s.wallet.total, 6)
  assert.deepEqual(
    ids.map((id) => h.balances.find((b) => b.student === id).total),
    [6, 0, 0, 6, 2],
  )
  assert.equal(s.roster.length, 0)
  assert.ok(!JSON.stringify(s).includes('班主任专属'))
  assert.equal((await ok(student, 'avatar', { avatar: 1 })).balance, 1)
  assert.equal((await ok(student, 'avatar', { avatar: 1 })).balance, 1)
  assert.equal((await student('avatar', { avatar: 20 })).status, 400)
  rows.find((a) => a.student === ids[0]).stars = 5
  await ok(teacher2, 'lesson', { ...rec, version: 1 })
  assert.deepEqual((await ok(student, 'state')).wallet, {
    total: 4,
    balance: 0,
    shortfall: 1,
    owned: [1],
  })
  assert.equal((await ok(head, 'state?view=head')).tasks.length, 7)
  const data = (
    await sharp({ create: { width: 25, height: 30, channels: 3, background: 'blue' } })
      .png()
      .toBuffer()
  ).toString('base64')
  const { id } = await ok(teacher, 'upload', { course, day: today, data })
  assert.equal((await ok(student, 'photos/' + id))[0], 255)
  assert.equal((await outside('photos/' + id)).status, 403)
  assert.equal((await ok(otherHead, 'photos/' + id))[0], 255)
  const album = await ok(otherHead, 'state')
  assert.equal(album.photos.length, 1)
  assert.equal(album.courses.length, state.courses.length)
  assert.deepEqual(
    [album.tasks, album.notes, album.balances, album.roster, album.ratings],
    [[], [], [], [], []],
  )
  assert.equal((await ok(principal, 'state')).photos.length, 1)
  assert.equal((await ok(teacher, 'photos/' + id + '?thumb=1'))[0], 255)
  const snapshot = await db.dumpDataDir()
  const reopened = await testApp(snapshot)
  t.after(() => reopened.db.close())
  const reloaded = reopened.browser()
  await ok(reloaded, 'login', { username: '测试生0', password: '12345678' })
  const after = await ok(reloaded, 'state')
  assert.equal(after.wallet.balance, 0)
  assert.equal(after.wallet.total, 4)
  assert.equal(after.ratings.length, 2)
  assert.equal((await ok(reloaded, 'photos/' + id))[0], 255)
})
