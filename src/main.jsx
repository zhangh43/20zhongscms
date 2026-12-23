import { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutDashboard,
  BookOpen,
  Images,
  CalendarRange,
  SquareCheckBig,
  UsersRound,
  UserRound,
  ChevronRight,
  ArrowRight,
  ArrowRightLeft,
  LogOut,
  Settings2,
  Store,
  IdCard,
  RefreshCw,
  ClipboardList,
  Sparkles,
  Check,
} from 'lucide-react'
import { themes } from '../shared/catalog'
import { AppContext, useApp, roleNames, Crest, api, Notice, Password, Sheet } from './ui'
import { Admin } from './admin'
import { Teacher } from './teacher'
import { Leader, Album } from './leader'
import { Head, ClassDust } from './head'
import { Survey } from './survey'
import { Student, Avatar } from './student'
import './main.css'
import './activities.css'

const nav = {
  principal: ['overview', 'courses', 'tasks', 'photos', 'survey', 'term'],
  admin: ['users'],
  teacher: ['teach', 'photos'],
  head: ['follow', 'photos', 'dust'],
  student: ['mine', 'photos', 'growth', 'store', 'survey'],
}
nav.director = nav.principal
const pages = {
  overview: ['概览', LayoutDashboard, '学期概览'],
  courses: ['课程', BookOpen, '全部课程'],
  tasks: ['督办', SquareCheckBig, '班主任督办'],
  photos: ['瞬间', Images, '精彩瞬间'],
  term: ['学期', CalendarRange, '学期管理'],
  teach: ['课堂', BookOpen, '我的课堂'],
  follow: ['待办', SquareCheckBig, '班级待办'],
  mine: ['课程', BookOpen, '我的课程'],
  store: ['商城', Store, '星尘商城'],
  growth: ['成长', IdCard, '学期成长卡'],
  survey: ['问卷', ClipboardList, '期末问卷'],
  dust: ['星尘', Sparkles, '班级星尘'],
  users: ['用户', UsersRound, '用户管理'],
}

function initialKind({ role, tasks, courses, today }) {
  if (role === 'director' || role === 'principal') return 'club'
  if (role === 'head') return tasks.find((t) => !t.closed)?.system || 'club'
  const weekday = new Date(today).getUTCDay() || 7
  const pick = courses.find((c) => c.days?.includes(weekday)) || courses[0]
  return pick?.kind || 'club'
}

