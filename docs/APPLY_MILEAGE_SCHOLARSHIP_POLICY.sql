-- 중급 이수 마일리지 및 마일리지 장학금 기준 반영
-- 대상 DB: bootcamp_student_management
-- 동일한 중급 이수 마일리지는 학생당 한 번만 생성됩니다.

USE bootcamp_student_management;

START TRANSACTION;

-- 1. 중급 과정 이수 마일리지 규칙: 100점
INSERT INTO mileage_rules (
  rule_code,
  version_no,
  name,
  source_type,
  condition_json,
  points,
  effective_from,
  effective_to,
  is_active
)
VALUES (
  'INTERMEDIATE_COMPLETION',
  1,
  '중급 과정 이수',
  'COMPLETION',
  JSON_OBJECT(
    'levelCode', 'INTERMEDIATE',
    'completionStatus', 'COMPLETED',
    'oncePerStudent', TRUE
  ),
  100,
  '2026-01-01',
  NULL,
  TRUE
)
ON DUPLICATE KEY UPDATE
  id = LAST_INSERT_ID(id),
  name = '중급 과정 이수',
  source_type = 'COMPLETION',
  condition_json = JSON_OBJECT(
    'levelCode', 'INTERMEDIATE',
    'completionStatus', 'COMPLETED',
    'oncePerStudent', TRUE
  ),
  points = 100,
  effective_from = '2026-01-01',
  effective_to = NULL,
  is_active = TRUE;

SET @intermediate_rule_id = LAST_INSERT_ID();

-- 2. 마일리지에 따른 예상 장학금 기준
INSERT INTO system_settings (
  setting_key,
  setting_value,
  description,
  updated_by_admin_id
)
VALUES (
  'SCHOLARSHIP_MILEAGE_POLICY',
  JSON_OBJECT(
    'version', 1,
    'tiers', JSON_ARRAY(
      JSON_OBJECT('minimumMileage', 150, 'amount', 1500000),
      JSON_OBJECT('minimumMileage', 100, 'amount', 1200000)
    )
  ),
  '마일리지 점수에 따른 예상 장학금 산정 기준',
  NULL
)
ON DUPLICATE KEY UPDATE
  setting_value = JSON_OBJECT(
    'version', 1,
    'tiers', JSON_ARRAY(
      JSON_OBJECT('minimumMileage', 150, 'amount', 1500000),
      JSON_OBJECT('minimumMileage', 100, 'amount', 1200000)
    )
  ),
  description = '마일리지 점수에 따른 예상 장학금 산정 기준',
  updated_at = CURRENT_TIMESTAMP(3);

-- 3. 현재 중급 이수 완료 학생에게 승인 마일리지 100점 일괄 반영
-- 기존에 같은 규칙 또는 같은 사유로 반영된 100점이 있으면 다시 넣지 않습니다.
INSERT INTO mileage_ledger (
  student_id,
  mileage_rule_id,
  source_type,
  source_id,
  idempotency_key,
  points,
  status,
  occurred_on,
  approved_by_admin_id,
  approved_at,
  reverses_entry_id,
  description,
  internal_note
)
SELECT
  completed.student_id,
  @intermediate_rule_id,
  'COMPLETION',
  completed.source_completion_id,
  CONCAT('INTERMEDIATE_COMPLETION_100:', completed.student_id),
  100,
  'APPROVED',
  COALESCE(completed.completion_date, CURRENT_DATE()),
  NULL,
  CURRENT_TIMESTAMP(3),
  NULL,
  '중급 과정 이수 마일리지',
  '2026 중급 이수자 일괄 반영'
FROM (
  SELECT
    pc.student_id,
    MIN(pc.id) AS source_completion_id,
    MAX(pc.completion_date) AS completion_date
  FROM program_completions pc
  JOIN students s
    ON s.id = pc.student_id
   AND s.deleted_at IS NULL
  WHERE pc.level_code = 'INTERMEDIATE'
    AND pc.status = 'COMPLETED'
  GROUP BY pc.student_id
) completed
WHERE NOT EXISTS (
  SELECT 1
  FROM mileage_ledger existing
  WHERE existing.student_id = completed.student_id
    AND (
      existing.idempotency_key = CONCAT('INTERMEDIATE_COMPLETION_100:', completed.student_id)
      OR (
        existing.status <> 'REVERSED'
        AND existing.points = 100
        AND existing.source_type = 'COMPLETION'
        AND (
          existing.mileage_rule_id = @intermediate_rule_id
          OR existing.description = '중급 과정 이수 마일리지'
        )
      )
    )
);

SET @inserted_mileage_rows = ROW_COUNT();

COMMIT;

-- 4. 실행 결과 요약
SELECT
  (
    SELECT COUNT(DISTINCT pc.student_id)
    FROM program_completions pc
    JOIN students s ON s.id = pc.student_id AND s.deleted_at IS NULL
    WHERE pc.level_code = 'INTERMEDIATE'
      AND pc.status = 'COMPLETED'
  ) AS 중급_이수자,
  @inserted_mileage_rows AS 이번에_100점_반영,
  (
    SELECT COUNT(*)
    FROM mileage_ledger ml
    WHERE LEFT(ml.idempotency_key, 28) = 'INTERMEDIATE_COMPLETION_100:'
      AND ml.status = 'APPROVED'
  ) AS 중급이수_100점_누적반영;

-- 5. 중급 이수자별 현재 승인 마일리지와 예상 장학금
SELECT
  s.id AS DB번호,
  s.name AS 성명,
  s.student_number AS 학번,
  COALESCE(SUM(CASE WHEN ml.status = 'APPROVED' THEN ml.points ELSE 0 END), 0) AS 승인_마일리지,
  CASE
    WHEN COALESCE(SUM(CASE WHEN ml.status = 'APPROVED' THEN ml.points ELSE 0 END), 0) >= 150
      THEN 1500000
    WHEN COALESCE(SUM(CASE WHEN ml.status = 'APPROVED' THEN ml.points ELSE 0 END), 0) >= 100
      THEN 1200000
    ELSE 0
  END AS 예상_장학금
FROM students s
LEFT JOIN mileage_ledger ml
  ON ml.student_id = s.id
WHERE s.deleted_at IS NULL
  AND EXISTS (
    SELECT 1
    FROM program_completions pc
    WHERE pc.student_id = s.id
      AND pc.level_code = 'INTERMEDIATE'
      AND pc.status = 'COMPLETED'
  )
GROUP BY s.id, s.name, s.student_number
ORDER BY s.name, s.student_number;
