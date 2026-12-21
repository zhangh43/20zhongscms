import { useState } from 'react'
import { UserPlus, ChevronRight, Trash2, KeyRound, BookOpen } from 'lucide-react'
import {
  useApp,
  api,
  roleNames,
  SearchBox,
  Empty,
  Sheet,
  Password,
  Notice,
  className,
  kinds,
} from './ui'

export function Admin() {
  const { s } = useApp()
  const [search, set] = useState(''),
    [role, pick] = useState(''),
    [item, select] = useState(),
    [limit, more] = useState(40)
  const list = s.users.filter(
    (a) =>
      (!role || role === a.role || (a.dual && ['head', 'teacher'].includes(role))) &&
      [a.name, a.username, a.school_no, a.room].join(' ').includes(search.trim()),
  )
  return (
    <div className="stack">
      <div className="row spread">
        <b>共 {list.length} 个账号</b>
        <button className="primary" onClick={() => select({})}>
          <UserPlus size={18} />
          新增用户
        </button>
      </div>
      <div className="row tight">
        <SearchBox value={search} set={set} placeholder="姓名、账号、班级或学号" />
        <select value={role} aria-label="筛选角色" onChange={(e) => pick(e.target.value)}>
          <option value="">全部角色</option>
          {Object.entries(roleNames).map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      {list.length ? (
        <div className="panel list">
          {list.slice(0, limit).map((a) => (
            <button className="line row full left" key={a.id} onClick={() => select(a)}>
              <span className="avatar-name">{a.name[0]}</span>
              <div className="grow">
                <b>{a.name}</b>
                <small>
                  {a.username}
                  {a.room ? ' · ' + a.room : ''}
                  {a.initial ? ' · 初始密码' : ''}
                </small>
              </div>
              <span className="sub">{a.dual ? '社团老师 / 班主任' : roleNames[a.role]}</span>
              <ChevronRight size={16} />
            </button>
          ))}
          {list.length > limit && (
            <button className="full link" onClick={() => more(limit + 80)}>
              显示更多
            </button>
          )}
        </div>
      ) : (
        <Empty text="没有匹配的账号" />
      )}
      {item && <Edit user={item} close={() => select(null)} />}
    </div>
  )
}
function Edit({ user, close }) {
  const { s, reload, notify } = useApp()
  const [role, pick] = useState(user.role || 'teacher'),
    [dual, also] = useState(!!user.dual),
    [action, choose] = useState(user.id ? '' : 'add')
  const [error, set] = useState(''),
    [busy, wait] = useState(false)
  const teacher = ['head', 'teacher'].includes(role)
  const actions = { add: '新增用户', assign: '分配教学职责', reset: '重置密码', delete: '删除账号' }
  async function submit(e) {
    e.preventDefault()
    wait(true)
    try {
      const form = Object.fromEntries(new FormData(e.target))
      await api('manage', {
        ...form,
        role,
        id: user.id,
        action,
        dual: teacher && dual,
        course: +form.course || null,
      })
      await reload()
      notify('操作已完成')
      close()
    } catch (e) {
      set(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <Sheet title={actions[action] || user.name} close={close}>
      {!action ? (
        <div className="stack">
          <small>
            {roleNames[role]} · {user.username}
            {user.school_no ? ' · ' + user.school_no : ''}
          </small>
          {teacher && (
            <small>
              负责班级　
              {s.rooms
                .filter((r) => r.head_id === user.id)
                .map((r) => r.name)
                .join('、') || '暂无'}
            </small>
          )}
          {teacher && (
            <button className="plain" onClick={() => choose('assign')}>
              <BookOpen size={17} />
              分配教学职责
            </button>
          )}
          <button className="plain" onClick={() => choose('reset')}>
            <KeyRound size={17} />
            重置密码
          </button>
          <button className="danger" onClick={() => choose('delete')}>
            <Trash2 size={17} />
            删除账号
          </button>
        </div>
      ) : (
        <form className="stack" onSubmit={submit}>
          {user.id && (
            <p>
              {user.name} · {user.username}
            </p>
          )}
          {action === 'add' && (
            <>
              <label>
                角色
                <select
                  value={role}
                  onChange={(e) => {
                    pick(e.target.value)
                    also(false)
                  }}
                >
                  {Object.entries(roleNames).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                姓名
                <input name="name" required />
              </label>
              <label>
                用户名
                <input name="username" autoComplete="off" required />
              </label>
            </>
          )}
          {['reset', 'add'].includes(action) && (
            <Password auto="new-password" placeholder="设置密码，至少 8 位" />
          )}
          {['add', 'assign'].includes(action) && (
            <>
              {teacher && (
                <label className="row">
                  <input
                    type="checkbox"
                    checked={dual}
                    disabled={user.dual}
                    onChange={(e) => also(e.target.checked)}
                  />
                  兼任社团老师和班主任
                </label>
              )}
              {(dual || role === 'head' || role === 'student') && s.rooms.length > 0 && (
                <label>
                  行政班{role === 'student' ? '' : '（将替换该班原班主任）'}
                  <select name="room">
                    <option value="">暂不分配</option>
                    {s.rooms.map((h) => (
                      <option key={h.name}>{h.name}</option>
                    ))}
                  </select>
                </label>
              )}
              {(dual || role === 'teacher' || role === 'student') && s.courses.length > 0 && (
                <label>
                  加入课程
                  <select name="course">
                    <option value="">暂不分配</option>
                    {s.courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {kinds[c.kind]} · {className(c)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          {action === 'delete' && (
            <Notice>确认删除此账号？该用户将无法登录，已提交的教学记录将保留。</Notice>
          )}
          <Notice>{error}</Notice>
          <button disabled={busy} className={action === 'delete' ? 'danger' : 'primary'}>
            {'确认' + actions[action]}
          </button>
        </form>
      )}
    </Sheet>
  )
}
