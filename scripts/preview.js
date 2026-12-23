// Build a self-contained, read-only UI review page using fictional data only.
// No production dependencies on this file or on the role selector.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
const file = (name, type) =>
  'data:' + type + ';base64,' + readFileSync('dist/' + name).toString('base64')
const names = ['林老师', '陈老师', '徐老师', '赵老师', '李老师', '吴老师']
const students = [
  '方晴',
  '田晓晓',
  '陈星辰',
  '苏木',
  '张一然',
  '李云舒',
  '沈明',
  '马林',
  '王冬冬',
  '金宁',
  '郑小雨',
  '何乐',
]
const roles = {
  login: '登录页',
  director: '教导主任',
  principal: '校长',
  teacher: '社团老师',
  head: '班主任',
  student: '学生',
  admin: '系统管理员',
}
const courses = [
  '排球',
  '合唱团',
  '机器人',
  '天文学常识',
  '剪纸',
  '非遗缉珠',
  '英语戏剧',
  'VEX 编程',
].map((name, i) => ({
  name,
  id: i + 1,
  kind: i < 5 ? 'club' : 'elective',
  grade: i < 5 ? 0 : 1,
  category: ['体育', '艺术', '科技', '科技', '艺术', '艺术', '人文', '科技'][i],
  location: [
    '体育馆',
    '音乐厅',
    '科技教室',
    '综合楼 302',
    '美术教室',
    '初一 1 班',
    '报告厅',
    '计算机教室',
  ][i],
  days: [(i % 5) + 1],
  schedule: '周' + '一二三四五'[i % 5] + (i < 5 ? ' 16:20–17:30' : ' 12:40–13:20'),
  size: 12,
  staff: (i === 0 ? [0, 1] : [i % 5]).map((n) => ({ id: n + 1, name: names[n] })),
}))
const rooms = names.map((head, i) => ({ name: '初一（' + (i + 1) + '）班', head, head_id: i + 1 }))
const roster = courses.flatMap((c) =>
  students.map((name, i) => ({ course: c.id, name, room: rooms[i % 6].name, student: i + 10 })),
)
const lessons = courses.flatMap((c, i) =>
  Array.from({ length: 5 - (i % 4) }, (_, j) => ({
    id: 10 * c.id + j,
    version: 1,
    course: c.id,
    day: new Date(Date.UTC(2026, 8, 7 + j * 7 + (i % 5))).toISOString().slice(0, 10),
    author: c.staff[0].name,
  })),
)
const tasks = Array.from({ length: 24 }, (_, i) => ({
  id: i + 1,
  student: 10 + (i % 12),
  name: students[i % 12],
  system: i < 18 ? 'club' : 'elective',
  room: rooms[i % 6].name,
  kind: ['absence', 'low', 'praise'][Math.floor(i / 6)],
  stars: [0, 3, 6][Math.floor(i / 6)],
  title: courses[i < 18 ? i % 5 : 5 + (i % 3)].name,
  day: '2026-10-09',
  due: '2026-10-10',
  late: i % 6 === 0,
  repeated: i < 2,
  closed: i % 6 >= 3 ? '2026-10-10 11:12' : null,
  result: '已线下沟通',
  for_head: i === 12 ? '主动帮新同学练习传球，值得表扬。' : '',
}))
const userNames = {
  admin: '系统管理',
  teacher: names[0],
  director: '示例主任',
  principal: '示例校长',
  head: names[0],
  student: students[0],
}
const users = Object.keys(userNames).map((role, i) => ({
  role,
  id: i + 1,
  name: userNames[role],
  username: userNames[role],
}))
const ratings = lessons
  .filter((l) => [1, 6].includes(l.course))
  .map((l, i) => ({
    lesson: l.id,
    course: l.course,
    day: l.day,
    student: 10,
    stars: i % 3 === 0 ? 6 : 5,
    dust: i % 3 === 0 ? 3 : 1,
    for_student: i === 0 ? '传球进步很大，继续加油！' : '',
  }))
