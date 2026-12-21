CREATE TABLE accounts (
  id serial PRIMARY KEY, username text NOT NULL, name text NOT NULL,
  role text NOT NULL CHECK(role IN ('admin','principal','director','teacher','head','student')),
  dual boolean NOT NULL DEFAULT false,
  identity_key text, school_no text, password_hash text NOT NULL, initial boolean NOT NULL DEFAULT true,
  avatar int NOT NULL DEFAULT 0, deleted boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX active_username ON accounts(username) WHERE NOT deleted;
CREATE UNIQUE INDEX active_identity ON accounts(identity_key) WHERE NOT deleted;
CREATE UNIQUE INDEX active_number ON accounts(school_no) WHERE NOT deleted;
CREATE TABLE sessions (
  token text PRIMARY KEY, uid int NOT NULL REFERENCES accounts, expires timestamptz NOT NULL
);
CREATE INDEX sessions_uid ON sessions(uid);
CREATE TABLE terms (
  id serial PRIMARY KEY, title text UNIQUE NOT NULL, starts date NOT NULL, ends date NOT NULL,
  active boolean NOT NULL DEFAULT true, preview jsonb NOT NULL, CHECK (ends>=starts)
);
CREATE UNIQUE INDEX current_term ON terms(active) WHERE active;
CREATE TABLE rooms (
  term int REFERENCES terms, name text, head_id int REFERENCES accounts,
  PRIMARY KEY(term,name)
);
CREATE TABLE courses (
  id serial PRIMARY KEY, term int NOT NULL REFERENCES terms,
  kind text NOT NULL CHECK(kind IN ('club','elective')),
  name text NOT NULL, grade int NOT NULL, category text NOT NULL,
  schedule text NOT NULL, days int[] NOT NULL, location text NOT NULL
);
CREATE TABLE teaching (
  course int REFERENCES courses, teacher int REFERENCES accounts, PRIMARY KEY(course,teacher)
);
CREATE TABLE roster (
  course int REFERENCES courses, student int REFERENCES accounts, room text NOT NULL,
  PRIMARY KEY(course,student)
);
CREATE INDEX student_courses ON roster(student);
CREATE TABLE lessons (
  id serial PRIMARY KEY, course int NOT NULL REFERENCES courses, day date NOT NULL,
  version int NOT NULL DEFAULT 0, author int REFERENCES accounts, updated timestamptz,
  UNIQUE(course,day)
);
CREATE TABLE ratings (
  lesson int REFERENCES lessons, student int REFERENCES accounts, room text NOT NULL,
  stars int NOT NULL CHECK(stars BETWEEN 0 AND 6),
  for_student text NOT NULL, for_head text NOT NULL, PRIMARY KEY (lesson,student)
);
CREATE INDEX student_ratings ON ratings(student);
CREATE TABLE tasks (
  id serial PRIMARY KEY, lesson int NOT NULL, student int NOT NULL, kind text NOT NULL,
  due date NOT NULL, result text, closed timestamptz, handled_by int REFERENCES accounts,
  UNIQUE(lesson,student), FOREIGN KEY(lesson,student) REFERENCES ratings(lesson,student)
);
CREATE TABLE photos (
  id serial PRIMARY KEY, lesson int NOT NULL REFERENCES lessons, author int NOT NULL REFERENCES accounts,
  data bytea NOT NULL, thumb bytea NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX photo_lesson ON photos(lesson);
CREATE TABLE purchases (
  student int REFERENCES accounts, avatar int, price int NOT NULL, PRIMARY KEY(student,avatar)
);
