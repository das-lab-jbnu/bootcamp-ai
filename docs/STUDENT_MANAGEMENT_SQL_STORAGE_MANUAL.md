# 학생관리 DB SQL 저장 구조 매뉴얼

## 1. 문서 목적

이 문서는 엑셀이나 관리앱에서 입력한 학생 정보가 MySQL에 어떤 구조로 저장되고, 학생 상세보기 화면에서 어떻게 합쳐져 표시되는지 설명합니다.

문서에 나오는 홍길동, 학번, 이메일, 전화번호와 모든 DB 번호는 설명을 위한 가상 데이터입니다.

> 정확히 말하면 SQL은 데이터베이스를 조회·수정하는 언어이고, 실제 데이터는 MySQL 데이터베이스의 여러 테이블에 저장됩니다.

## 2. 가장 중요한 저장 원칙

학생 한 명의 모든 정보를 `students` 테이블의 한 행에 몰아서 저장하지 않습니다. 학생 기본정보를 한 건 생성하고, 해당 학생의 DB 내부 번호인 `students.id`를 다른 업무 테이블의 공통 연결번호로 사용합니다.

```text
students.id = 1001 — 홍길동
├─ student_emails              이메일 이력
├─ student_phones              전화번호 이력
├─ applications                신청·접수
├─ enrollments                 교과목별 수강
├─ program_completions         초급·중급·고급 과정 이수
├─ student_custom_field_values 기타 추가 항목
└─ import_row_links            엑셀 원본 행
```

이름이 같은 학생이 여러 명 있어도 이름만으로 연결하지 않습니다. 학번, 대학, 이메일 등의 식별정보를 검토해 올바른 `students.id`에 연결합니다.

## 3. 주요 테이블

| 구분 | 주요 테이블 | 저장 내용 |
|---|---|---|
| 학생 기본정보 | `students` | 성명, 학번, 성별, 생년월일, 학년 등 |
| 소속 | `institutions`, `departments` | 대학과 학과의 공통 목록 |
| 연락처 | `student_emails`, `student_phones` | 이메일·전화번호와 대표 여부, 출처, 유효기간 |
| 프로그램 | `programs`, `program_offerings` | 프로그램 정의와 연도별 운영 정보 |
| 교과목 | `courses`, `course_offerings` | 교과목 정의와 실제 운영 정보 |
| 신청·접수 | `applications` | 학생이 프로그램에 신청한 기록 |
| 교육·수강 | `enrollments` | 학생이 교과목을 신청·수강·완료한 기록 |
| 이수·이수증 | `program_completions` | 초급·중급·고급 과정 단위 이수 결과 |
| 추가 항목 | `custom_field_definitions`, `student_custom_field_values` | 팀명, 신청 AI 등 전용 테이블에 없는 정보 |
| 원본 이관 | `import_runs`, `import_batches`, `import_row_links` | 업로드 파일, 탭, 원본 행과 JSON |

## 4. 가상 학생 예시

| 항목 | 가상 값 |
|---|---|
| DB 내부 학생 번호 | 1001 |
| 성명 | 홍길동 |
| 학번 | 202612345 |
| 대학 | 전북대학교 |
| 학과 | 기계공학과 |

`students.id = 1001`을 제외한 아래 기관·학과·과목·프로그램 번호도 모두 설명용 번호입니다.

## 5. 학생 기본정보

`students`에는 학생의 대표 기본정보가 한 행으로 저장됩니다.

```text
students
--------------------------------------------------
id                              1001
name                            홍길동
student_number                  202612345
institution_id                  1
department_id                   15
gender_code                     MALE
birth_date                      2003-01-15
grade_label                     3학년
course_years                    4
admission_month                 2024-03
expected_graduation_month       2028-02
academic_status                 ENROLLED
deleted_at                      NULL
```

대학명과 학과명은 학생 행에 문자열로 반복 저장하지 않고 공통 테이블을 참조합니다.

```text
students.institution_id = 1
→ institutions.id = 1
→ 전북대학교

students.department_id = 15
→ departments.id = 15
→ 기계공학과
```

`deleted_at`이 `NULL`이면 활성 학생이고, 날짜가 있으면 휴지통으로 이동한 소프트 삭제 상태입니다.

