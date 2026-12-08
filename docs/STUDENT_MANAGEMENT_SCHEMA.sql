-- 전북대학교 방산 AI 부트캠프 학생관리 DB
-- MySQL 8.x 초안. 운영 반영 전 개인정보·인프라 정책 검토 필요.

CREATE DATABASE IF NOT EXISTS bootcamp_student_management
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

USE bootcamp_student_management;

SET NAMES utf8mb4;
SET time_zone = '+09:00';

-- -----------------------------------------------------------------------------
-- 1. 기관·학과·학생
-- -----------------------------------------------------------------------------

CREATE TABLE institutions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(200) NOT NULL,
  normalized_name VARCHAR(200) NOT NULL,
  institution_type VARCHAR(30) NOT NULL DEFAULT 'UNIVERSITY',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_institutions_normalized_name (normalized_name),
  CONSTRAINT chk_institutions_type CHECK (
    institution_type IN ('UNIVERSITY', 'COMPANY', 'PUBLIC_ORG', 'OTHER')
  )
) ENGINE=InnoDB;

CREATE TABLE departments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  institution_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(200) NOT NULL,
  normalized_name VARCHAR(200) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_departments_institution_name (institution_id, normalized_name),
  CONSTRAINT fk_departments_institution
    FOREIGN KEY (institution_id) REFERENCES institutions(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE students (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(26) NOT NULL COMMENT '외부 노출용 ULID',
  institution_id BIGINT UNSIGNED NULL,
  department_id BIGINT UNSIGNED NULL,
  student_number VARCHAR(32) NULL,
  name VARCHAR(100) NOT NULL,
  gender_code VARCHAR(20) NULL,
  birth_date DATE NULL,
  major_field_code VARCHAR(30) NULL,
  grade_label VARCHAR(30) NULL,
  course_years SMALLINT UNSIGNED NULL,
  admission_month CHAR(7) NULL COMMENT 'YYYY-MM',
  expected_graduation_month CHAR(7) NULL COMMENT 'YYYY-MM',
  academic_status VARCHAR(20) NULL,
  primary_phone VARCHAR(32) NULL,
  is_external_participant BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  deleted_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_students_public_id (public_id),
  UNIQUE KEY uq_students_institution_number (institution_id, student_number),
  KEY ix_students_name_birth (name, birth_date),
  KEY ix_students_department (department_id),
  CONSTRAINT fk_students_institution
    FOREIGN KEY (institution_id) REFERENCES institutions(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_students_department
    FOREIGN KEY (department_id) REFERENCES departments(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT chk_students_gender CHECK (
    gender_code IS NULL OR gender_code IN ('MALE', 'FEMALE')
  ),
  CONSTRAINT chk_students_academic_status CHECK (
    academic_status IS NULL OR academic_status IN
      ('ENROLLED', 'LEAVE', 'GRADUATED', 'COMPLETED', 'UNKNOWN')
  )
) ENGINE=InnoDB;

CREATE TABLE student_emails (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  email VARCHAR(254) NOT NULL,
  email_normalized VARCHAR(254) NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at DATETIME(3) NULL,
  source_system VARCHAR(80) NULL,
  valid_from DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  valid_to DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_student_emails_normalized (email_normalized),
  KEY ix_student_emails_student (student_id, is_primary),
  CONSTRAINT fk_student_emails_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE student_phones (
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

CREATE TABLE email_verification_challenges (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NULL,
  email_normalized VARCHAR(254) NOT NULL,
  purpose VARCHAR(30) NOT NULL,
  code_hash VARBINARY(64) NOT NULL,
  attempt_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  max_attempts SMALLINT UNSIGNED NOT NULL DEFAULT 5,
  expires_at DATETIME(3) NOT NULL,
  consumed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_email_verification_lookup
    (email_normalized, purpose, expires_at, consumed_at),
  CONSTRAINT fk_email_verification_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT chk_email_verification_purpose CHECK (
    purpose IN ('LOGIN', 'APPLICATION_MANAGEMENT', 'CERTIFICATE', 'SCHOLARSHIP')
  )
) ENGINE=InnoDB;

CREATE TABLE student_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  session_token_hash BINARY(32) NOT NULL,
  purpose VARCHAR(30) NOT NULL,
  ip_address VARBINARY(16) NULL,
  user_agent VARCHAR(500) NULL,
  expires_at DATETIME(3) NOT NULL,
  revoked_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_student_sessions_token (session_token_hash),
  KEY ix_student_sessions_student (student_id, expires_at, revoked_at),
  CONSTRAINT fk_student_sessions_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_student_sessions_purpose CHECK (
    purpose IN ('LOGIN', 'APPLICATION_MANAGEMENT', 'CERTIFICATE', 'SCHOLARSHIP')
  )
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 2. 프로그램·과목·신청
-- -----------------------------------------------------------------------------

CREATE TABLE programs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(200) NOT NULL,
  program_type VARCHAR(30) NOT NULL,
  level_code VARCHAR(20) NULL,
  description TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_programs_code (code),
  CONSTRAINT chk_programs_type CHECK (
    program_type IN ('EDUCATION', 'CONTEST', 'ACTIVITY', 'OTHER')
  ),
  CONSTRAINT chk_programs_level CHECK (
    level_code IS NULL OR level_code IN ('BASIC', 'INTERMEDIATE', 'ADVANCED')
  )
) ENGINE=InnoDB;

CREATE TABLE program_offerings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  program_id BIGINT UNSIGNED NOT NULL,
  year SMALLINT UNSIGNED NOT NULL,
  round_code VARCHAR(50) NOT NULL,
  display_name VARCHAR(250) NOT NULL,
  application_open_at DATETIME(3) NULL,
  application_close_at DATETIME(3) NULL,
  operation_start_at DATETIME(3) NULL,
  operation_end_at DATETIME(3) NULL,
  total_hours DECIMAL(7,2) NULL,
  capacity INT UNSIGNED NULL,
  application_status VARCHAR(20) NOT NULL DEFAULT 'PLANNED',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_program_offerings_round (program_id, year, round_code),
  CONSTRAINT fk_program_offerings_program
    FOREIGN KEY (program_id) REFERENCES programs(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_program_offerings_status CHECK (
    application_status IN ('PLANNED', 'OPEN', 'CLOSED', 'CANCELLED')
  )
) ENGINE=InnoDB;

CREATE TABLE courses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(250) NOT NULL,
  normalized_name VARCHAR(250) NOT NULL,
  level_code VARCHAR(20) NULL,
  course_type VARCHAR(30) NOT NULL DEFAULT 'LECTURE',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_courses_code (code),
  UNIQUE KEY uq_courses_normalized_name (normalized_name),
  CONSTRAINT chk_courses_level CHECK (
    level_code IS NULL OR level_code IN ('BASIC', 'INTERMEDIATE', 'ADVANCED')
  )
) ENGINE=InnoDB;

CREATE TABLE course_offerings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  course_id BIGINT UNSIGNED NOT NULL,
  program_offering_id BIGINT UNSIGNED NULL,
  offering_code VARCHAR(80) NOT NULL,
  title_snapshot VARCHAR(250) NOT NULL,
  starts_at DATETIME(3) NULL,
  ends_at DATETIME(3) NULL,
  total_hours DECIMAL(7,2) NULL,
  completion_progress_percent DECIMAL(5,2) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PLANNED',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_course_offerings_code (offering_code),
  KEY ix_course_offerings_program (program_offering_id),
  CONSTRAINT fk_course_offerings_course
    FOREIGN KEY (course_id) REFERENCES courses(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_course_offerings_program
    FOREIGN KEY (program_offering_id) REFERENCES program_offerings(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_course_offerings_status CHECK (
    status IN ('PLANNED', 'OPEN', 'ONGOING', 'COMPLETED', 'CANCELLED')
  )
) ENGINE=InnoDB;

CREATE TABLE applications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_code VARCHAR(80) NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  program_offering_id BIGINT UNSIGNED NOT NULL,
  application_type VARCHAR(20) NOT NULL DEFAULT 'INDIVIDUAL',
  status VARCHAR(30) NOT NULL DEFAULT 'SUBMITTED',
  motivation TEXT NULL,
  ai_experience TEXT NULL,
  privacy_consented_at DATETIME(3) NULL,
  security_pledged_at DATETIME(3) NULL,
  submitted_at DATETIME(3) NOT NULL,
  reviewed_at DATETIME(3) NULL,
  internal_note TEXT NULL,
  source_payload JSON NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_applications_code (application_code),
  KEY ix_applications_student_status (student_id, status),
  KEY ix_applications_offering_status (program_offering_id, status),
  CONSTRAINT fk_applications_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_applications_program_offering
    FOREIGN KEY (program_offering_id) REFERENCES program_offerings(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_applications_type CHECK (
    application_type IN ('INDIVIDUAL', 'TEAM', 'TEAM_MATCHING')
  ),
  CONSTRAINT chk_applications_status CHECK (
    status IN
      ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'CANCELLED')
  )
) ENGINE=InnoDB;

CREATE TABLE application_change_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  action VARCHAR(30) NOT NULL,
  changed_fields JSON NULL,
  before_values JSON NULL,
  after_values JSON NULL,
  changed_by_type VARCHAR(20) NOT NULL DEFAULT 'STUDENT',
  changed_by_id BIGINT UNSIGNED NULL,
  changed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_application_change_logs_application (application_id, changed_at),
  CONSTRAINT fk_application_change_logs_application
    FOREIGN KEY (application_id) REFERENCES applications(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_application_change_actor CHECK (
    changed_by_type IN ('STUDENT', 'ADMIN', 'SYSTEM', 'MIGRATION')
  )
) ENGINE=InnoDB;

CREATE TABLE ai_services (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(30) NOT NULL,
  name VARCHAR(100) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ai_services_code (code)
) ENGINE=InnoDB;

CREATE TABLE ai_service_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  ai_service_id BIGINT UNSIGNED NOT NULL,
  invitation_email VARCHAR(254) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'REQUESTED',
  registered_at DATETIME(3) NULL,
  internal_note TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_ai_service_request_application (application_id),
  KEY ix_ai_service_requests_student (student_id, status),
  CONSTRAINT fk_ai_service_requests_application
    FOREIGN KEY (application_id) REFERENCES applications(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_ai_service_requests_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_ai_service_requests_service
    FOREIGN KEY (ai_service_id) REFERENCES ai_services(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_ai_service_request_status CHECK (
    status IN ('REQUESTED', 'INVITED', 'REGISTERED', 'CANCELLED', 'FAILED')
  )
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 3. 경진대회
-- -----------------------------------------------------------------------------

CREATE TABLE contest_teams (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  program_offering_id BIGINT UNSIGNED NOT NULL,
  team_name VARCHAR(150) NOT NULL,
  idea_topic TEXT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'SUBMITTED',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_contest_teams_application (application_id),
  UNIQUE KEY uq_contest_teams_name (program_offering_id, team_name),
  CONSTRAINT fk_contest_teams_application
    FOREIGN KEY (application_id) REFERENCES applications(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_contest_teams_offering
    FOREIGN KEY (program_offering_id) REFERENCES program_offerings(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_contest_teams_status CHECK (
    status IN ('SUBMITTED', 'CONFIRMED', 'WITHDRAWN', 'DISBANDED')
  )
) ENGINE=InnoDB;

CREATE TABLE contest_team_members (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  team_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  member_role VARCHAR(20) NOT NULL,
  joined_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  left_at DATETIME(3) NULL,
  course_status_at_apply VARCHAR(30) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_contest_team_members_student (team_id, student_id),
  KEY ix_contest_team_members_student (student_id),
  CONSTRAINT fk_contest_team_members_team
    FOREIGN KEY (team_id) REFERENCES contest_teams(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_contest_team_members_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_contest_member_role CHECK (
    member_role IN ('REPRESENTATIVE', 'MEMBER')
  )
) ENGINE=InnoDB;

CREATE TABLE contest_individual_preferences (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  interest_fields JSON NULL,
  matching_status VARCHAR(30) NOT NULL DEFAULT 'WAITING',
  matched_team_id BIGINT UNSIGNED NULL,
  matched_at DATETIME(3) NULL,
  internal_note TEXT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_contest_individual_application (application_id),
  CONSTRAINT fk_contest_individual_application
    FOREIGN KEY (application_id) REFERENCES applications(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_contest_individual_team
    FOREIGN KEY (matched_team_id) REFERENCES contest_teams(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT chk_contest_matching_status CHECK (
    matching_status IN ('WAITING', 'CONTACTED', 'MATCHED', 'CANCELLED')
  )
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 4. 수강·이수
-- -----------------------------------------------------------------------------

CREATE TABLE enrollments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  course_offering_id BIGINT UNSIGNED NOT NULL,
  application_id BIGINT UNSIGNED NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'APPLIED',
  progress_percent DECIMAL(5,2) NULL,
  attendance_percent DECIMAL(5,2) NULL,
  enrolled_at DATETIME(3) NULL,
  completed_at DATETIME(3) NULL,
  cancelled_at DATETIME(3) NULL,
  completion_evidence JSON NULL,
  internal_note TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_enrollments_student_offering (student_id, course_offering_id),
  KEY ix_enrollments_offering_status (course_offering_id, status),
  CONSTRAINT fk_enrollments_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_enrollments_course_offering
    FOREIGN KEY (course_offering_id) REFERENCES course_offerings(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_enrollments_application
    FOREIGN KEY (application_id) REFERENCES applications(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT chk_enrollments_status CHECK (
    status IN
      ('APPLIED', 'REGISTERED', 'ONGOING', 'COMPLETED', 'NOT_COMPLETED', 'CANCELLED')
  ),
  CONSTRAINT chk_enrollments_progress CHECK (
    progress_percent IS NULL OR progress_percent BETWEEN 0 AND 100
  ),
  CONSTRAINT chk_enrollments_attendance CHECK (
    attendance_percent IS NULL OR attendance_percent BETWEEN 0 AND 100
  )
) ENGINE=InnoDB;

CREATE TABLE completion_policies (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  policy_code VARCHAR(80) NOT NULL,
  level_code VARCHAR(20) NOT NULL,
  version_no INT UNSIGNED NOT NULL,
  required_course_count SMALLINT UNSIGNED NULL,
  required_progress_percent DECIMAL(5,2) NULL,
  rule_json JSON NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_completion_policies_version (policy_code, version_no),
  CONSTRAINT chk_completion_policies_level CHECK (
    level_code IN ('BASIC', 'INTERMEDIATE', 'ADVANCED')
  )
) ENGINE=InnoDB;

CREATE TABLE program_completions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  program_offering_id BIGINT UNSIGNED NOT NULL,
  completion_policy_id BIGINT UNSIGNED NULL,
  level_code VARCHAR(20) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  completion_date DATE NULL,
  course_period_snapshot VARCHAR(250) NULL,
  total_hours_snapshot DECIMAL(7,2) NULL,
  basis_snapshot JSON NULL,
  confirmed_by_admin_id BIGINT UNSIGNED NULL,
  confirmed_at DATETIME(3) NULL,
  internal_note TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_program_completions_student_offering
    (student_id, program_offering_id),
  KEY ix_program_completions_student_level (student_id, level_code, status),
  CONSTRAINT fk_program_completions_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_program_completions_offering
    FOREIGN KEY (program_offering_id) REFERENCES program_offerings(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_program_completions_policy
    FOREIGN KEY (completion_policy_id) REFERENCES completion_policies(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT chk_program_completions_level CHECK (
    level_code IN ('BASIC', 'INTERMEDIATE', 'ADVANCED')
  ),
  CONSTRAINT chk_program_completions_status CHECK (
    status IN ('PENDING', 'COMPLETED', 'NOT_COMPLETED', 'REVOKED')
  )
) ENGINE=InnoDB;

CREATE TABLE career_outcomes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  program_offering_id BIGINT UNSIGNED NULL,
  outcome_type VARCHAR(30) NOT NULL,
  organization_name VARCHAR(250) NULL,
  organization_type VARCHAR(80) NULL,
  region VARCHAR(100) NULL,
  bootcamp_partner_company BOOLEAN NULL,
  outcome_month CHAR(7) NULL COMMENT 'YYYY-MM',
  status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED',
  internal_note TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_career_outcomes_student (student_id, outcome_type, outcome_month),
  CONSTRAINT fk_career_outcomes_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_career_outcomes_program
    FOREIGN KEY (program_offering_id) REFERENCES program_offerings(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT chk_career_outcomes_type CHECK (
    outcome_type IN ('EMPLOYMENT', 'STARTUP', 'ADVANCED_STUDY', 'OTHER')
  ),
  CONSTRAINT chk_career_outcomes_status CHECK (
    status IN ('PENDING', 'CONFIRMED', 'CANCELLED')
  )
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 5. 관리자·파일·이수증
-- -----------------------------------------------------------------------------

CREATE TABLE admin_users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(26) NOT NULL,
  email VARCHAR(254) NOT NULL,
  name VARCHAR(100) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  last_login_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_admin_users_public_id (public_id),
  UNIQUE KEY uq_admin_users_email (email),
  CONSTRAINT chk_admin_users_status CHECK (
    status IN ('ACTIVE', 'LOCKED', 'DISABLED')
  )
) ENGINE=InnoDB;

CREATE TABLE roles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(100) NOT NULL,
  permissions JSON NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_roles_code (code)
) ENGINE=InnoDB;

CREATE TABLE admin_user_roles (
  admin_user_id BIGINT UNSIGNED NOT NULL,
  role_id BIGINT UNSIGNED NOT NULL,
  assigned_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  assigned_by_admin_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (admin_user_id, role_id),
  CONSTRAINT fk_admin_user_roles_admin
    FOREIGN KEY (admin_user_id) REFERENCES admin_users(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_admin_user_roles_role
    FOREIGN KEY (role_id) REFERENCES roles(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_admin_user_roles_assigner
    FOREIGN KEY (assigned_by_admin_id) REFERENCES admin_users(id)
    ON UPDATE RESTRICT ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE stored_files (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(26) NOT NULL,
  provider VARCHAR(30) NOT NULL,
  provider_file_id VARCHAR(255) NULL,
  storage_path VARCHAR(1000) NULL,
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(150) NOT NULL,
  byte_size BIGINT UNSIGNED NOT NULL,
  sha256 CHAR(64) NULL,
  classification VARCHAR(30) NOT NULL DEFAULT 'PRIVATE',
  retention_until DATE NULL,
  uploaded_by_admin_id BIGINT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  deleted_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_stored_files_public_id (public_id),
  UNIQUE KEY uq_stored_files_provider_id (provider, provider_file_id),
  CONSTRAINT fk_stored_files_admin
    FOREIGN KEY (uploaded_by_admin_id) REFERENCES admin_users(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT chk_stored_files_provider CHECK (
    provider IN ('GOOGLE_DRIVE', 'OBJECT_STORAGE', 'LOCAL_PRIVATE')
  ),
  CONSTRAINT chk_stored_files_classification CHECK (
    classification IN ('INTERNAL', 'PRIVATE', 'SENSITIVE')
  )
) ENGINE=InnoDB;

CREATE TABLE certificate_templates (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  template_code VARCHAR(80) NOT NULL,
  level_code VARCHAR(20) NOT NULL,
  version_no INT UNSIGNED NOT NULL,
  source_file_id BIGINT UNSIGNED NOT NULL,
  required_tokens JSON NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_certificate_templates_version (template_code, version_no),
  CONSTRAINT fk_certificate_templates_source_file
    FOREIGN KEY (source_file_id) REFERENCES stored_files(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_certificate_templates_level CHECK (
    level_code IN ('BASIC', 'INTERMEDIATE', 'ADVANCED')
  )
) ENGINE=InnoDB;

CREATE TABLE certificates (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  certificate_number VARCHAR(100) NOT NULL,
  program_completion_id BIGINT UNSIGNED NOT NULL,
  certificate_template_id BIGINT UNSIGNED NOT NULL,
  pdf_file_id BIGINT UNSIGNED NOT NULL,
  source_presentation_file_id BIGINT UNSIGNED NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ISSUED',
  issued_at DATETIME(3) NOT NULL,
  issued_by_type VARCHAR(20) NOT NULL,
  issued_by_admin_id BIGINT UNSIGNED NULL,
  reissue_of_certificate_id BIGINT UNSIGNED NULL,
  revoked_at DATETIME(3) NULL,
  internal_note TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_certificates_number (certificate_number),
  KEY ix_certificates_completion (program_completion_id, status),
  CONSTRAINT fk_certificates_completion
    FOREIGN KEY (program_completion_id) REFERENCES program_completions(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_certificates_template
    FOREIGN KEY (certificate_template_id) REFERENCES certificate_templates(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_certificates_pdf_file
    FOREIGN KEY (pdf_file_id) REFERENCES stored_files(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_certificates_source_file
    FOREIGN KEY (source_presentation_file_id) REFERENCES stored_files(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT fk_certificates_admin
    FOREIGN KEY (issued_by_admin_id) REFERENCES admin_users(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT fk_certificates_reissue
    FOREIGN KEY (reissue_of_certificate_id) REFERENCES certificates(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT chk_certificates_status CHECK (
    status IN ('ISSUED', 'REVOKED', 'REPLACED')
  ),
  CONSTRAINT chk_certificates_issuer CHECK (
    issued_by_type IN ('STUDENT', 'ADMIN', 'SYSTEM', 'MIGRATION')
  )
) ENGINE=InnoDB;

CREATE TABLE certificate_access_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  access_code VARCHAR(80) NOT NULL,
  certificate_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  delivery_type VARCHAR(30) NOT NULL,
  source VARCHAR(50) NOT NULL,
  result VARCHAR(30) NOT NULL,
  ip_address VARBINARY(16) NULL,
  user_agent VARCHAR(500) NULL,
  accessed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_certificate_access_logs_code (access_code),
  KEY ix_certificate_access_logs_certificate (certificate_id, accessed_at),
  KEY ix_certificate_access_logs_student (student_id, accessed_at),
  CONSTRAINT fk_certificate_access_logs_certificate
    FOREIGN KEY (certificate_id) REFERENCES certificates(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_certificate_access_logs_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 6. 활동·마일리지
-- -----------------------------------------------------------------------------

CREATE TABLE activity_types (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(100) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (id),
  UNIQUE KEY uq_activity_types_code (code)
) ENGINE=InnoDB;

CREATE TABLE activities (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  activity_type_id BIGINT UNSIGNED NOT NULL,
  code VARCHAR(80) NOT NULL,
  title VARCHAR(250) NOT NULL,
  organizer VARCHAR(200) NULL,
  location VARCHAR(300) NULL,
  starts_at DATETIME(3) NULL,
  ends_at DATETIME(3) NULL,
  default_points DECIMAL(10,2) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PLANNED',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_activities_code (code),
  KEY ix_activities_type_date (activity_type_id, starts_at),
  CONSTRAINT fk_activities_type
    FOREIGN KEY (activity_type_id) REFERENCES activity_types(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_activities_status CHECK (
    status IN ('PLANNED', 'OPEN', 'COMPLETED', 'CANCELLED')
  )
) ENGINE=InnoDB;

CREATE TABLE activity_participations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  activity_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'REGISTERED',
  attendance_percent DECIMAL(5,2) NULL,
  result_code VARCHAR(50) NULL,
  evidence_file_id BIGINT UNSIGNED NULL,
  approved_by_admin_id BIGINT UNSIGNED NULL,
  approved_at DATETIME(3) NULL,
  internal_note TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_activity_participations (activity_id, student_id),
  KEY ix_activity_participations_student (student_id, status),
  CONSTRAINT fk_activity_participations_activity
    FOREIGN KEY (activity_id) REFERENCES activities(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_activity_participations_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_activity_participations_file
    FOREIGN KEY (evidence_file_id) REFERENCES stored_files(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT fk_activity_participations_admin
    FOREIGN KEY (approved_by_admin_id) REFERENCES admin_users(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT chk_activity_participations_status CHECK (
    status IN ('REGISTERED', 'ATTENDED', 'COMPLETED', 'ABSENT', 'CANCELLED')
  )
) ENGINE=InnoDB;

CREATE TABLE mileage_rules (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  rule_code VARCHAR(80) NOT NULL,
  version_no INT UNSIGNED NOT NULL,
  name VARCHAR(200) NOT NULL,
  source_type VARCHAR(30) NOT NULL,
  condition_json JSON NULL,
  points DECIMAL(10,2) NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_mileage_rules_version (rule_code, version_no),
  CONSTRAINT chk_mileage_rules_source CHECK (
    source_type IN
      ('ENROLLMENT', 'COMPLETION', 'ACTIVITY', 'CONTEST', 'AWARD', 'MANUAL')
  )
) ENGINE=InnoDB;

CREATE TABLE mileage_ledger (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  mileage_rule_id BIGINT UNSIGNED NULL,
  source_type VARCHAR(30) NOT NULL,
  source_id BIGINT UNSIGNED NULL,
  idempotency_key VARCHAR(150) NOT NULL,
  points DECIMAL(10,2) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  occurred_on DATE NOT NULL,
  approved_by_admin_id BIGINT UNSIGNED NULL,
  approved_at DATETIME(3) NULL,
  reverses_entry_id BIGINT UNSIGNED NULL,
  description VARCHAR(500) NOT NULL,
  internal_note TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_mileage_ledger_idempotency (idempotency_key),
  KEY ix_mileage_ledger_student_status (student_id, status, occurred_on),
  CONSTRAINT fk_mileage_ledger_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_mileage_ledger_rule
    FOREIGN KEY (mileage_rule_id) REFERENCES mileage_rules(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT fk_mileage_ledger_admin
    FOREIGN KEY (approved_by_admin_id) REFERENCES admin_users(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT fk_mileage_ledger_reversal
    FOREIGN KEY (reverses_entry_id) REFERENCES mileage_ledger(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT chk_mileage_ledger_source CHECK (
    source_type IN
      ('ENROLLMENT', 'COMPLETION', 'ACTIVITY', 'CONTEST', 'AWARD',
       'MANUAL', 'MIGRATION_ADJUSTMENT', 'REVERSAL')
  ),
  CONSTRAINT chk_mileage_ledger_status CHECK (
    status IN ('PENDING', 'APPROVED', 'REJECTED', 'REVERSED')
  )
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 7. 장학금
-- -----------------------------------------------------------------------------

CREATE TABLE scholarship_rounds (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(80) NOT NULL,
  name VARCHAR(200) NOT NULL,
  academic_year SMALLINT UNSIGNED NOT NULL,
  semester VARCHAR(20) NOT NULL,
  application_start_at DATETIME(3) NULL,
  application_end_at DATETIME(3) NULL,
  minimum_mileage DECIMAL(10,2) NOT NULL DEFAULT 0,
  maximum_amount DECIMAL(14,2) NOT NULL,
  eligibility_rule_json JSON NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PLANNED',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_scholarship_rounds_code (code),
  CONSTRAINT chk_scholarship_rounds_status CHECK (
    status IN ('PLANNED', 'OPEN', 'CLOSED', 'REVIEW', 'COMPLETED', 'CANCELLED')
  )
) ENGINE=InnoDB;

CREATE TABLE scholarship_eligibilities (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  scholarship_round_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'UNDER_REVIEW',
  mileage_snapshot DECIMAL(10,2) NULL,
  basis_snapshot JSON NULL,
  determined_by_admin_id BIGINT UNSIGNED NULL,
  determined_at DATETIME(3) NULL,
  internal_note TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_scholarship_eligibility_round_student
    (scholarship_round_id, student_id),
  CONSTRAINT fk_scholarship_eligibility_round
    FOREIGN KEY (scholarship_round_id) REFERENCES scholarship_rounds(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_scholarship_eligibility_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_scholarship_eligibility_admin
    FOREIGN KEY (determined_by_admin_id) REFERENCES admin_users(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT chk_scholarship_eligibility_status CHECK (
    status IN ('UNDER_REVIEW', 'ELIGIBLE', 'NOT_ELIGIBLE')
  )
) ENGINE=InnoDB;

CREATE TABLE scholarship_applications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_code VARCHAR(80) NOT NULL,
  scholarship_round_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  eligibility_id BIGINT UNSIGNED NULL,
  bank_name VARCHAR(100) NOT NULL,
  account_holder_encrypted VARBINARY(1024) NOT NULL,
  account_number_encrypted VARBINARY(2048) NOT NULL,
  account_number_last4 CHAR(4) NOT NULL,
  bankbook_file_id BIGINT UNSIGNED NOT NULL,
  requested_amount DECIMAL(14,2) NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'SUBMITTED',
  submitted_at DATETIME(3) NOT NULL,
  reviewed_by_admin_id BIGINT UNSIGNED NULL,
  reviewed_at DATETIME(3) NULL,
  internal_note TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_scholarship_applications_code (application_code),
  UNIQUE KEY uq_scholarship_applications_round_student
    (scholarship_round_id, student_id),
  CONSTRAINT fk_scholarship_applications_round
    FOREIGN KEY (scholarship_round_id) REFERENCES scholarship_rounds(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_scholarship_applications_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_scholarship_applications_eligibility
    FOREIGN KEY (eligibility_id) REFERENCES scholarship_eligibilities(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT fk_scholarship_applications_bankbook_file
    FOREIGN KEY (bankbook_file_id) REFERENCES stored_files(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_scholarship_applications_admin
    FOREIGN KEY (reviewed_by_admin_id) REFERENCES admin_users(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT chk_scholarship_applications_status CHECK (
    status IN
      ('SUBMITTED', 'RECEIVED', 'SUPPLEMENT_REQUIRED', 'APPROVED',
       'REJECTED', 'CANCELLED', 'PAID')
  )
) ENGINE=InnoDB;

CREATE TABLE scholarship_payments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  scholarship_application_id BIGINT UNSIGNED NOT NULL,
  payment_amount DECIMAL(14,2) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PLANNED',
  payment_reference VARCHAR(150) NULL,
  paid_at DATETIME(3) NULL,
  processed_by_admin_id BIGINT UNSIGNED NULL,
  internal_note TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_scholarship_payments_application
    (scholarship_application_id, status),
  CONSTRAINT fk_scholarship_payments_application
    FOREIGN KEY (scholarship_application_id) REFERENCES scholarship_applications(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_scholarship_payments_admin
    FOREIGN KEY (processed_by_admin_id) REFERENCES admin_users(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT chk_scholarship_payments_status CHECK (
    status IN ('PLANNED', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED')
  )
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 8. 설정·감사·마이그레이션
-- -----------------------------------------------------------------------------

CREATE TABLE system_settings (
  setting_key VARCHAR(100) NOT NULL,
  setting_value JSON NOT NULL,
  description VARCHAR(500) NULL,
  updated_by_admin_id BIGINT UNSIGNED NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (setting_key),
  CONSTRAINT fk_system_settings_admin
    FOREIGN KEY (updated_by_admin_id) REFERENCES admin_users(id)
    ON UPDATE RESTRICT ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_type VARCHAR(20) NOT NULL,
  actor_id BIGINT UNSIGNED NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(100) NOT NULL,
  before_values JSON NULL,
  after_values JSON NULL,
  ip_address VARBINARY(16) NULL,
  user_agent VARCHAR(500) NULL,
  occurred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_audit_logs_entity (entity_type, entity_id, occurred_at),
  KEY ix_audit_logs_actor (actor_type, actor_id, occurred_at),
  CONSTRAINT chk_audit_logs_actor_type CHECK (
    actor_type IN ('STUDENT', 'ADMIN', 'SYSTEM', 'MIGRATION')
  )
) ENGINE=InnoDB;

CREATE TABLE import_runs (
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

CREATE TABLE import_batches (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  import_run_id BIGINT UNSIGNED NULL,
  source_file_id VARCHAR(255) NOT NULL,
  source_file_name VARCHAR(500) NOT NULL,
  source_sheet_name VARCHAR(255) NOT NULL,
  source_revision VARCHAR(255) NULL,
  data_category VARCHAR(40) NULL COMMENT 'BASIC, APPLICATION, LEARNING, COMPLETION, ACTIVITY, BENEFIT, AI_SERVICE, DOCUMENT, OUTCOME, OTHER',
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  total_rows INT UNSIGNED NOT NULL DEFAULT 0,
  imported_rows INT UNSIGNED NOT NULL DEFAULT 0,
  failed_rows INT UNSIGNED NOT NULL DEFAULT 0,
  started_at DATETIME(3) NULL,
  completed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_import_batches_run (import_run_id),
  KEY ix_import_batches_source (source_file_id, source_sheet_name),
  CONSTRAINT fk_import_batches_run
    FOREIGN KEY (import_run_id) REFERENCES import_runs(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_import_batches_status CHECK (
    status IN ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'ROLLED_BACK')
  )
) ENGINE=InnoDB;

CREATE TABLE import_row_links (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  import_batch_id BIGINT UNSIGNED NOT NULL,
  source_row_number INT UNSIGNED NOT NULL,
  source_primary_key VARCHAR(255) NULL,
  source_row_hash CHAR(64) NOT NULL,
  raw_payload JSON NOT NULL,
  target_entity_type VARCHAR(80) NULL,
  target_entity_id VARCHAR(100) NULL,
  migration_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  error_message TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_import_row_links_row (import_batch_id, source_row_number),
  KEY ix_import_row_links_target (target_entity_type, target_entity_id),
  CONSTRAINT fk_import_row_links_batch
    FOREIGN KEY (import_batch_id) REFERENCES import_batches(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_import_row_links_status CHECK (
    migration_status IN ('PENDING', 'IMPORTED', 'SKIPPED', 'REVIEW', 'FAILED')
  )
) ENGINE=InnoDB;

CREATE TABLE custom_field_definitions (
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

CREATE TABLE student_custom_field_values (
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

CREATE TABLE migration_review_queue (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  review_type VARCHAR(50) NOT NULL,
  candidate_payload JSON NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
  resolution JSON NULL,
  reviewed_by_admin_id BIGINT UNSIGNED NULL,
  reviewed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_migration_review_queue_status (status, review_type),
  CONSTRAINT fk_migration_review_queue_admin
    FOREIGN KEY (reviewed_by_admin_id) REFERENCES admin_users(id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT chk_migration_review_queue_status CHECK (
    status IN ('OPEN', 'RESOLVED', 'IGNORED')
  )
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 9. 조회용 뷰
-- -----------------------------------------------------------------------------

CREATE OR REPLACE VIEW v_student_mileage_balance AS
SELECT
  s.id AS student_id,
  s.student_number,
  s.name,
  COALESCE(SUM(CASE WHEN ml.status = 'APPROVED' THEN ml.points ELSE 0 END), 0)
    AS mileage_balance
FROM students s
LEFT JOIN mileage_ledger ml ON ml.student_id = s.id
WHERE s.deleted_at IS NULL
GROUP BY s.id, s.student_number, s.name;

CREATE OR REPLACE VIEW v_student_completion_summary AS
SELECT
  s.id AS student_id,
  s.student_number,
  s.name,
  MAX(CASE WHEN pc.level_code = 'BASIC' AND pc.status = 'COMPLETED' THEN 1 ELSE 0 END)
    AS basic_completed,
  MAX(CASE WHEN pc.level_code = 'INTERMEDIATE' AND pc.status = 'COMPLETED' THEN 1 ELSE 0 END)
    AS intermediate_completed,
  MAX(CASE WHEN pc.level_code = 'ADVANCED' AND pc.status = 'COMPLETED' THEN 1 ELSE 0 END)
    AS advanced_completed
FROM students s
LEFT JOIN program_completions pc ON pc.student_id = s.id
WHERE s.deleted_at IS NULL
GROUP BY s.id, s.student_number, s.name;

-- 초기 코드값 예시
INSERT INTO activity_types (code, name) VALUES
  ('FIELD_TRIP', '견학'),
  ('SPECIAL_LECTURE', '특강'),
  ('SEMINAR', '세미나'),
  ('CONTEST', '경진대회 참가'),
  ('AWARD', '경진대회 수상'),
  ('MENTORING', '멘토링'),
  ('PROMOTION', '홍보·사업단 활동'),
  ('COURSE_COMPLETION', '교육과정 이수'),
  ('OTHER', '기타');

INSERT INTO ai_services (code, name) VALUES
  ('CHATGPT', 'ChatGPT'),
  ('CLAUDE', 'Claude');

INSERT INTO mileage_rules (
  rule_code, version_no, name, source_type, condition_json,
  points, effective_from, effective_to, is_active
) VALUES (
  'INTERMEDIATE_COMPLETION', 1, '중급 과정 이수', 'COMPLETION',
  JSON_OBJECT(
    'levelCode', 'INTERMEDIATE',
    'completionStatus', 'COMPLETED',
    'oncePerStudent', TRUE
  ),
  100, '2026-01-01', NULL, TRUE
);

INSERT INTO system_settings (
  setting_key, setting_value, description
) VALUES (
  'SCHOLARSHIP_MILEAGE_POLICY',
  JSON_OBJECT(
    'version', 1,
    'tiers', JSON_ARRAY(
      JSON_OBJECT('minimumMileage', 150, 'amount', 1500000),
      JSON_OBJECT('minimumMileage', 100, 'amount', 1200000)
    )
  ),
  '마일리지 점수에 따른 예상 장학금 산정 기준'
);
