-- 이수 내역의 중복 필드인 `표시 과정명`을 제거합니다.
-- 이수 화면·검색·Excel 추출에서는 programs.name(프로그램명)을 사용합니다.
-- 데이터 삭제 대상은 program_completions.course_name_snapshot 열 하나뿐입니다.

USE bootcamp_student_management;

SET @display_name_column_exists := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'program_completions'
    AND column_name = 'course_name_snapshot'
);

SET @drop_display_name_sql := IF(
  @display_name_column_exists > 0,
  'ALTER TABLE program_completions DROP COLUMN course_name_snapshot',
  'SELECT ''표시 과정명 열은 이미 삭제되어 있습니다.'' AS 실행결과'
);

PREPARE drop_display_name_statement FROM @drop_display_name_sql;
EXECUTE drop_display_name_statement;
DEALLOCATE PREPARE drop_display_name_statement;

SELECT
  CASE
    WHEN COUNT(*) = 0 THEN '완료: 표시 과정명 열이 없습니다.'
    ELSE '확인 필요: 표시 과정명 열이 남아 있습니다.'
  END AS 실행결과
FROM information_schema.columns
WHERE table_schema = DATABASE()
  AND table_name = 'program_completions'
  AND column_name = 'course_name_snapshot';

-- 기존 이수 내역이 프로그램명으로 정상 조회되는지 확인합니다.
SELECT
  pc.id AS 이수내역번호,
  s.name AS 성명,
  s.student_number AS 학번,
  p.name AS 프로그램명,
  po.display_name AS 운영과정명,
  pc.level_code AS 이수단계,
  pc.status AS 이수상태,
  pc.completion_date AS 이수일
FROM program_completions pc
JOIN students s ON s.id = pc.student_id
JOIN program_offerings po ON po.id = pc.program_offering_id
JOIN programs p ON p.id = po.program_id
ORDER BY pc.completion_date DESC, s.name, s.student_number;