## 6. 이메일과 전화번호

이메일과 전화번호는 변경 이력과 복수 연락처를 관리하기 위해 별도 테이블에 저장합니다.

```text
student_emails
--------------------------------------------------
student_id          1001
email               hong@example.com
email_normalized    hong@example.com
is_primary          1
is_verified         0
source_system       2026_학생명단.xlsx/Sheet1
valid_to            NULL
```

```text
student_phones
--------------------------------------------------
student_id          1001
phone_number        01012345678
phone_normalized    01012345678
phone_type          MOBILE
is_primary          1
is_verified         0
source_system       2026_학생명단.xlsx/Sheet1
valid_to            NULL
```

연락처가 추가되면 같은 `student_id`로 행이 더 생길 수 있습니다. `is_primary = 1`인 행을 대표 연락처로 사용합니다.

## 7. 프로그램과 교과목

### 프로그램

`programs`는 프로그램 자체의 정의를 저장합니다.

```text
programs
--------------------------------------------------
id               30
name             몰입형 초급 과정
program_type     EDUCATION
level_code       BASIC
```

`program_offerings`는 프로그램이 특정 연도에 실제 운영된 내용을 저장합니다.

```text
program_offerings
--------------------------------------------------
id               301
program_id       30
year             2026
round_code       2026-1
display_name     2026 몰입형 초급 과정
```

### 교과목

`courses`는 교과목 자체의 정의를 저장합니다.

```text
courses
--------------------------------------------------
id               20
name             국방사업관리사
level_code       BASIC
```

`course_offerings`는 교과목이 어느 프로그램에서 언제 운영됐는지 저장합니다.

```text
course_offerings
--------------------------------------------------
id                      201
course_id                20
program_offering_id      301
title_snapshot           국방사업관리사
status                   COMPLETED
```

## 8. 교육·수강

학생이 어떤 교과목을 들었는지는 `enrollments`에 저장합니다.

```text
enrollments
--------------------------------------------------
student_id           1001
course_offering_id   201
application_id       NULL
status               COMPLETED
progress_percent     100.00
attendance_percent   95.00
enrolled_at          2026-04-01
completed_at         2026-06-30
```

관리앱은 다음 테이블을 연결해 학생명, 프로그램명, 교과목명을 표시합니다.

```text
students
→ enrollments
→ course_offerings
→ courses
→ program_offerings
→ programs
```

학생이 세 과목을 들었다면 `enrollments`에는 `student_id = 1001`인 행이 세 개 생깁니다. 같은 학생과 같은 운영 교과목의 조합은 중복 저장되지 않도록 제한되어 있습니다.

### 수강 상태 표준값

| DB 값 | 관리 의미 |
|---|---|
| `APPLIED` | 신청 |
| `REGISTERED` | 등록 |
| `ONGOING` | 수강 중 |
| `COMPLETED` | 완료 |
| `NOT_COMPLETED` | 미이수 |
| `CANCELLED` | 취소 |

## 9. 과정 이수

초급·중급·고급 과정 전체의 이수 판정은 `program_completions`에 저장합니다. 교과목별 수강 기록과는 별개입니다.

```text
program_completions
--------------------------------------------------
student_id              1001
program_offering_id     301
completion_policy_id    NULL
level_code              BASIC
status                  COMPLETED
completion_date         2026-06-30
total_hours_snapshot    30.00
```

예를 들어 초급 교과목 두 개를 모두 완료해 초급 과정 이수자로 확정되면 다음 두 종류의 정보가 함께 존재합니다.

- `enrollments`: 완료한 교과목별 기록 2건
- `program_completions`: 초급 과정 최종 이수 기록 1건

### 이수 상태 표준값

| DB 값 | 관리 의미 |
|---|---|
| `PENDING` | 판정 대기 |
| `COMPLETED` | 이수 |
| `NOT_COMPLETED` | 미이수 |
| `REVOKED` | 이수 취소 |

## 10. 신청·접수

프로그램이나 경진대회 신청 한 건은 `applications`의 한 행으로 저장됩니다.

