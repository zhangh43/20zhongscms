import { useState } from 'react'
import { CheckCircle2, ChevronRight, ClipboardList, Star } from 'lucide-react'
import { api, useApp, Empty, Toggle, Sheet, Notice, CourseIcon, kinds, className, staff } from './ui'
import { average, percent } from './stats'
import { questions, comments } from '../shared/catalog'

export function Survey() {
  const { s } = useApp()
  if (!s.term) return <Empty text="学期尚未开启" />
  if (s.role === 'student')
    return s.term.survey_open ? <StudentSurvey /> : <Empty text="本学期问卷暂未开放" />
  if (!s.surveyLoaded) return <Empty text="正在加载问卷…" Icon={ClipboardList} />
  return <SurveyReport />
}

function StudentSurvey() {
  const { s, notify, reload } = useApp()
  const [course, choose] = useState(null)
  const answered = new Set(s.answers.map((a) => a.course))
  const pending = s.courses.filter((c) => !answered.has(c.id))
  if (!s.courses.length) return <Empty text="本学期暂无已报名课程" />
  return (
    <div className="stack roomy">
      <div className="panel survey-summary">
        <div className="row spread">
          <h2>{pending.length ? '听听你的课堂体验' : '感谢你的反馈'}</h2>
          <b>
            {answered.size} / {s.courses.length}
          </b>
        </div>
        <progress value={answered.size} max={s.courses.length} />
        <small>每门课填写一次，含 6 道星级题和 2 道选答题。提交后无法修改。</small>
      </div>
      {Object.entries(kinds).map(([k, label]) => {
        const courses = s.courses.filter((c) => c.kind === k)
        return (
          courses.length > 0 && (
            <section className="stack" key={k}>
              <h3>{label}</h3>
              {courses.map((c) => {
                const done = answered.has(c.id)
                return (
                  <button
                    key={c.id}
                    className="row panel left survey-item"
                    disabled={done}
                    onClick={() => choose(c)}
                  >
                    <CourseIcon course={c} />
                    <div className="grow">
                      <h3>{className(c)}</h3>
                      <small>{staff(c)}</small>
                    </div>
                    <span className="row tight">
                      {done ? (
                        <>
                          已提交
                          <CheckCircle2 size={17} />
                        </>
                      ) : (
                        <>
                          开始填写
                          <ChevronRight size={17} />
                        </>
                      )}
                    </span>
                  </button>
                )
              })}
            </section>
          )
        )
      })}
      {course && (
        <Questionnaire
          course={course}
          close={() => choose(null)}
          success={async () => {
            choose(null)
            await reload()
            notify('问卷已提交，感谢你的反馈')
          }}
        />
      )}
    </div>
  )
}

function Questionnaire({ course, close, success }) {
  const [scores, set] = useState(questions.map(() => 0)),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  const count = scores.filter(Boolean).length
  async function submit(e) {
    e.preventDefault()
    if (busy || scores.includes(0)) return
    wait(true)
    fail('')
    try {
      await api('answer', {
        ...Object.fromEntries(new FormData(e.currentTarget)),
        course: course.id,
        scores,
      })
      await success()
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <Sheet title={className(course) + ' · 期末问卷'} close={() => !busy && close()}>
      <form className="stack questionnaire" onSubmit={submit}>
        <div>
          <div className="row spread">
            <b>请按真实感受点亮星星</b>
            <small>已评 {count} / 6</small>
          </div>
          <small>1 星非常不同意，3 星一般，5 星非常同意</small>
        </div>
        {questions.map((q, i) => (
          <div key={q} role="group" aria-label={q} className="question">
            <b>
              {i + 1}. {q}
            </b>
            <div className="survey-stars">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  type="button"
                  key={n}
                  aria-label={`第${i + 1}题 ${n} 星`}
                  aria-pressed={scores[i] === n}
                  disabled={busy}
                  onClick={() => set(scores.map((v, j) => (j === i ? n : v)))}
                >
                  <Star size={27} className={scores[i] >= n ? 'lit' : ''} />
                </button>
              ))}
              <small>{scores[i] ? scores[i] + ' 星' : '未评'}</small>
            </div>
          </div>
        ))}
        {Object.entries(comments).map(([key, label], i) => (
          <label key={key}>
            {i + 7}. {label} <small>选填</small>
            <textarea name={key} maxLength={500} rows={3} placeholder="最多 500 字" disabled={busy} />
          </label>
        ))}
        <small>管理层可查看反馈，结果页面不显示你的姓名。请勿填写个人联系方式。</small>
        <Notice>{error}</Notice>
        <button type="submit" className="primary" disabled={busy || count !== 6}>
          {busy ? '正在提交…' : count === 6 ? '提交问卷' : '还有 ' + (6 - count) + ' 道题未评分'}
        </button>
      </form>
    </Sheet>
  )
}

