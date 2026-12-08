-- 기존 bootcamp_student_management DB에 사용자 정의 학생 항목 기능을 추가합니다.
USE bootcamp_student_management;

CREATE TABLE IF NOT EXISTS custom_field_definitions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  field_key VARCHAR(150) NOT NULL,
  display_name VARCHAR(150) NOT NULL,
  data_type VARCHAR(20) NOT NULL DEFAULT 'TEXT',
  category VARCHAR(100) NOT NULL DEFAULT 'OTHER',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_custom_field_definitions_key (field_key),
  CONSTRAINT chk_custom_field_definitions_type CHECK (
    data_type IN ('TEXT', 'NUMBER', 'DATE', 'BOOLEAN', 'JSON')
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS student_custom_field_values (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  custom_field_definition_id BIGINT UNSIGNED NOT NULL,
  source_import_row_link_id BIGINT UNSIGNED NULL,
  value_text TEXT NULL,
  value_number DECIMAL(20,6) NULL,
  value_date DATE NULL,
  value_boolean BOOLEAN NULL,
  value_json JSON NULL,
  raw_value TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_student_custom_field_source
    (student_id, custom_field_definition_id, source_import_row_link_id),
  KEY ix_student_custom_field_values_student (student_id, custom_field_definition_id),
  CONSTRAINT fk_student_custom_field_values_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_student_custom_field_values_definition
    FOREIGN KEY (custom_field_definition_id) REFERENCES custom_field_definitions(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_student_custom_field_values_import_row
    FOREIGN KEY (source_import_row_link_id) REFERENCES import_row_links(id)
    ON UPDATE RESTRICT ON DELETE SET NULL
) ENGINE=InnoDB;