```text
applications
--------------------------------------------------
id                       5001
application_code         APP-2026-0001
student_id               1001
program_offering_id      301
application_type         INDIVIDUAL
status                   SUBMITTED
privacy_consented_at     2026-03-10 10:00:00
submitted_at             2026-03-10 10:00:00
source_payload           {원본 신청정보 JSON}
```

프로그램명은 신청 행에 반복 저장하지 않습니다.

```text
applications.program_offering_id
→ program_offerings.program_id
→ programs.name
```

학생이 두 프로그램에 신청했다면 `applications`에 `student_id = 1001`인 행이 두 개 생성됩니다.

### 신청 상태 표준값

| DB 값 | 관리 의미 |
|---|---|
| `SUBMITTED` | 제출 |
| `UNDER_REVIEW` | 검토 중 |
| `APPROVED` | 승인 |
| `REJECTED` | 반려 |
| `CANCELLED` | 취소 |

## 11. 사용자 정의 항목

전용 업무 테이블에 열이 없는 정보는 사용자 정의 항목으로 저장할 수 있습니다. 예시는 팀명, 신청 AI, 개인정보동의서 제출 여부 등입니다.

먼저 `custom_field_definitions`에 항목의 이름과 자료형을 저장합니다.

```text
custom_field_definitions
--------------------------------------------------
id              40
field_key       team_name
display_name    팀명
data_type       TEXT
category        APPLICATION
```

그다음 `student_custom_field_values`에 학생별 실제 값을 저장합니다.

```text
student_custom_field_values
--------------------------------------------------
student_id                    1001
custom_field_definition_id    40
source_import_row_link_id     7001
value_text                    알파팀
raw_value                     알파팀
```

자료형에 따라 실제 값이 들어가는 열이 달라집니다.

| 자료형 | 값이 저장되는 열 |
|---|---|
| 문자 | `value_text` |
| 숫자 | `value_number` |
| 날짜 | `value_date` |
| 참·거짓 | `value_boolean` |
| 복합 JSON | `value_json` |

`raw_value`에는 변환 전 원본 값이 함께 남습니다.

## 12. 엑셀 원본 이관 기록

정식 테이블로 변환한 데이터와 별도로 원본 추적정보도 보관합니다.

```text
import_runs
└─ import_batches
   └─ import_row_links
```

### 업로드 실행 단위

`import_runs`에는 파일을 언제 어떤 목적으로 업로드했는지 저장합니다.

```text
reference_year       2026
data_bundle_name     2026 중급과정 수강명단
source_file_name     2026_intermediate.xlsx
status               COMPLETED
```

### 파일 내 탭 단위

`import_batches`에는 각 탭과 탭 데이터 분류를 저장합니다.

```text
source_sheet_name    Sheet1
data_category        LEARNING
status               COMPLETED
```

### 원본 행 단위

`import_row_links`에는 엑셀 한 행의 원본 전체를 JSON으로 보관합니다.

```text
import_row_links
--------------------------------------------------
source_row_number     2
target_entity_type    STUDENT
target_entity_id      1001
migration_status      IMPORTED
raw_payload           아래 JSON 값
```

```json
{
  "성명": "홍길동",
  "학번": "202612345",
  "교과목명": "국방사업관리사",
  "이수여부": "Y"
}
```

원본 JSON이 있다고 해서 교육·수강 테이블에 자동으로 반영됐다는 뜻은 아닙니다. 정식 이관에 성공했다면 다음 정보가 함께 존재합니다.

- 원본 행: `import_row_links.raw_payload`
- 수강 정보: `enrollments`
- 과정 이수 정보: 필요한 경우 `program_completions`
- 기타 열: 필요한 경우 `student_custom_field_values`

## 13. 관리앱 화면과 SQL 테이블 관계

관리앱은 여러 테이블을 `JOIN`하고 집계해 한 화면으로 보여줍니다.

| 관리앱 영역 | 주로 조회하는 테이블 |
|---|---|
| 학생 기본정보 | `students`, `institutions`, `departments` |
| 이메일·전화번호 | `student_emails`, `student_phones` |
| 신청·접수 | `applications`, `program_offerings`, `programs` |
| 교육·수강 | `enrollments`, `course_offerings`, `courses` |
| 이수·이수증 | `program_completions`, `program_offerings`, `programs` |
| 추가 항목 | `student_custom_field_values`, `custom_field_definitions` |
| 원본 이관 내역 | `import_row_links`, `import_batches`, `import_runs` |

