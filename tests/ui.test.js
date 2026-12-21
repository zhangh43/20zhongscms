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
  assert.equal(m.rate, '50%')
  assert.equal(m.avg, '0.5')
  assert.equal(m.teachers.length, 2)
  assert.equal(m.teachers[1].rate, '50%')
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
  a.w.close()
  const st = await open('同学甲')
  await st.has('6 星尘')
  for (const location of ['.brand', '.top .mobile', '.student', '.account']) {
    assert.equal(st.find(location + ' .crest img').getAttribute('src'), './20_logo.png')
  }
  await st.click('星尘商城')
  await st.click('橘子猫')
  await st.click('兑换并使用')
  await st.has('头像已更新')
  await st.has('1 课程星尘')
  assert.ok(st.find('.account .mascot[aria-label="橘子猫"]'))
  assert.ok(st.find('.brand .crest img'))
  assert.ok(st.find('.top .mobile .crest img'))
  await st.click('校徽')
  await st.click('使用头像')
  await st.until(() => st.find('.account .crest img'))
  assert.ok(st.find('.shop .worn .crest img'))
  await st.has('1 课程星尘')
  await st.click('橘子猫')
  await st.click('使用头像')
  await st.until(() => st.find('.account .mascot'))
  await st.has('1 课程星尘')
  await st.click('学期成长卡')
  await st.has('保存成长卡')
  st.w.close()
  const mg = await open('苗禾')
  await mg.has('班主任跟进')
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
  mg.w.close()
  const ad = await open('admin', 'xindu123321!')
  await ad.click('新增用户')
  await ad.has('确认新增用户')
  ad.w.close()
  assert.equal(errors.length, 0)
})
