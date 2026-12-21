export const percent = (value, total) => (total ? Math.round((100 * value) / total) + '%' : '—')
export const average = (value, total) => (total ? (value / total).toFixed(1) : '—')

export function measure(s, kind) {
  const tasks = s.tasks.filter((t) => t.system === kind)
  function counts(list) {
    const done = list.filter((t) => t.closed).length,
      late = list.filter((t) => t.late).length
    return {
      done,
      late,
      todo: list.length - done,
      total: list.length,
      lateRate: percent(late, list.length),
      rate: percent(done, list.length),
    }
  }
  const groups = new Map()
  for (const h of s.rooms) {
    const key = h.head_id || h.name
    if (!groups.has(key)) groups.set(key, { ...h, names: [] })
    groups.get(key).names.push(h.name)
  }
  const rooms = [...groups.values()]
    .map((h) => {
      const list = tasks.filter((t) => h.names.includes(t.room))
      return { ...h, name: h.names.join('、'), ...counts(list), list }
    })
    .sort((a, b) => b.todo - a.todo || b.late - a.late)
  const dates = []
  for (
    let day = Date.parse(s.term.starts);
    day <= Math.min(Date.parse(s.today), Date.parse(s.term.ends));
    day += 86400000
  ) {
    const d = new Date(day)
    dates.push({ iso: d.toISOString().slice(0, 10), weekday: d.getUTCDay() || 7 })
  }
  const staff = new Map()
  const courses = s.courses
    .filter((c) => c.kind === kind)
    .map((c) => {
      const lessons = s.lessons.filter((l) => l.course === c.id),
        planned = dates.filter((d) => c.days.includes(d.weekday))
      const completed = lessons.filter((l) => l.version > 0)
      const hit = completed.filter((l) => planned.some((p) => p.iso === l.day)).length
      const photos = s.photos.filter((p) => p.course === c.id).length
      for (const t of c.staff || []) {
        if (!staff.has(t.id))
          staff.set(t.id, { ...t, hit: 0, planned: 0, lessons: 0, photos: 0, num: 0 })
        const a = staff.get(t.id)
        a.hit += hit
        a.planned += planned.length
        a.lessons += lessons.length
        a.photos += photos
        a.num++
      }
      return {
        ...c,
        hit,
        planned: planned.length,
        completed: completed.length,
        rate: percent(hit, planned.length),
        avg: average(photos, lessons.length),
        photos,
        lessons: lessons.length,
      }
    })
  const teachers = [...staff.values()].map((t) => ({
    ...t,
    rate: percent(t.hit, t.planned),
    avg: average(t.photos, t.lessons),
  }))
  const sum = (k) => courses.reduce((a, c) => a + c[k], 0)
  return {
    tasks,
    rooms,
    courses,
    teachers,
    counts: counts(tasks),
    rate: percent(sum('hit'), sum('planned')),
    photos: sum('photos'),
    avg: average(sum('photos'), sum('lessons')),
    planned: sum('planned'),
    hit: sum('hit'),
  }
}

export function report(m, title, system) {
  const rows = [
    [title, system],
    [
      '课程数',
      '计划内已评价',
      '应上课次',
      '评价率',
      '照片',
      '平均每节照片',
      '已处理',
      '待处理',
      '逾期',
      '逾期率',
    ],
    [
      m.courses.length,
      m.hit,
      m.planned,
      m.rate,
      m.photos,
      m.avg,
      m.counts.done,
      m.counts.todo,
      m.counts.late,
      m.counts.lateRate,
    ],
    [],
    [
      '课程',
      '年级',
      '任课教师',
      '学生数',
      '计划内已评价',
      '应上课次',
      '评价率',
      '全部已提交课次',
      '有记录课次',
      '照片',
      '平均每节照片',
    ],
    ...m.courses.map((c) => [
      c.name,
      c.grade ? '初' + '〇一二三'[c.grade] : '跨年级',
      c.staff?.map((t) => t.name).join('、'),
      c.size,
      c.hit,
      c.planned,
      c.rate,
      c.completed,
      c.lessons,
      c.photos,
      c.avg,
    ]),
    [],
    ['教师', '任课数', '计划内已评价', '应上课次', '评价率', '照片', '平均每节照片'],
    ...m.teachers.map((t) => [t.name, t.num, t.hit, t.planned, t.rate, t.photos, t.avg]),
    [],
    ['班级', '班主任', '已完成', '待处理', '完成率', '逾期', '逾期率'],
    ...m.rooms.map((r) => [r.name, r.head, r.done, r.todo, r.rate, r.late, r.lateRate]),
    [],
    [
      '评价率按学期开始至统计日周课表计算。平均照片数包含零照片的评价课次。逾期包含逾期完成及逾期未处理。合教课次在各任课教师名下各计一次。',
    ],
  ]
  return (
    '\ufeff' +
    rows
      .map((row) =>
        row
          .map((val) => {
            const v = String(val ?? '').replaceAll('"', '""')
            return '"' + (/^\s*[=+\-@]/.test(v) ? "'" : '') + v + '"'
          })
          .join(','),
      )
      .join('\r\n')
  )
}