const term = {
  id: 1,
  active: true,
  survey_open: true,
  starts: '2026-09-01',
  ends: '2027-01-31',
  title: '2026–2027 第一学期',
}
const example = {
  today: '2026-10-12',
  users,
  term,
  terms: [term],
  rooms,
  courses,
  lessons,
  tasks,
  ratings,
  roster,
  photos: [],
  wallet: { total: 57, balance: 37, owned: [1] },
  balances: [0, 6].map((i) => ({
    name: students[i],
    student: i + 10,
    room: rooms[0].name,
    total: 57 - i,
    balance: i ? 51 : 37,
  })),
  orders: [
    {
      id: 101,
      student: 10,
      name: students[0],
      room: rooms[0].name,
      title: term.title,
      gift: 'pen',
      price: 15,
      created: '2026-10-11 15:30',
      delivered: null,
    },
  ],
  answers: [],
  surveyLoaded: true,
  notes: [],
}
const html = readFileSync('dist/index.html', 'utf8')
const css = readFileSync('dist/main.css', 'utf8')
const js = readFileSync('dist/main.js', 'utf8')
const crest = file('20_logo.png', 'image/png')
const campus = file('campus.webp', 'image/webp')
const page = html
  .replace(/<link rel="stylesheet" [^>]*>/g, '')
  .replace('./favicon.svg', file('favicon.svg', 'image/svg+xml'))
  .replace(
    '<head>',
    () => `<head><style>${css}
#chooser{background:#142944;color:white;display:flex;align-items:center;padding:6px 16px;gap:12px;position:relative;z-index:18;font-size:13px}
#chooser select{background:#283e58;color:white;min-height:32px;padding:3px 8px;border:none;margin-left:auto}
#root .login{min-height:calc(100svh - 44px)}
@media(min-width:901px){#root aside{padding-top:76px}}
</style>`,
  )
  .replace(
    '<body>',
    () =>
      `<body><div id="chooser">界面预览 · 虚构数据 · 只读<select aria-label="预览角色" id="role-select">${Object.entries(
        roles,
      )
        .map(([id, title]) => '<option value="' + id + '">' + title + '</option>')
        .join('')}</select></div>`,
  )
  .replace(
    /<script src=.*<\/script>/,
    () => `<script>
(()=>{
const data=${JSON.stringify(example)}, select=document.querySelector('#role-select')
const role=location.hash.substring(1)||'login'
select.value=role
select.onchange=()=>{location.hash=select.value;location.reload()}
window.fetch=async (path,opts)=>{
  if(path==='/api/theme'){
    data.user.theme=JSON.parse(opts.body).theme
    return {ok:true,status:200,json:async()=>({theme:data.user.theme})}
  }
  if(path.startsWith('/api/state')){
    if(role==='login')return {ok:false,status:401,json:async()=>({})}
    data.role=role
    data.user=data.users.find(u=>u.role===role)
    if(['student','teacher'].includes(role))data.courses=data.courses.filter(c=>[1,6].includes(c.id))
    if(role==='head'){data.albumTerm=data.term;data.rooms=data.rooms.slice(0,1);data.tasks=data.tasks.filter(t=>t.room===data.rooms[0].name)}
    if(['director','principal'].includes(role)){
      data.answers=data.courses.flatMap(c=>Array.from({length:8},(_,i)=>({
        course:c.id,scores:[5,4,4+(i%2),3+(i%3),5,4+(i%2)],
        suggestion:c.id===1&&i===0?'希望多安排一些小组比赛。':'',
        message:c.id===1&&i===0?'谢谢老师耐心地帮我练习发球。':''
      })))
    }
    return {ok:true,status:200,json:async()=>data}
  }
  return {ok:false,status:403,json:async()=>({error:'只读预览，请在本地服务中操作'})}
}
})()
</script><script>${js.replaceAll('</script>', '<\\/script>')}</script>`,
  )
  .replaceAll('./20_logo.png', crest)
  .replaceAll('./avatars.webp', file('avatars.webp', 'image/webp'))
  .replaceAll('./starry.webp', file('starry.webp', 'image/webp'))
  .replaceAll('./campus.webp', campus)
mkdirSync('.local', { recursive: true })
writeFileSync('.local/preview.html', page)
console.log('.local/preview.html')