function Login({ enter, initial }) {
  const [error, setError] = useState(initial),
    [busy, setBusy] = useState(false),
    [help, setHelp] = useState(false)
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await api('login', Object.fromEntries(new FormData(e.target)))
      await enter()
      setBusy(false)
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <main className="login">
      <div className="login-wrap">
        <div className="campus">
          <div>
            <h1>新都课堂</h1>
            <p>社团与选修课管理系统</p>
          </div>
        </div>
        <section className="access">
          <div className="school row">
            <Crest />
            <div>
              北京市第二十中学新都校区<small>勤奋 · 求实 · 向上</small>
            </div>
          </div>
          <form onSubmit={submit}>
            <h2>欢迎登录</h2>
            <label>用户名</label>
            <div className="input">
              <UserRound />
              <input
                required
                autoComplete="username"
                aria-label="用户名"
                name="username"
                placeholder="请输入用户名"
              />
            </div>
            <div className="row spread">
              <label>密码</label>
              <button className="link" type="button" onClick={() => setHelp(true)}>
                忘记密码？
              </button>
            </div>
            <Password />
            <Notice>{error || initial}</Notice>
            <button className="primary full enter" disabled={busy}>
              {busy ? '正在登录…' : '登录'}
              <ArrowRight size={20} />
            </button>
          </form>
        </section>
      </div>
      {help && (
        <Sheet title="找回密码" close={() => setHelp(false)}>
          <p>请联系学校系统管理员重置密码。学生可请班主任协助。登录后，在个人设置里修改密码。</p>
        </Sheet>
      )}
    </main>
  )
}
function ThemePicker() {
  const { s, changeTheme } = useApp()
  const [busy, wait] = useState(false),
    [error, fail] = useState('')
  async function pick(theme) {
    wait(true)
    fail('')
    try {
      const result = await api('theme', { theme })
      changeTheme(result.theme)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="theme-picker stack tight">
      <div className="row spread">
        <h3>背景主题</h3>
        <small>{busy ? '保存中…' : '按账号保存'}</small>
      </div>
      <div className="swatches">
        {Object.entries(themes).map(([key, name]) => {
          const active = (s.user.theme || 'white') === key
          return (
            <button key={key} disabled={busy} aria-pressed={active} onClick={() => pick(key)}>
              <span className={'swatch ' + key}>{active && <Check size={17} />}</span>
              {name}
            </button>
          )
        })}
      </div>
      <Notice>{error}</Notice>
    </section>
  )
}
function Settings({ close, first, logout }) {
  const { s, reload, notify } = useApp()
  const [err, set] = useState(''),
    [busy, wait] = useState(false)
  async function submit(e) {
    e.preventDefault()
    const { original, password, confirm } = Object.fromEntries(new FormData(e.target))
    if (password !== confirm) return set('两次输入的新密码不一致')
    wait(true)
    try {
      await api('password', { original, password })
      await reload()
      notify('密码已修改，其他设备已退出')
      close()
    } catch (e) {
      set(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <Sheet title={first ? '首次登录，请修改密码' : '个人设置'} close={close}>
      <div className="row profile">
        <Avatar id={s.user.avatar} />
        <div>
          <b>
            {s.user.name} · {roleNames[s.role]}
          </b>
          <small>用户名 {s.user.username}</small>
        </div>
      </div>
      {!first && <ThemePicker />}
      <form onSubmit={submit} className="stack">
        {!first && <h3>修改密码</h3>}
        <p className="hint">密码至少 8 位，可以使用纯数字。</p>
        <Password name="original" placeholder="原密码" />
        <Password auto="new-password" placeholder="新密码" />
        <Password auto="new-password" name="confirm" placeholder="再次输入新密码" />
        <Notice>{err}</Notice>
        <button className="primary" disabled={busy}>
          保存新密码
        </button>
      </form>
      {first ? (
        <button className="link full" onClick={close}>
          稍后修改
        </button>
      ) : (
        <button className="danger full" onClick={logout}>
          <LogOut size={17} />
          退出登录
        </button>
      )}
    </Sheet>
  )
}

function App() {
  const [s, set] = useState(),
    [page, go] = useState(''),
    [kind, setKind] = useState('club'),
    [settings, open] = useState(''),
    [message, say] = useState(''),
    [failure, fail] = useState('')
  const timer = useRef(),
    seq = useRef(0)
  function notify(text) {
    clearTimeout(timer.current)
    say(text)
    timer.current = setTimeout(() => say(''), 3500)
  }
  function navigate(next) {
    if (next === 'survey' && leader) reload(false, true)
    go(next)
    window.scrollTo(0, 0)
  }
  async function load({
    view = '',
    term = '',
    album = '',
    fresh = false,
    quiet = false,
    report = page === 'survey',
  } = {}) {
    const id = ++seq.current
    try {
      const result = await api(
        'state?' + new URLSearchParams({ view, term, album, report: report ? '1' : '0' }),
      )
      if (id !== seq.current) return
      if (fresh) {
        go(nav[result.role][0])
        setKind(initialKind(result))
        if (result.user.initial && !s) open('first')
      }
      set(result)
      fail('')
    } catch (e) {
      if (id !== seq.current) return
      if (e.status === 401) {
        set(null)
        open('')
        return
      }
      if (!quiet) {
        if (!s) {
          set(null)
          fail(e.message)
        } else notify(e.message)
      }
    }
  }
  const reload = (quiet = false, report = page === 'survey') =>
    load({
      view: s.role,
      term: s.term?.active ? '' : s.term?.id || '',
      album: s.albumTerm && !s.albumTerm.active ? s.albumTerm.id : '',
      quiet,
      report,
    })
  useEffect(() => {
    load({ fresh: true })
  }, [])
  useEffect(() => {
    if (!s || !['principal', 'director', 'head', 'student'].includes(s.role) || page === 'term') return
    const refresh = () => {
      if (!document.hidden && !document.querySelector('dialog[open]')) reload(true)
    }
    const id = setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(id)
      window.removeEventListener('focus', refresh)
    }
  }, [s, page])
  async function logout() {
    try {
      await api('logout', {})
      seq.current++
      set(null)
      open('')
      say('')
    } catch (e) {
      notify(e.message)
    }
  }
  if (s === undefined) return <div className="empty">正在打开新都课堂…</div>
  if (!s) return <Login initial={failure} enter={() => load({ fresh: true })} />
  const { role, user } = s
  const showSettings = () => open('normal')
  const leader = role === 'principal' || role === 'director'
  const headAlbum = role === 'head' && page === 'photos'
  const displayedTerm = headAlbum ? s.albumTerm : s.term
  function changeTheme(theme) {
    set((prev) => (prev?.user.id === user.id ? { ...prev, user: { ...prev.user, theme } } : prev))
  }
  const other = role === 'head' ? 'teacher' : 'head'
  const switcher = user.dual && (
    <button className="small link" onClick={() => load({ view: other, fresh: true })}>
      <ArrowRightLeft size={16} />
      {roleNames[other]}
    </button>
  )
  return (
    <AppContext.Provider
      value={{ s, kind, setKind, go: navigate, page, reload, notify, load, changeTheme }}
    >
      <div className={'shell ' + kind} data-theme={user.theme || 'white'}>
        <aside>
          <div className="brand row">
            <Crest />
            新都课堂
          </div>
          <nav>
            {nav[role].map((k) => {
              const [label, Icon, full] = pages[k]
              return (
                <button
                  key={k}
                  aria-label={full}
                  disabled={role === 'student' && k === 'survey' && !s.term?.survey_open}
                  className={page === k ? 'selected' : ''}
                  onClick={() => navigate(k)}
                >
                  <Icon />
                  <span className="mobile">{label}</span>
                  <span className="desktop">{full}</span>
                </button>
              )
            })}
            {!leader && (
              <button className="mobile" onClick={showSettings}>
                <Settings2 />
                我的
              </button>
            )}
          </nav>
          <div className="side-bottom">
            <p>北京市第二十中学新都校区</p>
            <button onClick={showSettings} className="row profile">
              <Avatar id={user.avatar} />
              <div className="grow">
                <b>{user.name}</b>
                <small>{roleNames[role]}</small>
              </div>
              <Settings2 size={18} />
            </button>
          </div>
        </aside>
        <main className="desk">
          <header className="top row spread">
            <div className="row">
              <span className="mobile">
                <Crest />
                新都课堂
              </span>
              <span className="desktop">{displayedTerm?.title || '北京市第二十中学新都校区'}</span>
            </div>
            <div className="row">
              {switcher}
              <button className="icon" aria-label="刷新" onClick={() => reload()}>
                <RefreshCw size={17} />
              </button>
              <button className="row account" aria-label="个人设置" onClick={showSettings}>
                <Avatar id={user.avatar} />
                {user.name}
                {leader ? <Settings2 size={16} /> : <ChevronRight size={15} />}
              </button>
            </div>
          </header>
          <div className="row spread headline">
            <h1>{pages[page]?.[2]}</h1>
            {(leader || headAlbum) && s.terms.length > 0 ? (
              <select
                aria-label="切换学期"
                value={displayedTerm?.id}
                onChange={(e) =>
                  load(headAlbum ? { view: 'head', album: e.target.value } : { term: e.target.value })
                }
              >
                {s.terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                    {t.active ? '' : '（历史）'}
                  </option>
                ))}
              </select>
            ) : (
              <span className="sub">{roleNames[role]}</span>
            )}
          </div>
          <div className="workspace" key={role + '-' + displayedTerm?.id + '-' + page}>
            {page === 'photos' ? (
              <Album />
            ) : page === 'survey' ? (
              <Survey />
            ) : page === 'dust' ? (
              <ClassDust />
            ) : leader ? (
              <Leader />
            ) : role === 'admin' ? (
              <Admin />
            ) : role === 'teacher' ? (
              <Teacher />
            ) : role === 'head' ? (
              <Head />
            ) : (
              <Student />
            )}
          </div>
        </main>
        {settings && <Settings close={() => open('')} first={settings === 'first'} logout={logout} />}
        {message && (
          <div role="status" className="toast">
            {message}
          </div>
        )}
      </div>
    </AppContext.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