function SurveyReport() {
  const { s, kind, notify, reload } = useApp()
  const [filter, select] = useState(''),
    [busy, wait] = useState(false),
    [err, fail] = useState('')
  const { term } = s
  const open = term.active && term.survey_open
  async function toggle() {
    wait(true)
    fail('')
    try {
      await api('survey', { term: term.id, open: !open })
      await reload()
      notify(open ? '问卷已关闭，已有答卷保留' : '已向本学期所有选课学生开放问卷')
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  const courses = s.courses.filter((c) => c.kind === kind)
  const active = courses.find((c) => c.id === +filter)
  const list = active ? [active] : courses
  const ids = new Set(list.map((c) => c.id))
  const answers = s.answers.filter((a) => ids.has(a.course))
  const total = list.reduce((n, c) => n + c.size, 0)
  const courseName = new Map(courses.map((c) => [c.id, className(c)]))
  return (
    <div className="stack roomy">
      <section className="panel stack">
        <div className="row spread">
          <div className="row tight">
            <ClipboardList color="var(--accent)" size={23} />
            <div>
              <h3>{!term.active ? '历史问卷' : open ? '正在收集反馈' : '问卷未开放'}</h3>
              <small>{term.title}</small>
            </div>
          </div>
          {term.active && (
            <button className={open ? 'plain' : 'primary'} onClick={toggle} disabled={busy}>
              {open ? '关闭问卷' : '开启问卷'}
            </button>
          )}
        </div>
        {term.active && (
          <small>
            同时面向社团与选修课开放。每人每门课可填一次，关闭后保留答卷，重新开启可继续收集。
          </small>
        )}
        <Notice>{err}</Notice>
      </section>
      <div className="row spread wrap">
        <Toggle />
        <select aria-label="问卷课程" value={active?.id || ''} onChange={(e) => select(e.target.value)}>
          <option value="">全部{kinds[kind]}</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {className(c)} · {staff(c)}（{s.answers.filter((a) => a.course === c.id).length}/{c.size}）
            </option>
          ))}
        </select>
      </div>
      <section className="panel stack survey-summary">
        <div>
          <div className="row spread">
            <h3>
              已收回 {answers.length} / {total} 份
            </h3>
            <b>{percent(answers.length, total)}</b>
          </div>
          <progress value={answers.length} max={total || 1} />
        </div>
        <div className="row spread">
          <h3>课堂体验</h3>
          <small>各题均分 · 满分 5 星</small>
        </div>
        {questions.map((q, i) => {
          const score = average(
            answers.reduce((n, a) => n + a.scores[i], 0),
            answers.length,
          )
          return (
            <div key={q} className="score-line">
              <span>
                {i + 1}. {q}
              </span>
              <div>
                <i style={{ width: (Number(score) || 0) * 20 + '%' }} />
              </div>
              <b>{score}</b>
            </div>
          )
        })}
        <small>1 星非常不同意，5 星非常同意。统计按实际收到的答卷计算。</small>
      </section>
      {Object.entries(comments).map(([key, label]) => {
        return (
          <Replies
            key={kind + '-' + filter + '-' + key}
            label={label}
            field={key}
            courseName={!active && courseName}
            replies={answers.filter((a) => a[key])}
          />
        )
      })}
    </div>
  )
}

function Replies({ label, field, courseName, replies }) {
  const [limit, show] = useState(10)
  return (
    <section className="panel stack">
      <h3>
        {label} · {replies.length}
      </h3>
      {replies.length === 0 ? (
        <small>暂无文字反馈</small>
      ) : (
        replies.slice(0, limit).map((a, i) => (
          <div className="line" key={i}>
            {courseName && <small>{courseName.get(a.course)}</small>}
            <p className="feedback">{a[field]}</p>
          </div>
        ))
      )}
      {replies.length > limit && (
        <button className="soft" onClick={() => show(limit + 10)}>
          查看更多 · 还剩 {replies.length - limit} 条
        </button>
      )}
    </section>
  )
}
