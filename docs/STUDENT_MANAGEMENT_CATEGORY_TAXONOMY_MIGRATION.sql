-- 학생관리 분류를 10개 표준 카테고리로 통일합니다.
-- 기존 업무 데이터는 변경하지 않고 분류 코드만 표준화합니다.
USE bootcamp_student_management;

UPDATE import_batches
SET data_category = CASE
  WHEN data_category IN ('STUDENT_BASIC', 'BASIC') THEN 'BASIC'
  WHEN data_category IN ('PROGRAM_APPLICATION', 'CONTEST_TEAM', 'CONTEST_MEMBER', 'CONTEST_INDIVIDUAL', 'APPLICATION') THEN 'APPLICATION'
  WHEN data_category IN ('ENROLLMENT', 'LEARNING') THEN 'LEARNING'
  WHEN data_category IN ('COMPLETION', 'CERTIFICATE') THEN 'COMPLETION'
  WHEN data_category = 'ACTIVITY' THEN 'ACTIVITY'
  WHEN data_category IN ('MILEAGE', 'SCHOLARSHIP', 'BENEFIT') THEN 'BENEFIT'
  WHEN data_category = 'AI_SERVICE' THEN 'AI_SERVICE'
  WHEN data_category = 'DOCUMENT' THEN 'DOCUMENT'
  WHEN data_category IN ('OUTCOME', 'CAREER_OUTCOMES') THEN 'OUTCOME'
  ELSE 'OTHER'
END
WHERE id > 0;

UPDATE custom_field_definitions
SET category = CASE
  WHEN UPPER(category) IN ('STUDENT_BASIC', 'BASIC')
    OR category IN ('학생 기본정보', '기본정보') THEN 'BASIC'
  WHEN UPPER(category) = 'AI_SERVICE'
    OR LOWER(category) REGEXP 'llm|chatgpt|claude|ai.?서비스' THEN 'AI_SERVICE'
  WHEN UPPER(category) = 'DOCUMENT'
    OR category REGEXP '동의|서류|제출|서약|개인정보' THEN 'DOCUMENT'
  WHEN UPPER(category) IN ('MILEAGE', 'SCHOLARSHIP', 'BENEFIT')
    OR category REGEXP '장학|마일리지|지원금' THEN 'BENEFIT'
  WHEN UPPER(category) IN ('COMPLETION', 'CERTIFICATE')
    OR category REGEXP '이수|수료|증명서' THEN 'COMPLETION'
  WHEN UPPER(category) = 'ACTIVITY'
    OR category REGEXP '견학|특강|세미나|행사|활동' THEN 'ACTIVITY'
  WHEN UPPER(category) IN ('OUTCOME', 'CAREER_OUTCOMES')
    OR category REGEXP '진로|취업|창업|성과' THEN 'OUTCOME'
  WHEN UPPER(category) IN ('ENROLLMENT', 'LEARNING')
    OR category REGEXP '수강|과목|교육' THEN 'LEARNING'
  WHEN UPPER(category) IN ('PROGRAM_APPLICATION', 'CONTEST_TEAM', 'CONTEST_MEMBER', 'CONTEST_INDIVIDUAL', 'APPLICATION')
    OR category REGEXP '경진|대회|신청|접수' THEN 'APPLICATION'
  ELSE 'OTHER'
END
WHERE id > 0;

ALTER TABLE custom_field_definitions
  ALTER COLUMN category SET DEFAULT 'OTHER';

SELECT data_category, COUNT(*) AS import_batch_count
FROM import_batches
GROUP BY data_category
ORDER BY data_category;

SELECT category, COUNT(*) AS custom_field_count
FROM custom_field_definitions
GROUP BY category
ORDER BY category;
