# 전북대학교 방산 AI 부트캠프 학생관리 DB 설계서

## 1. 문서 목적

현재 Google Sheets와 Apps Script로 운영 중인 학생 신청, 수강, 이수, 이수증, 활동 마일리지, 장학금 데이터를 MySQL 기반 학생관리 시스템으로 이전하기 위한 1차 설계서다.

이 설계의 핵심 목표는 다음과 같다.

- 학생을 여러 시트에 반복 입력하지 않고 하나의 학생 마스터로 통합한다.
- 경진대회, 초급·중급·고급 과정, 견학, 특강, 세미나를 동일한 구조로 관리한다.
- 신청, 취소, 수강, 출석, 이수 상태를 서로 분리해 이력을 보존한다.
- 마일리지는 현재 합계만 저장하지 않고 적립·차감 원장으로 관리한다.
- 이수증 발급과 학생 열람 이력을 보존한다.
- 장학금 대상 선정, 신청, 심사, 지급 이력을 분리한다.
- 기존 Google Sheet 행까지 추적할 수 있도록 마이그레이션 출처를 남긴다.

문서 기준일: 2026-09-21

---

## 2. 조사한 원본 파일

### 2.1 2026 경진대회·초급과정 신청 접수 관리대장

| 원본 탭 | 주요 내용 | DB 이전 대상 |
|---|---|---|
| `idea_contest_teams` | 팀 신청, 대표자, 팀명, 아이디어, 동의, 접수 상태 | `applications`, `contest_teams` |
| `idea_contest_members` | 팀별 대표자·팀원 | `contest_team_members`, `students` |
| `idea_contest_individuals` | 팀 미편성 개인 신청, 관심 분야, 매칭 팀 | `applications`, `contest_individual_preferences` |
| `program_applications` | 초급과정 신청자 개인정보, 지원동기, AI 서비스 | `applications`, `enrollments`, `ai_service_requests` |
| `application_change_log` | 신청 변경·취소 기록 | `application_change_logs` |
| `통합관리` | 신청·수강 현황을 합친 관리용 결과표 | DB 뷰로 재생성, 직접 이관하지 않음 |
| `운영설정` | 프로그램별 접수 스위치 | `system_settings` 또는 `program_offerings` |
| `방위산업육성개론` | 교과목 수강생 기초 명단 | `students`, `enrollments` |
| `llm신청명단` | 프로그램별 지정 AI 서비스 신청 | `ai_service_requests` |
| 기타 보조 탭 | 오픈채팅방, 중복 명단, 메모 | 검토 자료로만 사용 |

### 2.2 학생 이수·장학금 관리대장(샘플)

| 원본 탭 | 주요 내용 | DB 이전 대상 |
|---|---|---|
| `학생 기본정보` | 학생ID, 학번, 대학, 학과, 이메일, 연락처 | `students`, `student_emails` |
| `교육 이수현황` | 과정, 기간, 진도율, 이수상태, 마일리지 | `enrollments`, `program_completions`, `mileage_ledger` |
| `마일리지·장학금` | 활동 점수, 신청금액, 지급상태 | `activities`, `mileage_ledger`, `scholarship_*` |
| `입력기준` | 이수율, 최소 마일리지, 장학금 한도 | `completion_policies`, `mileage_rules`, `scholarship_rounds` |
| `benefits` | 초급·중급 이수, 이수증, 장학금 상태를 한 행에 저장 | 여러 정규화 테이블로 분해 |
| `scholarship_applications` | 계좌정보, 통장사본, 심사상태 | `scholarship_applications`, `stored_files` |
| `certificate_issuance_log` | 이수증 생성 이력 | `certificates` |
| `certificate_access_log` | 홈페이지 이수증 열람 이력 | `certificate_access_logs` |
| `국방사업관리사` | 수료자 명단 | `enrollments`, `program_completions` |

### 2.3 2026 첨단산업 인재양성 부트캠프_전북대학교_인재등록_엑셀_템플릿

