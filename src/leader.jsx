import { useState } from 'react'
import {
  CalendarPlus,
  Download,
  ChevronRight,
  MessagesSquare,
  Images,
  BookOpen,
  ChartColumn,
  Clock3,
  FileSpreadsheet,
  ArrowRight,
} from 'lucide-react'
import {
  useApp,
  api,
  Toggle,
  Empty,
  Sheet,
  Course,
  SearchBox,
  Photos,
  Summary,
  Seg,
  Chips,
  Notice,
  fileData,
  kinds,
  className,
  staff,
  download,
} from './ui'
import { measure, report } from './stats'
import { Task } from './head'

export function Leader() {
  const { s, kind, page, go } = useApp()
  if (page === 'term') return <Term />
  if (!s.term)
    return (
      <Empty text="准备新学期" Icon={CalendarPlus}>
        <p>导入申报表和学生名单，即可开通师生账号。</p>
        <button className="primary" onClick={() => go('term')}>
          开启新学期 <ArrowRight size={18} />
        </button>
      </Empty>
    )
  const m = measure(s, kind)
  return (
    <div className="stack roomy">
      <div className="row spread">
        <Toggle />
        <button
          className="plain"
          onClick={() => {
            const url = URL.createObjectURL(
              new Blob([report(m, s.term.title, kinds[kind])], { type: 'text/csv;charset=utf-8' }),
            )
            download(url, s.term.title + '-' + kinds[kind] + '汇总.csv')
            setTimeout(() => URL.revokeObjectURL(url), 5000)
          }}
        >
          <Download size={16} />
          导出{kinds[kind]}报表
        </button>
      </div>
      <div key={kind}>
        {page === 'overview' ? (
          <Overview m={m} />
        ) : page === 'tasks' ? (
          <Supervise m={m} />
        ) : (
          <Catalog m={m} />
        )}
      </div>
    </div>
  )
}
function Overview({ m }) {
  const { kind, go } = useApp()
  const [chart, pick] = useState('rate')
  return (
    <div className="stack roomy">
      <Summary
        items={[
          [kinds[kind] + '数', m.courses.length, () => go('courses'), BookOpen],
          ['课堂评价率', m.rate, () => go('courses'), ChartColumn],
          ['待处理', m.counts.todo, () => go('tasks'), Clock3],
          ['课堂照片', m.photos, () => go('photos'), Images],
        ]}
      />
      <div className="dash-grid">
        <section className="panel stack">
          <div className="row spread">
            <h2>{kinds[kind]}评比</h2>
            <small>{m.courses.length} {kind === 'club' ? '个社团' : '门选修课'}</small>
          </div>
          <Seg
            value={chart}
            onChange={pick}
            options={{ rate: '评价率', avg: '每节照片', photos: '照片总数' }}
          />
          <Bars rows={m.courses} metric={chart} />
          <small>
            评价率按截至今日周课表计算，计划内已评价 {m.hit} / {m.planned}{' '}
            节。多人合教的课程只统计一次。每节照片数按有记录课次计算，含零照片课次。
          </small>
        </section>
        <section className="panel stack">
          <div className="row spread">
            <h2>班主任跟进</h2>
            <button className="link" onClick={() => go('tasks')}>
              全部 <ChevronRight size={16} />
            </button>
          </div>
          <Progress counts={m.counts} />
          <p className="sub">按未处理数量排序</p>
          {m.rooms.slice(0, 5).map((h) => (
            <div key={h.name} className="row spread line">
              <div>
                <b>{h.head}</b>
                <small>{h.head?.startsWith(h.name) ? '' : h.name}</small>
              </div>
              <span className={h.todo ? 'red' : 'sub'}>{h.todo} 待处理</span>
            </div>
          ))}
        </section>
      </div>
    </div>
  )
}
function Progress({ counts: c }) {
  return (
    <div className="progress">
      <div className="ring" style={{ '--p': c.total ? c.rate : '0%' }}>
        <strong>{c.rate}</strong>
        <small>完成率</small>
      </div>
      <div className="grow stack">
        <div className="row spread">
          已完成{' '}
          <b>
            {c.done} / {c.total}
          </b>
        </div>
        <div className="row spread">
          待处理 <b>{c.todo}</b>
        </div>
        <div className="row spread">
          逾期率 <b>{c.lateRate}</b>
        </div>
      </div>
    </div>
  )
}
function Bars({ rows, metric }) {
  const value = (a) => parseFloat(a[metric]) || 0,
    max = metric === 'rate' ? 100 : Math.max(1, ...rows.map(value))
  return rows.length ? (
    <div className="bars">
      {[...rows]
        .sort((a, b) => value(b) - value(a))
        .map((a) => (
          <div key={a.id}>
            <span>{className(a)}</span>
            <div>
              <i style={{ width: (100 * value(a)) / max + '%' }} />
            </div>
            <b>{a[metric]}</b>
          </div>
        ))}
    </div>
  ) : (
    <Empty text="暂无数据" />
  )
}
function Supervise({ m }) {
  const [target, show] = useState(null),
    [search, set] = useState(''),
    [status, pick] = useState('all')
  const h = m.rooms.find((r) => r.name === target)
  const list = h?.list.filter(
    (t) => status === 'all' || (status === 'open' ? !t.closed : status === 'late' ? t.late : t.closed),
  )
  return (
    <div className="stack">
      <section className="panel">
        <Progress counts={m.counts} />
        <small>次日结束前完成。逾期率包含逾期未处理和逾期完成的事项。</small>
      </section>
      <SearchBox value={search} set={set} placeholder="查找班主任或行政班" />
      <div className="row spread">
        <h2>班主任进度</h2>
        <small>未处理数从高到低</small>
      </div>
      <section className="panel list">
        {m.rooms
          .filter((r) => (r.head + r.name).includes(search))
          .map((r) => (
            <div className="row line" key={r.name}>
              <button className="row grow spread left" onClick={() => show(r.name)}>
                <div>
                  <b>{r.head}</b>
                  <small>
                    {r.head?.startsWith(r.name) ? '' : r.name + ' · '}完成 {r.done} · 逾期 {r.late}
                  </small>
                </div>
                <b className={r.todo ? 'red' : 'sub'}>{r.todo} 未处理</b>
              </button>
              <button
                className="icon"
                disabled
                title="企业微信催促暂未开放"
                aria-label="企业微信催促暂未开放"
              >
                <MessagesSquare size={20} />
              </button>
            </div>
          ))}
      </section>
      {h && (
        <Sheet title={h.head + ' · 跟进明细'} close={() => show(null)}>
          <div className="stack">
            <Seg
              value={status}
              onChange={pick}
              options={{ all: '全部', open: '待处理', done: '已完成', late: '逾期' }}
            />
            {list.length ? list.map((t) => <Task t={t} key={t.id} />) : <Empty text="暂无相关事项" />}
          </div>
        </Sheet>
      )}
    </div>
  )
}
function Catalog({ m }) {
  const { s } = useApp()
  const [search, set] = useState(''),
    [cat, pick] = useState('全部'),
    [id, show] = useState(null)
  const list = m.courses.filter(
    (c) =>
      (cat === '全部' || cat === c.category) &&
      (className(c) + staff(c)).toLowerCase().includes(search.trim().toLowerCase()),
  )
  const c = list.find((c) => c.id === id)
  return (
    <div className="stack">
      <SearchBox value={search} set={set} />
      <Chips value={cat} set={pick} list={['全部', ...new Set(m.courses.map((c) => c.category))]} />
      <small>共 {list.length} 门课程</small>
      {list.length ? (
        <div className="course-grid">
          {list.map((c) => (
            <Course key={c.id} course={c} click={() => show(c.id)}>
              <small className="foot">
                评价率 {c.rate}　·　照片 {c.photos} 张　·　节均 {c.avg} 张
              </small>
            </Course>
          ))}
        </div>
      ) : (
        <Empty text="未找到相关课程" />
      )}
      {c && (
        <Sheet title={className(c)} close={() => show(null)}>
          <div className="stack">
            <p>
              {staff(c)} · {c.location} · {c.schedule}
            </p>
            <small>
              计划内已评价 {c.hit} / {c.planned} 节 · 实际提交 {c.completed} 节
            </small>
            <Photos list={s.photos.filter((p) => p.course === id)} empty={false} />
            <h3>学生名单 · {c.size}</h3>
            <div className="names">
              {s.roster
                .filter((r) => r.course === id)
                .map((r) => (
                  <div key={r.student}>
                    {r.name}
                    <small>{r.room}</small>
                  </div>
                ))}
            </div>
          </div>
        </Sheet>
      )}
    </div>
  )
}
export function Album() {
  const { s, kind } = useApp()
  const [selected, pick] = useState(''),
    [metric, set] = useState('photos')
  if (!s.term) return <Empty text="学期尚未开启" />
  const m = measure(s.albumTerm ? { ...s, term: s.albumTerm } : s, kind)
  const options = m.courses,
    active = options.find((c) => String(c.id) === selected)
  const list = s.photos.filter((p) =>
    active ? p.course === active.id : options.some((c) => c.id === p.course),
  )
  return (
    <div className="stack">
      <div className="row spread wrap">
        <Toggle />
        <select
          aria-label="选择课程"
          value={active ? selected : ''}
          onChange={(e) => pick(e.target.value)}
        >
          <option value="">全部{kinds[kind]}</option>
          {options.map((c) => (
            <option key={c.id} value={c.id}>
              {className(c)} · {staff(c)}
            </option>
          ))}
        </select>
      </div>
      {['director', 'principal', 'head'].includes(s.role) && (
        <section className="panel stack">
          <div className="row spread">
            <h3>
              共 {list.length} 张 · 节均 {active?.avg ?? m.avg} 张
            </h3>
          </div>
          <details>
            <summary>查看各课程照片统计</summary>
            <Seg options={{ photos: '总照片数', avg: '每节照片' }} value={metric} onChange={set} />
            <Bars rows={options} metric={metric} />
            <small>节均照片计入有课堂记录但没有照片的课次。</small>
          </details>
        </section>
      )}
      <Photos list={list} />
    </div>
  )
}
function Result({ data: d }) {
  return (
    <div className="stack">
      <div className="numbers">
        {[
          ['社团', d.clubs],
          ['选修课', d.electives],
          ['教师', d.teachers],
          ['行政班', d.rooms],
          ['学生', d.students],
          ['报名', d.enrolled],
        ].map(([k, v]) => (
          <div key={k}>
            <strong>{v}</strong>
            <small>{k}</small>
          </div>
        ))}
      </div>
      <div className={d.errors.length ? 'red' : 'success'}>
        {d.sheets} 个工作表 · {d.errors.length} 项错误 · {d.warnings.length} 项提醒
      </div>
      {d.errors.map((v, i) => (
        <small className="red" key={i}>
          {v}
        </small>
      ))}
      {d.warnings.length > 0 && (
        <details open>
          <summary>需核实的内容</summary>
          {d.warnings.map((v, i) => (
            <small key={i}>{v}</small>
          ))}
        </details>
      )}
    </div>
  )
}
function Term() {
  const { s, load, notify } = useApp()
  const now = new Date(s.today),
    year = now.getFullYear() - (now.getMonth() < 1 ? 1 : 0),
    first = now.getMonth() >= 7 || now.getMonth() < 1
  const [files, pick] = useState([]),
    [result, show] = useState(null),
    [busy, wait] = useState(''),
    [error, setError] = useState('')
  async function select(e) {
    const list = [...e.target.files]
    e.target.value = ''
    if (!list.length) return
    wait('正在校验表格…')
    show(null)
    setError('')
    try {
      if (list.reduce((sum, f) => sum + f.size, 0) > 28 * 1024 ** 2)
        throw Error('文件合计不能超过 28 MB')
      const data = await Promise.all(list.map(async (f) => ({ name: f.name, data: await fileData(f) })))
      pick(data)
      show(await api('import', { files: data }))
    } catch (e) {
      setError(e.message)
    } finally {
      wait('')
    }
  }
  async function submit(e) {
    e.preventDefault()
    if (!result || busy) return
    wait('正在建立学期和师生账号，请稍候…')
    setError('')
    try {
      const r = await api('import', {
        ...Object.fromEntries(new FormData(e.target)),
        files,
        confirm: true,
      })
      await load({ fresh: true })
      notify('学期已开启，新增 ' + r.created + ' 个账号')
    } catch (e) {
      setError(e.message)
    } finally {
      wait('')
    }
  }
  return (
    <div className="stack">
      {s.preview && (
        <details className="panel">
          <summary>{s.term.title} · 导入记录</summary>
          <Result data={s.preview} />
        </details>
      )}
      <form className="panel stack roomy" onSubmit={submit}>
        <h2>开启新学期</h2>
        <label>
          学期名称
          <input
            name="title"
            required
            defaultValue={
              first ? year + '–' + (year + 1) + ' 第一学期' : year - 1 + '–' + year + ' 第二学期'
            }
          />
        </label>
        <div className="row date-pair">
          <label>
            开始日期
            <input
              name="starts"
              type="date"
              required
              defaultValue={year + (first ? '-09-01' : '-02-01')}
            />
          </label>
          <label>
            结束日期
            <input
              name="ends"
              type="date"
              required
              defaultValue={first ? year + 1 + '-01-31' : year + '-07-31'}
            />
          </label>
        </div>
        <label className="drop">
          <FileSpreadsheet size={28} />
          <strong>{result ? '重新选择表格' : '选择 Excel 表格'}</strong>
          <small>可同时选择申报表 .xlsx 和各年级选修课名单 .xls</small>
          <input type="file" accept=".xls,.xlsx" multiple onChange={select} disabled={!!busy} />
        </label>
        {files.map((f) => (
          <small key={f.name}>{f.name}</small>
        ))}
        {result && <Result data={result} />}
        <Notice>{error}</Notice>
        {result && (
          <small>
            确认后将创建账号并启用新学期，原学期转为只读。已有账号保留密码。无名单的课程暂时无法评价。
          </small>
        )}
        <button className="primary" disabled={!!busy || !result || !!result.errors.length}>
          {busy || '确认导入并开启学期'}
        </button>
      </form>
    </div>
  )
}
