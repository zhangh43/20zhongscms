ALTER TABLE accounts ADD COLUMN theme text NOT NULL DEFAULT 'white'
  CHECK (theme IN ('white','mint','violet','starry'));
ALTER TABLE terms ADD COLUMN survey_open boolean NOT NULL DEFAULT false;
CREATE TABLE survey_answers (
  course int, student int,
  scores int[] NOT NULL CHECK (array_dims(scores) = '[1:6]' AND cardinality(scores) = 6
    AND array_position(scores,NULL) IS NULL AND 1 <= ALL(scores) AND 5 >= ALL(scores)),
  suggestion varchar(500) NOT NULL, message varchar(500) NOT NULL,
  submitted timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(course,student),
  FOREIGN KEY(course,student) REFERENCES roster(course,student)
);
CREATE INDEX survey_student ON survey_answers(student);

CREATE TABLE gift_orders (
  id serial PRIMARY KEY,
  student int NOT NULL REFERENCES accounts,
  term int NOT NULL, room text NOT NULL,
  gift text NOT NULL CHECK (gift IN ('pen','notebook','award')),
  price int NOT NULL CHECK (price>0),
  request_id text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz, delivered_by int REFERENCES accounts,
  CHECK ((delivered_at IS NULL) = (delivered_by IS NULL)),
  FOREIGN KEY(term,room) REFERENCES rooms(term,name),
  UNIQUE(student,request_id)
);
CREATE INDEX gift_room ON gift_orders(term,room);
ALTER TABLE ratings ADD COLUMN dust int GENERATED ALWAYS AS
  (CASE stars WHEN 6 THEN 3 WHEN 5 THEN 1 ELSE 0 END) STORED;

-- 各项独立汇总，避免不同课次和多笔兑换相互重复计数。
CREATE VIEW student_wallet AS
  SELECT student,total,greatest(0,total-spent) AS balance,greatest(0,spent-total) AS shortfall FROM (
    SELECT a.id AS student,coalesce(r.earned,0)::int AS total,
      (coalesce(p.cost,0)+coalesce(g.cost,0))::int AS spent
    FROM accounts a
    LEFT JOIN (SELECT student,sum(dust) AS earned FROM ratings GROUP BY student) r ON r.student=a.id
    LEFT JOIN (SELECT student,sum(price) AS cost FROM purchases GROUP BY student) p ON p.student=a.id
    LEFT JOIN (SELECT student,sum(price) AS cost FROM gift_orders GROUP BY student) g ON g.student=a.id
    WHERE a.role='student'
  ) w;
