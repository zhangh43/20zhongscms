import { useContext, createContext, useState, useRef, useEffect } from 'react'
import {
  X,
  Search,
  Inbox,
  Palette,
  Trophy,
  FlaskConical,
  BookOpen,
  Leaf,
  MicVocal,
  Music,
  CodeXml,
  CloudSun,
  Drama,
  Orbit,
  Volleyball,
  Brush,
  Scissors,
  Check,
  Camera,
  ChevronRight,
  UsersRound,
  Clock3,
  MapPin,
  CircleAlert,
  Eye,
  EyeOff,
  LockKeyhole,
} from 'lucide-react'

export const AppContext = createContext(null)
export const useApp = () => useContext(AppContext)
export const roleNames = {
  principal: '校长',
  director: '教导主任',
  admin: '系统管理员',
  teacher: '社团老师',
  head: '班主任',
  student: '学生',
}
export const kinds = { club: '社团', elective: '选修课' }
export const labels = { absence: '核实缺勤', low: '沟通改进', praise: '线下表扬' }
export const className = (c) => (c.grade ? '初' + '〇一二三'[c.grade] + ' · ' : '') + c.name
export const staff = (c) => c.staff?.map((a) => a.name).join('、') || '待分配'
export const fmt = (s) => s?.slice(5).replace('-', '/')
export const fileData = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = () => reject(Error('读取文件失败'))
    reader.readAsDataURL(file)
  })
export async function api(path, body) {
  const r = await fetch(
    '/api/' + path,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {},
  )
  const out = await r.json().catch(() => ({ error: '无法读取响应' }))
  if (!r.ok) throw Object.assign(Error(out.error), { status: r.status })
  return out
}
export function download(href, name) {
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.click()
}
export function Crest() {
  return (
    <span className="crest">
      <img src="./20_logo.png" alt="北京市第二十中学校徽" />
    </span>
  )
}
export function Password({ name = 'password', placeholder = '请输入密码', auto = 'current-password' }) {
  const [show, set] = useState(false)
  return (
    <div className="input">
      <LockKeyhole />
      <input
        name={name}
        type={show ? 'text' : 'password'}
        autoComplete={auto}
        placeholder={placeholder}
        aria-label={placeholder}
        minLength="8"
        required
      />
      <button
        type="button"
        className="icon"
        aria-label={show ? '隐藏密码' : '显示密码'}
        onClick={() => set(!show)}
      >
        {show ? <EyeOff /> : <Eye />}
      </button>
    </div>
  )
}
export function Sheet({ title, close, children, wide = false }) {
  const ref = useRef()
  useEffect(() => {
    const modal = ref.current
    if (modal.showModal) modal.showModal()
    else modal.setAttribute('open', '')
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      modal.close?.()
      document.body.style.overflow = old
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section>
        <header className="row spread">
          <h2>{title}</h2>
          <button className="icon circle" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  )
}
export function Notice({ children }) {
  return children ? (
    <p className="notice" role="alert">
      <CircleAlert size={17} />
      {children}
    </p>
  ) : null
}
export function Empty({ text = '暂无记录', Icon = Inbox, children }) {
  return (
    <section className="empty">
      <Icon size={33} />
      <h3>{text}</h3>
      {children}
    </section>
  )
}
export function Seg({ options, value, onChange, label }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {Object.entries(options).map(([k, v]) => (
        <button key={k} aria-pressed={k === value} onClick={() => onChange(k)}>
          {v}
        </button>
      ))}
    </div>
  )
}
export function Toggle() {
  const { kind, setKind, s, page } = useApp()
  const options =
    s.role === 'head' && page === 'follow'
      ? Object.fromEntries(
          Object.entries(kinds).map(([key, label]) => {
            const open = s.tasks.filter((t) => t.system === key && !t.closed).length
            return [key, label + (open ? ' ' + open : '')]
          }),
        )
      : kinds
  return <Seg label="课程体系" options={options} value={kind} onChange={setKind} />
}
export function SearchBox({ value, set, placeholder = '搜索课程或教师' }) {
  return (
    <div className="input search">
      <Search />
      <input
        aria-label={placeholder}
        value={value}
        placeholder={placeholder}
        onChange={(e) => set(e.target.value)}
      />
      {value && (
        <button className="icon" aria-label="清除" onClick={() => set('')}>
          <X />
        </button>
      )}
    </div>
  )
}
export function CourseIcon({ course: c }) {
  const tags = [
    [/合唱/, MicVocal],
    [/古筝|舞/, Music],
    [/Python|编程|AI/, CodeXml],
    [/气象/, CloudSun],
    [/天文/, Orbit],
    [/戏剧/, Drama],
    [/排球|足球|篮球/, Volleyball],
    [/剪纸/, Scissors],
    [/画|书法/, Brush],
  ]
  const Icon =
    tags.find(([re]) => re.test(c.name))?.[1] ||
    { 艺术: Palette, 体育: Trophy, 科技: FlaskConical, 人文: BookOpen, 生活: Leaf }[c.category] ||
    BookOpen
  return (
    <span className={'course-icon cat' + c.category}>
      <Icon />
    </span>
  )
}
export function Course({ course: c, click, children }) {
  return (
    <button className="panel course" onClick={click}>
      <div className="row">
        <CourseIcon course={c} />
        <div className="grow">
          <h3>{className(c)}</h3>
          <small>{staff(c)}</small>
        </div>
        <ChevronRight className="muted" size={18} />
      </div>
      <div className="meta">
        <span>
          <Clock3 />
          {c.schedule || '时间待定'}
        </span>
        <span>
          <MapPin />
          {c.location || '地点待定'}
        </span>
        <span>
          <UsersRound />
          {c.size} 人
        </span>
      </div>
      {children}
    </button>
  )
}
export function Photos({ list, empty = true }) {
  const [zoom, set] = useState(null)
  const { s } = useApp()
  const name = (p) => s.courses.find((c) => c.id === p.course)?.name
  if (!list.length) return empty ? <Empty text="暂无精彩瞬间" Icon={Camera} /> : null
  return (
    <div className="photos">
      {list.map((p) => (
        <button key={p.id} onClick={() => set(p)}>
          <img alt={name(p) + ' ' + p.day} loading="lazy" src={'/api/photos/' + p.id + '?thumb=1'} />
          <span>
            {name(p)} · {fmt(p.day)}
          </span>
        </button>
      ))}
      {zoom && (
        <Sheet wide title={name(zoom) + ' · ' + zoom.day} close={() => set(null)}>
          <img className="zoom" src={'/api/photos/' + zoom.id} alt="课堂照片" />
        </Sheet>
      )}
    </div>
  )
}
export function Summary({ items }) {
  return (
    <div className="summary">
      {items.map(([label, value, click, Icon]) => (
        <button className="panel metric" key={label} onClick={click} disabled={!click}>
          <span className="row">
            {Icon && <Icon size={18} />}
            {label}
            {click && <ChevronRight size={15} />}
          </span>
          <strong>{value}</strong>
        </button>
      ))}
    </div>
  )
}
export function Chips({ list, value, set }) {
  return (
    <div className="chips">
      {list.map((k) => (
        <button key={k} className={value === k ? 'active' : ''} onClick={() => set(k)}>
          {value === k && <Check size={14} />}
          {k}
        </button>
      ))}
    </div>
  )
}