| 원본 탭 | 주요 내용 | DB 이전 대상 |
|---|---|---|
| `Sheet1` | 학번, 성명, 연락처, 대학, 학과, 생년월일, 과정·교과목, 이수·취업 정보 | `students`, `enrollments`, `career_outcomes` |
| `프로그램정보` | 프로그램명, 교과목명, 학과 기준정보 | `programs`, `courses`, `departments` |
| `대학교 목록` | 대학명 기준 목록 | `institutions` 기준자료 |
| `Sheet1 (2)` | 다른 형태의 인재등록 자료 | 중복 검증 후 `Sheet1`과 통합 |
| `시트2` | 과목 신청 원본 | `applications`, `enrollments` |

`Sheet1`은 학생 한 명이 수강한 교과목 수만큼 반복되므로 학생 정보와 수강 정보를 분리해야 한다.

### 2.4 학생 최종 명단

| 원본 탭 | 주요 내용 | DB 이전 대상 |
|---|---|---|
| `총괄` | 학생별 과목 신청 여부 피벗 표 | DB 뷰로 재생성, 직접 이관하지 않음 |
| `첨단소재군수AX` | 과목별 최종 명단 | `enrollments` |
| `방산AI보안` | 과목별 최종 명단 | `enrollments` |
| `AI공방실습` | 과목별 최종 명단 | `enrollments` |
| `방산개방형아키텍처` | 과목별 최종 명단 | `enrollments` |
| `이동형로봇설계` | 과목별 최종 명단 | `enrollments` |
| `llm인스트럭션` | 별도 교육 신청 명단 | `enrollments` |
| `보류` | 취소·추가·검토 대상 | 상태와 변경 이력으로 이전 |

---

## 3. 데이터 설계 원칙

### 3.1 학생 식별

학생을 이름이나 이메일만으로 합치지 않는다.

1. DB 내부 `student_id`를 기본키로 사용한다.
2. 재학생은 `대학 + 학번` 조합을 우선 식별자로 사용한다.
3. 학번이 없는 외부 참여자는 검증된 이메일과 생년월일 등으로 별도 확인한다.
4. 이메일은 로그인 수단일 수 있지만 학생 기본키는 아니다.
5. 이름만 같은 학생은 절대 자동 병합하지 않는다.

### 3.2 신청·수강·이수 분리

- 신청: 학생이 프로그램에 지원한 기록
- 수강: 실제 과정에 등록되어 참여한 기록
- 이수: 이수 조건을 충족하여 사업단이 확정한 기록
- 이수증: 확정된 이수 기록에 대해 발급한 문서

신청 취소가 수강·이수 이력을 삭제해서는 안 되며, 모든 상태 변경은 로그로 남긴다.

### 3.3 마일리지 원장 방식

학생별 총 마일리지 값을 직접 수정하지 않는다. 다음과 같이 적립·차감 내역을 누적한다.

- 교육 이수: `+20`, `+50` 등
- 견학 참석
- 특강 참석
- 세미나 참석
- 경진대회 참가·수상
- 사업단 활동
- 오류 정정 및 취소: 반대 부호의 조정 내역

현재 총점은 `승인된 mileage_ledger.points`의 합계로 계산한다.

### 3.4 원본과 결과표 분리

`통합관리`, `총괄`처럼 다른 탭을 합쳐 만든 표는 DB에 중복 저장하지 않고 조회용 뷰로 재생성한다.

---

## 4. 목표 시스템 구조

```mermaid
flowchart LR
    Student[학생 홈페이지] --> API[백엔드 API]
    Admin[관리자 화면] --> API
    SSO[학교 통합로그인 또는 이메일 인증] --> API
    API --> DB[(MySQL)]
    API --> Files[비공개 파일 저장소]
    API --> Mail[인증·알림 메일]
    DB --> Backup[자동 백업·시점 복구]
    Sheets[기존 Google Sheets] --> Import[검증용 마이그레이션]
    Import --> DB
```

