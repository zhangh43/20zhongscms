import { readBook } from './workbook.js'

const num = (v) =>
  Number(String(v).match(/\d+/)?.[0]) ||
  '〇一二三四五六七八九十'.indexOf(String(v).match(/[一二三四五六七八九十]/)?.[0])
const grade = (v) => ([7, 8, 9].includes(num(v)) ? num(v) - 6 : num(v))
const staff = (v) => [...new Set((v || '').split(/[、,，;；/＋+&\s]+/).filter(Boolean))].sort()
const alias = (v) =>
  v
    ?.replace(/乒乓球[12]$/, '乒乓球')
    .replace('榫卯结构', '榫卯')
    .replace(/合唱团$/, '合唱')
const category = (name) =>
  /球|空手|田径|排舞/.test(name)
    ? '体育'
    : /AI|VEX|Python|气象|机器人|天文|风电|自然/.test(name)
      ? '科技'
      : /九章|英语/.test(name)
        ? '人文'
        : /编发|营养|榫卯/.test(name)
          ? '生活'
          : '艺术'
export const roomName = (g, c) => '初' + '〇一二三'[g] + '（' + c + '）班'
export function parseFiles(files) {
  const courses = [],
    people = new Map(),
    numbers = new Map(),
    warnings = [],
    errors = [],
    seen = new Set()
  const sheets = files.flatMap((f) => readBook(f).map((s) => ({ ...s, file: f.name })))
  const where = (s, r) => s.name + ' 第 ' + r.n + ' 行'
  for (const s of sheets) {
    const club = s.name === '社团'
    if (!club && !/^初[一二三]选修课$/.test(s.name)) continue
    const head = s.rows.find((r) => r.cells.includes('教师姓名'))
    if (!head) {
      errors.push(s.name + ' 缺少教师姓名列')
      continue
    }
    for (const r of s.rows.filter((r) => r.n > head.n)) {
      const a = r.cells,
        name = a[club ? 2 : 3],
        teachers = staff(a[club ? 1 : 2])
      if (!name && !teachers.length) continue
      const g = club ? 0 : grade(a[1])
      if (!name || !teachers.length || (!club && ![1, 2, 3].includes(g))) {
        errors.push(where(s, r) + ' 缺少课程名称、教师或开课年级')
        continue
      }
      let schedule = club
        ? a[3]
        : s.rows[0].cells
            .join(' ')
            .split(s.name.slice(0, 2))[1]
            ?.split(/初[一二三]/)[0]
            ?.trim()
      schedule = (schedule || '').replaceAll('：', ':').replace(/[—-]/g, '–')
      const times = [...schedule.matchAll(/(\d{1,2}):(\d{2})/g)].map((m) => +m[1] * 60 + +m[2])
      const days = [...schedule.matchAll(/(?:周|星期)([一二三四五六日天1-7])/g)].map((m) =>
        /[日天]/.test(m[1]) ? 7 : num(m[1]),
      )
      if (!days.length || times.length < 2 || times[0] >= times[1])
        warnings.push(where(s, r) + ' ' + name + ' 请核实时间 ' + schedule)
      if (courses.some((c) => c.g === g && c.name === name && String(c.teachers) === String(teachers)))
        errors.push(where(s, r) + ' 重复课程 ' + name)
      courses.push({
        kind: club ? 'club' : 'elective',
        g,
        name,
        teachers,
        schedule,
        days,
        category: category(name),
        location: a[club ? 4 : 5] || '',
        keys: [],
      })
    }
  }
  function add(s, r, c, g, room, raw, number = '') {
    const name = raw?.replace(/[（(]女[）)]/g, '').trim()
    if (![1, 2, 3].includes(g) || !(room > 0) || !name)
      return errors.push(where(s, r) + ' 缺少年级、班级或姓名')
    if (!c) return errors.push(where(s, r) + ' 无法匹配课程和教师')
    const key = g + '/' + room + '/' + name,
      student = people.get(key) || { name, room: roomName(g, room), key }
    if (number) {
      if (
        !/^\d{4,32}$/.test(number) ||
        (numbers.has(number) && numbers.get(number) !== key) ||
        (student.number && student.number !== number)
      )
        return errors.push(where(s, r) + ' 学号异常或身份冲突')
      numbers.set(number, key)
      student.number = number
    }
    if (c.keys.includes(key)) return errors.push(where(s, r) + ' 同一课程重复报名')
    if (/[？?]/.test(name)) warnings.push(where(s, r) + ' 姓名含问号，请核实')
    people.set(key, student)
    c.keys.push(key)
  }
  for (const s of sheets) {
    if (s.name === '社团' || /^初[一二三]选修课$/.test(s.name)) continue
    const head = s.rows.find((r) => r.cells.includes('学生姓名'))
    if (!head) {
      errors.push(s.name + ' 未识别到名单表头')
      continue
    }
    const cols = head.cells
    const club = /社团学生名单/.test(s.name)
    const match =
      club && courses.find((c) => !c.g && alias(c.name) === alias(s.name.replace(/社团学生名单.*/, '')))
    if (club && !match) {
      errors.push(s.name + ' 未找到对应社团')
      continue
    }
    if (!club && !['学生学号', '课程名称', '授课教师', '班级'].every((k) => cols.includes(k))) {
      errors.push(s.name + ' 请检查选修课名单列名')
      continue
    }
    for (const r of s.rows.filter((r) => r.n > head.n)) {
      const a = r.cells
      if (club) {
        cols.forEach((h, i) => {
          if (h !== '学生姓名' || !a[i]) return
          const room = a[i - 1],
            combined = room?.match(/^(初[一二三])[（(](.*?)[）)]/)
          add(s, r, match, grade(combined?.[1] || a[i - 2]), num(combined?.[2] || room), a[i])
        })
      } else {
        const get = (h) => a[cols.indexOf(h)],
          room = get('班级')?.match(/初中([123])年级(\d+)班/)
        if (!room || !get('学生学号')) {
          errors.push(where(s, r) + ' 班级或学号缺失')
          continue
        }
        const options = courses.filter(
          (c) =>
            c.g === +room[1] &&
            alias(c.name) === alias(get('课程名称')) &&
            String(c.teachers) === String(staff(get('授课教师'))),
        )
        add(
          s,
          r,
          options.length === 1 && options[0],
          +room[1],
          +room[2],
          get('学生姓名'),
          get('学生学号'),
        )
      }
    }
  }
  if (!courses.length) errors.push('请选择本学期申报表')
  for (const c of courses)
    if (!c.keys.length)
      warnings.push((c.g ? '初' + '〇一二三'[c.g] : '社团') + ' · ' + c.name + ' 暂无学生名单')
  const students = [...people.values()],
    rooms = [...new Set(students.map((p) => p.room))].sort(),
    teachers = [...new Set(courses.flatMap((c) => c.teachers))]
  const preview = {
    clubs: courses.filter((c) => !c.g).length,
    electives: courses.filter((c) => c.g).length,
    rooms: rooms.length,
    teachers: teachers.length,
    students: students.length,
    enrolled: courses.reduce((n, c) => n + c.keys.length, 0),
    sheets: sheets.length,
    errors,
    warnings,
  }
  return { preview, courses, students, teachers, rooms }
}
