CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY,applied_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS users(
 id TEXT PRIMARY KEY,login TEXT NOT NULL COLLATE NOCASE UNIQUE,display_name TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN('teacher','student')),password_salt TEXT NOT NULL,password_hash TEXT NOT NULL,
 created_at INTEGER NOT NULL,UNIQUE(id,role));
CREATE TABLE IF NOT EXISTS sessions(
 token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL,created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS semesters(
 id TEXT PRIMARY KEY,teacher_id TEXT NOT NULL,teacher_role TEXT NOT NULL DEFAULT 'teacher' CHECK(teacher_role='teacher'),
 name TEXT NOT NULL,start_date TEXT NOT NULL,end_date TEXT NOT NULL,created_at INTEGER NOT NULL,
 CHECK(start_date<=end_date),UNIQUE(id,teacher_id),FOREIGN KEY(teacher_id,teacher_role) REFERENCES users(id,role));
CREATE TABLE IF NOT EXISTS teaching_courses(
 id TEXT PRIMARY KEY,teacher_id TEXT NOT NULL,semester_id TEXT NOT NULL,title TEXT NOT NULL,subject_key TEXT NOT NULL,
 created_at INTEGER NOT NULL,UNIQUE(id,teacher_id),FOREIGN KEY(semester_id,teacher_id) REFERENCES semesters(id,teacher_id));
CREATE TABLE IF NOT EXISTS classes(
 id TEXT PRIMARY KEY,teacher_id TEXT NOT NULL,course_id TEXT NOT NULL,name TEXT NOT NULL,join_code TEXT NOT NULL UNIQUE,
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),created_at INTEGER NOT NULL,
 UNIQUE(id,course_id,teacher_id),FOREIGN KEY(course_id,teacher_id) REFERENCES teaching_courses(id,teacher_id));
CREATE TABLE IF NOT EXISTS enrollments(
 class_id TEXT NOT NULL REFERENCES classes(id),student_id TEXT NOT NULL,student_role TEXT NOT NULL DEFAULT 'student' CHECK(student_role='student'),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),joined_at INTEGER NOT NULL,
 PRIMARY KEY(class_id,student_id),FOREIGN KEY(student_id,student_role) REFERENCES users(id,role));
CREATE TABLE IF NOT EXISTS lessons(
 id TEXT PRIMARY KEY,teacher_id TEXT NOT NULL,course_id TEXT NOT NULL,title TEXT NOT NULL,week_no INTEGER NOT NULL CHECK(week_no BETWEEN 1 AND 53),
 position INTEGER NOT NULL,lesson_date TEXT,created_at INTEGER NOT NULL,UNIQUE(id,teacher_id),UNIQUE(id,course_id,teacher_id),
 FOREIGN KEY(course_id,teacher_id) REFERENCES teaching_courses(id,teacher_id));
