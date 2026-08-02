# 10 Realtime·Storage 아키텍처 (Realtime & Storage)

> **대상**: Realtime publication 3종 · 채널 규약(refCount 코어 · 페이로드 신뢰 경계) + Storage 버킷 2종 · 경로 규약 · 업로드/다운로드 흐름
> **작성일**: 2026-07-29
> **개정일**: 2026-08-02 — **project-docs 버킷 신설**(1010 · D-31)로 버킷 1 → **2종** · storage 정책 3 → **6개**. realtime은 3종 그대로다(문서·마일스톤은 등재하지 않았다)
> **개정일**: 2026-08-01 — realtime에 task_links가 등재돼 3종이 됐고, avatars·task-attachments 버킷이 0640에서 제거돼 버킷이 1종으로 줄었다
> **원천**: daylog/src/lib/realtime/{channel,notifications,teamTasks,index}.ts · daylog/src/components/layout/AppShell.tsx · daylog/src/app/(app)/board/(views)/layout.tsx · daylog/src/lib/data/mutations/attachments.ts · db_migration/1000_storage_buckets_and_realtime.sql · 0600_notifications.sql · 0640_drop_unused_objects.sql · 0680_task_links.sql · 라이브 storage.buckets·pg_publication_tables·pg_policies 실측(2026-08-01)

Realtime과 Storage는 **테이블 조회가 아닌 표면**이라 따로 다룬다. 둘 다 범위가 좁다 — Realtime 등재는 **3테이블**(tasks · notifications · task_links), Storage 버킷은 **2종**(task-files · project-docs)이다. 좁은 범위 자체가 1차 통제다.

두 버킷 다 **비공개**라 영구 공개 URL이 존재하지 않고 다운로드가 단기 서명 URL(60초)로만 이뤄진다. 권한 판정 축은 **경로 첫 세그먼트**이며 — task-files는 태스크 id를, project-docs는 프로젝트 id를 uuid로 파싱해 가시성을 판정한다.

---

## Realtime 등재 범위

| publication 등재 | 신설처 | 용도 |
|------------------|--------|------|
| public.tasks | 마이그레이션 1000 | 팀 보드 동기화 — 같은 팀이 동시에 보드를 볼 때 카드 상태·순서를 맞춘다 |
| public.notifications | 마이그레이션 0600 | 인앱 알림 도착 반영 · 미읽음 배지 갱신 |
| public.task_links | 마이그레이션 0680 | 간트 의존관계 동기화 — 링크는 태스크 두 개를 잇는 관계라 tasks 이벤트만으로는 화살표 변화가 전달되지 않는다 |

전체 테이블 등재가 아니라 **명시 3건**이다. 업무 기록·효율·팀 집계에는 실시간을 두지 않는다 — 개인 작업 화면이라 동시 편집 충돌이 없고, 집계는 무효화 후 재조회로 충분하다.

---

## 채널 2종 — 구독 테이블은 3종

| 채널 | 구독 테이블 | 필터 | 캐시 결합 | 마운트 위치 |
|------|-------------|------|-----------|-------------|
| notifications:{uid} | notifications | user_id 등가 | **INSERT는 페이로드를 신뢰**해 목록에 반영하고 알림 키를 무효화한다. UPDATE·DELETE는 무효화만 한다 | 앱 셸 1회(전 화면 공통) |
| team-tasks:{teamId} | tasks · task_links | tasks는 team_id 등가 · task_links는 필터 없음 · 둘 다 전 이벤트 | **무효화만** 한다 — tasks · 간트 · WBS · task-links 키를 함께 비운다 | 업무 허브 레이아웃에서 **소속 팀 수만큼** |

task_links 구독에 팀 필터를 걸지 않는 것은 **링크 행에 team_id 컬럼이 없기 때문**이다. 좁히는 일은 RLS가 한다 — task_links_select가 "양쪽 태스크가 모두 보일 때만"이라 세션이 받는 이벤트는 이미 가시 범위 안이다. 링크 조회 키도 같은 이유로 기간 창을 두지 않는 전건 조회다 — 한쪽 끝만 창에 드는 링크를 서버에서 자르면 화살표의 반대쪽이 사라진다.

**페이로드 신뢰 경계가 두 채널에서 갈리는 이유**를 명시한다. postgres_changes의 INSERT·UPDATE에는 RLS가 적용되지만 **DELETE 이벤트에는 적용되지 않는다** — 구 행의 식별자만 전달되므로 페이로드를 믿으면 격리가 깨진다. 알림 채널은 INSERT만 페이로드를 쓰고 구독 필터가 select 정책과 같은 축이라 안전하며, 팀 태스크 채널은 DELETE를 포함한 전 이벤트를 받으므로 페이로드를 아예 쓰지 않는다.

팀 태스크 구독 축이 **소속 팀**인 이유도 실측 결함에서 나왔다 — 리딩 팀 축으로 두면 팀원 세션에서는 구독 자체가 서지 않아 팀장이 배정한 태스크가 새로고침 전까지 나타나지 않았다.

---

## 구독 코어 계약

1. **구독 순서** — 채널 생성 → 바인딩 → subscribe → 성립 후 초기 select. 초기 select를 성립 콜백 안에 두면 select 완료와 구독 성립 사이의 유실 창이 닫히고, 재연결 시 같은 콜백이 다시 발화하므로 끊긴 구간 복구가 같은 경로로 처리된다.
2. **채널 정리** — 채널명당 refCount를 모듈 스코프 레지스트리로 센다. 0이 되면 채널을 제거하며, 개발 모드의 즉시 재마운트는 microtask 지연 해제로 흡수한다.
3. **바인딩 시점** — postgres_changes 바인딩은 subscribe 전에만 유효하므로 **채널을 처음 획득한 소비자만 바인딩**한다. 같은 이름의 후속 소비자는 성립 콜백만 얹는다(채널명 1개 = 논리 구독 1개).
4. 식별자가 아직 로딩 중이면 구독하지 않는다. 콜백은 ref로 고정해 매 렌더 새 함수가 와도 재구독하지 않는다.

