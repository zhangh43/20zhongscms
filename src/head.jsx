import { useState } from 'react'
import { BadgeCheck, MessageSquare, UserRoundX, Star, CheckCheck } from 'lucide-react'
import { useApp, api, Toggle, Empty, labels, Notice, Seg, fmt, Chips } from './ui'

const absenceReasons = [
  '病假',
  '事假',
  '旷课',
  '学校统一活动',
  '校队训练或比赛',
  '考试或补考',
  '课程冲突',
  '校医室留观',
  '其他',
]

export function Task({ t, handle, disabled, selected, toggle }) {
  const Icon = { absence: UserRoundX, low: MessageSquare, praise: Star }[t.kind]
  const [value, fill] = useState(''),
    [reason, setReason] = useState(''),
    [expanded, set] = useState(false)
  const editable = !!handle && !t.closed
  const isAbsence = t.kind === 'absence'
  const needsDetail = reason === '其他'
  const detail = value.trim()
  const result = isAbsence
    ? reason + (detail ? '：' + detail : '')
    : detail || (t.kind === 'praise' ? '已线下表扬' : '已沟通改进')
  return (
    <article className={'panel task ' + t.kind}>
      <div className="row spread">
        <div className="row tight">
          <span className="task-type">
            <Icon size={18} />
          </span>
          <div>
            <h3>
              {t.name}{' '}
              <span className="tag">
                {t.stars ? t.stars + ' 星' : '缺勤'} · {labels[t.kind]}
              </span>
            </h3>
            <small>
              {t.room} · {t.title} · {fmt(t.day)}
            </small>
          </div>
        </div>
        {toggle && t.kind === 'praise' && editable && (
          <input type="checkbox" aria-label={'选择' + t.name} checked={selected} onChange={toggle} />
        )}
      </div>
      {t.for_head && <p className="quote">{t.for_head}</p>}
      {t.repeated && (
        <span className="flag">连续{t.kind === 'absence' ? '缺勤' : '低分'}，请重点关注</span>
      )}
      {t.closed ? (
        <p className="hint">
          {t.result} · {t.closed}
          {t.late ? '（逾期完成）' : ''}
        </p>
      ) : (
        <>
          {editable && isAbsence && (
            <>
              <select
                aria-label={t.name + '的缺勤原因'}
                required
                disabled={disabled}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value)
                  fill('')
                }}
              >
                <option value="" disabled>
                  请选择缺勤原因
                </option>
                {absenceReasons.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              {reason && (
                <input
                  aria-label={t.name + '的缺勤说明'}
                  required={needsDetail}
                  disabled={disabled}
                  maxLength={300 - reason.length - 1}
                  placeholder={needsDetail ? '请填写具体原因（必填）' : '补充说明（选填）'}
                  value={value}
                  onChange={(e) => fill(e.target.value)}
                />
              )}
            </>
          )}
          {editable &&
            !isAbsence &&
            (expanded ? (
              <input
                aria-label="跟进说明"
                maxLength={300}
                placeholder="填写跟进说明（选填）"
                value={value}
                onChange={(e) => fill(e.target.value)}
              />
            ) : (
              <button className="link" onClick={() => set(true)}>
                添加跟进说明
              </button>
            ))}
          <div className="row spread">
            <small className={t.late ? 'red' : ''}>
              {t.late ? '已逾期 · ' : ''}
              {fmt(t.due)} 截止
            </small>
            {editable && (
              <button
                className="soft"
                disabled={disabled || (isAbsence && (!reason || (needsDetail && !detail)))}
                onClick={() => handle([t.id], result)}
              >
                {t.kind === 'praise' ? '已表扬' : t.kind === 'absence' ? '确认原因' : '已沟通'}
              </button>
            )}
          </div>
        </>
      )}
    </article>
  )
}
export function Head() {
  const { s, kind, reload, notify } = useApp()
  const [tab, choose] = useState('todo'),
    [filter, select] = useState('全部'),
    [checked, tick] = useState([]),
    [error, setError] = useState(''),
    [busy, wait] = useState(false)
  const tasks = s.tasks.filter((t) => t.system === kind),
    todo = tasks.filter((t) => !t.closed)
  const notes = (s.notes || []).filter((t) => t.system === kind)
  const list = tasks.filter(
    (t) =>
      !!t.closed === (tab === 'done') &&
      (filter === '全部' || labels[t.kind] === filter || (filter === '连续异常' && t.repeated)),
  )
  const praise = list.filter((t) => t.kind === 'praise' && !t.closed).map((t) => t.id),
    chosen = praise.filter((id) => checked.includes(id))
  async function handle(ids, result) {
    wait(true)
    setError('')
    try {
      await api('close', { ids, result })
      tick([])
      await reload()
      notify('已处理 ' + ids.length + ' 项待办')
    } catch (e) {
      setError(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="stack">
      <div className="row spread wrap">
        <Toggle />
        <small>{s.rooms.map((h) => h.name).join('、') || '暂未分配班级'}</small>
      </div>
      <Seg
        options={{
          todo: '待处理 ' + todo.length,
          done: '已处理 ' + (tasks.length - todo.length),
          notes: '留言 ' + notes.length,
        }}
        value={tab}
        onChange={(v) => {
          choose(v)
          select('全部')
          tick([])
        }}
      />
      {tab === 'notes' ? (
        notes.length ? (
          notes.map((t) => (
            <section className="panel stack" key={t.lesson + '-' + t.student}>
              <h3>
                {t.name} · {t.title}
              </h3>
              <small>
                {t.day} · {t.room}
              </small>
              <p>{t.for_head}</p>
            </section>
          ))
        ) : (
          <Empty text="还没有留言" />
        )
      ) : (
        <>
          <Chips list={['全部', ...Object.values(labels), '连续异常']} value={filter} set={select} />
          {tab === 'todo' && praise.length > 0 && (
            <div className="row spread">
              <button
                className="link"
                onClick={() => tick(chosen.length === praise.length ? [] : praise)}
              >
                <CheckCheck size={17} />
                {chosen.length === praise.length ? '取消选择' : '全选表扬'}
              </button>
              <button
                className="soft"
                disabled={!chosen.length || busy}
                onClick={() => handle(chosen, '已线下表扬')}
              >
                确认已表扬 ({chosen.length})
              </button>
            </div>
          )}
          <Notice>{error}</Notice>
          {list.length ? (
            list.map((t) => (
              <Task
                t={t}
                key={t.id}
                handle={handle}
                disabled={busy}
                selected={chosen.includes(t.id)}
                toggle={() =>
                  tick(checked.includes(t.id) ? checked.filter((i) => i !== t.id) : [...checked, t.id])
                }
              />
            ))
          ) : (
            <Empty Icon={BadgeCheck} text={tab === 'todo' ? '暂无待处理事项' : '暂无处理记录'} />
          )}
        </>
      )}
    </div>
  )
}
