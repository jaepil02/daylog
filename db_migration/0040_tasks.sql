-- 0040_tasks.sql
-- 역할: 태스크 도메인 본체 3테이블 생성 — tasks(태스크) · task_issues(이슈 보고) · task_activities(이력, append-only).
--       tasks의 UQ (user_id, id)와 task_issues의 UQ (task_id, id)가 각각 복합 FK 대상 키다.
-- 근거 문서:
--   docs/05_database/04_tasks.md                — 테이블 7·8·9 컬럼 명세(타입·NULL·DEFAULT)
--   docs/05_database/07_constraints_integrity.md — CHECK · UNIQUE · FK ON DELETE · 복합 FK 정본
--   docs/05_database/10_migrations_seed.md       — 0040 파일 계약 · 실행 순서
--   docs/05_database/erd.md                      — 관계 확인
-- 선행 전제: 0002(enum task_status · task_priority · issue_status · task_activity_kind) · 0010(profiles) · 0020(teams).
--            auth.users는 Supabase Auth가 관리하므로 생성하지 않고 FK 대상으로만 참조한다.
-- 범위 밖: 조회 인덱스는 0110, RLS 활성·정책은 0210, 트리거 함수·부착은 0300·0310이 담당한다.
--          (UNIQUE·PK가 자동 생성하는 인덱스만 이 파일에 남는다)

-- ---------------------------------------------------------------------------
-- 7. tasks — 태스크 (칸반·할일·간트·WBS 4탭이 공유하는 단일 테이블)
-- ---------------------------------------------------------------------------

create table if not exists public.tasks (
  id                uuid        not null default gen_random_uuid(),
  -- 담당자(assignee). 리더 할당 시 팀원 id를 지정한다 — 소유 축과 담당 축을 가르지 않는다.
  user_id           uuid        not null,
  -- 소속 팀. NULL = 개인 태스크. 팀 삭제 시 SET NULL로 개인 태스크가 되어 존속한다.
  team_id           uuid,
  -- 생성자(팀장 할당 시 팀장). DEFAULT auth.uid()가 위조·누락을 막고,
  -- nullable인 이유는 SET NULL FK가 생성자 계정 삭제 시 이 컬럼을 비워야 태스크가 존속하기 때문이다.
  created_by        uuid                 default auth.uid(),
  title             text        not null,
  description       text,
  status            public.task_status   not null default 'BACKLOG',
  priority          public.task_priority not null default 'MEDIUM',
  -- 난이도 1~5. 공수 정확도 산식의 난이도 상한(1 + 0.1 × difficulty) 입력이라 컬럼 가드(0300) 대상이다.
  difficulty        smallint    not null default 3,
  -- 마감일(사용자 시간대 기준)·간트 바 끝. 계획 이행률의 마감 도래 판정이자 납기 준수율의 기준일. 컬럼 가드 대상.
  due_date          date,
  -- 간트 바 시작. 컬럼 가드 대상.
  start_date        date,
  -- 제한 시간(분). 공수 정확도의 견적값이자 공수 소화율의 태스크별 상한. 컬럼 가드 대상.
  estimated_minutes integer,
  -- WBS 자기참조 계층. 부모 삭제 시 SET NULL로 자식이 최상위로 승격한다.
  -- 계층 무결성(자기참조·순환·3단계 상한)의 정본은 tasks_hierarchy_guard 트리거(0300)다.
  parent_id         uuid,
  -- fractional ordering — 이동 시 1행만 UPDATE한다. numeric은 임의 정밀도라
  -- 중간값 고갈로 순서가 깨지는 double의 한계가 없어 중간값 산출을 DB(move_task RPC)에 둔다.
  -- UNIQUE를 걸지 않으므로 동률이 생길 수 있어 정본 정렬은 ORDER BY sort_key, id다.
  sort_key          numeric     not null,
  -- 완료 시각. status DONE 진입·이탈에 sync_completed_at 트리거(0300)가 동기화한다.
  completed_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint tasks_pkey primary key (id),

  constraint tasks_title_len_chk
    check (char_length(title) between 1 and 100),
  constraint tasks_estimated_minutes_chk
    check (estimated_minutes is null or estimated_minutes > 0),
  constraint tasks_difficulty_chk
    check (difficulty between 1 and 5),

  -- 복합 FK 대상 키 — work_log_entries·task_issues가 (user_id, task_id)로 참조한다.
  -- 소유자를 FK에 포함해 타 계정 태스크 참조를 DB가 거부하게 한다(FK 검사는 RLS를 우회한다).
  constraint tasks_user_id_id_key unique (user_id, id),

  -- 담당자 계정이 지워지면 태스크도 사라진다(태스크 본체의 존폐를 정하는 FK).
  constraint tasks_user_fk foreign key (user_id)
    references auth.users (id) on delete cascade,
  -- SET NULL이라야 팀 삭제 시 태스크가 개인 태스크로 존속한다.
  -- NO ACTION이면 참조가 남아 팀 삭제 자체가 거부되어 "태스크 존속" 서술이 성립하지 않는다.
  constraint tasks_team_fk foreign key (team_id)
    references public.teams (id) on delete set null,
  -- 생성자(팀장)만 탈퇴하면 담당자의 태스크로 존속하고 created_by만 NULL이 된다.
  constraint tasks_created_by_fk foreign key (created_by)
    references auth.users (id) on delete set null,
  -- 부모 삭제 시 자식을 최상위로 승격한다(계층만 해제, 태스크 보존).
  constraint tasks_parent_fk foreign key (parent_id)
    references public.tasks (id) on delete set null
);