CREATE TABLE IF NOT EXISTS lesson_completions(
 lesson_id TEXT PRIMARY KEY,teacher_id TEXT NOT NULL,completed_at INTEGER NOT NULL,
 FOREIGN KEY(lesson_id,teacher_id) REFERENCES lessons(id,teacher_id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS materials(
 id TEXT PRIMARY KEY,teacher_id TEXT NOT NULL,teacher_role TEXT NOT NULL DEFAULT 'teacher' CHECK(teacher_role='teacher'),
 title TEXT NOT NULL,directory TEXT NOT NULL UNIQUE,created_at INTEGER NOT NULL,UNIQUE(id,teacher_id),
 FOREIGN KEY(teacher_id,teacher_role) REFERENCES users(id,role));
CREATE TABLE IF NOT EXISTS lesson_materials(
 lesson_id TEXT NOT NULL,material_id TEXT NOT NULL,teacher_id TEXT NOT NULL,position INTEGER NOT NULL,
 PRIMARY KEY(lesson_id,material_id,teacher_id),
 FOREIGN KEY(lesson_id,teacher_id) REFERENCES lessons(id,teacher_id),FOREIGN KEY(material_id,teacher_id) REFERENCES materials(id,teacher_id));
CREATE TABLE IF NOT EXISTS publications(
 id TEXT PRIMARY KEY,teacher_id TEXT NOT NULL,course_id TEXT NOT NULL,class_id TEXT NOT NULL,lesson_id TEXT NOT NULL,material_id TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN('published','revoked')),published_at INTEGER NOT NULL,generation INTEGER NOT NULL DEFAULT 1,
 UNIQUE(class_id,lesson_id,material_id),UNIQUE(id,material_id),UNIQUE(id,class_id),
 FOREIGN KEY(class_id,course_id,teacher_id) REFERENCES classes(id,course_id,teacher_id),
 FOREIGN KEY(lesson_id,course_id,teacher_id) REFERENCES lessons(id,course_id,teacher_id),
 FOREIGN KEY(lesson_id,material_id,teacher_id) REFERENCES lesson_materials(lesson_id,material_id,teacher_id));
CREATE TABLE IF NOT EXISTS read_receipts(
 publication_id TEXT NOT NULL,student_id TEXT NOT NULL,class_id TEXT NOT NULL,opened_at INTEGER NOT NULL,
 PRIMARY KEY(publication_id,student_id),FOREIGN KEY(publication_id,class_id) REFERENCES publications(id,class_id),
 FOREIGN KEY(class_id,student_id) REFERENCES enrollments(class_id,student_id));
CREATE TABLE IF NOT EXISTS preview_tokens(
 token_hash TEXT PRIMARY KEY,session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
 material_id TEXT NOT NULL REFERENCES materials(id),publication_id TEXT,expires_at INTEGER NOT NULL,
 FOREIGN KEY(publication_id,material_id) REFERENCES publications(id,material_id));
CREATE INDEX IF NOT EXISTS publications_class ON publications(class_id,status);
CREATE INDEX IF NOT EXISTS enrollment_student ON enrollments(student_id,active);
CREATE INDEX IF NOT EXISTS lesson_course ON lessons(course_id,week_no,position);
CREATE TABLE IF NOT EXISTS course_slots(
 id TEXT PRIMARY KEY, teacher_id TEXT NOT NULL, course_id TEXT NOT NULL, class_id TEXT,
 weekday INTEGER NOT NULL CHECK(weekday BETWEEN 1 AND 7),
 first_week INTEGER NOT NULL, last_week INTEGER NOT NULL,
 frequency TEXT NOT NULL CHECK(frequency IN ('all','odd','even')),
 start_time TEXT, end_time TEXT, room TEXT,
 FOREIGN KEY(course_id,teacher_id) REFERENCES teaching_courses(id,teacher_id),
 FOREIGN KEY(class_id,course_id,teacher_id) REFERENCES classes(id,course_id,teacher_id));
CREATE TABLE IF NOT EXISTS lesson_details(
 lesson_id TEXT PRIMARY KEY, teacher_id TEXT NOT NULL, course_id TEXT NOT NULL, class_id TEXT,
 start_time TEXT, end_time TEXT, room TEXT,
 slot_id TEXT REFERENCES course_slots(id) ON DELETE SET NULL, original_week INTEGER,
 UNIQUE(slot_id,original_week),
 FOREIGN KEY(lesson_id,course_id,teacher_id) REFERENCES lessons(id,course_id,teacher_id),
 FOREIGN KEY(class_id,course_id,teacher_id) REFERENCES classes(id,course_id,teacher_id));
CREATE TABLE IF NOT EXISTS workshop_sources(
 material_id TEXT PRIMARY KEY, teacher_id TEXT NOT NULL, project_id TEXT NOT NULL,
 version_id TEXT NOT NULL, version_no INTEGER NOT NULL,
 UNIQUE(teacher_id,project_id,version_id),
 FOREIGN KEY(material_id,teacher_id) REFERENCES materials(id,teacher_id));

CREATE TABLE IF NOT EXISTS publication_names(
 publication_id TEXT PRIMARY KEY REFERENCES publications(id), label TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reading_positions(
 publication_id TEXT NOT NULL REFERENCES publications(id), student_id TEXT NOT NULL REFERENCES users(id),
 generation INTEGER NOT NULL, page INTEGER NOT NULL CHECK(page BETWEEN 1 AND 61),
 PRIMARY KEY(publication_id,student_id,generation));
CREATE TABLE IF NOT EXISTS practice_receipts(
 publication_id TEXT NOT NULL REFERENCES publications(id), student_id TEXT NOT NULL REFERENCES users(id),
 generation INTEGER NOT NULL, page INTEGER NOT NULL, question TEXT NOT NULL,
 attempts INTEGER NOT NULL, correct INTEGER NOT NULL,
 PRIMARY KEY(publication_id,student_id,generation,page,question));

CREATE TABLE IF NOT EXISTS publication_practice(
 publication_id TEXT PRIMARY KEY REFERENCES publications(id), prompt TEXT NOT NULL,
 answer TEXT NOT NULL, hint TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS practice_rules(
 publication_id TEXT PRIMARY KEY REFERENCES publications(id), rule TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS practice_submissions(
 publication_id TEXT NOT NULL REFERENCES publications(id),student_id TEXT NOT NULL REFERENCES users(id),
 generation INTEGER NOT NULL, submission_id TEXT NOT NULL, rule_version INTEGER NOT NULL,
 correct INTEGER, message TEXT NOT NULL, first_attempt INTEGER NOT NULL,
 PRIMARY KEY(publication_id,student_id,generation,submission_id));
