import test from 'node:test'
import assert from 'node:assert/strict'
import { testApp } from './db.js'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { digest } from '../server/common.js'

async function fixture(t) {
  const { db, browser } = await testApp()
  t.after(() => db.close())
  await db.exec(`
    INSERT INTO terms(title,starts,ends,preview) VALUES('秋季',current_date-100,current_date,'{}');
    INSERT INTO accounts(name,username,role,password_hash)
      SELECT label,label,role,(SELECT password_hash FROM accounts WHERE role='director')
      FROM (VALUES ('班甲','head'),('班乙','head'),('学生甲','student'),('学生乙','student'),('任课','teacher')) v(label,role);
    INSERT INTO rooms SELECT 1,'一班',id FROM accounts WHERE name='班甲';
    INSERT INTO rooms SELECT 1,'二班',id FROM accounts WHERE name='班乙';
    INSERT INTO courses(term,kind,name,grade,category,schedule,days,location) VALUES
      (1,'club','合唱',0,'艺术','周一','{1}','音乐厅'),
      (1,'elective','国画',1,'艺术','周二','{2}','美术室');
    INSERT INTO teaching SELECT 1,id FROM accounts WHERE name='任课';
    INSERT INTO roster SELECT 1,id,'一班' FROM accounts WHERE name='学生甲';
    INSERT INTO roster SELECT 2,id,'一班' FROM accounts WHERE name='学生甲';
    INSERT INTO roster SELECT 2,id,'二班' FROM accounts WHERE name='学生乙';
    INSERT INTO lessons(course,day,version) SELECT 1,current_date-i,1 FROM generate_series(1,40) i;
    INSERT INTO ratings(lesson,student,room,stars,for_student,for_head)
      SELECT l.id,a.id,'一班',least(l.id-1,6),'','' FROM lessons l,accounts a WHERE a.name='学生甲';
  `)
  async function as(username) {
    const client = browser()
    const login = await client('login', { username, password: '12345678' })
    assert.equal(login.status, 200)
    return async (path = 'state', body, status = 200) => {
      const res = await client(path, body)
      assert.equal(res.status, status, path + ' ' + res.data.error)
      return res.data
    }
  }
  return { db, as }
}

test('学期问卷限制填写范围、题值和次数，管理层只看无姓名结果', async (t) => {
  const { db, as } = await fixture(t)
  const director = await as('苗禾'),
    principal = await as('张万祥'),
    student = await as('学生甲'),
    other = await as('学生乙'),
    head = await as('班甲'),
    teacher = await as('任课')
  const form = { course: 1, scores: [1, 2, 3, 4, 5, 4], message: '谢谢指导', suggestion: '增加合练' }
  const open = { term: 1, open: true }
  assert.equal((await student()).term.survey_open, false)
  await student('answer', form, 403)
  await student('survey', open, 403)
  await head('survey', open, 403)
  await director('survey', open)
  await other('answer', form, 403)
  await teacher('answer', form, 403)
  for (const scores of [[], [1, 2, 3, 4, 5], ...[0, 6, 1.5, '4', null].map((n) => [1, 2, 3, 4, 5, n])])
    await student('answer', { ...form, scores }, 400)
  await student('answer', { ...form, message: '字'.repeat(501) }, 400)
  await student('answer', form)
  await student('answer', form, 409)
  await student('answer', { course: 2, scores: form.scores })
  assert.deepEqual((await student()).answers, [{ course: 1 }, { course: 2 }])
  for (const actor of [other, head, teacher]) assert.deepEqual((await actor()).answers, [])
  await principal('survey', { ...open, open: false })
  await other('answer', { ...form, course: 2 }, 403)
  await director('survey', open)
  await student('answer', form, 409)
  assert.deepEqual((await director()).answers, [])
  const report = await director('state?report=1')
  assert.deepEqual(report.answers, [
    form,
    { course: 2, scores: form.scores, suggestion: '', message: '' },
  ])
  await db.exec(
    `UPDATE terms SET active=false,survey_open=false; INSERT INTO terms(title,starts,ends,preview) VALUES('春季',current_date,current_date+100,'{}')`,
  )
  await director('survey', open, 409)
  assert.deepEqual((await director()).answers, [])
  assert.equal((await student()).term.survey_open, false)
  assert.deepEqual((await principal('state?term=1&report=1')).answers, report.answers)
  await principal('survey', { term: 2, open: true })
  await student('answer', form, 403)
})

