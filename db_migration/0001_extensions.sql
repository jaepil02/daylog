-- 0001_extensions.sql
-- 확장 설치 자리표시자 — 현재 도메인이 요구하는 확장이 없어 본문을 비워 둔다.
-- (근거: docs/05_database/10_migrations_seed.md — 마이그레이션 파일 목록 0001~0002 기반)

-- gen_random_uuid()는 PostgreSQL 17 코어 제공이라 pgcrypto가 필요 없다(PG13 이전에만 의존).
-- date_bin()도 PG14+ 코어 제공이라 별도 확장이 필요 없다(work_logs 30분 격자 CHECK).
-- 도메인 외 확장은 추가하지 않는다 — 파일 자체는 실행 순서 계약(0001)을 지키기 위해 남긴다.
