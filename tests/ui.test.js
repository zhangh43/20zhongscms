import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { JSDOM, VirtualConsole } from 'jsdom'
import { build } from 'esbuild'
import { setTimeout as delay } from 'node:timers/promises'
import { testApp } from './db.js'
import { today } from '../server/common.js'
import { measure, report } from '../src/stats.js'

test('分开统计合教、计划课次和零照片课次', () => {
  const course = {
    id: 1,
    name: '合唱',
    kind: 'club',
    days: [1],
    staff: [
      { id: 1, name: '甲' },
      { id: 2, name: '乙' },
    ],
  }
  const fixture = {
    term: { starts: '2026-09-01', ends: '2027-01-31' },
    today: '2026-09-18',
    courses: [course, { id: 2, name: '剪纸', kind: 'elective', days: [2] }],
    rooms: [],
    tasks: [],
    lessons: [
      { course: 1, day: '2026-09-07', version: 1 },
      { course: 1, day: '2026-09-08', version: 1 },
    ],
    photos: [{ course: 1 }, { course: 2 }],
  }
  const m = measure(fixture, 'club')
  assert.equal(m.planned, 2)
  assert.equal(m.hit, 1)
  assert.equal(m.rate, '50%')
  assert.equal(m.avg, '0.5')
  assert.equal(m.teachers.length, 2)
  assert.equal(m.teachers[1].rate, '50%')
  const monday = { ...fixture, today: '2026-09-07', lessons: [{ course: 1, day: '2026-09-07', version: 0 }] }
  assert.equal(measure(monday, 'club').rate, '0%')
  assert.equal(measure({ ...monday, today: '2026-09-06' }, 'club').rate, '—')
  const csv = report(m, '=TEST', '社团')
  assert.ok(csv.includes('合唱') && !csv.includes('剪纸') && csv.includes("'=TEST"))
})
const js = (
  await build({
    entryPoints: ['src/main.jsx'],
    external: ['*.webp'],
    outdir: 'dist',
    write: false,
    jsx: 'automatic',
    bundle: true,
    define: { 'process.env.NODE_ENV': '"production"' },
  })
).outputFiles.find((f) => f.path.endsWith('.js')).text

