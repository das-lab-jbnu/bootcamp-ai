-- 학생당 사업 전체 누적 150만원 / 마일리지 누적 유지 / 양성인원 판정 필드 없음.
-- 기존 업무 데이터는 수정하지 않습니다. MySQL 관리자 계정으로 한 번 실행합니다.
USE bootcamp_student_management;

CREATE TABLE IF NOT EXISTS mileage_entry_details (
  ledger_id BIGINT UNSIGNED NOT NULL,
  event_code VARCHAR(120) NULL,
  quantity DECIMAL(10,2) NULL,
  rule_snapshot JSON NULL,
  evidence_reference VARCHAR(1000) NULL,
  source_reference VARCHAR(1000) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (ledger_id),
  CONSTRAINT fk_med_ledger FOREIGN KEY (ledger_id) REFERENCES mileage_ledger(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS course_offering_benefit_settings (
  course_offering_id BIGINT UNSIGNED NOT NULL,
  education_category VARCHAR(20) NOT NULL DEFAULT 'UNKNOWN',
  reference_year SMALLINT UNSIGNED NULL,
  semester VARCHAR(20) NULL,
  evidence_reference VARCHAR(1000) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (course_offering_id),
  CONSTRAINT fk_cobs_offering FOREIGN KEY (course_offering_id) REFERENCES course_offerings(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_cobs_category CHECK (education_category IN ('CREDIT','NON_CREDIT','UNKNOWN')),
  CONSTRAINT chk_cobs_semester CHECK (semester IS NULL OR semester IN ('SPRING','SUMMER','FALL','WINTER','UNKNOWN'))
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS student_benefit_assessments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  assessed_on DATE NOT NULL,
  reference_year SMALLINT UNSIGNED NOT NULL,
  semester VARCHAR(20) NOT NULL,
  status VARCHAR(20) NOT NULL,
  checks_json JSON NOT NULL,
  basis_hash CHAR(64) NOT NULL,
  basis_snapshot JSON NOT NULL,
  evidence_reference VARCHAR(1000) NOT NULL,
  internal_note VARCHAR(1000) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_sba_student (student_id,id),
  CONSTRAINT fk_sba_student FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_sba_status CHECK (status IN ('ELIGIBLE','NOT_ELIGIBLE','UNDER_REVIEW')),
  CONSTRAINT chk_sba_semester CHECK (semester IN ('SPRING','SUMMER','FALL','WINTER'))
) ENGINE=InnoDB;

-- 기존 scholarship_payments는 계좌·통장사본 필수 신청서에 종속됩니다.
-- 담당자 제공 금액과 관리자 지급기록은 아래에 보관하고 앱은 두 지급 원천을 합산합니다.
CREATE TABLE IF NOT EXISTS student_scholarship_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  record_key VARCHAR(150) NOT NULL,
  title VARCHAR(250) NOT NULL,
  reference_year SMALLINT UNSIGNED NOT NULL,
  semester VARCHAR(20) NOT NULL,
  scholarship_type VARCHAR(20) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'UNVERIFIED',
  paid_on DATE NULL,
  payment_reference VARCHAR(1000) NULL,
  assessment_id BIGINT UNSIGNED NULL,
  calculation_snapshot JSON NULL,
  source_reference VARCHAR(1000) NULL,
  internal_note VARCHAR(1000) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_ssr_record_key (record_key),
  KEY ix_ssr_student_status (student_id,status),
  CONSTRAINT fk_ssr_student FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_ssr_assessment FOREIGN KEY (assessment_id) REFERENCES student_benefit_assessments(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_ssr_amount CHECK (amount > 0),
  CONSTRAINT chk_ssr_status CHECK (status IN ('UNVERIFIED','APPROVED','PAID','CANCELLED','FAILED')),
  CONSTRAINT chk_ssr_semester CHECK (semester IN ('SPRING','SUMMER','FALL','WINTER','UNKNOWN')),
  CONSTRAINT chk_ssr_type CHECK (scholarship_type IN ('TUITION','LIVING','UNKNOWN')),
  CONSTRAINT chk_ssr_paid CHECK (status <> 'PAID' OR (payment_reference IS NOT NULL AND (paid_on IS NOT NULL OR
    (LEFT(record_key,CHAR_LENGTH('HISTORICAL_INTERMEDIATE_2026:'))='HISTORICAL_INTERMEDIATE_2026:'
      AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(calculation_snapshot,'$.kind')),'')='CONFIRMED_OPENING_BALANCE'))))
) ENGINE=InnoDB;

INSERT INTO system_settings (setting_key,setting_value,description)
VALUES ('BENEFIT_POLICY_V2',JSON_OBJECT('version',2,'lifetimeCap',1500000,'consumeMileage',FALSE,
  'tiers',JSON_ARRAY(JSON_OBJECT('minimumMileage',150,'amount',1500000),
    JSON_OBJECT('minimumMileage',100,'amount',1200000),JSON_OBJECT('minimumMileage',60,'amount',750000))),
  '내부 지급기준: 사업 전체 학생당 누적 150만원. KIAT 학기당 상한과 별도. 마일리지 소진 없음.')
ON DUPLICATE KEY UPDATE setting_key=VALUES(setting_key);
