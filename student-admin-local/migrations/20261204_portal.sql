USE bootcamp_student_management;
CREATE TABLE IF NOT EXISTS student_portal_links (
  student_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  portal_id CHAR(36) NOT NULL UNIQUE,
  email VARCHAR(254) NOT NULL UNIQUE,
  status VARCHAR(12) NOT NULL DEFAULT 'ACTIVE',
  identity_evidence VARCHAR(1000) NOT NULL,
  payment_history_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  mileage_history_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  account_sync_status VARCHAR(12) NOT NULL DEFAULT 'PENDING',
  confirmed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_portal_student FOREIGN KEY(student_id) REFERENCES students(id),
  CONSTRAINT chk_portal_link_status CHECK(status IN ('ACTIVE','REVOKED'))
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS student_portal_publications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  revision CHAR(36) NOT NULL UNIQUE,
  content_hash CHAR(64) NOT NULL,
  student_count INT UNSIGNED NOT NULL,
  status VARCHAR(12) NOT NULL,
  result_message VARCHAR(1000) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  completed_at DATETIME(3) NULL,
  CONSTRAINT chk_portal_publication_status CHECK(status IN ('SENDING','COMPLETED','FAILED','UNKNOWN'))
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS student_portal_requests (
  request_id CHAR(36) NOT NULL PRIMARY KEY,
  institution VARCHAR(200) NOT NULL,
  student_number VARCHAR(50) NOT NULL,
  name VARCHAR(150) NOT NULL,
  email VARCHAR(254) NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'PENDING',
  requested_at VARCHAR(40) NOT NULL,
  processed_at DATETIME(3) NULL,
  CONSTRAINT chk_portal_request_status CHECK(status IN ('PENDING','APPROVED','REJECTED'))
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS student_portal_publication_students (
  publication_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  mileage DECIMAL(12,2) NOT NULL,
  entries_json JSON NOT NULL,
  completions_json JSON NOT NULL,
  scholarship_json JSON NOT NULL,
  PRIMARY KEY(publication_id,student_id),
  INDEX idx_portal_student_history(student_id,publication_id),
  CONSTRAINT fk_portal_detail_publication FOREIGN KEY(publication_id) REFERENCES student_portal_publications(id),
  CONSTRAINT fk_portal_detail_student FOREIGN KEY(student_id) REFERENCES students(id)
) ENGINE=InnoDB;