-- ---------------------------------------------------------------------------
-- 8. task_issues — 태스크 이슈 보고
-- ---------------------------------------------------------------------------

create table if not exists public.task_issues (
  id               uuid        not null default gen_random_uuid(),
  -- 보고자가 아니라 대상 태스크의 담당자다. 복합 FK가 담당자와의 일치를 강제하므로
  -- 타 계정 태스크 uuid를 아는 사용자가 그 태스크에 이슈를 심는 경로가 막힌다.
  user_id          uuid        not null,
  task_id          uuid        not null,
  -- 보고자(담당자 본인 또는 리더·admin). 담당자와 별도 컬럼이라 팀장이 팀원 태스크에 이슈를 다는 정상 경로가 성립한다.
  reporter_id      uuid        not null,
  -- 작성 후 불변. 불변 강제는 task_issues_guard 트리거(0300)가 맡고 여기서는 길이만 본다.
  content          text        not null,
  status           public.issue_status not null default 'OPEN',
  -- 해결 처리자. 클라이언트 입력을 무시하고 트리거가 auth.uid()로 강제 세팅한다.
  resolved_by      uuid,
  resolved_at      timestamptz,
  -- 처리 내용. 해결 처리 시 함께 기록하며 NULL → 값 1회만 허용(기록 후 불변)한다.
  -- 1회 기록 판정은 task_issues_guard 트리거가 맡고, 여기서는 nullable + 길이만 본다.
  resolution       text,
  -- 승격으로 만들어진 태스크. 승격 태스크를 지우면 SET NULL로 비워져 재승격이 다시 가능해진다.
  promoted_task_id uuid,
  created_at       timestamptz not null default now(),

  constraint task_issues_pkey primary key (id),

  constraint task_issues_content_len_chk
    check (char_length(content) between 1 and 1000),
  -- nullable이라 미처리 이슈가 통과하고, 값이 들어오면 길이를 강제한다.
  constraint task_issues_resolution_len_chk
    check (resolution is null or char_length(resolution) between 1 and 1000),

  -- 복합 FK 대상 키 — task_comments가 (task_id, issue_id)로 참조한다.
  -- 대상 태스크를 키에 포함해 "댓글이 가리키는 이슈가 그 댓글의 태스크에 속한다"를 DB가 강제하게 한다.
  constraint task_issues_task_id_id_key unique (task_id, id),

  -- 교차 소유자 참조 차단용 복합 FK. 태스크 삭제 시 이슈 동반 삭제.
  constraint task_issues_task_fk foreign key (user_id, task_id)
    references public.tasks (user_id, id) on delete cascade,
  constraint task_issues_reporter_fk foreign key (reporter_id)
    references auth.users (id) on delete cascade,
  -- 처리자 계정이 지워져도 해결 사실은 남고 귀속만 소실된다.
  constraint task_issues_resolved_by_fk foreign key (resolved_by)
    references auth.users (id) on delete set null,
  -- 승격 결과 태스크가 지워져도 이슈 이력은 남는다.
  constraint task_issues_promoted_task_fk foreign key (promoted_task_id)
    references public.tasks (id) on delete set null
);

-- ---------------------------------------------------------------------------
-- 9. task_activities — 태스크 이력 (append-only)
--    쓰기 경로는 task_activity_log(security definer) 트리거(0300) 하나다.
--    사용자 세션 INSERT·UPDATE·DELETE 정책을 0210에서 만들지 않으므로 RLS가 기본 거부한다.
-- ---------------------------------------------------------------------------

create table if not exists public.task_activities (
  id         uuid        not null default gen_random_uuid(),
  task_id    uuid        not null,
  -- 행위자. 탈퇴해도 이력은 남는다.
  actor_id   uuid,
  kind       public.task_activity_kind not null,
  -- 대상 컬럼이 enum·uuid·date·integer·smallint로 제각각이라 타입별 컬럼 대신 문자열 표현으로 통일한다.
  -- CREATED·ISSUE_* 는 from_value가 NULL이다.
  from_value text,
  to_value   text,
  created_at timestamptz not null default now(),

  constraint task_activities_pkey primary key (id),

  constraint task_activities_task_fk foreign key (task_id)
    references public.tasks (id) on delete cascade,
  constraint task_activities_actor_fk foreign key (actor_id)
    references auth.users (id) on delete set null
);
