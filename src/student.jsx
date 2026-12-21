import { useState } from 'react'
import { Sparkles, ImageDown } from 'lucide-react'
import {
  useApp,
  api,
  Toggle,
  Empty,
  Sheet,
  Course,
  Photos,
  Notice,
  download,
  Crest,
  className,
  kinds,
} from './ui'
const avatars = [
  '校徽',
  '橘子猫',
  '雪团',
  '小熊猫',
  '星星兔',
  '小企鹅',
  '栗子熊',
  '小鹿',
  '山野狐',
  '小海獭',
  '小鲸鱼',
  '晚安月',
  '向日葵',
  '四叶草',
  '樱花',
  '小行星',
  '雷电',
  '小火箭',
  '热气球',
  '星云',
  '彩虹',
]
export function Avatar({ id }) {
  return id ? (
    <span
      className="mascot"
      role="img"
      aria-label={avatars[id]}
      style={{
        backgroundPosition: ((id - 1) % 5) * 25 + '% ' + (Math.floor((id - 1) / 5) * 100) / 3 + '%',
      }}
    />
  ) : (
    <Crest />
  )
}
export function Student() {
  const { s, page, kind, go } = useApp()
  const [course, select] = useState(null)
  const courses = s.courses.filter((c) => c.kind === kind)
  if (page === 'growth') return <Growth />
  if (page === 'store') return <Shop />
  return (
    <div className="stack roomy">
      <button className="panel row profile student" onClick={() => go('store')}>
        <Avatar id={s.user.avatar} />
        <div className="grow">
          <h2>{s.user.name}</h2>
          <small>{s.term?.title}</small>
        </div>
        <span className="row tight">
          <Sparkles size={19} />
          {s.wallet.balance} 星尘
        </span>
      </button>
      <Toggle />
      {courses.length ? (
        <div className="course-grid">
          {courses.map((c) => {
            const ratings = s.ratings.filter((r) => r.course === c.id)
            return (
              <Course key={c.id} course={c} click={() => select(c)}>
                <small className="foot">
                  {ratings.length
                    ? ratings.length +
                      ' 节课 · 获得 ' +
                      ratings.reduce((a, r) => a + r.stars, 0) +
                      ' 星尘'
                    : '暂无评价'}
                  　查看详情
                </small>
              </Course>
            )
          })}
        </div>
      ) : (
        <Empty text={'还没有报名' + kinds[kind]} />
      )}
      {course && (
        <Sheet title={className(course)} close={() => select(null)}>
          <div className="stack">
            <h3>精彩瞬间</h3>
            <Photos list={s.photos.filter((p) => p.course === course.id)} />
            <h3>我的课堂记录</h3>
            {!s.ratings.some((r) => r.course === course.id) && <Empty text="暂无评价" />}
            {s.ratings
              .filter((r) => r.course === course.id)
              .map((r) => (
                <div className="line" key={r.lesson}>
                  <div className="row spread">
                    <span>{r.day}</span>
                    <b className={r.stars ? 'gold' : 'red'}>{r.stars ? '★'.repeat(r.stars) : '缺勤'}</b>
                  </div>
                  {r.for_student && <p className="quote">{r.for_student}</p>}
                </div>
              ))}
          </div>
        </Sheet>
      )}
    </div>
  )
}
function Shop() {
  const { s, reload, notify } = useApp()
  const [id, set] = useState(null),
    [busy, wait] = useState(false),
    [err, fail] = useState('')
  const owned = (i) => !i || s.wallet.owned.includes(i)
  const price = (i) => 5 * Math.ceil(i / 5)
  async function buy() {
    wait(true)
    try {
      await api('avatar', { avatar: id })
      await reload()
      set(null)
      notify('头像已更新')
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="stack roomy">
      <div className="panel stack">
        <h2 className="row">
          <Sparkles className="gold" />
          {s.wallet.balance} 课程星尘
        </h2>
        <small>每颗课堂星可积累 1 星尘。用星尘兑换个人头像，随时可免费换回校徽或已拥有的头像。</small>
      </div>
      <div className="shop">
        {avatars.map((name, i) => (
          <button
            key={name}
            className={'panel ' + (s.user.avatar === i ? 'worn' : '')}
            onClick={() => {
              fail('')
              set(i)
            }}
          >
            <Avatar id={i} />
            <b>{name}</b>
            <small>{s.user.avatar === i ? '使用中' : owned(i) ? '已拥有' : price(i) + ' 星尘'}</small>
          </button>
        ))}
      </div>
      {id !== null && (
        <Sheet title={avatars[id]} close={() => set(null)}>
          <div className="stack center">
            <Avatar id={id} />
            <Notice>{err}</Notice>
            <button
              className="primary full"
              disabled={busy || id === s.user.avatar || (!owned(id) && price(id) > s.wallet.balance)}
              onClick={buy}
            >
              {id === s.user.avatar
                ? '正在使用'
                : owned(id)
                  ? '使用头像'
                  : price(id) > s.wallet.balance
                    ? '星尘不足'
                    : '兑换并使用 · ' + price(id) + ' 星尘'}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
function Growth() {
  const { s } = useApp()
  if (!s.term) return <Empty text="学期尚未开启" />
  const summaries = Object.keys(kinds).map((kind) => {
    const list = s.courses.filter((c) => c.kind === kind)
    const rows = s.ratings.filter((r) => list.some((c) => c.id === r.course))
    return {
      kind,
      name: kinds[kind],
      courses: list.length,
      lessons: rows.filter((r) => r.stars).length,
      excellent: rows.filter((r) => r.stars === 6).length,
      earned: rows.reduce((a, r) => a + r.stars, 0),
    }
  })
  const metrics = [
    ['courses', '门课程'],
    ['lessons', '次出勤'],
    ['excellent', '次六星'],
    ['earned', '星尘'],
  ]
  async function save() {
    const canvas = document.createElement('canvas')
    canvas.width = 1080
    canvas.height = 1420
    const ctx = canvas.getContext('2d')
    const img = new Image()
    img.src = './campus.webp'
    await img.decode()
    ctx.fillStyle = '#f5f8ff'
    ctx.fillRect(0, 0, 1080, 1420)
    ctx.drawImage(img, 0, 180, 1536, 670, 0, 0, 1080, 470)
    function text(v, x, y, size = 38, color = '#162e52') {
      ctx.fillStyle = color
      ctx.font = '600 ' + size + 'px system-ui'
      ctx.fillText(v, x, y, 925)
    }
    text(s.user.name + ' 的学期成长卡', 70, 595, 60)
    text(s.term.title, 70, 665, 34, '#5f7088')
    summaries.forEach((item, index) => {
      const y = index * 265 + 780
      text(item.name, 70, y, 46, index ? '#007e76' : '#245eea')
      metrics.forEach(([k, label], i) => {
        text(item[k], 70 + i * 245, y + 95, 62)
        text(label, 70 + i * 245, y + 150, 31, '#5f7088')
      })
    })
    text('北京市第二十中学新都校区    ·    勤奋  求实  向上', 70, 1340, 32)
    download(canvas.toDataURL('image/png'), '新都课堂-成长卡.png')
  }
  return (
    <div className="stack growth">
      <section className="panel">
        <img src="./campus.webp" alt="校园插画" />
        <div className="pad stack roomy">
          <div>
            <h2>{s.user.name} 的学期成长卡</h2>
            <small>{s.term.title}</small>
          </div>
          {summaries.map((item) => (
            <div key={item.name}>
              <h3>{item.name}</h3>
              <div className="numbers four">
                {metrics.map(([k, label]) => (
                  <div key={k}>
                    <strong>{item[k]}</strong>
                    <small>{label}</small>
                  </div>
                ))}
              </div>
            </div>
          ))}
          <small>北京市第二十中学新都校区 · 勤奋 求实 向上</small>
        </div>
      </section>
      <button className="primary" onClick={save}>
        <ImageDown size={18} />
        保存成长卡
      </button>
    </div>
  )
}
