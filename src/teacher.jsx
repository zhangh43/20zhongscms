import { useState, useRef } from 'react'
import { Camera, ImagePlus, MessageCircle, Star, ChevronDown, Undo2 } from 'lucide-react'
import {
  useApp,
  api,
  Toggle,
  Empty,
  Sheet,
  CourseIcon,
  Notice,
  SearchBox,
  Photos,
  fileData,
  className,
  Course,
} from './ui'

export function Teacher() {
  const { s, kind } = useApp()
  const [selected, pick] = useState(null),
    [choose, open] = useState(false)
  const [date, setDate] = useState(
    s.term && s.today > s.term.ends
      ? s.term.ends
      : s.term && s.today < s.term.starts
        ? s.term.starts
        : s.today,
  )
  const options = s.courses.filter((c) => c.kind === kind)
  const weekday = new Date(date).getUTCDay() || 7
  const c =
    options.find((c) => c.id === selected) || options.find((c) => c.days.includes(weekday)) || options[0]
  const lesson = s.lessons.find((l) => l.course === c?.id && l.day === date)
  return (
    <div className="stack">
      <div className="row spread wrap">
        <Toggle />
        {s.term && (
          <input
            className="date"
            type="date"
            aria-label="课堂日期"
            value={date}
            min={s.term.starts}
            max={s.term.ends < s.today ? s.term.ends : s.today}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value)
            }}
          />
        )}
      </div>
      {!c ? (
        <Empty text="当前类别没有任课" />
      ) : (
        <>
          <button className="panel row course-head" onClick={() => open(true)}>
            <CourseIcon course={c} />
            <div className="grow">
              <h2>{className(c)}</h2>
              <small>
                {c.schedule} · {c.location} · {c.size} 人
              </small>
            </div>
            <span className="link">
              换课 <ChevronDown size={15} />
            </span>
          </button>
          {!c.days.includes(weekday) && (
            <small>所选日期在常规课表外。提交后计入实际课次，不计入计划内评价率。</small>
          )}
          {choose && (
            <Sheet title="选择课程" close={() => open(false)}>
              <div className="stack">
                {options.map((v) => (
                  <Course
                    course={v}
                    key={v.id}
                    click={() => {
                      pick(v.id)
                      open(false)
                    }}
                  />
                ))}
              </div>
            </Sheet>
          )}
          <Roll
            key={[c.id, date, lesson?.version || 0].join('/')}
            course={c}
            day={date}
            lesson={lesson}
          />
        </>
      )}
    </div>
  )
}
function Roll({ course, day, lesson }) {
  const { s, reload, notify } = useApp()
  const version = lesson?.version || 0
  const key = ['xindu', s.user.id, course.id, day, version].join('.')
  const roster = s.roster.filter((a) => a.course === course.id)
  const original = Object.fromEntries(
    roster.map((a) => {
      const old = s.ratings.find((r) => r.lesson === lesson?.id && r.student === a.student)
      return [a.student, old || { student: a.student, stars: 5, for_student: '', for_head: '' }]
    }),
  )
  function recover() {
    try {
      return JSON.parse(localStorage.getItem(key))
    } catch {
      return null
    }
  }
  const [draft, save] = useState(recover),
    [editing, edit] = useState(!version || !!draft)
  const [note, setNote] = useState(null),
    [search, setSearch] = useState(''),
    [busy, wait] = useState(''),
    [error, setError] = useState('')
  const [only, filter] = useState(false)
  const rows = draft ? { ...original, ...draft } : original
  const gallery = useRef(),
    camera = useRef()
  const pics = s.photos.filter((p) => p.lesson === lesson?.id)
  const absent = roster.filter((a) => !rows[a.student].stars).length
  const total = roster.filter((a) => rows[a.student].stars <= 3 || rows[a.student].stars === 6).length
  const matches = roster.filter(
    (a) => [a.name, a.room].join('').includes(search.trim()) && (!only || rows[a.student].stars !== 5),
  )
  function change(student, body) {
    const next = { ...draft, [student]: { ...rows[student], ...body } }
    save(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      setError('本机无法保存草稿，请及时提交')
    }
  }
  function clear() {
    save(null)
    edit(!version)
    setError('')
    try {
      localStorage.removeItem(key)
    } catch {}
  }
  async function submit() {
    if (busy) return
    wait('正在提交')
    setError('')
    try {
      const result = await api('lesson', {
        course: course.id,
        day,
        version,
        rows: roster.map((a) => rows[a.student]),
      })
      clear()
      edit(false)
      await reload()
      notify('已提交 · ' + result.tasks + ' 项班主任待办')
    } catch (e) {
      setError(e.message)
    } finally {
      wait('')
    }
  }
  async function upload(e) {
    const files = Array.from(e.target.files)
    e.target.value = ''
    let i = 0
    setError('')
    try {
      for (const f of files) {
        wait('正在上传 ' + (i + 1) + ' / ' + files.length)
        if (f.size > 12 * 1024 ** 2) throw Error('单张照片不能超过 12 MB')
        await api('upload', { course: course.id, day, data: await fileData(f) })
        i++
      }
      if (i) notify('已上传 ' + i + ' 张照片')
    } catch (e) {
      setError('已上传 ' + i + ' 张，' + e.message)
    } finally {
      if (i) await reload()
      wait('')
    }
  }
  return (
    <>
      <section className="panel camera">
        <div className="row spread">
          <b>精彩瞬间 · {pics.length}</b>
          <div className="row tight">
            <button className="soft" disabled={!!busy} onClick={() => gallery.current.click()}>
              <ImagePlus />
              相册
            </button>
            <button className="soft" disabled={!!busy} onClick={() => camera.current.click()}>
              <Camera />
              拍照
            </button>
          </div>
        </div>
        <input
          type="file"
          hidden
          multiple
          ref={gallery}
          accept="image/jpeg,image/png,image/webp"
          onChange={upload}
        />
        <input
          type="file"
          hidden
          ref={camera}
          accept="image/*"
          capture="environment"
          onChange={upload}
        />
        <Photos list={pics} empty={false} />
      </section>
      <div className="row spread wrap">
        <h2>考勤与评价</h2>
        {version && !editing ? (
          <span className="success">{lesson.author} 已提交</span>
        ) : draft ? (
          <button className="link" onClick={clear}>
            <Undo2 size={15} />
            撤销本机草稿
          </button>
        ) : (
          <small>默认出勤 · 5 星</small>
        )}
      </div>
      {!roster.length ? (
        <Empty text="本课程尚未导入名单" />
      ) : (
        <>
          <div className="row tight">
            <SearchBox placeholder="查找学生或班级" value={search} set={setSearch} />
            <button className={only ? 'soft' : 'plain'} onClick={() => filter(!only)}>
              仅看调整
            </button>
          </div>
          <section className="panel list roll">
            {matches.map((a) => {
              const r = rows[a.student],
                disabled = !editing || !!busy
              return (
                <div className={'pupil ' + (!r.stars ? 'away' : '')} key={a.student}>
                  <div className="person">
                    <b>{a.name}</b>
                    <small>{a.room}</small>
                  </div>
                  <button
                    className="attendance"
                    disabled={disabled}
                    aria-label={a.name + (r.stars ? '出勤' : '缺勤')}
                    onClick={() => change(a.student, { stars: r.stars ? 0 : 5 })}
                  >
                    {r.stars ? '出勤' : '缺勤'}
                  </button>
                  <div className="stars">
                    {r.stars ? (
                      [1, 2, 3, 4, 5, 6].map((n) => (
                        <button
                          key={n}
                          disabled={disabled}
                          aria-label={a.name + ' ' + n + ' 星'}
                          className={r.stars >= n ? 'lit' : ''}
                          onClick={() => change(a.student, { stars: n })}
                        >
                          <Star />
                        </button>
                      ))
                    ) : (
                      <small>缺勤不评分</small>
                    )}
                  </div>
                  <button
                    aria-label={a.name + ' 留言'}
                    onClick={() => setNote(a)}
                    className={'icon ' + (r.for_head || r.for_student ? 'selected' : '')}
                  >
                    <MessageCircle size={19} />
                  </button>
                </div>
              )
            })}
            {!matches.length && <Empty text="没有符合条件的学生" />}
          </section>
          {note && (
            <Sheet title={note.name + ' · 课堂留言'} close={() => setNote(null)}>
              <div className="stack">
                {['for_head', 'for_student'].map((k) => (
                  <label key={k}>
                    {k === 'for_head' ? '给班主任' : '给学生'}
                    <textarea
                      disabled={!editing}
                      maxLength={300}
                      value={rows[note.student][k]}
                      onChange={(e) => change(note.student, { [k]: e.target.value })}
                      placeholder="选填，最多 300 字"
                    />
                  </label>
                ))}
                <button className="primary" onClick={() => setNote(null)}>
                  完成
                </button>
              </div>
            </Sheet>
          )}
        </>
      )}
      <div className="submitbar">
        <Notice>{error}</Notice>
        <div className="row spread">
          <div>
            <b>
              {roster.length - absent} 出勤 · {absent} 缺勤
            </b>
            <small>
              {total} 项待办{draft ? ' · 本机草稿已存' : ''}
            </small>
          </div>
          <button
            className="primary"
            disabled={!roster.length || !!busy}
            onClick={editing ? submit : () => edit(true)}
          >
            {busy || (!editing ? '更正评价' : version ? '提交更正' : '提交评价')}
          </button>
        </div>
      </div>
    </>
  )
}
