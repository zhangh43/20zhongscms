import { useState } from 'react'
import { Sparkles, ImageDown, Award, Notebook, PenLine, ClipboardList, ChevronRight } from 'lucide-react'
import { gifts } from '../shared/catalog'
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
  Seg,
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
      {s.term?.survey_open && s.courses.length > s.answers.length && (
        <button className="panel row left survey-item" onClick={() => go('survey')}>
          <ClipboardList color="var(--accent)" />
          <div className="grow">
            <h3>期末问卷已开放</h3>
            <small>还有 {s.courses.length - s.answers.length} 门课程待填写</small>
          </div>
          <ChevronRight size={18} />
        </button>
      )}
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
                      ratings.reduce((a, r) => a + r.dust, 0) +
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
                    <small>+{r.dust} 星尘</small>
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
  const [tab, choose] = useState('avatars')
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
        <div className="row spread wrap">
          <h2 className="row tight">
            <Sparkles className="gold" />
            {s.wallet.balance} 课程星尘
          </h2>
          <small>总计 {s.wallet.total} 星尘</small>
        </div>
        <div className="dust-rule">
          <b>出勤 6 星 +3</b>
          <b>出勤 5 星 +1</b>
        </div>
        <small>其他评分和缺勤不积星尘。兑换只扣剩余星尘，累计所得保留。</small>
        {s.wallet.shortfall > 0 && (
          <small>历史评分重新计算后，后续所得将先抵扣已兑换的 {s.wallet.shortfall} 星尘差额。</small>
        )}
      </div>
      <Seg
        label="兑换类别"
        options={{ avatars: '个性头像', gifts: '实物礼品' }}
        value={tab}
        onChange={choose}
      />
      {tab === 'gifts' ? (
        <GiftShop />
      ) : (
        <>
          <small>已拥有的头像和校徽都可以随时免费换用。</small>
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
                <small>
                  {s.user.avatar === i ? '使用中' : owned(i) ? '已拥有' : price(i) + ' 星尘'}
                </small>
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
        </>
      )}
    </div>
  )
}
const giftIcons = { pen: PenLine, notebook: Notebook, award: Award }
function GiftShop() {
  const { s, reload, notify } = useApp()
  const [order, select] = useState(null),
    [busy, wait] = useState(false),
    [err, fail] = useState('')
  const chosen = gifts[order?.gift]
  async function confirm() {
    if (busy) return
    wait(true)
    try {
      await api('gift', order)
      select(null)
      await reload()
      notify('兑换成功，请向班主任领取礼品')
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="gift-grid">
        {Object.entries(gifts).map(([gift, { name, price }]) => {
          const Icon = giftIcons[gift],
            gap = price - s.wallet.balance
          return (
            <div className="panel row gift-item" key={gift}>
              <span className={'reward-icon ' + gift}>
                <Icon size={25} />
              </span>
              <div className="grow">
                <h3>{name}</h3>
                <small>{price} 星尘</small>
              </div>
              <button
                className="soft"
                disabled={gap > 0 || !s.term}
                aria-label={'兑换' + name}
                onClick={() => {
                  fail('')
                  select({
                    gift,
                    term: s.term.id,
                    request: crypto.getRandomValues(new Uint32Array(4)).join('-'),
                  })
                }}
              >
                {!s.term ? '未开学' : gap > 0 ? '还差 ' + gap : '兑换'}
              </button>
            </div>
          )
        })}
      </div>
      <section className="panel stack">
        <h3>我的兑换记录</h3>
        {s.orders.length === 0 && <small>还没有兑换实物。兑换后由班主任发放。</small>}
        {s.orders.map((g) => (
          <div key={g.id} className="line row spread">
            <div>
              <b>
                {gifts[g.gift].name} · {g.price} 星尘
              </b>
              <small>{g.created} 兑换</small>
              {g.delivered && <small>{g.delivered} 发放</small>}
            </div>
            <span className={g.delivered ? 'hint' : 'pending'}>
              {g.delivered ? '已发放' : '待班主任发放'}
            </span>
          </div>
        ))}
      </section>
      {chosen && (
        <Sheet title={'兑换' + chosen.name} close={() => !busy && select(null)}>
          <div className="stack">
            <p>
              使用 {chosen.price} 星尘兑换一份{chosen.name}，兑换后剩余 {s.wallet.balance - chosen.price}{' '}
              星尘。
            </p>
            <small>班主任会收到发放待办，请线下领取。</small>
            <Notice>{err}</Notice>
            <button
              className="primary"
              disabled={busy || s.wallet.balance < chosen.price}
              onClick={confirm}
            >
              确认兑换 · {chosen.price} 星尘
            </button>
          </div>
        </Sheet>
      )}
    </>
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
      earned: rows.reduce((a, r) => a + r.dust, 0),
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