test('星尘按课次重算，兑换防重、按班发放、跨期留存，主题按账号保存', async (t) => {
  const { db, as } = await fixture(t)
  const head = await as('班甲'),
    otherHead = await as('班乙'),
    student = await as('学生甲'),
    other = await as('学生乙'),
    teacher = await as('任课'),
    director = await as('苗禾')
  const s = await student()
  assert.deepEqual(
    s.ratings.slice(0, 7).map((r) => r.dust),
    [0, 0, 0, 0, 0, 1, 3],
  )
  assert.equal(s.wallet.total, 103)
  await student('theme', { theme: 'blue' }, 400)
  await student('theme', { theme: 'starry' })
  assert.equal((await (await as('学生甲'))()).user.theme, 'starry')
  assert.equal((await other()).user.theme, 'white')
  const order = { gift: 'pen', term: 1, price: 0, request: 'A' }
  await head('gift', order, 403)
  await student('gift', { ...order, term: 2 }, 400)
  await student('gift', { ...order, gift: 'unknown' }, 400)
  await other('gift', order, 400)
  const pen = await student('gift', order)
  assert.deepEqual(await student('gift', order), pen)
  await student('gift', { ...order, gift: 'award' }, 409)
  const notebook = await student('gift', { ...order, gift: 'notebook', request: 'B' })
  await student('gift', { ...order, gift: 'award', request: 'C' })
  await student('gift', { ...order, request: 'D' }, 400)
  await student('avatar', { avatar: 1 })
  const after = await student()
  assert.deepEqual(
    after.orders.map((o) => o.price),
    [50, 30, 15],
  )
  assert.deepEqual(after.wallet, { total: 103, balance: 3, shortfall: 0, owned: [1] })
  assert.equal((await head()).balances.length, 1)
  assert.deepEqual((await head()).balances[0], {
    room: '一班',
    name: '学生甲',
    student: s.user.id,
    total: 103,
    balance: 3,
  })
  assert.deepEqual(
    (await otherHead()).balances.map((r) => r.name),
    ['学生乙'],
  )
  assert.equal((await head()).orders.length, 3)
  assert.equal((await head()).tasks.length, 0)
  for (const actor of [other, otherHead, teacher, director]) assert.deepEqual((await actor()).orders, [])
  await otherHead('deliver', pen, 409)
  for (const actor of [teacher, director, student]) await actor('deliver', pen, 403)
  await head('deliver', pen)
  await head('deliver', pen, 409)
  assert.ok((await student()).orders.find((o) => o.id === pen.id).delivered)
  assert.equal((await student()).wallet.balance, 3)
  await db.exec(
    `UPDATE terms SET active=false; INSERT INTO terms(title,starts,ends,preview) VALUES('春季',current_date,current_date+100,'{}')`,
  )
  const history = await head('state?album=1')
  assert.equal(history.albumTerm.title, '秋季')
  assert.equal(history.courses.length, 2)
  assert.equal(history.balances.length, 0)
  assert.equal(history.orders.length, 2)
  await head('deliver', notebook)
  assert.equal((await head()).orders.length, 1)
  assert.equal((await student()).wallet.total, 103)
})

test('从 001 已有课次和头像的旧库升级，保留原始评价及已购头像', async (t) => {
  const old = new PGlite()
  const sql = await readFile(new URL('../migrations/001_init.sql', import.meta.url), 'utf8')
  await old.exec(sql)
  await old.exec(`
    CREATE TABLE migrations (name text PRIMARY KEY,checksum text NOT NULL,applied timestamptz DEFAULT now());
    INSERT INTO accounts(name,username,role,password_hash,avatar) VALUES('学生','同学','student','unused',1);
    INSERT INTO terms(title,starts,ends,preview) VALUES ('秋季',current_date-20,current_date,'{}');
    INSERT INTO courses(term,kind,name,grade,category,schedule,days,location)
      VALUES(1,'club','合唱',0,'艺术','周一','{1}','音乐厅');
    INSERT INTO lessons(course,day,version) SELECT 1,current_date-i,1 FROM generate_series(1,3) i;
    INSERT INTO ratings VALUES(1,1,'一班',6,'',''),(2,1,'一班',5,'',''),(3,1,'一班',6,'','');
    INSERT INTO purchases VALUES(1,1,5);`)
  await old.query("INSERT INTO migrations(name,checksum) VALUES('001_init.sql',$1)", [digest(sql)])
  const snapshot = await old.dumpDataDir()
  await old.close()
  const { db } = await testApp(snapshot)
  t.after(() => db.close())
  assert.deepEqual((await db.query('SELECT total,balance FROM student_wallet')).rows, [
    { total: 7, balance: 2 },
  ])
  assert.deepEqual((await db.query('SELECT stars,dust FROM ratings ORDER BY lesson')).rows, [
    { stars: 6, dust: 3 },
    { stars: 5, dust: 1 },
    { stars: 6, dust: 3 },
  ])
  assert.deepEqual((await db.query('SELECT theme,avatar FROM accounts')).rows, [
    { theme: 'white', avatar: 1 },
  ])
  assert.equal((await db.query('SELECT survey_open FROM terms')).rows[0].survey_open, false)
})