화면의 `교육·수강 5건` 같은 숫자가 항상 정식 수강 행 5개를 의미하지는 않습니다. 화면 구성에 따라 정식 수강 기록, 추가 항목, 원본 이관 내역의 표시 건수가 함께 집계될 수 있습니다. 실제 수강 과목 수는 `enrollments`를 기준으로 판단해야 합니다.

## 14. 중복과 병합

동일 학생으로 판정해 병합하면 최종 학생의 `students.id`를 기준으로 관련 정보가 연결되어야 합니다.

```text
병합 전
students.id = 1001
students.id = 1045

병합 후
최종 students.id = 1001
→ 신청·수강·이수·연락처·추가 항목을 1001에 연결
```

같은 학생의 동일한 수강정보를 무조건 여러 건 만들지는 않습니다. `enrollments`에는 `(student_id, course_offering_id)` 조합에 중복 제한이 있습니다. 반면 서로 다른 교과목의 수강 내역은 각각 별도 행으로 유지됩니다.

## 15. 삭제 방식

학생 삭제는 일반적으로 즉시 물리 삭제하지 않고 `students.deleted_at`에 삭제 시각을 기록하는 소프트 삭제 방식입니다.

```text
deleted_at = NULL
→ 활성 학생

deleted_at = 2026-09-28 14:00:00
→ 휴지통 상태
```

휴지통에서 복원하면 `deleted_at`을 다시 `NULL`로 변경합니다. 완전 삭제는 연결된 신청·수강·이수·원본 기록에 영향을 줄 수 있으므로 신중하게 사용해야 합니다.

## 16. 읽기 전용 조회 예시

학번으로 학생의 DB 번호를 확인합니다.

```sql
SELECT
  id,
  name,
  student_number,
  institution_id,
  department_id,
  deleted_at
FROM students
WHERE student_number = '202612345';
```

학생의 수강 내역을 조회합니다.

```sql
SELECT
  s.name,
  s.student_number,
  p.name AS program_name,
  c.name AS course_name,
  c.level_code,
  e.status,
  e.progress_percent,
  e.attendance_percent
FROM students s
JOIN enrollments e
  ON e.student_id = s.id
JOIN course_offerings co
  ON co.id = e.course_offering_id
JOIN courses c
  ON c.id = co.course_id
LEFT JOIN program_offerings po
  ON po.id = co.program_offering_id
LEFT JOIN programs p
  ON p.id = po.program_id
WHERE s.student_number = '202612345';
```

학생의 과정 이수 내역을 조회합니다.

```sql
SELECT
  s.name,
  s.student_number,
  p.name AS program_name,
  pc.level_code,
  pc.status,
  pc.completion_date
FROM students s
JOIN program_completions pc
  ON pc.student_id = s.id
JOIN program_offerings po
  ON po.id = pc.program_offering_id
JOIN programs p
  ON p.id = po.program_id
WHERE s.student_number = '202612345';
```

## 17. 운영 시 주의사항

1. 학생을 이름만으로 동일인 판정하지 않습니다.
2. 수강 완료와 과정 이수를 같은 정보로 취급하지 않습니다.
3. 원본 JSON만 존재하는지, 정식 업무 테이블까지 반영됐는지 구분합니다.
4. 관리앱의 표시값은 여러 테이블을 조합한 결과이므로 화면의 한 줄이 SQL의 한 행과 항상 일치하지 않습니다.
5. Workbench에서 직접 `UPDATE`나 `DELETE`하기 전에 대상 학생과 연결 테이블을 먼저 조회합니다.
6. 일상적인 입력·수정은 가능한 한 관리앱을 사용하고, Workbench는 구조 확인이나 검증에 사용합니다.

## 18. 핵심 요약

```text
학생 한 명 = students 한 행
연락처 여러 개 = student_emails / student_phones 여러 행
신청 여러 건 = applications 여러 행
수강 과목 여러 개 = enrollments 여러 행
초·중·고급 이수 = program_completions 단계별 행
기타 추가 정보 = student_custom_field_values
엑셀 원본 = import_row_links.raw_payload JSON
모든 연결의 중심 = students.id
```