기존 GitHub Pages 홈페이지는 유지할 수 있지만 MySQL에는 직접 연결하지 않는다. 모든 읽기·쓰기는 HTTPS 백엔드 API를 통한다.

---

## 5. 핵심 ER 구조

```mermaid
erDiagram
    INSTITUTIONS ||--o{ DEPARTMENTS : has
    INSTITUTIONS ||--o{ STUDENTS : belongs_to
    DEPARTMENTS ||--o{ STUDENTS : majors_in
    STUDENTS ||--o{ STUDENT_EMAILS : owns
    PROGRAMS ||--o{ PROGRAM_OFFERINGS : opens
    PROGRAMS ||--o{ COURSES : contains
    COURSES ||--o{ COURSE_OFFERINGS : scheduled_as
    PROGRAM_OFFERINGS ||--o{ COURSE_OFFERINGS : groups
    STUDENTS ||--o{ APPLICATIONS : submits
    PROGRAM_OFFERINGS ||--o{ APPLICATIONS : receives
    APPLICATIONS ||--o| CONTEST_TEAMS : creates
    CONTEST_TEAMS ||--o{ CONTEST_TEAM_MEMBERS : includes
    STUDENTS ||--o{ CONTEST_TEAM_MEMBERS : joins
    STUDENTS ||--o{ ENROLLMENTS : enrolls
    COURSE_OFFERINGS ||--o{ ENROLLMENTS : has
    STUDENTS ||--o{ PROGRAM_COMPLETIONS : earns
    PROGRAM_OFFERINGS ||--o{ PROGRAM_COMPLETIONS : awards
    PROGRAM_COMPLETIONS ||--o{ CERTIFICATES : issues
    ACTIVITY_TYPES ||--o{ ACTIVITIES : classifies
    ACTIVITIES ||--o{ ACTIVITY_PARTICIPATIONS : has
    STUDENTS ||--o{ ACTIVITY_PARTICIPATIONS : participates
    STUDENTS ||--o{ MILEAGE_LEDGER : owns
    MILEAGE_RULES ||--o{ MILEAGE_LEDGER : calculates
    SCHOLARSHIP_ROUNDS ||--o{ SCHOLARSHIP_ELIGIBILITIES : evaluates
    STUDENTS ||--o{ SCHOLARSHIP_ELIGIBILITIES : receives
    SCHOLARSHIP_ROUNDS ||--o{ SCHOLARSHIP_APPLICATIONS : accepts
    STUDENTS ||--o{ SCHOLARSHIP_APPLICATIONS : submits
    SCHOLARSHIP_APPLICATIONS ||--o{ SCHOLARSHIP_PAYMENTS : pays
```

---

## 6. 테이블 설계

### 6.1 기준·학생

#### `institutions`

- 대학·기업·외부기관 기준정보
- 주요 열: `id`, `name`, `institution_type`, `is_active`
- 제약: 정규화된 기관명 중복 금지

#### `departments`

- 대학별 학과 기준정보
- 주요 열: `id`, `institution_id`, `name`, `normalized_name`

#### `students`

- 학생 1명당 1행
- 주요 열: 내부 ID, 공개 ID, 대학, 학번, 성명, 학과, 성별, 생년월일, 학년, 수업연한, 입학·졸업 예정연월, 재학상태
- 제약: `institution_id + student_number` 중복 금지
- 계좌번호와 통장사본은 저장하지 않음

#### `student_emails`

- 학생의 복수 이메일과 인증 여부
- 이메일 변경 이력과 로그인용 대표 이메일을 관리
- 정규화 이메일 중복 시 자동 병합하지 않고 검토 대상으로 분류

#### `email_verification_challenges`, `student_sessions`

- 현재 이메일 인증 방식을 DB/API 환경으로 옮기기 위한 인증번호와 세션 기록
- 인증번호 원문은 저장하지 않고 해시만 저장
- 만료시각, 재시도 횟수, 사용 완료시각, 세션 폐기시각을 관리

### 6.2 프로그램·과목·신청

#### `programs`