test('移动端页面操作与 Express、PostgreSQL 交互', async (t) => {
  const { db, browser } = await testApp()
  t.after(() => db.close())
  const api = browser(),
    errors = []
  async function post(path, b) {
    const res = await api(path, b)
    assert.equal(res.status, 200, res.data.error)
    return res.data
  }
  await post('login', { username: 'admin', password: 'xindu123321!' })
  await db.query("INSERT INTO terms(title,starts,ends,preview) VALUES('秋季',$1,$1,$2)", [
    today(),
    JSON.stringify({ sheets: 3, errors: [], warnings: [], clubs: 1, electives: 0 }),
  ])
  await db.exec(
    "INSERT INTO rooms VALUES(1,'一班',NULL); INSERT INTO courses(term,kind,name,grade,category,schedule,days,location) VALUES(1,'club','合唱',0,'艺术','周一下午','{1}','音乐厅')",
  )
  const add = (name, role, dual = false) =>
    post('manage', {
      action: 'add',
      name,
      username: name,
      role,
      dual,
      room: '一班',
      course: 1,
      password: '12345678',
    })
  await add('任课教师', 'teacher', true)
  await add('同学甲', 'student')
  await add('同学乙', 'student')
  await add('同学丙', 'student')
  const store = new Map()
  async function open(user, pass = '12345678', client = browser()) {
    const vc = new VirtualConsole()
    vc.on('jsdomError', (e) => errors.push(e))
    const dom = new JSDOM(fs.readFileSync('public/index.html', 'utf8'), {
      url: 'http://127.0.0.1:2020/',
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      virtualConsole: vc,
    })
    const w = dom.window,
      d = w.document
    t.after(() => w.close())
    Object.defineProperty(w, 'innerWidth', { value: 375 })
    w.scrollTo = () => {}
    w.fetch = async (path, opts) => {
      const r = await client(path.slice(5), opts?.body ? JSON.parse(opts.body) : undefined)
      return { ok: r.status === 200, status: r.status, json: async () => r.data }
    }
    Object.defineProperty(w, 'localStorage', {
      value: {
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, v) => store.set(k, v),
        removeItem: (k) => store.delete(k),
      },
    })
    const find = (sel) => d.querySelector(sel)
    const until = async (check) => {
      for (let i = 0; i < 150; i++) {
        if (errors.length) throw errors[0]
        if (check()) return
        await delay(12)
      }
      throw Error('等待页面超时 ' + String(check) + ' ' + d.body.textContent.slice(-240))
    }
    const has = (s) => until(() => d.body.textContent.includes(s))
    const button = (txt) =>
      Array.from(d.querySelectorAll('button')).find(
        (b) => (b.getAttribute('aria-label') === txt || b.textContent.includes(txt)) && !b.disabled,
      )
    const click = async (txt) => {
      await until(() => button(txt))
      button(txt).click()
      await delay(20)
    }
    const input = (name, v) => {
      const el = find('[name="' + name + '"]')
      el.value = v
      el.dispatchEvent(new w.Event('input', { bubbles: true }))
    }
    w.eval(js)
    if (user) {
      await until(() => find('input[name=username]'))
      assert.equal(find('.school .crest img').getAttribute('src'), './20_logo.png')
      input('username', user)
      input('password', pass)
      await click('登录')
    }
    await click('稍后修改')
    return { w, d, client, has, click, until, find }
  }
  let a = await open('任课教师')
  await a.has('同学乙')
  await a.click('同学乙出勤')
  await a.click('同学丙出勤')
  await a.click('同学甲 6 星')
  await a.has('本机草稿已存')
  a.w.close()
  a = await open(null, null, a.client)
  await a.has('1 出勤 · 2 缺勤')
  await a.click('提交评价')
  await a.has('已提交 · 3 项班主任待办')
  await a.click('班主任')
  await a.click('全选表扬')
  await a.click('确认已表扬')
  await a.has('已处理 1 项待办')
  const selectReason = async (name, reason) => {
    const el = a.find('select[aria-label="' + name + '的缺勤原因"]')
    el.value = reason
    el.dispatchEvent(new a.w.Event('change', { bubbles: true }))
    await delay(10)
    return el.closest('article').querySelector('button.soft')
  }
  const dropdown = a.find('select[aria-label="同学乙的缺勤原因"]')
  assert.equal(dropdown.value, '')
  assert.ok(dropdown.closest('article').querySelector('button.soft').disabled)
  for (const label of ['病假', '事假', '旷课', '学校统一活动', '其他']) {
    assert.ok([...dropdown.options].some((item) => item.value === label))
  }
  const sick = await selectReason('同学乙', '病假')
  assert.equal(sick.disabled, false)
  sick.click()
  await a.has('已处理 2')
  const other = await selectReason('同学丙', '其他')
  assert.ok(other.disabled)
  const detail = a.find('input[aria-label="同学丙的缺勤说明"]')
  assert.ok(detail.required)
  for (const text of ['   ', '临时参加家长会']) {
    const setter = Object.getOwnPropertyDescriptor(a.w.HTMLInputElement.prototype, 'value').set
    setter.call(detail, text)
    detail.dispatchEvent(new a.w.Event('input', { bubbles: true }))
    await delay(10)
    assert.equal(other.disabled, !text.trim())
  }
  other.click()
  await a.has('已处理 3')
  await a.click('已处理 3')
  await a.has('其他：临时参加家长会')
  await a.has('病假')
  await a.click('班级星尘')
  await a.has('学生星尘 · 3 人')
  assert.deepEqual(
    [...a.d.querySelectorAll('.dust-table tbody tr:first-child td')].map((cell) => cell.textContent),
    ['同学甲一班', '3', '3'],
  )
  await a.click('精彩瞬间')
  await a.has('查看各课程照片统计')
  a.w.close()
  // 另有六次六星记录，学生共积累 21 星尘。
  await db.exec(`WITH past AS (
    INSERT INTO lessons(course,day,version) SELECT 1,current_date-i,1 FROM generate_series(2,7) i RETURNING id
  ) INSERT INTO ratings(lesson,student,room,stars,for_student,for_head)
    SELECT past.id,a.id,'一班',6,'','' FROM past,accounts a WHERE a.name='同学甲'`)
  const st = await open('同学甲')
  await st.has('21 星尘')
  assert.ok(st.find('nav [aria-label="期末问卷"]').disabled)
  for (const location of ['.brand', '.top .mobile', '.student', '.account']) {
    assert.equal(st.find(location + ' .crest img').getAttribute('src'), './20_logo.png')
  }
  await st.click('星尘商城')
  await st.click('橘子猫')
  await st.click('兑换并使用')
  await st.has('头像已更新')
  await st.has('16 课程星尘')
  assert.ok(st.find('.account .mascot[aria-label="橘子猫"]'))
  assert.ok(st.find('.brand .crest img'))
  assert.ok(st.find('.top .mobile .crest img'))
  await st.click('校徽')
  await st.click('使用头像')
  await st.until(() => st.find('.account .crest img'))
  assert.ok(st.find('.shop .worn .crest img'))
  await st.has('16 课程星尘')
  await st.click('橘子猫')
  await st.click('使用头像')
  await st.until(() => st.find('.account .mascot'))
  await st.has('16 课程星尘')
  await st.click('实物礼品')
  await st.has('求实奖状')
  assert.ok(st.find('[aria-label="兑换笔记本"]').disabled)
  await st.click('兑换签字笔')
  await st.click('确认兑换')
  await st.has('待班主任发放')
  await st.has('1 课程星尘')
  await st.has('总计 21 星尘')
  await st.click('个人设置')
  for (const [label, key] of [
    ['梵高星空', 'starry'],
    ['浅绿色', 'mint'],
    ['白色', 'white'],
    ['紫罗兰', 'violet'],
  ]) {
    await st.click(label)
    await st.until(() => st.find('.shell').dataset.theme === key)
  }
  await st.click('关闭')
  await st.click('学期成长卡')
  await st.has('保存成长卡')
  a = await open(null, null, a.client)
  await a.click('班主任')
  await a.has('实物待发放 · 1')
  await a.click('登记发放')
  await a.click('确认已发放')
  await a.has('已记录发放')
  await a.click('班级星尘')
  await a.has('本学期已发放 · 1')
  assert.deepEqual(
    [...a.d.querySelectorAll('.dust-table tbody tr:first-child td')].map((cell) => cell.textContent),
    ['同学甲一班', '21', '1'],
  )
  a.w.close()
  // 当天只有选修课，管理层仍应默认查看社团。
  const weekday = new Date(today()).getUTCDay() || 7
  await db.query('UPDATE courses SET days=$1 WHERE id=1', [[(weekday % 7) + 1]])
  await db.query(
    `INSERT INTO courses(term,kind,name,grade,category,schedule,days,location)
     VALUES(1,'elective','绘画',1,'艺术','下午',$1,'美术室')`,
    [[weekday]],
  )
  const coTeacher = await add('合教老师', 'teacher')
  await db.query('INSERT INTO teaching(course,teacher) VALUES(2,$1)', [coTeacher.id])
  const selectedKind = (client) =>
    client.find('[aria-label="课程体系"] [aria-pressed="true"]').textContent
  async function checkRanking(client, title, count, course) {
    const panel = client.find('.dash-grid section')
    assert.equal(panel.querySelector('h2').textContent, title)
    assert.equal(panel.querySelector('small').textContent, count)
    for (const metric of ['评价率', '每节照片', '照片总数']) {
      const tab = [...panel.querySelectorAll('.seg button')].find((b) => b.textContent === metric)
      tab.click()
      await client.until(() => tab.getAttribute('aria-pressed') === 'true')
      assert.deepEqual([...panel.querySelectorAll('.bars span')].map((n) => n.textContent), [course])
      assert.doesNotMatch(panel.textContent, /任课教师|合教老师/)
    }
  }
  const mg = await open('苗禾')
  await mg.has('班主任跟进')
  assert.equal(selectedKind(mg), '社团')
  await checkRanking(mg, '社团评比', '1 个社团', '合唱')
  await mg.click('选修课')
  await checkRanking(mg, '选修课评比', '1 门选修课', '初一 · 绘画')
  await mg.click('刷新')
  assert.equal(selectedKind(mg), '选修课')
  await mg.click('社团')
  const principal = await open('张万祥')
  assert.equal(selectedKind(principal), '社团')
  principal.w.close()
  await mg.click('班主任督办')
  await mg.click('0 未处理')
  await mg.has('其他：临时参加家长会')
  await mg.has('病假')
  assert.equal(mg.find('dialog .task select'), null)
  await mg.click('关闭')
  await mg.click('全部课程')
  await mg.has('音乐厅')
  await mg.click('学期管理')
  await mg.has('开启新学期')
  await mg.click('期末问卷')
  await mg.click('开启问卷')
  await mg.has('正在收集反馈')
  await st.click('刷新')
  await st.until(() => !st.find('nav [aria-label="期末问卷"]').disabled)
  assert.equal(st.find('.shell').dataset.theme, 'violet')
  await st.click('我的课程')
  await st.click('期末问卷已开放')
  await st.click('开始填写')
  assert.ok(st.find('.questionnaire button[type=submit]').disabled)
  for (let i = 1; i <= 6; i++) await st.click('第' + i + '题 5 星')
  st.find('[name=suggestion]').value = '希望多练习合唱'
  st.find('[name=message]').value = '谢谢老师'
  await st.click('提交问卷')
  await st.has('感谢你的反馈')
  await st.has('已提交')
  await mg.click('刷新')
  await mg.has('已收回 1 / 3 份')
  await mg.has('希望多练习合唱')
  await mg.has('谢谢老师')
  assert.equal(mg.find('.score-line b').textContent, '5.0')
  await mg.click('关闭问卷')
  await mg.has('问卷未开放')
  await st.click('刷新')
  await st.has('本学期问卷暂未开放')
  await st.click('星尘商城')
  await st.click('实物礼品')
  await st.has('已发放')
  st.w.close()
  mg.w.close()
  const ad = await open('admin', 'xindu123321!')
  await ad.click('新增用户')
  await ad.has('确认新增用户')
  ad.w.close()
  assert.equal(errors.length, 0)
})
