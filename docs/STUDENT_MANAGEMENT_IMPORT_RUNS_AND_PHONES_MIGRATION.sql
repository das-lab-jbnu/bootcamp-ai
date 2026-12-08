-- 기존 bootcamp_student_management DB에 다중 전화번호와 업로드 실행 단위 이관 기능을 추가합니다.
-- MySQL Workbench에서 root 계정으로 이 파일 전체를 한 번 실행하세요.
USE bootcamp_student_management;

CREATE TABLE IF NOT EXISTS student_phones (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  phone_number VARCHAR(32) NOT NULL,
  phone_normalized VARCHAR(32) NOT NULL,
  phone_type VARCHAR(20) NOT NULL DEFAULT 'MOBILE',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at DATETIME(3) NULL,
  source_system VARCHAR(80) NULL,
  valid_from DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  valid_to DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_student_phones_student_number (student_id, phone_normalized),
  KEY ix_student_phones_student (student_id, is_primary),
  CONSTRAINT fk_student_phones_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_student_phones_type CHECK (
    phone_type IN ('MOBILE', 'HOME', 'WORK', 'OTHER')
  )
) ENGINE=InnoDB;

INSERT IGNORE INTO student_phones
  (student_id, phone_number, phone_normalized, phone_type, is_primary, is_verified, source_system)
SELECT id, primary_phone, REGEXP_REPLACE(primary_phone, '[^0-9]', ''),
       'MOBILE', TRUE, FALSE, 'LEGACY_PRIMARY'
  FROM students
 WHERE primary_phone IS NOT NULL
   AND REGEXP_REPLACE(primary_phone, '[^0-9]', '') <> '';

CREATE TABLE IF NOT EXISTS import_runs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  run_uid VARCHAR(80) NOT NULL,
  source_file_id CHAR(64) NOT NULL,
  source_file_name VARCHAR(500) NOT NULL,
  reference_year SMALLINT UNSIGNED NOT NULL,
  data_bundle_name VARCHAR(250) NOT NULL,
  import_note VARCHAR(1000) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'RUNNING',
  total_sheets INT UNSIGNED NOT NULL DEFAULT 0,
  total_rows INT UNSIGNED NOT NULL DEFAULT 0,
  imported_rows INT UNSIGNED NOT NULL DEFAULT 0,
  failed_rows INT UNSIGNED NOT NULL DEFAULT 0,
  started_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  completed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_import_runs_uid (run_uid),
  KEY ix_import_runs_bundle (reference_year, data_bundle_name, created_at),
  CONSTRAINT chk_import_runs_status CHECK (
    status IN ('RUNNING', 'COMPLETED', 'FAILED', 'ROLLED_BACK')
  )
) ENGINE=InnoDB;

SET @ddl = IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'import_batches'
      AND column_name = 'import_run_id') = 0,
  'ALTER TABLE import_batches ADD COLUMN import_run_id BIGINT UNSIGNED NULL AFTER id',
  'SELECT 1'
);
PREPARE statement_to_run FROM @ddl;
EXECUTE statement_to_run;
DEALLOCATE PREPARE statement_to_run;

SET @ddl = IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'import_batches'
      AND column_name = 'data_category') = 0,
  'ALTER TABLE import_batches ADD COLUMN data_category VARCHAR(40) NULL AFTER source_revision',
  'SELECT 1'
);
PREPARE statement_to_run FROM @ddl;
EXECUTE statement_to_run;
DEALLOCATE PREPARE statement_to_run;

SET @ddl = IF(
  (SELECT COUNT(*) FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'import_batches'
      AND index_name = 'ix_import_batches_run') = 0,
  'ALTER TABLE import_batches ADD KEY ix_import_batches_run (import_run_id)',
  'SELECT 1'
);
PREPARE statement_to_run FROM @ddl;
EXECUTE statement_to_run;
DEALLOCATE PREPARE statement_to_run;

SET @ddl = IF(
  (SELECT COUNT(*) FROM information_schema.table_constraints
    WHERE constraint_schema = DATABASE() AND table_name = 'import_batches'
      AND constraint_name = 'fk_import_batches_run') = 0,
  'ALTER TABLE import_batches ADD CONSTRAINT fk_import_batches_run FOREIGN KEY (import_run_id) REFERENCES import_runs(id) ON UPDATE RESTRICT ON DELETE RESTRICT',
  'SELECT 1'
);
PREPARE statement_to_run FROM @ddl;
EXECUTE statement_to_run;
DEALLOCATE PREPARE statement_to_run;

SELECT '다중 전화번호 및 업로드 실행 단위 마이그레이션 완료' AS result;