- 초급·중급·고급 과정, 경진대회, 기타 교육 묶음
- 예: 초급프로그램, 몰입형 중급 과정, 방산 AI 아이디어 경진대회

#### `program_offerings`

- 프로그램의 연도·회차별 실제 운영 단위
- 접수 시작·종료, 운영 시작·종료, 총 시간, 접수 상태를 저장
- 기존 `운영설정`의 접수 스위치를 이 테이블 또는 `system_settings`에서 관리

#### `courses`

- 교과목 마스터
- 예: 국방사업관리사, 방위산업육성개론, 방산 AI 보안, 이동형 로봇 설계

#### `course_offerings`

- 특정 기간에 실제 개설된 과목
- 프로그램 회차, 강의 기간, 교육시간, 이수 기준을 연결

#### `applications`

- 학생의 프로그램 신청 1건
- 신청 ID, 신청 유형, 상태, 지원동기, 동의 시각, 제출·심사 시각을 저장
- 상태 예: `SUBMITTED`, `CANCELLED`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`

#### `application_change_logs`

- 신청 변경·취소 이력
- 변경 전·후 값을 JSON으로 보존

#### `ai_service_requests`

- ChatGPT, Claude 등 지정 AI 서비스 신청과 등록 상태
- 프로그램 신청과 분리해 서비스 변경·등록 완료를 추적

### 6.3 경진대회

#### `contest_teams`

- 팀명, 대표 신청, 아이디어 주제, 팀 상태

#### `contest_team_members`

- 팀원, 역할, 가입·탈퇴 시각
- `미정` 팀원은 학생으로 생성하지 않음

#### `contest_individual_preferences`

- 개인 신청자의 관심 분야와 매칭 상태
- 관심 분야는 별도 코드 또는 JSON 배열로 저장 가능

### 6.4 수강·이수·이수증

#### `enrollments`

- 학생과 개설 과목의 관계
- 신청, 등록, 취소, 수강중, 수료 상태 및 진도율·출석률 저장
- 동일 학생·개설 과목 중복 등록 방지

#### `completion_policies`

- 초급·중급·고급별 이수 기준의 버전 관리
- 예: 과목 수, 필수 과목, 최소 진도율, 적용 기간
- 기준이 바뀌어도 과거 판정 근거가 유지되도록 버전 사용

#### `program_completions`

- 학생의 초급·중급·고급 이수 확정 기록
- 상태: `PENDING`, `COMPLETED`, `NOT_COMPLETED`, `REVOKED`
- 프로그램명은 `programs`를 기준으로 표시하고 판정 당시 기간·총 시간을 스냅샷으로 보존

#### `career_outcomes`

- 인재등록 템플릿의 취업·창업·진학 정보
- 기관명, 기관유형, 근무지역, 참여기업 여부, 취업·창업 연월을 저장

#### `certificate_templates`

- Google Slides 등 이수증 양식 버전 관리

#### `certificates`

- 발급번호, 이수 기록, 양식, PDF 파일, 발급일, 폐기 여부
- 발급번호는 전체에서 중복 금지
- 재발급은 기존 행을 덮어쓰지 않고 새 버전 또는 재발급 관계로 기록

#### `certificate_access_logs`

- 학생 홈페이지 열기·다운로드 기록

### 6.5 활동·마일리지

#### `activity_types`

- `FIELD_TRIP`, `SPECIAL_LECTURE`, `SEMINAR`, `CONTEST`, `AWARD`, `MENTORING`, `PROMOTION`, `COURSE_COMPLETION`, `OTHER`

#### `activities`

- 실제 견학·특강·세미나·경진대회 행사
- 제목, 주최, 일시, 장소, 기본 인정 점수 저장

#### `activity_participations`

- 학생별 신청·출석·완료·승인 상태
- 출석 증빙 파일 연결 가능

#### `mileage_rules`

- 활동 종류, 과정 단계, 수상 등급별 점수 규칙
- 적용 시작·종료일과 버전을 저장

#### `mileage_ledger`

- 학생별 마일리지 적립·차감의 불변 원장
- 필수 열: 학생, 점수, 발생일, 상태, 근거 유형·ID, 규칙, 승인자, 취소 대상 원장
- 같은 활동으로 중복 적립되지 않도록 `idempotency_key`를 고유값으로 사용
- 총점은 승인된 원장을 합산한 뷰로 계산

### 6.6 장학금

#### `scholarship_rounds`

- 학기·회차별 신청기간, 최소 마일리지, 최대 지급액, 상태
- 현재 사업 기준의 한 학기 최대 150만원은 회차별 값으로 저장해 변경 가능하게 함

#### `scholarship_eligibilities`

- 학생별 대상·비대상·심사중 판정과 판정 근거
- 중급·고급 이수 여부와 마일리지 합계를 판정 당시 JSON으로 보존

#### `scholarship_applications`

- 장학금 신청, 계좌정보, 통장사본, 심사상태
- 계좌번호와 예금주는 애플리케이션 계층에서 암호화한 값만 저장
- 조회 화면에는 계좌번호 마지막 4자리만 표시

#### `scholarship_payments`

- 승인금액, 지급상태, 지급일, 지급 참조번호
- 신청 정보와 실제 지급 기록을 분리

### 6.7 파일·관리·감사

#### `stored_files`

- Google Drive 또는 향후 객체 저장소의 파일 메타데이터
- DB에는 원본 파일 자체보다 제공자 파일 ID, 경로, MIME, 크기, 해시, 보존기한을 저장

#### `admin_users`, `roles`, `admin_user_roles`

- 사업단 관리자 권한 분리
- 권장 역할: 전체관리, 교육운영, 장학금심사, 회계지급, 조회전용

#### `audit_logs`

- 학생정보, 이수, 마일리지, 장학금 변경 내역
- 변경 전·후 JSON과 처리 관리자, 시각, IP를 기록

#### `system_settings`

- 접수 스위치와 시스템 운영값
- 민감한 비밀번호·DB 접속정보는 이 테이블이 아니라 서버 비밀 저장소 사용

#### `import_batches`, `import_row_links`

- Google Sheet 파일 ID, 탭, 행 번호, 원본 키, 해시, 변환 결과를 기록
- 나중에 어떤 DB 행이 어느 시트 행에서 왔는지 추적

---

## 7. 권장 조회 뷰

| 뷰 | 용도 |
|---|---|
| `v_student_current_profile` | 현재 학생 기본정보 |
| `v_student_program_summary` | 기존 `통합관리` 대체 |
| `v_course_roster` | 과목별 신청·수강·이수 명단 |
| `v_student_completion_summary` | 초급·중급·고급 이수 현황 |
| `v_student_mileage_balance` | 승인 마일리지 합계 |
| `v_scholarship_candidate` | 이수·마일리지 기준 장학금 후보 |
| `v_contest_roster` | 팀·개인 신청자 통합 명단 |

---

## 8. 현재 데이터에서 확인된 정제 과제

1. 동일 학생의 이메일이 시트마다 다른 사례가 있다.
2. 전화번호가 숫자, 하이픈 포함 문자열, 앞자리 0이 빠진 값으로 혼재한다.
3. 생년월일이 `YYMMDD`, `YYYY-MM-DD` 등으로 혼재한다.
4. 동일 이름이지만 학번이 다른 동명이인이 존재한다.
5. 학생 한 명이 과목 수만큼 반복 저장돼 있다.
6. 신청 상태는 `접수`인데 메모에는 취소 요청이 적힌 사례가 있다.
7. 일부 과목 탭은 헤더가 없거나 열 배치가 서로 다르다.
8. 같은 학생의 학번이 탭별로 다르게 적힌 의심 사례가 있어 수동 검토가 필요하다.
9. `총괄`, `통합관리`는 계산 결과이므로 원본과 함께 이관하면 중복이 발생한다.

### 학생 병합 우선순위

1. 동일 대학 + 동일 학번
2. 동일 학번 + 검증된 이메일
3. 학번이 없을 때 검증된 이메일 + 성명 + 소속
4. 나머지는 `migration_review_queue`에서 수동 확인

이름만 같은 경우에는 자동 병합하지 않는다.

---

## 9. 마이그레이션 순서

### 1단계: 원본 동결과 백업

- 네 개 Google Sheet를 날짜가 포함된 사본 또는 내보내기 파일로 백업한다.
- 마이그레이션 기간에는 열 이름과 탭 이름을 변경하지 않는다.

### 2단계: 원본 적재

- 각 탭을 가공하지 않은 `staging` 테이블에 먼저 적재한다.
- 파일 ID, 탭, 행 번호, 원본 JSON, 행 해시를 함께 저장한다.

### 3단계: 학생 마스터 생성

- 대학·학번 우선으로 학생을 통합한다.
- 이메일·전화번호 형식을 정규화한다.
- 충돌 건은 자동 확정하지 않고 검토 목록으로 보낸다.

### 4단계: 신청·수강·이수 변환

- 신청 원본은 `applications`로 변환한다.
- 과목별 최종 명단은 `enrollments`로 변환한다.
- 사업단 확정 이수자는 `program_completions`로 변환한다.
- 이수증 발급 기록은 `certificates`와 접근 로그로 변환한다.

### 5단계: 활동·마일리지·장학금 변환

- 기존 마일리지를 근거별 원장으로 변환한다.
- 근거를 알 수 없는 기존 합계는 `MIGRATION_ADJUSTMENT` 항목으로 넣고 메모를 남긴다.
- 통장사본은 비공개 파일 저장소 ID만 연결한다.

### 6단계: 대조 검증

- 학생 수
- 프로그램별 신청·취소 수
- 과목별 수강·이수자 수
- 초급·중급·고급 이수자 수
- 학생별 마일리지 합계
- 장학금 신청·지급 합계
- 이수증 발급번호 수와 중복 여부

### 7단계: 병행 운영 후 전환

- 초기에는 DB를 조회 전용으로 연결해 시트 결과와 비교한다.
- 검증 후 신규 신청부터 DB에 저장한다.
- 안정화 후 Google Sheet는 백업·내보내기 용도로만 사용한다.

---

## 10. 1차 구축 범위(MVP)

### 반드시 포함

- 학생 마스터와 이메일 인증
- 프로그램·과목·회차
- 신청·변경·취소
- 팀·팀원·개인 경진대회 신청
- 수강·이수 판정
- 이수증 발급·열람 기록
- 활동·마일리지 원장
- 장학금 대상·신청·심사·지급
- 파일 메타데이터와 관리자 감사로그
- Google Sheet 마이그레이션 도구

### 2차로 미뤄도 되는 기능

- 학교 통합로그인 연동
- 문자 발송
- 자동 출석 연동
- 고급 통계 대시보드
- 파일 저장소의 Google Drive 외부 이전

---

## 11. 결정이 필요한 운영 항목

개발 전에 사업단과 정보혁신처가 다음 사항을 확정해야 한다.

1. 학교 서버 또는 외부 클라우드 사용 가능 여부
2. MySQL 운영 주체와 백업·복구 책임자
3. 학생 로그인 방식: 이메일 인증 우선인지 학교 SSO 우선인지
4. 마일리지 활동 종류와 점수표
5. 초급·중급·고급 이수 기준의 적용 시점과 버전
6. 장학금 회차, 최소 점수, 최대 금액, 중복 지급 기준
7. 통장사본·계좌번호·생년월일의 보관 기간
8. 관리자 역할별 개인정보 열람 범위

---

## 12. 구현 파일

초기 MySQL 8.x용 DDL은 같은 폴더의 `STUDENT_MANAGEMENT_SCHEMA.sql`에 정리한다. 실제 운영 반영 전에는 학교 서버 정책, 개인정보 처리 기준, 백업 방식과 함께 검토해야 한다.
