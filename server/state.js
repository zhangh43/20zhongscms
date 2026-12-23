import { check, can, leader, today } from './common.js'
import { wallet } from './lesson.js'
import { orders } from './activities.js'

export async function state(db, u, filter) {
  const { query } = db
  const role = filter.view || u.role
  check(can(u, role))
  const terms = await query(
    'SELECT id,title,starts::text,ends::text,active,survey_open FROM terms ORDER BY id DESC',
  )
  const term =
    leader(u) && filter.term ? terms.find((t) => t.id === +filter.term) : terms.find((t) => t.active)
  const data = {
    user: u,
    role,
    today: today(),
    term,
    terms: leader(u) || role === 'head' ? terms : [],
    rooms: [],
    courses: [],
    tasks: [],
    photos: [],
    ratings: [],
    lessons: [],
    roster: [],
    answers: [],
    orders: [],
    balances: [],
  }
  if (role === 'admin') {
    data.users = await query(
      `SELECT a.id,a.name,a.username,a.role,a.dual,a.initial,a.school_no,
      (SELECT string_agg(DISTINCT room,'、') FROM roster r JOIN courses c ON c.id=r.course WHERE r.student=a.id AND c.term=$1) AS room
      FROM accounts a WHERE NOT a.deleted ORDER BY id`,
      [term?.id],
    )
    data.rooms = await query('SELECT name,head_id FROM rooms WHERE term=$1 ORDER BY name', [term?.id])
    data.courses = await query('SELECT id,name,grade,kind FROM courses WHERE term=$1 ORDER BY id', [
      term?.id,
    ])
    return data
  }
  if (role === 'student') data.wallet = await wallet(db, u.id)
  if (role === 'head' || role === 'student') data.orders = await orders(db, u, role, term?.id)
  if (!term) return data
  if (leader(u))
    data.preview = (await db.one('SELECT preview FROM terms WHERE id=$1', [term.id])).preview
  if (role === 'head' || leader(u)) {
    data.rooms = await query(
      `SELECT h.name,h.head_id,CASE WHEN a.deleted THEN '待分配' ELSE a.name END AS head
      FROM rooms h LEFT JOIN accounts a ON a.id=h.head_id WHERE h.term=$1 AND ($2 OR h.head_id=$3) ORDER BY h.name`,
      [term.id, leader(u), u.id],
    )
    data.tasks = await query(
      `WITH history AS (
      SELECT r.*,l.day,c.id AS course,c.name AS title,c.kind AS system,
      lag(stars) OVER(PARTITION BY r.student,c.id ORDER BY l.day) AS prev
      FROM ratings r JOIN lessons l ON l.id=r.lesson JOIN courses c ON c.id=l.course
      JOIN rooms h ON h.name=r.room AND h.term=c.term
      WHERE c.term=$1 AND ($2 OR h.head_id=$3))
      SELECT a.name,r.room,r.stars,r.for_head,r.day::text,r.course,r.title,r.system,t.id,t.student,t.kind,t.due::text,t.result,
      to_char(t.closed AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD HH24:MI') AS closed,
      coalesce((t.closed AT TIME ZONE 'Asia/Shanghai')::date,$4::date)>t.due AS late,
      ((t.kind='low' AND r.prev BETWEEN 1 AND 3) OR (t.kind='absence' AND r.prev=0)) AS repeated
      FROM history r JOIN tasks t ON t.lesson=r.lesson AND t.student=r.student JOIN accounts a ON a.id=t.student
      ORDER BY (t.closed IS NULL) DESC,late DESC,r.day DESC,t.id`,
      [term.id, leader(u), u.id, data.today],
    )
    if (role === 'head') {
      data.notes = await query(
        `SELECT r.lesson,r.student,a.name,r.room,r.for_head,l.day::text,c.kind AS system,c.name AS title
        FROM ratings r JOIN accounts a ON r.student=a.id JOIN lessons l ON l.id=r.lesson JOIN courses c ON c.id=l.course
        JOIN rooms h ON c.term=h.term AND r.room=h.name WHERE c.term=$1 AND h.head_id=$2 AND r.for_head<>'' ORDER BY l.day DESC`,
        [term.id, u.id],
      )
      data.balances = await query(
        `SELECT DISTINCT r.room,a.name,w.student,w.total,w.balance
         FROM rooms h JOIN courses c ON c.term=h.term
         JOIN roster r ON r.course=c.id AND r.room=h.name
         JOIN accounts a ON a.id=r.student JOIN student_wallet w ON w.student=a.id
         WHERE h.term=$1 AND h.head_id=$2 AND NOT a.deleted
         ORDER BY r.room,w.total DESC,w.student`,
        [term.id, u.id],
      )
    }
  }
  // 班主任切换历史相册时，待办、留言与班级星尘始终取当前班级。
  const albumTerm = role === 'head' && filter.album ? terms.find((t) => t.id === +filter.album) : term
  check(albumTerm, '学期不存在', 404)
  if (role === 'head') data.albumTerm = albumTerm
  data.courses = await query(
    `SELECT c.*,
    (SELECT count(*)::int FROM roster WHERE course=c.id) AS size,
    (SELECT jsonb_agg(jsonb_build_object('id',a.id,'name',a.name) ORDER BY a.id)
     FROM teaching m JOIN accounts a ON m.teacher=a.id WHERE m.course=c.id AND NOT a.deleted) AS staff
    FROM courses c WHERE c.term=$1 AND ($2 OR
      ($3='teacher' AND EXISTS(SELECT 1 FROM teaching WHERE teacher=$4 AND course=c.id))
      OR ($3='student' AND EXISTS(SELECT 1 FROM roster WHERE student=$4 AND course=c.id)))
    ORDER BY c.id`,
    [albumTerm.id, leader(u) || role === 'head', role, u.id],
  )
  const ids = data.courses.map((c) => c.id)
  if ((leader(u) && filter.report === '1') || role === 'student') {
    data.surveyLoaded = true
    data.answers = await query(
      `SELECT course${leader(u) ? ',scores,suggestion,message' : ''} FROM survey_answers
       WHERE course=ANY($1::int[]) AND ($2 OR student=$3) ORDER BY course,submitted DESC`,
      [ids, leader(u), u.id],
    )
  }
  data.lessons = await query(
    `SELECT l.id,l.day::text,l.version,l.course,a.name AS author
    FROM lessons l LEFT JOIN accounts a ON l.author=a.id WHERE l.course=ANY($1::int[]) ORDER BY day DESC`,
    [ids],
  )
  data.photos = await query(
    `SELECT p.id,l.course,l.day::text,p.lesson FROM photos p JOIN lessons l ON p.lesson=l.id
    WHERE l.course=ANY($1::int[]) ORDER BY l.day DESC,p.id DESC`,
    [ids],
  )
  if (role === 'teacher' || leader(u)) {
    data.roster = await query(
      `SELECT r.*,a.name FROM roster r JOIN accounts a ON a.id=r.student
      WHERE r.course=ANY($1::int[]) ORDER BY r.room,r.student`,
      [ids],
    )
  }
  if (role === 'teacher' || role === 'student') {
    data.ratings = await query(
      `SELECT r.lesson,r.stars,r.dust,r.for_student,l.course,l.day::text ${role === 'teacher' ? ',r.student,r.for_head' : ''}
      FROM ratings r JOIN lessons l ON l.id=r.lesson WHERE l.course=ANY($1::int[]) AND ($2 OR r.student=$3) ORDER BY l.day DESC`,
      [ids, role === 'teacher', u.id],
    )
  }
  return data
}