공개 표면(lib/realtime의 인덱스)은 구독 훅·옵션 타입·팀 태스크 훅·구독 마운트 컴포넌트만 내보낸다 — 알림 훅은 공개 표면에 두지 않고 셸이 직접 import한다.

---

## Storage 버킷 2종

| 버킷 | 공개 | 상한 | mime | 정책 | 경로 규약 |
|------|------|------|------|------|-----------|
| task-files | **비공개** | 10MB | **15종**(이미지 4 · pdf · txt · csv · md · office 6 · zip) | 3개(S·I·D — **UPDATE 없음**) | {task_id}/{uuid}_{file_name} |
| **project-docs** | **비공개** | **50MB** | **18종**(15종 + **HWP 3종 MIME** — x-hwp · haansofthwp · vnd.hancom.hwp) | 3개(S·I·D — **UPDATE 없음**) | {project_id}/{document_id}/{uuid}_{file_name} |

- **경로 첫 세그먼트가 권한 축이다.** task-files는 태스크 uuid(쓰기는 is_my_member까지), project-docs는 프로젝트 uuid(읽기는 가시성 3축 · 쓰기는 can_author_project — VIEWER 제외 참여자 · 삭제는 admin 전용)를 본다.
- **두 버킷 다 UPDATE 정책이 없는 것은 규약이다** — task-files는 교체 = 삭제 후 재업로드이고, project-docs는 버전이 append-only라 교체 개념 자체가 없다(잘못 올린 파일은 새 버전으로 덮는다).
- storage.objects 정책은 **6개**(버킷당 3)다.
- **task-files를 재사용하지 않고 버킷을 분리한 이유**(D-31): 산출물은 보존 기간(프로젝트 생명주기)·경로 규약·허용 MIME(HWP 등)·용량(50MB)이 태스크 첨부와 전부 다르고, 무엇보다 task 삭제 CASCADE가 산출물에 닿으면 안 된다. 오브젝트 키가 버전 번호가 아니라 uuid인 이유는 번호를 add_document_version RPC가 채번하는데 Storage 업로드가 그보다 먼저이기 때문이다([../05_database/16_documents.md](../05_database/16_documents.md)).
- **avatars와 task-attachments 버킷은 0640에서 제거됐다.** avatars는 업로드 표면이 끝내 만들어지지 않아 카탈로그 행과 정책 4종을 함께 지웠고(프로필 사진 업로드는 미구현 잔여 작업이다), task-attachments는 정책 0개의 잔재였다.
- 객체 수(2026-08-02): task-files **0건** · project-docs **1건**(Phase 2 검증 실오브젝트 design-doc.md).

---

## 첨부 업로드·다운로드 흐름

```
업로드
 ① 클라이언트 선검증 — 크기(10MB) · 허용 mime
 ② Storage 업로드 — 경로 {task_id}/{uuid}_{file_name}
 ③ task_attachments 메타 행 INSERT(업로더 본인 · 관할 팀 태스크만 통과)
 ④ 실패 시 업로드한 객체를 제거해 고아 파일을 남기지 않는다

다운로드
 ① task_attachments에서 경로를 읽는다(태스크 가시 범위)
 ② **60초 서명 URL** 발급 → 새 창으로 연다
```

- 비공개 버킷이라 영구 공개 URL이 존재하지 않는다. **서명 URL의 수명이 60초**라 링크가 유출돼도 창이 좁다.
- 삭제는 업로더 본인 또는 관할 리더만 가능하며, 메타 행과 객체를 함께 지운다.
- 파일 종류·크기 위반은 업로드 전에 task.attachment_too_large · task.attachment_type_not_allowed로 거른다.
- 클라이언트 선검증 목록과 버킷 설정이 어긋나면 통과한 업로드가 뒤늦게 깨지고 고아 객체만 남으므로, 상한(10MB)과 허용 mime는 **버킷 설정을 정본**으로 두고 앱 상수를 맞춘다.

---

## 범위 밖

- **웹푸시·브라우저 알림을 쓰지 않는다.** 알림은 인앱 단일 채널이며 Realtime이 도착 반영을 담당한다.
- **Storage에 업무 기록·요약 산출물을 저장하지 않는다.** 파일 표면은 태스크 첨부와 프로젝트 산출물 둘이다. 산출물의 업로드 순서(Storage 먼저 → RPC 메타 · 실패 보상 삭제)와 다운로드 전 감사 기록은 [../06_api/18_documents.md](../06_api/18_documents.md)가 정본이다.
- **Realtime broadcast·presence를 쓰지 않는다.** 사용하는 것은 postgres_changes뿐이다.

---

## 관련 문서

- 데이터 흐름 → [04_request_data_flow.md](./04_request_data_flow.md)
- 접근 모델 → [03_rls_owner_isolation.md](./03_rls_owner_isolation.md)
- 태스크 스키마 → [../05_database/04_tasks.md](../05_database/04_tasks.md)
- 배포·프로비저닝 → [08_deployment_topology.md](./08_deployment_topology.md)
- 팀 RBAC 접근 제어 → [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)
