require("dotenv").config();

const crypto = require("crypto");
const path = require("path");
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const multer = require("multer");
const ExcelJS = require("exceljs");
const { getPool, withTransaction } = require("./src/db");
const { normalizeCategory, categoryLabel, categoryListLabel } = require("./src/categories");
const { loadScholarshipMileagePolicy, scholarshipEstimate } = require("./src/scholarship");
const { registerBenefitRoutes, loadStudentBenefits } = require("./src/benefits");
const { registerPortalRoutes, assertPortalInactive, scrubPortalIdentity } = require("./src/portal");
const {financeQuery,financeExpressions}=require('./src/finance-query');
const { completionDuplicates } = require("./src/benefit-policy");
const {
  previewWorkbook,
  validateWorkbook,
  importWorkbook,
  rollbackImportRun,
  rollbackImportUploadRun,
  resolveStudentIdentityReview,
  repairResolvedIdentityReviewRelations
} = require("./src/migration");

const app = express();
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 4310);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_request, file, callback) => {
    const accepted = /\.xlsx$/i.test(file.originalname);
    callback(accepted ? null : new Error(".xlsx 파일만 업로드할 수 있습니다."), accepted);
  }
});

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  name: "bootcamp_admin_session",
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex"),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "strict",
    secure: false,
    maxAge: 8 * 60 * 60 * 1000
  }
}));

function hashText(value) {
  return crypto.createHash("sha256").update(String(value || "")).digest();
}

function safeEqual(left, right) {
  return crypto.timingSafeEqual(hashText(left), hashText(right));
}

function requireAuth(request, response, next) {
  if (!request.session?.authenticated) {
    return response.status(401).json({ error: "관리자 로그인이 필요합니다." });
  }
  next();
}

function cleanText(value, maxLength = 500) {
  const result = String(value ?? "").trim().replace(/\s+/g, " ");
  return result ? result.slice(0, maxLength) : null;
}

function normalizeName(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, "");
}

function normalizeEmail(value) {
  const email = cleanText(value, 254)?.toLowerCase() || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const error = new Error("이메일 형식을 확인해주세요.");
    error.statusCode = 400;
    throw error;
  }
  return email;
}

function normalizePhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits || null;
}

function parseSheetConfigs(value) {
  if (!value) return [];
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    if (!Array.isArray(parsed)) throw new Error();
    return parsed.slice(0, 200);
  } catch {
    const error = new Error("탭별 이관 설정을 확인해주세요.");
    error.statusCode = 400;
    throw error;
  }
}

function studentIds(value,max=100) {
  if (!Array.isArray(value)) {
    throw Object.assign(new Error("처리할 학생을 선택해주세요."), { statusCode: 400 });
  }
  const normalized = value.map(Number);
  if (normalized.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
    throw Object.assign(new Error("선택한 학생 번호가 올바르지 않습니다."), { statusCode: 400 });
  }
  const ids = [...new Set(normalized)];
  if (!ids.length) throw Object.assign(new Error("처리할 학생을 선택해주세요."), { statusCode: 400 });
  if (ids.length > max) throw Object.assign(new Error(`한 번에 최대 ${max}명까지 처리할 수 있습니다.`), { statusCode: 400 });
  return ids;
}

function newPublicId() {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let result = Date.now().toString(32).toUpperCase().padStart(10, "0").slice(-10);
  const bytes = crypto.randomBytes(16);
  for (let i = 0; result.length < 26; i += 1) result += alphabet[bytes[i] % alphabet.length];
  return result;
}

async function findOrCreateInstitution(connection, name) {
  if (!name) return null;
  const normalized = normalizeName(name);
  const [existing] = await connection.execute(
    "SELECT id FROM institutions WHERE normalized_name = ? LIMIT 1",
    [normalized]
  );
  if (existing.length) return existing[0].id;
  const [result] = await connection.execute(
    "INSERT INTO institutions (name, normalized_name, institution_type) VALUES (?, ?, 'UNIVERSITY')",
    [name, normalized]
  );
  return result.insertId;
}

async function findOrCreateDepartment(connection, institutionId, name) {
  if (!institutionId || !name) return null;
  const normalized = normalizeName(name);
  const [existing] = await connection.execute(
    "SELECT id FROM departments WHERE institution_id = ? AND normalized_name = ? LIMIT 1",
    [institutionId, normalized]
  );
  if (existing.length) return existing[0].id;
  const [result] = await connection.execute(
    "INSERT INTO departments (institution_id, name, normalized_name) VALUES (?, ?, ?)",
    [institutionId, name, normalized]
  );
  return result.insertId;
}

function shortCode(prefix, value, length = 14) {
  return `${prefix}-${crypto.createHash("sha256").update(String(value)).digest("hex").slice(0, length)}`.toUpperCase();
}

function cleanDateTime(value) {
  const text = cleanText(value, 30);
  if (!text) return null;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) throw Object.assign(new Error("날짜와 시간을 확인해주세요."), { statusCode: 400 });
  return date;
}

function customFieldTypedValues(dataType, value) {
  const rawValue = value === null || value === undefined ? "" : String(value).trim();
  const result = {
    valueText: null,
    valueNumber: null,
    valueDate: null,
    valueBoolean: null,
    valueJson: null,
    rawValue
  };
  if (dataType === "NUMBER") {
    if (rawValue === "") return result;
    const numberValue = Number(rawValue.replaceAll(",", ""));
    if (!Number.isFinite(numberValue)) throw Object.assign(new Error("숫자 값을 확인해주세요."), { statusCode: 400 });
    result.valueNumber = numberValue;
    return result;
  }
  if (dataType === "DATE") {
    if (rawValue === "") return result;
    const parsedDate = new Date(`${rawValue}T00:00:00Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(rawValue)
      || Number.isNaN(parsedDate.getTime())
      || parsedDate.toISOString().slice(0, 10) !== rawValue
    ) {
      throw Object.assign(new Error("날짜 값을 확인해주세요."), { statusCode: 400 });
    }
    result.valueDate = rawValue;
    return result;
  }
  if (dataType === "BOOLEAN") {
    if (!["true", "false", "1", "0"].includes(rawValue.toLowerCase())) {
      throw Object.assign(new Error("예 또는 아니요를 선택해주세요."), { statusCode: 400 });
    }
    result.valueBoolean = ["true", "1"].includes(rawValue.toLowerCase());
    result.rawValue = result.valueBoolean ? "예" : "아니요";
    return result;
  }
  if (dataType === "JSON") {
    if (rawValue === "") return result;
    try {
      result.valueJson = JSON.stringify(JSON.parse(rawValue));
    } catch {
      throw Object.assign(new Error("JSON 형식을 확인해주세요."), { statusCode: 400 });
    }
    return result;
  }
  result.valueText = rawValue.slice(0, 50000);
  result.rawValue = result.valueText;
  return result;
}

async function findOrCreateProgramOffering(connection, input) {
  const programName = cleanText(input.programName, 200);
  if (!programName) throw Object.assign(new Error("프로그램명을 입력해주세요."), { statusCode: 400 });
  const programType = ["EDUCATION", "CONTEST", "ACTIVITY", "OTHER"].includes(input.programType)
    ? input.programType : "EDUCATION";
  const levelCode = ["BASIC", "INTERMEDIATE", "ADVANCED"].includes(input.levelCode) ? input.levelCode : null;
  const year = Number(input.referenceYear || new Date().getFullYear());
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw Object.assign(new Error("기준연도를 확인해주세요."), { statusCode: 400 });
  }
  const [programRows] = await connection.execute(
    "SELECT id FROM programs WHERE name = ? AND program_type = ? LIMIT 1",
    [programName, programType]
  );
  let programId = programRows[0]?.id;
  if (!programId) {
    const [created] = await connection.execute(
      "INSERT INTO programs (code, name, program_type, level_code) VALUES (?, ?, ?, ?)",
      [shortCode("PG", `${programType}:${programName}`), programName, programType, levelCode]
    );
    programId = created.insertId;
  }
  const offeringName = cleanText(input.offeringName, 250) || `${year} ${programName}`;
  const roundCode = shortCode("R", `${year}:${offeringName}`, 18);
  const [offeringRows] = await connection.execute(
    "SELECT id FROM program_offerings WHERE program_id = ? AND year = ? AND display_name = ? LIMIT 1",
    [programId, year, offeringName]
  );
  if (offeringRows.length) return offeringRows[0].id;
  const [createdOffering] = await connection.execute(
    `INSERT INTO program_offerings
      (program_id, year, round_code, display_name, operation_start_at,
       operation_end_at, total_hours, application_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'CLOSED')`,
    [
      programId, year, roundCode, offeringName,
      cleanDateTime(input.startsAt), cleanDateTime(input.endsAt),
      input.totalHours === null || input.totalHours === "" || input.totalHours === undefined
        ? null : Number(input.totalHours)
    ]
  );
  return createdOffering.insertId;
}

async function findOrCreateCourseOffering(connection, input) {
  const courseName = cleanText(input.courseName, 250);
  if (!courseName) throw Object.assign(new Error("과목명을 입력해주세요."), { statusCode: 400 });
  const normalized = normalizeName(courseName);
  const levelCode = ["BASIC", "INTERMEDIATE", "ADVANCED"].includes(input.levelCode) ? input.levelCode : null;
  const [courseRows] = await connection.execute(
    "SELECT id FROM courses WHERE normalized_name = ? LIMIT 1",
    [normalized]
  );
  let courseId = courseRows[0]?.id;
  if (!courseId) {
    const [created] = await connection.execute(
      `INSERT INTO courses (code, name, normalized_name, level_code, course_type)
       VALUES (?, ?, ?, ?, 'LECTURE')`,
      [shortCode("CS", courseName), courseName, normalized, levelCode]
    );
    courseId = created.insertId;
  } else if (levelCode) {
    await connection.execute(
      "UPDATE courses SET level_code = COALESCE(level_code, ?) WHERE id = ?",
      [levelCode, courseId]
    );
  }
  const programOfferingId = input.programName
    ? await findOrCreateProgramOffering(connection, input)
    : null;
  const referenceYear = Number(input.referenceYear || new Date().getFullYear());
  const title = cleanText(input.offeringName, 250) || `${referenceYear} ${courseName}`;
  const offeringCode = shortCode("CO", `${referenceYear}:${normalized}:${title}`, 24);
  const [offeringRows] = await connection.execute(
    "SELECT id FROM course_offerings WHERE offering_code = ? AND course_id = ? LIMIT 1",
    [offeringCode, courseId]
  );
  if (offeringRows.length) {
    if (programOfferingId) {
      await connection.execute(
        "UPDATE course_offerings SET program_offering_id = COALESCE(program_offering_id, ?) WHERE id = ?",
        [programOfferingId, offeringRows[0].id]
      );
    }
    return offeringRows[0].id;
  }
  const [createdOffering] = await connection.execute(
    `INSERT INTO course_offerings
      (course_id, program_offering_id, offering_code, title_snapshot, starts_at, ends_at, total_hours, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'COMPLETED')`,
    [
      courseId, programOfferingId, offeringCode, title, cleanDateTime(input.startsAt), cleanDateTime(input.endsAt),
      input.totalHours === null || input.totalHours === "" || input.totalHours === undefined
        ? null : Number(input.totalHours)
    ]
  );
  return createdOffering.insertId;
}

async function writeAudit(connection, request, action, entityType, entityId, beforeValues, afterValues) {
  await connection.execute(
    `INSERT INTO audit_logs
      (actor_type, action, entity_type, entity_id, before_values, after_values, user_agent)
     VALUES ('ADMIN', ?, ?, ?, ?, ?, ?)`,
    [
      action,
      entityType,
      String(entityId),
      beforeValues ? JSON.stringify(beforeValues) : null,
      afterValues ? JSON.stringify(afterValues) : null,
      cleanText(request.get("user-agent"), 500)
    ]
  );
}

async function tableExists(connection, tableName) {
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS value FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name = ?`,
    [tableName]
  );
  return Number(rows[0].value) === 1;
}

async function updateStudentPhoneHistory(connection, studentId, previousPhone, nextPhone, sourceSystem = "LOCAL_ADMIN") {
  if (!await tableExists(connection, "student_phones")) return;
  const previous = normalizePhone(previousPhone);
  const next = normalizePhone(nextPhone);
  if (previous) {
    await connection.execute(
      `INSERT INTO student_phones
        (student_id, phone_number, phone_normalized, phone_type, is_primary, is_verified, source_system)
       VALUES (?, ?, ?, 'MOBILE', FALSE, FALSE, 'LEGACY_PRIMARY')
       ON DUPLICATE KEY UPDATE phone_number = VALUES(phone_number)`,
      [studentId, previous, previous]
    );
  }
  await connection.execute("UPDATE student_phones SET is_primary = FALSE WHERE student_id = ?", [studentId]);
  if (next) {
    await connection.execute(
      `INSERT INTO student_phones
        (student_id, phone_number, phone_normalized, phone_type, is_primary, is_verified, source_system)
       VALUES (?, ?, ?, 'MOBILE', TRUE, FALSE, ?)
       ON DUPLICATE KEY UPDATE
         phone_number = VALUES(phone_number), is_primary = TRUE, valid_to = NULL,
         source_system = COALESCE(source_system, VALUES(source_system))`,
      [studentId, next, next, sourceSystem]
    );
  }
}

async function studentReferenceKeys(connection) {
  const [foreignKeys] = await connection.execute(
    `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName
       FROM information_schema.KEY_COLUMN_USAGE
      WHERE REFERENCED_TABLE_SCHEMA = ?
        AND REFERENCED_TABLE_NAME = 'students'
        AND REFERENCED_COLUMN_NAME = 'id'`,
    [process.env.DB_NAME || "bootcamp_student_management"]
  );
  return foreignKeys.filter((key) => /^[a-z0-9_]+$/i.test(key.tableName) && /^[a-z0-9_]+$/i.test(key.columnName));
}

async function studentDependencyCounts(connection, studentId, referenceKeys = null) {
  const foreignKeys = referenceKeys || await studentReferenceKeys(connection);
  const counts = {};
  for (const key of foreignKeys) {
    const [rows] = await connection.execute(
      `SELECT COUNT(*) AS value FROM \`${key.tableName}\` WHERE \`${key.columnName}\` = ?`,
      [studentId]
    );
    counts[key.tableName] = Number(rows[0].value);
  }
  const [certificateRows] = await connection.execute(
    `SELECT COUNT(*) AS value
      FROM certificates c
      JOIN program_completions pc ON pc.id = c.program_completion_id
      WHERE pc.student_id = ?`,
    [studentId]
  );
  counts.certificates = Number(certificateRows[0].value);
  return counts;
}

async function bulkStudentDependencyCounts(connection, studentIdList) {
  const ids = [...new Set(studentIdList.map(Number))];
  const result = new Map(ids.map((id) => [id, {}]));
  const placeholders = ids.map(() => "?").join(", ");
  const foreignKeys = await studentReferenceKeys(connection);
  for (const key of foreignKeys) {
    const [rows] = await connection.execute(
      `SELECT ${key.columnName} AS studentId, COUNT(*) AS value
         FROM ${key.tableName}
        WHERE ${key.columnName} IN (${placeholders})
        GROUP BY ${key.columnName}`,
      ids
    );
    for (const row of rows) {
      const counts = result.get(Number(row.studentId));
      if (counts) counts[key.tableName] = Number(counts[key.tableName] || 0) + Number(row.value);
    }
  }
  const [certificateRows] = await connection.execute(
    `SELECT pc.student_id AS studentId, COUNT(*) AS value
       FROM certificates c
       JOIN program_completions pc ON pc.id = c.program_completion_id
      WHERE pc.student_id IN (${placeholders})
      GROUP BY pc.student_id`,
    ids
  );
  for (const row of certificateRows) {
    const counts = result.get(Number(row.studentId));
    if (counts) counts.certificates = Number(row.value);
  }
  return result;
}

function blockingStudentDependencies(counts) {
  const automaticallyRemoved = new Set([
    "student_emails", "student_phones", "student_sessions", "email_verification_challenges", "student_custom_field_values"
  ]);
  return Object.entries(counts)
    .filter(([table, count]) => count > 0 && !automaticallyRemoved.has(table))
    .map(([table, count]) => ({ table, count }));
}

async function scrubImportedStudentData(connection, studentId, credentials = {}, studentNumber = null) {
  const emailIds = credentials.emailIds || [];
  const emails = credentials.emails || [];
  await connection.execute(
    `UPDATE import_row_links
        SET source_primary_key = NULL,
            raw_payload = JSON_OBJECT('redacted', TRUE, 'reason', 'PERSONAL_DATA_DELETION'),
            target_entity_type = NULL,
            target_entity_id = NULL,
            error_message = NULL
      WHERE target_entity_type = 'students' AND target_entity_id = ?`,
    [String(studentId)]
  );
  await connection.execute(
    `UPDATE audit_logs SET before_values = NULL, after_values = NULL
      WHERE entity_type = 'students' AND entity_id = ?`,
    [String(studentId)]
  );
  if (emailIds.length) {
    const placeholders = emailIds.map(() => "?").join(", ");
    await connection.execute(
      `UPDATE audit_logs SET before_values = NULL, after_values = NULL
        WHERE entity_type = 'student_emails' AND entity_id IN (${placeholders})`,
      emailIds.map(String)
    );
  }

  const reviewKeys = [studentNumber, ...emails].filter(Boolean);
  for (const key of reviewKeys) {
    await connection.execute(
      `UPDATE migration_review_queue
          SET candidate_payload = JSON_OBJECT('redacted', TRUE, 'reason', 'PERSONAL_DATA_DELETION'),
              resolution = NULL
        WHERE JSON_UNQUOTE(JSON_EXTRACT(candidate_payload, '$.candidate.studentNumber')) = ?
           OR LOWER(JSON_UNQUOTE(JSON_EXTRACT(candidate_payload, '$.candidate.email'))) = LOWER(?)`,
      [key, key]
    );
  }
}

async function removeStudentCredentials(connection, studentId) {
  const [emailRows] = await connection.execute(
    "SELECT id, email_normalized FROM student_emails WHERE student_id = ?",
    [studentId]
  );
  const emails = emailRows.map((row) => row.email_normalized).filter(Boolean);
  if (emails.length) {
    const placeholders = emails.map(() => "?").join(", ");
    await connection.execute(
      `DELETE FROM email_verification_challenges
        WHERE student_id = ? OR email_normalized IN (${placeholders})`,
      [studentId, ...emails]
    );
  } else {
    await connection.execute("DELETE FROM email_verification_challenges WHERE student_id = ?", [studentId]);
  }
  await connection.execute("DELETE FROM student_sessions WHERE student_id = ?", [studentId]);
  if (await tableExists(connection, "student_phones")) {
    const [phoneRows] = await connection.execute("SELECT id FROM student_phones WHERE student_id = ?", [studentId]);
    if (phoneRows.length) {
      const placeholders = phoneRows.map(() => "?").join(", ");
      await connection.execute(
        `UPDATE audit_logs SET before_values = NULL, after_values = NULL
          WHERE entity_type = 'student_phones' AND entity_id IN (${placeholders})`,
        phoneRows.map((row) => String(row.id))
      );
    }
    await connection.execute("DELETE FROM student_phones WHERE student_id = ?", [studentId]);
  }
  await connection.execute("DELETE FROM student_emails WHERE student_id = ?", [studentId]);
  return {
    emailIds: emailRows.map((row) => Number(row.id)),
    emails
  };
}

async function removeStudentCustomFieldValues(connection, studentId) {
  const [tables] = await connection.execute(
    `SELECT COUNT(*) AS value FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name = 'student_custom_field_values'`
  );
  if (Number(tables[0].value) === 1) {
    await connection.execute("DELETE FROM student_custom_field_values WHERE student_id = ?", [studentId]);
  }
}

function studentInput(body) {
  const name = cleanText(body.name, 100);
  if (!name) {
    const error = new Error("성명은 필수입니다.");
    error.statusCode = 400;
    throw error;
  }
  const genderCode = cleanText(body.genderCode, 20);
  const academicStatus = cleanText(body.academicStatus, 20);
  const allowedGender = [null, "MALE", "FEMALE"];
  const allowedStatus = [null, "ENROLLED", "LEAVE", "GRADUATED", "COMPLETED", "UNKNOWN"];
  if (!allowedGender.includes(genderCode)) throw Object.assign(new Error("성별 값이 올바르지 않습니다."), { statusCode: 400 });
  if (!allowedStatus.includes(academicStatus)) throw Object.assign(new Error("학적 상태가 올바르지 않습니다."), { statusCode: 400 });
  return {
    name,
    studentNumber: cleanText(body.studentNumber, 32),
    institutionName: cleanText(body.institutionName, 200),
    departmentName: cleanText(body.departmentName, 200),
    email: normalizeEmail(body.email),
    phone: normalizePhone(body.phone),
    genderCode,
    birthDate: cleanText(body.birthDate, 10),
    gradeLabel: cleanText(body.gradeLabel, 30),
    courseYears: body.courseYears ? Number(body.courseYears) : null,
    admissionMonth: cleanText(body.admissionMonth, 7),
    expectedGraduationMonth: cleanText(body.expectedGraduationMonth, 7),
    academicStatus: academicStatus || "UNKNOWN"
  };
}

app.get("/api/setup-status", async (_request, response) => {
  const config = {
    listQueryVersion: 1,
    workspaceFolder: path.basename(path.dirname(__dirname)),
    adminPasswordConfigured: Boolean(process.env.ADMIN_PASSWORD),
    databaseUserConfigured: Boolean(process.env.DB_USER),
    databasePasswordConfigured: Boolean(process.env.DB_PASSWORD)
  };
  try {
    const [rows] = await getPool().query("SELECT DATABASE() AS databaseName, VERSION() AS version");
    response.json({ ...config, databaseConnected: true, database: rows[0] });
  } catch (error) {
    response.json({ ...config, databaseConnected: false, databaseError: error.message });
  }
});

app.post("/api/login", (request, response) => {
  if (!process.env.ADMIN_PASSWORD) {
    return response.status(503).json({ error: ".env 파일에 ADMIN_PASSWORD를 설정해주세요." });
  }
  if (!safeEqual(request.body.password, process.env.ADMIN_PASSWORD)) {
    return response.status(401).json({ error: "관리자 비밀번호가 올바르지 않습니다." });
  }
  request.session.authenticated = true;
  request.session.loginAt = new Date().toISOString();
  response.json({ ok: true });
});

app.post("/api/logout", requireAuth, (request, response) => {
  request.session.destroy(() => response.json({ ok: true }));
});

app.get("/api/session", (request, response) => {
  response.json({ authenticated: Boolean(request.session?.authenticated) });
});

registerBenefitRoutes(app, { getPool, withTransaction, requireAuth, upload });
registerPortalRoutes(app, { getPool, withTransaction, requireAuth });

app.get("/api/dashboard", requireAuth, async (_request, response, next) => {
  try {
    const pool = getPool();
    const [
      [studentRows], [enrollmentRows], [completionRows], [mileageRows],
      [scholarshipRows], [institutionRows], [importRows], [reviewRows]
    ] = await Promise.all([
      pool.query("SELECT COUNT(*) AS value FROM students WHERE deleted_at IS NULL"),
      pool.query("SELECT status AS label, COUNT(*) AS value FROM enrollments GROUP BY status ORDER BY value DESC"),
      pool.query("SELECT level_code AS label, COUNT(*) AS value FROM program_completions WHERE status = 'COMPLETED' GROUP BY level_code"),
      pool.query("SELECT COALESCE(SUM(points), 0) AS value FROM mileage_ledger WHERE status = 'APPROVED'"),
      pool.query("SELECT status AS label, COUNT(*) AS value FROM scholarship_applications GROUP BY status ORDER BY value DESC"),
      pool.query(`SELECT COALESCE(i.name, '소속 미입력') AS label, COUNT(*) AS value
                    FROM students s LEFT JOIN institutions i ON i.id = s.institution_id
                   WHERE s.deleted_at IS NULL GROUP BY i.id, i.name ORDER BY value DESC LIMIT 8`),
      pool.query(`SELECT id, source_file_name, source_sheet_name, status, total_rows,
                         imported_rows, failed_rows, created_at
                    FROM import_batches ORDER BY id DESC LIMIT 8`),
      pool.query("SELECT COUNT(*) AS value FROM migration_review_queue WHERE status = 'OPEN'")
    ]);
    response.json({
      metrics: {
        students: studentRows[0].value,
        mileage: mileageRows[0].value,
        openReviews: reviewRows[0].value,
        scholarships: scholarshipRows.reduce((sum, item) => sum + Number(item.value), 0)
      },
      enrollments: enrollmentRows,
      completions: completionRows,
      scholarships: scholarshipRows,
      institutions: institutionRows,
      recentImports: importRows
    });
  } catch (error) {
    next(error);
  }
});

const STUDENT_FILTER_FIELDS = [
  { key: "name", label: "성명", category: "BASIC", type: "TEXT", expression: "s.name" },
  { key: "studentNumber", label: "학번", category: "BASIC", type: "TEXT", expression: "s.student_number" },
  { key: "institution", label: "대학", category: "BASIC", type: "TEXT", expression: "i.name" },
  { key: "department", label: "학과", category: "BASIC", type: "TEXT", expression: "d.name" },
  { key: "grade", label: "학년", category: "BASIC", type: "TEXT", expression: "s.grade_label" },
  { key: "birthDate", label: "생년월일", category: "BASIC", type: "TEXT", expression: "CAST(s.birth_date AS CHAR)" },
  { key: "academicStatus", label: "학적 상태", category: "BASIC", type: "ENUM", expression: "s.academic_status" },
  { key: "gender", label: "성별", category: "BASIC", type: "ENUM", expression: "s.gender_code" },
  { key: "email", label: "이메일", category: "BASIC", type: "TEXT", relation: "SELECT 1 FROM student_emails sf WHERE sf.student_id = s.id", column: "sf.email" },
  { key: "phone", label: "전화번호", category: "BASIC", type: "TEXT", relation: "SELECT 1 FROM student_phones sf WHERE sf.student_id = s.id", column: "sf.phone_number" },
  { key: "programName", label: "신청 프로그램", category: "APPLICATION", type: "TEXT", relation: "SELECT 1 FROM applications sf JOIN program_offerings spo ON spo.id = sf.program_offering_id JOIN programs sp ON sp.id = spo.program_id WHERE sf.student_id = s.id", column: "sp.name" },
  { key: "applicationStatus", label: "신청 상태", category: "APPLICATION", type: "ENUM", relation: "SELECT 1 FROM applications sf WHERE sf.student_id = s.id", column: "sf.status" },
  { key: "teamName", label: "경진대회 팀명", category: "APPLICATION", type: "TEXT", relation: "SELECT 1 FROM contest_team_members stm JOIN contest_teams sf ON sf.id = stm.team_id WHERE stm.student_id = s.id", column: "sf.team_name" },
  { key: "courseName", label: "수강 과목", category: "LEARNING", type: "TEXT", relation: "SELECT 1 FROM enrollments sf JOIN course_offerings sco ON sco.id = sf.course_offering_id JOIN courses sc ON sc.id = sco.course_id WHERE sf.student_id = s.id", column: "sc.name" },
  { key: "enrollmentStatus", label: "수강 상태", category: "LEARNING", type: "ENUM", relation: "SELECT 1 FROM enrollments sf WHERE sf.student_id = s.id", column: "sf.status" },
  { key: "completionLevel", label: "이수 단계", category: "COMPLETION", type: "ENUM", relation: "SELECT 1 FROM program_completions sf WHERE sf.student_id = s.id", column: "sf.level_code" },
  { key: "completionStatus", label: "이수 상태", category: "COMPLETION", type: "ENUM", relation: "SELECT 1 FROM program_completions sf WHERE sf.student_id = s.id", column: "sf.status" },
  { key: "completionProgram", label: "이수 프로그램명", category: "COMPLETION", type: "TEXT", relation: "SELECT 1 FROM program_completions sf JOIN program_offerings spo ON spo.id = sf.program_offering_id JOIN programs sp ON sp.id = spo.program_id WHERE sf.student_id = s.id", column: "sp.name" },
  { key: "activityTitle", label: "활동·행사명", category: "ACTIVITY", type: "TEXT", relation: "SELECT 1 FROM activity_participations sap JOIN activities sf ON sf.id = sap.activity_id WHERE sap.student_id = s.id", column: "sf.title" },
  { key: "mileagePoints", label: "승인 마일리지 합계", category: "BENEFIT", type: "NUMBER", expression: "(SELECT COALESCE(SUM(sml.points), 0) FROM mileage_ledger sml WHERE sml.student_id = s.id AND sml.status = 'APPROVED')" },
  { key: "scholarshipStatus", label: "장학금 신청 상태", category: "BENEFIT", type: "ENUM", relation: "SELECT 1 FROM scholarship_applications sf WHERE sf.student_id = s.id", column: "sf.status" },
  { key: "aiService", label: "AI 서비스", category: "AI_SERVICE", type: "TEXT", relation: "SELECT 1 FROM ai_service_requests sf JOIN ai_services sas ON sas.id = sf.ai_service_id WHERE sf.student_id = s.id", column: "sas.name" },
  { key: "aiServiceStatus", label: "AI 서비스 등록 상태", category: "AI_SERVICE", type: "ENUM", relation: "SELECT 1 FROM ai_service_requests sf WHERE sf.student_id = s.id", column: "sf.status" },
  { key: "outcomeType", label: "진로 성과 유형", category: "OUTCOME", type: "ENUM", relation: "SELECT 1 FROM career_outcomes sf WHERE sf.student_id = s.id", column: "sf.outcome_type" },
  { key: "organization", label: "진로 기관명", category: "OUTCOME", type: "TEXT", relation: "SELECT 1 FROM career_outcomes sf WHERE sf.student_id = s.id", column: "sf.organization_name" },
  { key: "sourceSheet", label: "원본 이관 탭", category: "OTHER", type: "TEXT", relation: "SELECT 1 FROM import_row_links sir JOIN import_batches sf ON sf.id = sir.import_batch_id WHERE BINARY sir.target_entity_type = BINARY 'students' AND CAST(sir.target_entity_id AS UNSIGNED) = s.id AND sir.migration_status = 'IMPORTED' AND sf.status <> 'ROLLED_BACK'", column: "sf.source_sheet_name" }
];

const STUDENT_FILTER_VALUE_OPTIONS = {
  academicStatus: [["ENROLLED", "재학"], ["LEAVE", "휴학"], ["GRADUATED", "졸업"], ["COMPLETED", "수료"], ["UNKNOWN", "미분류"]],
  gender: [["MALE", "남성"], ["FEMALE", "여성"]],
  applicationStatus: [["SUBMITTED", "제출"], ["UNDER_REVIEW", "검토 중"], ["APPROVED", "승인"], ["REJECTED", "반려"], ["CANCELLED", "취소"]],
  enrollmentStatus: [["APPLIED", "신청"], ["REGISTERED", "등록"], ["ONGOING", "수강 중"], ["COMPLETED", "완료"], ["NOT_COMPLETED", "미이수"], ["CANCELLED", "취소"]],
  completionLevel: [["BASIC", "초급"], ["INTERMEDIATE", "중급"], ["ADVANCED", "고급"]],
  completionStatus: [["PENDING", "대기"], ["COMPLETED", "완료"], ["NOT_COMPLETED", "미이수"], ["REVOKED", "취소"]],
  scholarshipStatus: [["SUBMITTED", "제출"], ["RECEIVED", "접수"], ["SUPPLEMENT_REQUIRED", "보완 필요"], ["APPROVED", "승인"], ["REJECTED", "반려"], ["CANCELLED", "취소"], ["PAID", "지급"]],
  aiServiceStatus: [["REQUESTED", "신청"], ["INVITED", "초대"], ["REGISTERED", "등록"], ["CANCELLED", "취소"], ["FAILED", "실패"]],
  outcomeType: [["EMPLOYMENT", "취업"], ["STARTUP", "창업"], ["ADVANCED_STUDY", "진학"], ["OTHER", "기타"]]
};

// 기존 이관 자료는 단계 열이 비어 있을 수 있어, 프로그램·운영과정·과목명과
// 원본 파일/묶음명까지 함께 확인해 수강 단계별 과목 수를 집계합니다.
const ENROLLMENT_LEVEL_SQL = `CASE
  WHEN JSON_UNQUOTE(JSON_EXTRACT(e.completion_evidence, '$.benefitLevelCode')) IN ('BASIC', 'INTERMEDIATE', 'ADVANCED')
    THEN JSON_UNQUOTE(JSON_EXTRACT(e.completion_evidence, '$.benefitLevelCode'))
  WHEN c.level_code IN ('BASIC', 'INTERMEDIATE', 'ADVANCED') THEN c.level_code
  WHEN p.level_code IN ('BASIC', 'INTERMEDIATE', 'ADVANCED') THEN p.level_code
  WHEN LOWER(CONCAT_WS(' ', c.name, co.title_snapshot, p.name, po.display_name,
    ib.source_file_name, ib.source_sheet_name, ir.data_bundle_name)) REGEXP 'advanced|고급' THEN 'ADVANCED'
  WHEN LOWER(CONCAT_WS(' ', c.name, co.title_snapshot, p.name, po.display_name,
    ib.source_file_name, ib.source_sheet_name, ir.data_bundle_name)) REGEXP 'intermediate|중급' THEN 'INTERMEDIATE'
  WHEN LOWER(CONCAT_WS(' ', c.name, co.title_snapshot, p.name, po.display_name,
    ib.source_file_name, ib.source_sheet_name, ir.data_bundle_name)) REGEXP 'basic|초급' THEN 'BASIC'
  ELSE NULL
END`;

const TEXT_FILTER_OPERATORS = new Set(["CONTAINS", "EQUALS", "NOT_CONTAINS", "NOT_EQUALS", "HAS_VALUE", "NO_VALUE"]);
const NUMBER_FILTER_OPERATORS = new Set(["EQUALS", "GTE", "LTE", "HAS_VALUE", "NO_VALUE"]);

function parsedStudentFilters(value) {
  if (!value) return [];
  let parsed = value;
  if (typeof value === "string") {
    try { parsed = JSON.parse(value); } catch { return []; }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.slice(0, 10).map((item) => ({
    field: cleanText(item?.field, 100) || "",
    operator: (cleanText(item?.operator, 30) || "").toUpperCase(),
    value: cleanText(item?.value, 500) || ""
  })).filter((item) => item.field && item.operator);
}

function normalizedStudentFilterLogic(value) {
  return String(value || "").toUpperCase() === "OR" ? "OR" : "AND";
}

function scalarFilterSql(expression, operator, value, type, params) {
  const allowed = type === "NUMBER" ? NUMBER_FILTER_OPERATORS : TEXT_FILTER_OPERATORS;
  if (!allowed.has(operator)) return null;
  if (operator === "HAS_VALUE") return type === "NUMBER" ? `${expression} IS NOT NULL` : `COALESCE(${expression}, '') <> ''`;
  if (operator === "NO_VALUE") return type === "NUMBER" ? `${expression} IS NULL` : `COALESCE(${expression}, '') = ''`;
  if (type === "NUMBER") {
    const numberValue = Number(String(value).replaceAll(",", ""));
    if (!Number.isFinite(numberValue)) return null;
    params.push(numberValue);
    return `${expression} ${operator === "GTE" ? ">=" : operator === "LTE" ? "<=" : "="} ?`;
  }
  if (!value) return null;
  params.push(operator.includes("CONTAINS") ? `%${value}%` : value);
  const comparison = operator.includes("CONTAINS") ? `COALESCE(${expression}, '') LIKE ?` : `COALESCE(${expression}, '') = ?`;
  return operator.startsWith("NOT_") ? `NOT (${comparison})` : comparison;
}

function relationFilterSql(field, operator, value, params) {
  if (!TEXT_FILTER_OPERATORS.has(operator)) return null;
  if (operator === "NO_VALUE") return `NOT EXISTS (${field.relation} AND COALESCE(${field.column}, '') <> '')`;
  if (operator === "HAS_VALUE") return `EXISTS (${field.relation} AND COALESCE(${field.column}, '') <> '')`;
  if (!value) return null;
  params.push(operator.includes("CONTAINS") ? `%${value}%` : value);
  const comparison = operator.includes("CONTAINS") ? `COALESCE(${field.column}, '') LIKE ?` : `COALESCE(${field.column}, '') = ?`;
  return `${operator.startsWith("NOT_") ? "NOT " : ""}EXISTS (${field.relation} AND ${comparison})`;
}

function buildStudentFilterConditions(filters) {
  const clauses = [];
  const params = [];
  for (const filter of parsedStudentFilters(filters)) {
    if (/^custom:\d+$/.test(filter.field)) {
      const definitionId = Number(filter.field.split(":")[1]);
      if (!definitionId || (!TEXT_FILTER_OPERATORS.has(filter.operator) && !NUMBER_FILTER_OPERATORS.has(filter.operator))) continue;
      const valueExpression = `CONVERT(COALESCE(
        CAST(scfv.value_text AS BINARY), CAST(scfv.value_number AS BINARY),
        CAST(scfv.value_date AS BINARY), CAST(scfv.value_boolean AS BINARY),
        CAST(scfv.value_json AS BINARY), CAST(scfv.raw_value AS BINARY), CAST('' AS BINARY)
      ) USING utf8mb4) COLLATE utf8mb4_general_ci`;
      const binaryValueExpression = `CAST((${valueExpression}) AS BINARY)`;
      if (filter.operator === "NO_VALUE") {
        clauses.push(`NOT EXISTS (SELECT 1 FROM student_custom_field_values scfv WHERE scfv.student_id = s.id AND scfv.custom_field_definition_id = ? AND OCTET_LENGTH(${binaryValueExpression}) > 0)`);
        params.push(definitionId);
      } else if (filter.operator === "HAS_VALUE") {
        clauses.push(`EXISTS (SELECT 1 FROM student_custom_field_values scfv WHERE scfv.student_id = s.id AND scfv.custom_field_definition_id = ? AND OCTET_LENGTH(${binaryValueExpression}) > 0)`);
        params.push(definitionId);
      } else if (["GTE", "LTE"].includes(filter.operator)) {
        const numberValue = Number(String(filter.value).replaceAll(",", ""));
        if (!Number.isFinite(numberValue)) continue;
        clauses.push(`EXISTS (SELECT 1 FROM student_custom_field_values scfv WHERE scfv.student_id = s.id AND scfv.custom_field_definition_id = ? AND scfv.value_number ${filter.operator === "GTE" ? ">=" : "<="} ?)`);
        params.push(definitionId, numberValue);
      } else if (filter.value) {
        const comparison = filter.operator.includes("CONTAINS")
          ? `${binaryValueExpression} LIKE CAST(? AS BINARY)`
          : `${binaryValueExpression} = CAST(? AS BINARY)`;
        clauses.push(`${filter.operator.startsWith("NOT_") ? "NOT " : ""}EXISTS (SELECT 1 FROM student_custom_field_values scfv WHERE scfv.student_id = s.id AND scfv.custom_field_definition_id = ? AND ${comparison})`);
        params.push(definitionId, filter.operator.includes("CONTAINS") ? `%${filter.value}%` : filter.value);
      }
      continue;
    }
    const field = STUDENT_FILTER_FIELDS.find((item) => item.key === filter.field);
    if (!field) continue;
    const clause = field.relation
      ? relationFilterSql(field, filter.operator, filter.value, params)
      : scalarFilterSql(field.expression, filter.operator, filter.value, field.type, params);
    if (clause) clauses.push(clause);
  }
  return { clauses, params };
}

async function studentFinanceFilter(pool,raw){
  const policy=await loadScholarshipMileagePolicy(pool),local=await tableExists(pool,'student_scholarship_records');
  const paid="(SELECT COALESCE(SUM(fp.payment_amount),0) FROM scholarship_payments fp JOIN scholarship_applications fa ON fa.id=fp.scholarship_application_id WHERE fa.student_id=s.id AND fp.status='PAID')"
    +(local?" + (SELECT COALESCE(SUM(fr.amount),0) FROM student_scholarship_records fr WHERE fr.student_id=s.id AND fr.status='PAID')":"");
  return {...financeQuery(raw,financeExpressions(paid,policy)),policy};
}

function integratedStudentSearchCondition(search) {
  if (!search) return { sql: "", params: [] };
  const term = `%${search}%`;
  const params = Array(18).fill(term);
  return {
    sql: `(
      s.name LIKE ? OR s.student_number LIKE ? OR i.name LIKE ? OR d.name LIKE ?
      OR EXISTS (SELECT 1 FROM student_emails x WHERE x.student_id = s.id AND x.email LIKE ?)
      OR EXISTS (SELECT 1 FROM student_phones x WHERE x.student_id = s.id AND x.phone_number LIKE ?)
      OR EXISTS (SELECT 1 FROM applications x JOIN program_offerings xo ON xo.id = x.program_offering_id JOIN programs xp ON xp.id = xo.program_id WHERE x.student_id = s.id AND CONCAT_WS(' ', x.application_code, x.status, xp.name, xo.display_name) LIKE ?)
      OR EXISTS (SELECT 1 FROM enrollments x JOIN course_offerings xo ON xo.id = x.course_offering_id JOIN courses xc ON xc.id = xo.course_id WHERE x.student_id = s.id AND CONCAT_WS(' ', x.status, xc.name, xo.title_snapshot) LIKE ?)
      OR EXISTS (SELECT 1 FROM program_completions x JOIN program_offerings xo ON xo.id = x.program_offering_id JOIN programs xp ON xp.id = xo.program_id WHERE x.student_id = s.id AND CONCAT_WS(' ', x.level_code, x.status, xp.name, xo.display_name, x.course_period_snapshot) LIKE ?)
      OR EXISTS (SELECT 1 FROM contest_team_members xm JOIN contest_teams x ON x.id = xm.team_id WHERE xm.student_id = s.id AND CONCAT_WS(' ', x.team_name, x.idea_topic, x.status) LIKE ?)
      OR EXISTS (SELECT 1 FROM ai_service_requests x JOIN ai_services xs ON xs.id = x.ai_service_id WHERE x.student_id = s.id AND CONCAT_WS(' ', xs.name, x.status, x.invitation_email) LIKE ?)
      OR EXISTS (SELECT 1 FROM activity_participations xp JOIN activities x ON x.id = xp.activity_id JOIN activity_types xt ON xt.id = x.activity_type_id WHERE xp.student_id = s.id AND CONCAT_WS(' ', xt.name, x.title, x.organizer, x.status, xp.status) LIKE ?)
      OR EXISTS (SELECT 1 FROM mileage_ledger x WHERE x.student_id = s.id AND CONCAT_WS(' ', x.points, x.status, x.description) LIKE ?)
      OR EXISTS (SELECT 1 FROM scholarship_applications x JOIN scholarship_rounds xr ON xr.id = x.scholarship_round_id WHERE x.student_id = s.id AND CONCAT_WS(' ', x.application_code, xr.name, xr.semester, x.status, x.bank_name) LIKE ?)
      OR EXISTS (SELECT 1 FROM career_outcomes x WHERE x.student_id = s.id AND CONCAT_WS(' ', x.outcome_type, x.organization_name, x.organization_type, x.region, x.status) LIKE ?)
      OR EXISTS (SELECT 1 FROM certificates x JOIN program_completions xc ON xc.id = x.program_completion_id WHERE xc.student_id = s.id AND CONCAT_WS(' ', x.certificate_number, x.status) LIKE ?)
      OR EXISTS (SELECT 1 FROM student_custom_field_values x JOIN custom_field_definitions xd ON xd.id = x.custom_field_definition_id WHERE x.student_id = s.id AND CAST(CONCAT_WS(CAST(' ' AS BINARY), CAST(xd.display_name AS BINARY), CAST(x.value_text AS BINARY), CAST(x.value_number AS BINARY), CAST(x.value_date AS BINARY), CAST(x.value_boolean AS BINARY), CAST(x.value_json AS BINARY), CAST(x.raw_value AS BINARY)) AS BINARY) LIKE CAST(? AS BINARY))
      OR EXISTS (SELECT 1 FROM import_row_links x JOIN import_batches xb ON xb.id = x.import_batch_id WHERE BINARY x.target_entity_type = BINARY 'students' AND CAST(x.target_entity_id AS UNSIGNED) = s.id AND x.migration_status = 'IMPORTED' AND xb.status <> 'ROLLED_BACK' AND CAST(x.raw_payload AS BINARY) LIKE CAST(? AS BINARY))
    )`,
    params
  };
}

app.get("/api/student-filter-fields", requireAuth, async (_request, response, next) => {
  try {
    const fields = STUDENT_FILTER_FIELDS.map(({ expression, relation, column, ...field }) => ({
      ...field,
      options: STUDENT_FILTER_VALUE_OPTIONS[field.key] || null
    }));
    if (await tableExists(getPool(), "custom_field_definitions")) {
      const [customFields] = await getPool().execute(
        `SELECT id, display_name, data_type, category FROM custom_field_definitions
          WHERE is_active = TRUE ORDER BY category, display_name`
      );
      for (const field of customFields) {
        fields.push({
          key: `custom:${field.id}`, label: field.display_name, category: normalizeCategory(field.category),
          type: field.data_type === "NUMBER" ? "NUMBER" : "TEXT",
          options: field.data_type === "BOOLEAN" ? [["1", "예"], ["0", "아니요"]] : null
        });
      }
    }
    response.json({ fields: fields.map((field) => ({ ...field, categoryLabel: categoryLabel(field.category) })) });
  } catch (error) { next(error); }
});

app.get("/api/students", requireAuth, async (request, response, next) => {
  try {
    const search = cleanText(request.query.search, 100) || "";
    const page = Math.max(Number(request.query.page || 1), 1);
    const limit = Math.min(Math.max(Number(request.query.limit || 30), 1), 100);
    const offset = (page - 1) * limit;
    const deletedOnly = request.query.deleted === "true";
    const financial=await studentFinanceFilter(getPool(),{...request.query,search});
    const searchCondition = integratedStudentSearchCondition(financial.textSearch);
    const filterConditions = buildStudentFilterConditions(request.query.filters);
    const filterLogic = normalizedStudentFilterLogic(request.query.filterLogic);
    const whereParts = [deletedOnly ? "s.deleted_at IS NOT NULL" : "s.deleted_at IS NULL"];
    if (searchCondition.sql) whereParts.push(searchCondition.sql);
    if (filterConditions.clauses.length) {
      whereParts.push(`(${filterConditions.clauses.join(` ${filterLogic} `)})`);
    }
    whereParts.push(...financial.clauses);
    const where = whereParts.join(" AND ");
    const params = [...searchCondition.params, ...filterConditions.params,...financial.params];
    const pool = getPool();
    const hasLocalScholarshipRecords = await tableExists(pool, "student_scholarship_records");
    const paidLegacyWhere = "FROM scholarship_payments sp JOIN scholarship_applications sa ON sa.id=sp.scholarship_application_id WHERE sa.student_id=s.id AND sp.status='PAID'";
    const paidLocalWhere = "FROM student_scholarship_records ssr WHERE ssr.student_id=s.id AND ssr.status='PAID'";
    const paidAmountSql = `(SELECT COALESCE(SUM(sp.payment_amount),0) ${paidLegacyWhere})`
      + (hasLocalScholarshipRecords ? ` + (SELECT COALESCE(SUM(ssr.amount),0) ${paidLocalWhere})` : "");
    const paidCountSql = `(SELECT COUNT(*) ${paidLegacyWhere})`
      + (hasLocalScholarshipRecords ? ` + (SELECT COUNT(*) ${paidLocalWhere})` : "");
    if(request.query.idsOnly==='true'){
      const [ids]=await pool.execute(`SELECT s.id FROM students s LEFT JOIN institutions i ON i.id=s.institution_id LEFT JOIN departments d ON d.id=s.department_id WHERE ${where} ORDER BY ${financial.orderBy}`,params);
      return response.json({listQueryVersion:1,ids:ids.map(r=>Number(r.id)),total:ids.length});
    }
    const [[countRows], [rows], scholarshipPolicy] = await Promise.all([
      pool.execute(
        `SELECT COUNT(DISTINCT s.id) AS total
           FROM students s
           LEFT JOIN institutions i ON i.id = s.institution_id
           LEFT JOIN departments d ON d.id = s.department_id
          WHERE ${where}`,
        params
      ),
      pool.execute(
        `SELECT s.id, s.public_id, s.student_number, s.name, s.primary_phone,
                s.gender_code, s.academic_status, s.updated_at,
                i.name AS institution_name, d.name AS department_name,
                (SELECT display_email.email FROM student_emails display_email
                  WHERE display_email.student_id = s.id
                  ORDER BY display_email.is_primary DESC, display_email.valid_to IS NULL DESC, display_email.id DESC
                  LIMIT 1) AS email,
                (SELECT COUNT(DISTINCT c.id)
                   FROM enrollments e
                   JOIN course_offerings co ON co.id = e.course_offering_id
                   JOIN courses c ON c.id = co.course_id
                   LEFT JOIN program_offerings po ON po.id = co.program_offering_id
                   LEFT JOIN programs p ON p.id = po.program_id
                   LEFT JOIN import_batches ib ON ib.id = CAST(JSON_UNQUOTE(JSON_EXTRACT(e.completion_evidence, '$.importBatchId')) AS UNSIGNED)
                   LEFT JOIN import_runs ir ON ir.id = ib.import_run_id
                  WHERE e.student_id = s.id AND e.status <> 'CANCELLED'
                    AND ${ENROLLMENT_LEVEL_SQL} = 'BASIC') AS basic_enrollment_count,
                (SELECT COUNT(DISTINCT c.id)
                   FROM enrollments e
                   JOIN course_offerings co ON co.id = e.course_offering_id
                   JOIN courses c ON c.id = co.course_id
                   LEFT JOIN program_offerings po ON po.id = co.program_offering_id
                   LEFT JOIN programs p ON p.id = po.program_id
                   LEFT JOIN import_batches ib ON ib.id = CAST(JSON_UNQUOTE(JSON_EXTRACT(e.completion_evidence, '$.importBatchId')) AS UNSIGNED)
                   LEFT JOIN import_runs ir ON ir.id = ib.import_run_id
                  WHERE e.student_id = s.id AND e.status <> 'CANCELLED'
                    AND ${ENROLLMENT_LEVEL_SQL} = 'INTERMEDIATE') AS intermediate_enrollment_count,
                (SELECT COUNT(DISTINCT c.id)
                   FROM enrollments e
                   JOIN course_offerings co ON co.id = e.course_offering_id
                   JOIN courses c ON c.id = co.course_id
                   LEFT JOIN program_offerings po ON po.id = co.program_offering_id
                   LEFT JOIN programs p ON p.id = po.program_id
                   LEFT JOIN import_batches ib ON ib.id = CAST(JSON_UNQUOTE(JSON_EXTRACT(e.completion_evidence, '$.importBatchId')) AS UNSIGNED)
                   LEFT JOIN import_runs ir ON ir.id = ib.import_run_id
                  WHERE e.student_id = s.id AND e.status <> 'CANCELLED'
                    AND ${ENROLLMENT_LEVEL_SQL} = 'ADVANCED') AS advanced_enrollment_count,
                (SELECT COUNT(*) FROM program_completions pc
                  WHERE pc.student_id = s.id AND pc.status = 'COMPLETED' AND pc.level_code = 'BASIC') AS basic_completion_count,
                (SELECT COUNT(*) FROM program_completions pc
                  WHERE pc.student_id = s.id AND pc.status = 'COMPLETED' AND pc.level_code = 'INTERMEDIATE') AS intermediate_completion_count,
                (SELECT COUNT(*) FROM program_completions pc
                  WHERE pc.student_id = s.id AND pc.status = 'COMPLETED' AND pc.level_code = 'ADVANCED') AS advanced_completion_count,
                (SELECT COALESCE(SUM(ml.points), 0) FROM mileage_ledger ml WHERE ml.student_id = s.id AND ml.status = 'APPROVED') AS mileage,
                (${paidAmountSql}) AS scholarship_paid,
                (${paidCountSql}) AS scholarship_paid_count
           FROM students s
           LEFT JOIN institutions i ON i.id = s.institution_id
           LEFT JOIN departments d ON d.id = s.department_id
          WHERE ${where}
          ORDER BY ${financial.orderBy}
          LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      ),
      Promise.resolve(financial.policy)
    ]);
    response.json({
      rows: rows.map((row) => ({
        ...row,
        scholarship_estimate: scholarshipEstimate(row.mileage, scholarshipPolicy).amount
      })),
      total: countRows[0].total,
      page,
      limit,
      scholarshipPolicy,
      listQueryVersion:1
    });
  } catch (error) {
    next(error);
  }
});

const STUDENT_EXPORT_SECTIONS = new Set([
  "APPLICATION", "LEARNING", "COMPLETION", "ACTIVITY", "BENEFIT",
  "AI_SERVICE", "DOCUMENT", "OUTCOME", "OTHER"
]);

function exportColumns(labels) {
  return labels.map(([key, header, width = 18]) => ({ key, header, width }));
}

function addExportWorksheet(workbook, name, columns, rows) {
  const worksheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  worksheet.columns = exportColumns(columns);
  worksheet.addRows(rows);
  worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  worksheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } };
  worksheet.getRow(1).alignment = { vertical: "middle", horizontal: "center" };
  worksheet.autoFilter = { from: "A1", to: `${worksheet.getColumn(columns.length).letter}1` };
  worksheet.eachRow((row, rowNumber) => {
    row.alignment = { vertical: "middle", wrapText: rowNumber !== 1 };
  });
  return worksheet;
}

async function exportStudents(request, response) {
  const scope = ["ALL", "SEARCH", "SELECTED"].includes(request.body.scope) ? request.body.scope : "ALL";
  const search = cleanText(request.body.search, 200) || "";
  const include = Array.isArray(request.body.include)
    ? [...new Set(request.body.include.filter((value) => STUDENT_EXPORT_SECTIONS.has(value)))]
    : [];
  const selectedCategoryCodes = new Set(["BASIC", ...include]);
  const pool = getPool();
  let selectedIds = [];
  if (scope === "SELECTED") selectedIds = studentIds(request.body.studentIds,5000);
  const conditions = ["s.deleted_at IS NULL"];
  const params = [];
  if (scope === "SELECTED") {
    conditions.push(`s.id IN (${selectedIds.map(() => "?").join(", ")})`);
    params.push(...selectedIds);
  } else if (scope === "SEARCH") {
    const financial=await studentFinanceFilter(pool,{...(request.body.financeFilters||{}),search});
    const searchCondition = integratedStudentSearchCondition(financial.textSearch);
    conditions.push(...financial.clauses);
    params.push(...financial.params);
    const filterConditions = buildStudentFilterConditions(request.body.filters);
    const filterLogic = normalizedStudentFilterLogic(request.body.filterLogic);
    if (searchCondition.sql) conditions.push(searchCondition.sql);
    if (filterConditions.clauses.length) {
      conditions.push(`(${filterConditions.clauses.join(` ${filterLogic} `)})`);
    }
    params.push(...searchCondition.params, ...filterConditions.params);
  }
  const [students] = await pool.execute(
    `SELECT s.id, s.public_id, s.name, s.student_number,
            i.name AS institution_name, d.name AS department_name,
            (SELECT display_email.email FROM student_emails display_email
              WHERE display_email.student_id = s.id
              ORDER BY display_email.is_primary DESC, display_email.valid_to IS NULL DESC, display_email.id DESC
              LIMIT 1) AS email,
            s.primary_phone, s.gender_code,
            DATE_FORMAT(s.birth_date, '%y%m%d') AS birth_date,
            s.grade_label,
            s.course_years, s.admission_month, s.expected_graduation_month,
            s.academic_status, s.created_at, s.updated_at
       FROM students s
       LEFT JOIN institutions i ON i.id = s.institution_id
       LEFT JOIN departments d ON d.id = s.department_id
      WHERE ${conditions.join(" AND ")}
      ORDER BY s.name, s.student_number
      LIMIT 5000`,
    params
  );
  if (!students.length) throw Object.assign(new Error("추출할 학생이 없습니다."), { statusCode: 404 });
  const ids = students.map((student) => Number(student.id));
  const placeholders = ids.map(() => "?").join(", ");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "전북대학교 방산AI부트캠프 학생관리";
  workbook.created = new Date();
  addExportWorksheet(workbook, "학생 기본정보", [
    ["id", "DB 번호", 12], ["public_id", "공개 식별자", 28], ["name", "성명", 14],
    ["student_number", "학번", 16], ["institution_name", "대학명", 22], ["department_name", "소속 학과", 24],
    ["email", "대표 이메일", 30], ["primary_phone", "대표 전화번호", 18], ["gender_code", "성별", 10],
    ["birth_date", "생년월일", 14], ["grade_label", "학년", 10], ["course_years", "수업연한", 10],
    ["admission_month", "입학연월", 12], ["expected_graduation_month", "졸업 예정연월", 14],
    ["academic_status", "학적 상태", 14], ["created_at", "등록일", 22], ["updated_at", "수정일", 22]
  ], students);

  {
    const hasPhoneHistory = await tableExists(pool, "student_phones");
    const contactQuery = hasPhoneHistory
      ? `SELECT s.id AS student_id, s.name, s.student_number, 'EMAIL' AS contact_type,
                se.email AS contact_value, se.is_primary, se.is_verified, se.source_system, se.created_at
           FROM student_emails se JOIN students s ON s.id = se.student_id
          WHERE s.id IN (${placeholders})
          UNION ALL
         SELECT s.id, s.name, s.student_number, 'PHONE', sp.phone_number,
                sp.is_primary, sp.is_verified, sp.source_system, sp.created_at
           FROM student_phones sp JOIN students s ON s.id = sp.student_id
          WHERE s.id IN (${placeholders})
          ORDER BY name, student_id, is_primary DESC`
      : `SELECT s.id AS student_id, s.name, s.student_number, 'EMAIL' AS contact_type,
                se.email AS contact_value, se.is_primary, se.is_verified, se.source_system, se.created_at
           FROM student_emails se JOIN students s ON s.id = se.student_id
          WHERE s.id IN (${placeholders})
          ORDER BY s.name, s.id, se.is_primary DESC`;
    const [rows] = await pool.execute(contactQuery, hasPhoneHistory ? [...ids, ...ids] : ids);
    addExportWorksheet(workbook, "연락처 이력", [
      ["student_id", "DB 번호", 12], ["name", "성명", 14], ["student_number", "학번", 16],
      ["contact_type", "연락처 유형", 14], ["contact_value", "연락처", 30],
      ["is_primary", "대표 여부", 12], ["is_verified", "인증 여부", 12],
      ["source_system", "출처", 24], ["created_at", "등록일", 22]
    ], rows);
  }
  if (include.includes("APPLICATION")) {
    const [rows] = await pool.execute(
      `SELECT DISTINCT rel.student_id, s.name, s.student_number, a.application_code,
              p.name AS program_name, p.program_type, po.display_name AS offering_name,
              a.application_type, a.status, a.submitted_at,
              ct.team_name, ctm.member_role, ct.idea_topic
         FROM (
           SELECT student_id, id AS application_id FROM applications
           UNION
           SELECT ctm2.student_id, ct2.application_id
             FROM contest_team_members ctm2 JOIN contest_teams ct2 ON ct2.id = ctm2.team_id
         ) rel
         JOIN students s ON s.id = rel.student_id
         JOIN applications a ON a.id = rel.application_id
         JOIN program_offerings po ON po.id = a.program_offering_id
         JOIN programs p ON p.id = po.program_id
         LEFT JOIN contest_teams ct ON ct.application_id = a.id
         LEFT JOIN contest_team_members ctm ON ctm.team_id = ct.id AND ctm.student_id = rel.student_id
        WHERE rel.student_id IN (${placeholders})
        ORDER BY s.name, a.submitted_at DESC`,
      ids
    );
    addExportWorksheet(workbook, "신청 접수", [
      ["student_id", "DB 번호", 12], ["name", "성명", 14], ["student_number", "학번", 16],
      ["application_code", "접수번호", 22], ["program_name", "프로그램", 30],
      ["program_type", "프로그램 유형", 16], ["offering_name", "운영 과정", 30],
      ["application_type", "신청 유형", 14], ["status", "상태", 14], ["submitted_at", "접수일", 22],
      ["team_name", "팀 이름", 20], ["member_role", "팀 역할", 14], ["idea_topic", "아이디어 주제", 40]
    ], rows);
  }
  if (include.includes("LEARNING")) {
    const [rows] = await pool.execute(
      `SELECT e.student_id, s.name, s.student_number, p.name AS program_name,
              c.name AS course_name,
              CASE WHEN JSON_UNQUOTE(JSON_EXTRACT(e.completion_evidence, '$.benefitLevelCode')) IN ('BASIC', 'INTERMEDIATE', 'ADVANCED')
                THEN JSON_UNQUOTE(JSON_EXTRACT(e.completion_evidence, '$.benefitLevelCode')) ELSE c.level_code END AS level_code,
              e.status, e.progress_percent,
              e.attendance_percent, co.starts_at, co.ends_at, co.total_hours,
              e.enrolled_at, e.completed_at
         FROM enrollments e JOIN students s ON s.id = e.student_id
         JOIN course_offerings co ON co.id = e.course_offering_id
         JOIN courses c ON c.id = co.course_id
         LEFT JOIN program_offerings po ON po.id = co.program_offering_id
         LEFT JOIN programs p ON p.id = po.program_id
        WHERE e.student_id IN (${placeholders}) ORDER BY s.name, co.starts_at DESC`, ids
    );
    addExportWorksheet(workbook, "수강 과목", [
      ["student_id", "DB 번호", 12], ["name", "성명", 14], ["student_number", "학번", 16],
      ["program_name", "교육프로그램명", 30], ["course_name", "과목명", 32],
      ["level_code", "단계", 12],
      ["status", "상태", 14], ["progress_percent", "진도율", 12], ["attendance_percent", "출석률", 12],
      ["starts_at", "시작일", 22], ["ends_at", "종료일", 22], ["total_hours", "교육시간", 12],
      ["enrolled_at", "등록일", 22], ["completed_at", "완료일", 22]
    ], rows);
  }
  if (include.includes("COMPLETION")) {
    const [rows] = await pool.execute(
      `SELECT pc.student_id, s.name, s.student_number, p.name AS program_name,
              po.display_name AS offering_name, pc.level_code, pc.status,
              pc.completion_date, pc.course_period_snapshot,
              pc.total_hours_snapshot, pc.confirmed_at
         FROM program_completions pc JOIN students s ON s.id = pc.student_id
         JOIN program_offerings po ON po.id = pc.program_offering_id
         JOIN programs p ON p.id = po.program_id
        WHERE pc.student_id IN (${placeholders}) ORDER BY s.name, pc.completion_date DESC`, ids
    );
    addExportWorksheet(workbook, "이수 내역", [
      ["student_id", "DB 번호", 12], ["name", "성명", 14], ["student_number", "학번", 16],
      ["program_name", "프로그램", 30], ["offering_name", "운영 과정", 30], ["level_code", "단계", 12],
      ["status", "상태", 14], ["completion_date", "이수일", 14],
      ["course_period_snapshot", "교육기간", 28], ["total_hours_snapshot", "교육시간", 12], ["confirmed_at", "확정일", 22]
    ], rows);
  }

  const simpleSections = {
    CERTIFICATES: {
      category: "COMPLETION",
      name: "이수증", query: `SELECT pc.student_id, s.name, s.student_number, c.certificate_number,
        pc.level_code, p.name AS program_name, c.status, c.issued_at, c.pdf_file_id
        FROM certificates c JOIN program_completions pc ON pc.id = c.program_completion_id
        JOIN program_offerings po ON po.id = pc.program_offering_id
        JOIN programs p ON p.id = po.program_id
        JOIN students s ON s.id = pc.student_id WHERE pc.student_id IN (${placeholders})`,
      columns: [["student_id", "DB 번호", 12], ["name", "성명", 14], ["student_number", "학번", 16],
        ["certificate_number", "이수증 번호", 22], ["level_code", "단계", 12],
        ["program_name", "프로그램명", 32], ["status", "상태", 14], ["issued_at", "발급일", 22], ["pdf_file_id", "PDF 파일 ID", 20]]
    },
    MILEAGE: {
      category: "BENEFIT",
      name: "마일리지", query: `SELECT ml.student_id, s.name, s.student_number, ml.points,
        ml.status, ml.occurred_on, ml.description, ml.source_type, ml.created_at
        FROM mileage_ledger ml JOIN students s ON s.id = ml.student_id
        WHERE ml.student_id IN (${placeholders})`,
      columns: [["student_id", "DB 번호", 12], ["name", "성명", 14], ["student_number", "학번", 16],
        ["points", "점수", 12], ["status", "상태", 14], ["occurred_on", "일자", 14],
        ["description", "내용", 38], ["source_type", "출처 유형", 16], ["created_at", "등록일", 22]]
    },
    AI_SERVICES: {
      category: "AI_SERVICE",
      name: "AI 서비스", query: `SELECT aisr.student_id, s.name, s.student_number, ais.name AS service_name,
        p.name AS program_name, aisr.invitation_email, aisr.status, aisr.registered_at
        FROM ai_service_requests aisr JOIN students s ON s.id = aisr.student_id
        JOIN ai_services ais ON ais.id = aisr.ai_service_id JOIN applications a ON a.id = aisr.application_id
        JOIN program_offerings po ON po.id = a.program_offering_id JOIN programs p ON p.id = po.program_id
        WHERE aisr.student_id IN (${placeholders})`,
      columns: [["student_id", "DB 번호", 12], ["name", "성명", 14], ["student_number", "학번", 16],
        ["program_name", "프로그램", 30], ["service_name", "AI 서비스", 18],
        ["invitation_email", "등록 이메일", 30], ["status", "상태", 14], ["registered_at", "등록일", 22]]
    },
    CAREER_OUTCOMES: {
      category: "OUTCOME",
      name: "진로 성과", query: `SELECT co.student_id, s.name, s.student_number, co.outcome_type,
        co.organization_name, co.organization_type, co.region, co.outcome_month, co.status
        FROM career_outcomes co JOIN students s ON s.id = co.student_id
        WHERE co.student_id IN (${placeholders})`,
      columns: [["student_id", "DB 번호", 12], ["name", "성명", 14], ["student_number", "학번", 16],
        ["outcome_type", "구분", 16], ["organization_name", "기관", 28],
        ["organization_type", "기관 유형", 18], ["region", "지역", 16], ["outcome_month", "기준월", 14], ["status", "상태", 14]]
    }
  };
  for (const key of Object.keys(simpleSections)) {
    const section = simpleSections[key];
    if (!include.includes(section.category)) continue;
    const [rows] = await pool.execute(section.query, ids);
    addExportWorksheet(workbook, section.name, section.columns, rows);
  }

  if (include.includes("ACTIVITY")) {
    const [rows] = await pool.execute(
      `SELECT ap.student_id, s.name, s.student_number, at.name AS activity_type,
              a.title, a.starts_at, a.ends_at, ap.status, ap.attendance_percent, ap.result_code
         FROM activity_participations ap JOIN students s ON s.id = ap.student_id
         JOIN activities a ON a.id = ap.activity_id JOIN activity_types at ON at.id = a.activity_type_id
        WHERE ap.student_id IN (${placeholders})`, ids
    );
    addExportWorksheet(workbook, "활동 행사", [
      ["student_id", "DB 번호", 12], ["name", "성명", 14], ["student_number", "학번", 16],
      ["activity_type", "유형", 18], ["title", "활동명", 32], ["starts_at", "시작일", 22],
      ["ends_at", "종료일", 22], ["status", "상태", 14], ["attendance_percent", "참여율", 12], ["result_code", "결과", 14]
    ], rows);
  }
  if (include.includes("BENEFIT")) {
    const [rows] = await pool.execute(
      `SELECT sa.student_id, s.name, s.student_number, sr.name AS round_name, sr.semester,
              sa.application_code, sa.requested_amount, sa.status, sa.submitted_at,
              sa.bank_name, sa.account_number_last4
         FROM scholarship_applications sa JOIN students s ON s.id = sa.student_id
         JOIN scholarship_rounds sr ON sr.id = sa.scholarship_round_id
        WHERE sa.student_id IN (${placeholders})`, ids
    );
    addExportWorksheet(workbook, "장학금", [
      ["student_id", "DB 번호", 12], ["name", "성명", 14], ["student_number", "학번", 16],
      ["round_name", "회차", 24], ["semester", "학기", 14], ["application_code", "신청번호", 22],
      ["requested_amount", "신청금액", 16], ["status", "상태", 14], ["submitted_at", "신청일", 22],
      ["bank_name", "은행", 16], ["account_number_last4", "계좌번호 끝 4자리", 18]
    ], rows);
    const benefitRows = [], paymentRows = [];
    for (const studentId of ids) {
      const benefit = await loadStudentBenefits(pool, studentId);
      benefitRows.push({ ...benefit.student, ...benefit.summary });
      paymentRows.push(...benefit.payments.map(row => ({ ...row, student_id: studentId,
        name: benefit.student.name, student_number: benefit.student.student_number })));
    }
    addExportWorksheet(workbook, "장학금 산정", [
      ["id", "DB 번호", 12], ["name", "성명", 14], ["student_number", "학번", 16],
      ["mileage", "승인 누적점수", 16], ["amount", "점수 기준 예상액", 20], ["paid", "지급 완료액", 18],
      ["pending", "승인 지급 대기액", 20], ["unverifiedCount", "지급 미확인 건수", 18],
      ["unverifiedAmount", "지급 미확인 금액", 20], ["additionalEstimate", "추가 산정액(미확인시 공란)", 30],
      ["reviewStatus", "자격심사 상태", 20], ["lifetimeCap", "학생당 사업 누적한도", 24]
    ], benefitRows);
    addExportWorksheet(workbook, "장학금 지급내역", [
      ["student_id", "DB 번호", 12], ["name", "성명", 14], ["student_number", "학번", 16],
      ["title", "지급명", 30], ["reference_year", "대상연도", 14], ["semester", "학기", 14],
      ["scholarship_type", "등록금성 생활비성", 20], ["amount", "금액", 16], ["status", "지급상태", 20],
      ["paid_on", "실제 지급일", 20], ["payment_reference", "지급 확인 근거", 35], ["source_reference", "원본 근거", 35],
      ["origin", "원천", 20]
    ], paymentRows);
  }
  if (await tableExists(pool, "student_custom_field_values")) {
    const [rows] = await pool.execute(
      `SELECT scfv.student_id, s.name, s.student_number, cfd.category, cfd.display_name,
              cfd.data_type, COALESCE(scfv.value_text, CAST(scfv.value_number AS CHAR),
                CAST(scfv.value_date AS CHAR), CAST(scfv.value_boolean AS CHAR),
                CAST(scfv.value_json AS CHAR), scfv.raw_value) AS field_value,
              scfv.raw_value, scfv.created_at
         FROM student_custom_field_values scfv JOIN students s ON s.id = scfv.student_id
         JOIN custom_field_definitions cfd ON cfd.id = scfv.custom_field_definition_id
        WHERE scfv.student_id IN (${placeholders})`, ids
    );
    const selectedRows = rows
      .map((row) => ({
        ...row,
        category_code: normalizeCategory(row.category),
        category_label: categoryLabel(row.category)
      }))
      .filter((row) => selectedCategoryCodes.has(row.category_code));
    if (selectedRows.length) addExportWorksheet(workbook, "관련 추가 정보", [
      ["student_id", "DB 번호", 12], ["name", "성명", 14], ["student_number", "학번", 16],
      ["category_label", "분류", 20], ["display_name", "항목", 24], ["data_type", "자료형", 12],
      ["field_value", "값", 35], ["raw_value", "원본 값", 35], ["created_at", "등록일", 22]
    ], selectedRows);
  }
  if (include.includes("OTHER")) {
    const [rows] = await pool.execute(
      `SELECT CAST(irl.target_entity_id AS UNSIGNED) AS student_id, s.name, s.student_number,
              ib.source_file_name, ib.source_sheet_name, ib.data_category,
              irl.source_row_number, irl.migration_status, CAST(irl.raw_payload AS CHAR) AS raw_payload,
              irl.created_at
        FROM import_row_links irl JOIN import_batches ib ON ib.id = irl.import_batch_id
         JOIN students s ON s.id = CAST(irl.target_entity_id AS UNSIGNED)
        WHERE irl.target_entity_type = 'students'
          AND irl.migration_status = 'IMPORTED'
          AND ib.status <> 'ROLLED_BACK'
          AND CAST(irl.target_entity_id AS UNSIGNED) IN (${placeholders})`, ids
    );
    const labeledRows = rows.map((row) => ({ ...row, data_category: categoryListLabel(row.data_category) }));
    addExportWorksheet(workbook, "원본 이관 내역", [
      ["student_id", "DB 번호", 12], ["name", "성명", 14], ["student_number", "학번", 16],
      ["source_file_name", "원본 파일", 34], ["source_sheet_name", "원본 탭", 24],
      ["data_category", "데이터 분류", 20], ["source_row_number", "원본 행", 12],
      ["migration_status", "이관 상태", 14], ["raw_payload", "원본 JSON", 60], ["created_at", "이관일", 22]
    ], labeledRows);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const dateText = new Date().toISOString().slice(0, 10);
  const fileName = `학생정보_${dateText}.xlsx`;
  response.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  response.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  response.send(Buffer.from(buffer));
}

app.post("/api/students/export", requireAuth, async (request, response, next) => {
  try {
    await exportStudents(request, response);
  } catch (error) {
    next(error);
  }
});

app.get("/api/students/:id", requireAuth, async (request, response, next) => {
  try {
    const id = Number(request.params.id);
    const pool = getPool();
    const [
      [studentRows], [enrollments], [completions], [mileage], [applications],
      [contestTeams], [activities], [certificates], [scholarships], [aiServices],
      [careerOutcomes], [imports], [customTableRows], [phoneTableRows], [studentEmails]
    ] = await Promise.all([
      pool.execute(
        `SELECT s.*, i.name AS institution_name, d.name AS department_name,
                (SELECT display_email.email FROM student_emails display_email
                  WHERE display_email.student_id = s.id
                  ORDER BY display_email.is_primary DESC, display_email.valid_to IS NULL DESC, display_email.id DESC
                  LIMIT 1) AS email
           FROM students s
           LEFT JOIN institutions i ON i.id = s.institution_id
           LEFT JOIN departments d ON d.id = s.department_id
          WHERE s.id = ? AND s.deleted_at IS NULL`,
        [id]
      ),
      pool.execute(
        `SELECT e.id, e.status, e.progress_percent, e.attendance_percent,
                p.name AS program_name, c.name AS course_name,
                co.starts_at, co.ends_at
           FROM enrollments e
           JOIN course_offerings co ON co.id = e.course_offering_id
           JOIN courses c ON c.id = co.course_id
           LEFT JOIN program_offerings po ON po.id = co.program_offering_id
           LEFT JOIN programs p ON p.id = po.program_id
          WHERE e.student_id = ? ORDER BY co.starts_at DESC, c.name`,
        [id]
      ),
      pool.execute(
        `SELECT pc.id, pc.level_code, pc.status, pc.completion_date,
                p.name AS program_name, po.display_name AS offering_name,
                pc.course_period_snapshot, pc.total_hours_snapshot
           FROM program_completions pc
           JOIN program_offerings po ON po.id = pc.program_offering_id
           JOIN programs p ON p.id = po.program_id
          WHERE pc.student_id = ? ORDER BY pc.completion_date DESC`,
        [id]
      ),
      pool.execute(
        `SELECT id, points, status, occurred_on, description
           FROM mileage_ledger WHERE student_id = ? ORDER BY occurred_on DESC, id DESC`,
        [id]
      ),
      pool.execute(
        `SELECT a.id, a.application_code, a.application_type, a.status, a.submitted_at,
                p.name AS program_name, po.display_name AS offering_name
           FROM applications a
           JOIN program_offerings po ON po.id = a.program_offering_id
           JOIN programs p ON p.id = po.program_id
          WHERE a.student_id = ? ORDER BY a.submitted_at DESC, a.id DESC`,
        [id]
      ),
      pool.execute(
        `SELECT ct.id, ct.application_id, ct.team_name, ct.idea_topic, ct.status AS team_status,
                ctm.member_role, a.application_code, a.application_type,
                a.status, a.submitted_at, p.name AS program_name, po.display_name AS offering_name
           FROM contest_team_members ctm
           JOIN contest_teams ct ON ct.id = ctm.team_id
           JOIN applications a ON a.id = ct.application_id
           JOIN program_offerings po ON po.id = ct.program_offering_id
           JOIN programs p ON p.id = po.program_id
          WHERE ctm.student_id = ? ORDER BY ct.id DESC`,
        [id]
      ),
      pool.execute(
        `SELECT ap.id, at.name AS activity_type, a.title, a.starts_at, a.ends_at,
                ap.status, ap.attendance_percent, ap.result_code
           FROM activity_participations ap
           JOIN activities a ON a.id = ap.activity_id
           JOIN activity_types at ON at.id = a.activity_type_id
          WHERE ap.student_id = ? ORDER BY a.starts_at DESC, ap.id DESC`,
        [id]
      ),
      pool.execute(
        `SELECT c.id, c.certificate_number, c.status, c.issued_at,
                pc.level_code, p.name AS program_name
           FROM certificates c
           JOIN program_completions pc ON pc.id = c.program_completion_id
           JOIN program_offerings po ON po.id = pc.program_offering_id
           JOIN programs p ON p.id = po.program_id
          WHERE pc.student_id = ? ORDER BY c.issued_at DESC, c.id DESC`,
        [id]
      ),
      pool.execute(
        `SELECT sa.id, sa.application_code, sr.name AS round_name, sr.semester,
                sa.requested_amount, sa.status, sa.submitted_at, sa.bank_name,
                sa.account_number_last4
           FROM scholarship_applications sa
           JOIN scholarship_rounds sr ON sr.id = sa.scholarship_round_id
          WHERE sa.student_id = ? ORDER BY sa.submitted_at DESC, sa.id DESC`,
        [id]
      ),
      pool.execute(
        `SELECT aisr.id, ais.name AS service_name, aisr.invitation_email,
                aisr.status, aisr.registered_at, p.name AS program_name
           FROM ai_service_requests aisr
           JOIN ai_services ais ON ais.id = aisr.ai_service_id
           JOIN applications a ON a.id = aisr.application_id
           JOIN program_offerings po ON po.id = a.program_offering_id
           JOIN programs p ON p.id = po.program_id
          WHERE aisr.student_id = ? ORDER BY aisr.id DESC`,
        [id]
      ),
      pool.execute(
        `SELECT co.id, co.outcome_type, co.organization_name, co.organization_type,
                co.region, co.outcome_month, co.status, po.display_name AS offering_name
           FROM career_outcomes co
           LEFT JOIN program_offerings po ON po.id = co.program_offering_id
          WHERE co.student_id = ? ORDER BY co.outcome_month DESC, co.id DESC`,
        [id]
      ),
      pool.execute(
        `SELECT irl.id, ib.source_file_name, ib.source_sheet_name, ib.data_category,
                irl.source_row_number, irl.migration_status, irl.raw_payload, irl.created_at
           FROM import_row_links irl
           JOIN import_batches ib ON ib.id = irl.import_batch_id
          WHERE irl.target_entity_type = 'students' AND irl.target_entity_id = ?
            AND irl.migration_status = 'IMPORTED'
            AND ib.status <> 'ROLLED_BACK'
          ORDER BY irl.id DESC LIMIT 100`,
        [String(id)]
      ),
      pool.execute(
        `SELECT COUNT(*) AS value FROM information_schema.tables
          WHERE table_schema = ?
            AND table_name IN ('custom_field_definitions', 'student_custom_field_values')`,
        [process.env.DB_NAME || "bootcamp_student_management"]
      ),
      pool.execute(
        `SELECT COUNT(*) AS value FROM information_schema.tables
          WHERE table_schema = DATABASE() AND table_name = 'student_phones'`
      ),
      pool.execute(
        `SELECT id, email, is_primary, is_verified, verified_at, source_system,
                valid_from, valid_to, created_at
           FROM student_emails WHERE student_id = ?
          ORDER BY is_primary DESC, valid_to IS NULL DESC, id DESC`,
        [id]
      )
    ]);
    if (!studentRows.length) return response.status(404).json({ error: "학생을 찾을 수 없습니다." });
    let customFields = [];
    if (Number(customTableRows[0].value) === 2) {
      [customFields] = await pool.execute(
        `SELECT scfv.id, cfd.field_key, cfd.display_name, cfd.data_type, cfd.category,
                scfv.value_text, scfv.value_number, scfv.value_date, scfv.value_boolean,
                scfv.value_json, scfv.raw_value, scfv.created_at,
                ib.source_file_name, ib.source_sheet_name, irl.source_row_number
           FROM student_custom_field_values scfv
           JOIN custom_field_definitions cfd ON cfd.id = scfv.custom_field_definition_id
           LEFT JOIN import_row_links irl ON irl.id = scfv.source_import_row_link_id
           LEFT JOIN import_batches ib ON ib.id = irl.import_batch_id
          WHERE scfv.student_id = ? AND cfd.is_active = TRUE
          ORDER BY cfd.category, cfd.display_name, scfv.created_at DESC`,
        [id]
      );
    }
    let studentPhones = [];
    if (Number(phoneTableRows[0].value) === 1) {
      [studentPhones] = await pool.execute(
        `SELECT id, phone_number, phone_type, is_primary, is_verified, verified_at,
                source_system, valid_from, valid_to, created_at
           FROM student_phones WHERE student_id = ?
          ORDER BY is_primary DESC, valid_to IS NULL DESC, id DESC`,
        [id]
      );
    }
    const benefits = await loadStudentBenefits(pool, id);
    const scholarshipPolicy = benefits.policy;
    const approvedMileage = mileage
      .filter((row) => row.status === "APPROVED")
      .reduce((sum, row) => sum + Number(row.points || 0), 0);
    response.json({
      student: studentRows[0], enrollments, completions, mileage, applications,
      contestTeams, activities, certificates, scholarships, aiServices,
      careerOutcomes, imports, customFields, studentEmails, studentPhones,
      scholarshipPolicy, benefits,
      scholarshipEstimate: scholarshipEstimate(approvedMileage, scholarshipPolicy),
      customFieldsReady: Number(customTableRows[0].value) === 2,
      phoneHistoryReady: Number(phoneTableRows[0].value) === 1
    });
  } catch (error) {
    next(error);
  }
});

app.patch("/api/students/:studentId/custom-fields/:valueId", requireAuth, async (request, response, next) => {
  try {
    const studentId = Number(request.params.studentId);
    const valueId = Number(request.params.valueId);
    if (!Number.isSafeInteger(studentId) || studentId <= 0 || !Number.isSafeInteger(valueId) || valueId <= 0) {
      return response.status(400).json({ error: "학생 또는 항목 번호가 올바르지 않습니다." });
    }
    const updated = await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        `SELECT scfv.*, cfd.display_name, cfd.data_type, cfd.category
           FROM student_custom_field_values scfv
           JOIN custom_field_definitions cfd ON cfd.id = scfv.custom_field_definition_id
          WHERE scfv.id = ? AND scfv.student_id = ? AND cfd.is_active = TRUE
          FOR UPDATE`,
        [valueId, studentId]
      );
      if (!rows.length) throw Object.assign(new Error("수정할 관련 정보 항목을 찾을 수 없습니다."), { statusCode: 404 });
      const before = rows[0];
      const values = customFieldTypedValues(before.data_type, request.body.value);
      await connection.execute(
        `UPDATE student_custom_field_values
            SET value_text = ?, value_number = ?, value_date = ?, value_boolean = ?,
                value_json = ?, raw_value = ?, updated_at = CURRENT_TIMESTAMP(3)
          WHERE id = ? AND student_id = ?`,
        [
          values.valueText, values.valueNumber, values.valueDate, values.valueBoolean,
          values.valueJson, values.rawValue, valueId, studentId
        ]
      );
      const [afterRows] = await connection.execute(
        `SELECT scfv.*, cfd.display_name, cfd.data_type, cfd.category
           FROM student_custom_field_values scfv
           JOIN custom_field_definitions cfd ON cfd.id = scfv.custom_field_definition_id
          WHERE scfv.id = ?`,
        [valueId]
      );
      await writeAudit(
        connection,
        request,
        "UPDATE_STUDENT_RELATED_VALUE",
        "student_custom_field_values",
        valueId,
        before,
        afterRows[0]
      );
      return afterRows[0];
    });
    response.json({ updated });
  } catch (error) {
    next(error);
  }
});

app.post("/api/students", requireAuth, async (request, response, next) => {
  try {
    const input = studentInput(request.body);
    const result = await withTransaction(async (connection) => {
      const institutionId = await findOrCreateInstitution(connection, input.institutionName);
      const departmentId = await findOrCreateDepartment(connection, institutionId, input.departmentName);
      const [created] = await connection.execute(
        `INSERT INTO students
          (public_id, institution_id, department_id, student_number, name, gender_code,
           birth_date, grade_label, course_years, admission_month,
           expected_graduation_month, academic_status, primary_phone)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newPublicId(), institutionId, departmentId, input.studentNumber, input.name,
          input.genderCode, input.birthDate, input.gradeLabel, input.courseYears,
          input.admissionMonth, input.expectedGraduationMonth, input.academicStatus, input.phone
        ]
      );
      if (input.email) {
        await connection.execute(
          `INSERT INTO student_emails
            (student_id, email, email_normalized, is_primary, is_verified, source_system)
           VALUES (?, ?, ?, TRUE, FALSE, 'LOCAL_ADMIN')`,
          [created.insertId, input.email, input.email]
        );
      }
      await updateStudentPhoneHistory(connection, created.insertId, null, input.phone);
      await writeAudit(connection, request, "CREATE", "students", created.insertId, null, input);
      return created.insertId;
    });
    response.status(201).json({ id: result });
  } catch (error) {
    next(error);
  }
});

app.put("/api/students/:id", requireAuth, async (request, response, next) => {
  try {
    const id = Number(request.params.id);
    const input = studentInput(request.body);
    await withTransaction(async (connection) => {
      const [beforeRows] = await connection.execute("SELECT * FROM students WHERE id = ? AND deleted_at IS NULL FOR UPDATE", [id]);
      if (!beforeRows.length) throw Object.assign(new Error("학생을 찾을 수 없습니다."), { statusCode: 404 });
      await assertPortalInactive(connection, [id]);
      const institutionId = await findOrCreateInstitution(connection, input.institutionName);
      const departmentId = await findOrCreateDepartment(connection, institutionId, input.departmentName);
      await connection.execute(
        `UPDATE students SET institution_id = ?, department_id = ?, student_number = ?, name = ?,
           gender_code = ?, birth_date = ?, grade_label = ?, course_years = ?, admission_month = ?,
           expected_graduation_month = ?, academic_status = ?, primary_phone = ? WHERE id = ?`,
        [
          institutionId, departmentId, input.studentNumber, input.name, input.genderCode,
          input.birthDate, input.gradeLabel, input.courseYears, input.admissionMonth,
          input.expectedGraduationMonth, input.academicStatus, input.phone, id
        ]
      );
      const [emailRows] = await connection.execute(
        "SELECT id FROM student_emails WHERE student_id = ? AND is_primary = TRUE LIMIT 1",
        [id]
      );
      if (input.email && emailRows.length) {
        await connection.execute(
          "UPDATE student_emails SET email = ?, email_normalized = ? WHERE id = ?",
          [input.email, input.email, emailRows[0].id]
        );
      } else if (input.email) {
        await connection.execute(
          `INSERT INTO student_emails
            (student_id, email, email_normalized, is_primary, is_verified, source_system)
           VALUES (?, ?, ?, TRUE, FALSE, 'LOCAL_ADMIN')`,
          [id, input.email, input.email]
        );
      } else if (emailRows.length) {
        await connection.execute("DELETE FROM student_emails WHERE id = ?", [emailRows[0].id]);
      }
      await updateStudentPhoneHistory(connection, id, beforeRows[0].primary_phone, input.phone);
      await writeAudit(connection, request, "UPDATE", "students", id, beforeRows[0], input);
    });
    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.post("/api/students/:id/applications", requireAuth, async (request, response, next) => {
  try {
    const studentId = Number(request.params.id);
    const status = ["SUBMITTED", "UNDER_REVIEW", "APPROVED", "REJECTED", "CANCELLED"].includes(request.body.status)
      ? request.body.status : "SUBMITTED";
    const applicationType = ["INDIVIDUAL", "TEAM", "TEAM_MATCHING"].includes(request.body.applicationType)
      ? request.body.applicationType : "INDIVIDUAL";
    const id = await withTransaction(async (connection) => {
      const [students] = await connection.execute("SELECT id FROM students WHERE id = ? AND deleted_at IS NULL", [studentId]);
      if (!students.length) throw Object.assign(new Error("학생을 찾을 수 없습니다."), { statusCode: 404 });
      const programOfferingId = await findOrCreateProgramOffering(connection, request.body);
      const [existing] = await connection.execute(
        "SELECT id FROM applications WHERE student_id = ? AND program_offering_id = ? LIMIT 1",
        [studentId, programOfferingId]
      );
      if (existing.length) throw Object.assign(new Error("이미 등록된 프로그램 신청 내역입니다."), { statusCode: 409 });
      const applicationCode = cleanText(request.body.applicationCode, 80)
        || `ADM-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const [created] = await connection.execute(
        `INSERT INTO applications
          (application_code, student_id, program_offering_id, application_type,
           status, submitted_at, internal_note, source_payload)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          applicationCode, studentId, programOfferingId, applicationType, status,
          cleanDateTime(request.body.submittedAt) || new Date(), cleanText(request.body.internalNote, 1000),
          JSON.stringify({ enteredBy: "LOCAL_ADMIN", programType: request.body.programType || "EDUCATION" })
        ]
      );
      await writeAudit(connection, request, "CREATE", "applications", created.insertId, null, request.body);
      return created.insertId;
    });
    response.status(201).json({ id });
  } catch (error) { next(error); }
});

app.post("/api/students/:id/enrollments", requireAuth, async (request, response, next) => {
  try {
    const studentId = Number(request.params.id);
    const status = ["APPLIED", "REGISTERED", "ONGOING", "COMPLETED", "NOT_COMPLETED", "CANCELLED"].includes(request.body.status)
      ? request.body.status : "REGISTERED";
    const id = await withTransaction(async (connection) => {
      const [students] = await connection.execute("SELECT id FROM students WHERE id = ? AND deleted_at IS NULL", [studentId]);
      if (!students.length) throw Object.assign(new Error("학생을 찾을 수 없습니다."), { statusCode: 404 });
      const courseOfferingId = await findOrCreateCourseOffering(connection, request.body);
      const [existing] = await connection.execute(
        "SELECT id FROM enrollments WHERE student_id = ? AND course_offering_id = ? LIMIT 1",
        [studentId, courseOfferingId]
      );
      if (existing.length) throw Object.assign(new Error("이미 등록된 수강 과목입니다."), { statusCode: 409 });
      const [created] = await connection.execute(
        `INSERT INTO enrollments
          (student_id, course_offering_id, status, progress_percent, attendance_percent,
           enrolled_at, completed_at, internal_note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          studentId, courseOfferingId, status,
          request.body.progressPercent === "" || request.body.progressPercent == null ? null : Number(request.body.progressPercent),
          request.body.attendancePercent === "" || request.body.attendancePercent == null ? null : Number(request.body.attendancePercent),
          cleanDateTime(request.body.enrolledAt) || new Date(),
          status === "COMPLETED" ? (cleanDateTime(request.body.completedAt) || new Date()) : null,
          cleanText(request.body.internalNote, 1000)
        ]
      );
      await writeAudit(connection, request, "CREATE", "enrollments", created.insertId, null, request.body);
      return created.insertId;
    });
    response.status(201).json({ id });
  } catch (error) { next(error); }
});

app.post("/api/students/:id/completion-check", requireAuth, async (request, response, next) => {
  try {
    const studentId = Number(request.params.id);
    const input = request.body;
    const year = Number(input.referenceYear || new Date().getFullYear());
    const offeringName = cleanText(input.offeringName, 250) || `${year} ${cleanText(input.programName, 200)}`;
    const [rows] = await getPool().execute(`SELECT pc.*, p.name AS program_name, po.display_name AS offering_name,
      po.year FROM program_completions pc JOIN program_offerings po ON po.id=pc.program_offering_id
      JOIN programs p ON p.id=po.program_id WHERE pc.student_id=? ORDER BY pc.id`, [studentId]);
    const exact = rows.find(row => row.program_name === cleanText(input.programName, 200)
      && Number(row.year) === year && row.offering_name === offeringName);
    response.json(completionDuplicates(rows, { levelCode: input.levelCode, programOfferingId: exact?.program_offering_id }));
  } catch (error) { next(error); }
});

app.post("/api/students/:id/completions", requireAuth, async (request, response, next) => {
  try {
    const studentId = Number(request.params.id);
    const levelCode = ["BASIC", "INTERMEDIATE", "ADVANCED"].includes(request.body.levelCode)
      ? request.body.levelCode : null;
    if (!levelCode) return response.status(400).json({ error: "이수 단계를 선택해주세요." });
    const status = ["PENDING", "COMPLETED", "NOT_COMPLETED", "REVOKED"].includes(request.body.status)
      ? request.body.status : "COMPLETED";
    const id = await withTransaction(async (connection) => {
      const [students] = await connection.execute("SELECT id FROM students WHERE id = ? AND deleted_at IS NULL FOR UPDATE", [studentId]);
      if (!students.length) throw Object.assign(new Error("학생을 찾을 수 없습니다."), { statusCode: 404 });
      const [previous] = await connection.execute("SELECT id FROM program_completions WHERE student_id=? AND status='COMPLETED'", [studentId]);
      if (previous.length && request.body.acknowledgeDuplicate !== true) {
        throw Object.assign(new Error("기존 이수내역이 있는 학생입니다. 중복 확인 후 신규 이력 등록을 확인해주세요."), { statusCode: 409 });
      }
      const programOfferingId = await findOrCreateProgramOffering(connection, { ...request.body, levelCode });
      const [existing] = await connection.execute(
        "SELECT id FROM program_completions WHERE student_id = ? AND program_offering_id = ? LIMIT 1",
        [studentId, programOfferingId]
      );
      if (existing.length) throw Object.assign(new Error("이미 등록된 프로그램 이수 내역입니다."), { statusCode: 409 });
      const [created] = await connection.execute(
        `INSERT INTO program_completions
          (student_id, program_offering_id, level_code, status, completion_date,
           course_period_snapshot, total_hours_snapshot,
           confirmed_at, internal_note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          studentId, programOfferingId, levelCode, status,
          cleanText(request.body.completionDate, 10), cleanText(request.body.coursePeriod, 250),
          request.body.totalHours === "" || request.body.totalHours == null ? null : Number(request.body.totalHours),
          status === "COMPLETED" ? new Date() : null, cleanText(request.body.internalNote, 1000)
        ]
      );
      await writeAudit(connection, request, "CREATE", "program_completions", created.insertId, null, request.body);
      return created.insertId;
    });
    response.status(201).json({ id });
  } catch (error) { next(error); }
});

app.post("/api/students/bulk-deactivate", requireAuth, async (request, response, next) => {
  try {
    const ids = studentIds(request.body.ids);
    const placeholders = ids.map(() => "?").join(", ");
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        `SELECT * FROM students WHERE id IN (${placeholders}) AND deleted_at IS NULL FOR UPDATE`,
        ids
      );
      if (rows.length !== ids.length) {
        throw Object.assign(new Error("선택한 학생 중 찾을 수 없거나 이미 비활성화된 학생이 있습니다."), { statusCode: 409 });
      }
      await assertPortalInactive(connection, ids);
      await connection.execute(
        `UPDATE students SET deleted_at = NOW(3) WHERE id IN (${placeholders})`,
        ids
      );
      for (const student of rows) {
        await writeAudit(connection, request, "BULK_SOFT_DELETE", "students", student.id, student, { deleted: true });
      }
    });
    response.json({ ok: true, count: ids.length });
  } catch (error) {
    next(error);
  }
});

app.post("/api/students/bulk-restore", requireAuth, async (request, response, next) => {
  try {
    const ids = studentIds(request.body.ids);
    const placeholders = ids.map(() => "?").join(", ");
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        `SELECT * FROM students WHERE id IN (${placeholders}) AND deleted_at IS NOT NULL FOR UPDATE`,
        ids
      );
      if (rows.length !== ids.length) {
        throw Object.assign(new Error("선택한 학생 중 찾을 수 없거나 이미 복구된 학생이 있습니다."), { statusCode: 409 });
      }
      await connection.execute(
        `UPDATE students SET deleted_at = NULL WHERE id IN (${placeholders})`,
        ids
      );
      for (const student of rows) {
        await writeAudit(connection, request, "BULK_RESTORE", "students", student.id, { deleted: true }, { deleted: false });
      }
    });
    response.json({ ok: true, count: ids.length });
  } catch (error) {
    next(error);
  }
});

app.post("/api/students/bulk-delete-impact", requireAuth, async (request, response, next) => {
  let connection;
  try {
    const ids = studentIds(request.body.ids);
    const placeholders = ids.map(() => "?").join(", ");
    connection = await getPool().getConnection();
    const [rows] = await connection.execute(
      `SELECT id, public_id, name, student_number, deleted_at
         FROM students WHERE id IN (${placeholders})`,
      ids
    );
    const found = new Map(rows.map((student) => [Number(student.id), student]));
    const dependencyCounts = await bulkStudentDependencyCounts(connection, ids);
    const eligible = [];
    const blocked = [];
    for (const id of ids) {
      const student = found.get(id);
      if (!student) {
        blocked.push({ id, name: `DB #${id}`, reasons: ["학생을 찾을 수 없음"] });
        continue;
      }
      if (!student.deleted_at) {
        blocked.push({ id, name: student.name, reasons: ["먼저 비활성화 필요"] });
        continue;
      }
      const dependencies = blockingStudentDependencies(dependencyCounts.get(id) || {});
      if (dependencies.length) {
        blocked.push({
          id,
          name: student.name,
          reasons: dependencies.map((item) => `${item.table} ${item.count}건`)
        });
      } else {
        eligible.push({ id, publicId: student.public_id, name: student.name, studentNumber: student.student_number });
      }
    }
    response.json({
      eligible,
      blocked,
      permanentDeleteAllowed: blocked.length === 0 && eligible.length === ids.length,
      confirmation: `선택 학생 영구 삭제 ${ids.length}명`
    });
  } catch (error) {
    next(error);
  } finally {
    if (connection) connection.release();
  }
});

app.post("/api/students/bulk-permanent-delete", requireAuth, async (request, response, next) => {
  try {
    const ids = studentIds(request.body.ids);
    if (request.body.confirmation !== `선택 학생 영구 삭제 ${ids.length}명`) {
      throw Object.assign(new Error("일괄 영구 삭제 확인문구가 일치하지 않습니다."), { statusCode: 400 });
    }
    const placeholders = ids.map(() => "?").join(", ");
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        `SELECT * FROM students WHERE id IN (${placeholders}) FOR UPDATE`,
        ids
      );
      if (rows.length !== ids.length) {
        throw Object.assign(new Error("선택한 학생 중 찾을 수 없는 학생이 있습니다."), { statusCode: 409 });
      }
      const students = new Map(rows.map((student) => [Number(student.id), student]));
      const dependencyCounts = await bulkStudentDependencyCounts(connection, ids);
      for (const id of ids) {
        const student = students.get(id);
        if (!student.deleted_at) {
          throw Object.assign(new Error(`${student.name}: 먼저 비활성화해야 합니다.`), { statusCode: 409 });
        }
        const blocking = blockingStudentDependencies(dependencyCounts.get(id) || {});
        if (blocking.length) {
          throw Object.assign(new Error(`${student.name}: 연결 기록이 있어 영구 삭제할 수 없습니다 (${blocking.map((item) => `${item.table} ${item.count}건`).join(", ")})`), { statusCode: 409 });
        }
      }
      for (const id of ids) {
        const student = students.get(id);
        const credentials = await removeStudentCredentials(connection, id);
        await scrubImportedStudentData(connection, id, credentials, student.student_number);
        await removeStudentCustomFieldValues(connection, id);
        await connection.execute("DELETE FROM students WHERE id = ?", [id]);
        await connection.execute(
          `INSERT INTO audit_logs (actor_type, action, entity_type, entity_id, after_values)
           VALUES ('ADMIN', 'BULK_PERMANENT_DELETE', 'deleted_students', ?, ?)`,
          [student.public_id, JSON.stringify({ deletedAt: new Date().toISOString() })]
        );
      }
    });
    response.json({ ok: true, count: ids.length });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/students/:id", requireAuth, async (request, response, next) => {
  try {
    const id = Number(request.params.id);
    await withTransaction(async (connection) => {
      const [beforeRows] = await connection.execute("SELECT * FROM students WHERE id = ? AND deleted_at IS NULL", [id]);
      if (!beforeRows.length) throw Object.assign(new Error("학생을 찾을 수 없습니다."), { statusCode: 404 });
      await connection.execute("UPDATE students SET deleted_at = NOW(3) WHERE id = ?", [id]);
      await writeAudit(connection, request, "SOFT_DELETE", "students", id, beforeRows[0], { deleted: true });
    });
    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.post("/api/students/:id/restore", requireAuth, async (request, response, next) => {
  try {
    const id = Number(request.params.id);
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute("SELECT * FROM students WHERE id = ? AND deleted_at IS NOT NULL", [id]);
      if (!rows.length) throw Object.assign(new Error("휴지통에서 학생을 찾을 수 없습니다."), { statusCode: 404 });
      await connection.execute("UPDATE students SET deleted_at = NULL WHERE id = ?", [id]);
      await writeAudit(connection, request, "RESTORE", "students", id, { deleted: true }, { deleted: false });
    });
    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get("/api/students/:id/delete-impact", requireAuth, async (request, response, next) => {
  try {
    const id = Number(request.params.id);
    const connection = await getPool().getConnection();
    try {
      const [rows] = await connection.execute(
        "SELECT id, public_id, name, student_number, deleted_at FROM students WHERE id = ?",
        [id]
      );
      if (!rows.length) return response.status(404).json({ error: "학생을 찾을 수 없습니다." });
      const counts = await studentDependencyCounts(connection, id);
      response.json({
        student: rows[0],
        dependencies: counts,
        blocking: blockingStudentDependencies(counts),
        permanentDeleteAllowed: Boolean(rows[0].deleted_at) && blockingStudentDependencies(counts).length === 0,
        anonymizeBlocked: Number(counts.certificates || 0) > 0 || Number(counts.scholarship_applications || 0) > 0
          || Number(counts.student_scholarship_records || 0) > 0 || Number(counts.student_benefit_assessments || 0) > 0
      });
    } finally {
      connection.release();
    }
  } catch (error) {
    next(error);
  }
});

app.delete("/api/students/:id/permanent", requireAuth, async (request, response, next) => {
  try {
    const id = Number(request.params.id);
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute("SELECT * FROM students WHERE id = ? FOR UPDATE", [id]);
      if (!rows.length) throw Object.assign(new Error("학생을 찾을 수 없습니다."), { statusCode: 404 });
      const student = rows[0];
      if (!student.deleted_at) throw Object.assign(new Error("먼저 학생을 비활성화하여 휴지통으로 이동해야 합니다."), { statusCode: 409 });
      if (request.body.confirmation !== `영구삭제:${student.public_id}`) {
        throw Object.assign(new Error("영구 삭제 확인문구가 일치하지 않습니다."), { statusCode: 400 });
      }
      const counts = await studentDependencyCounts(connection, id);
      const blocking = blockingStudentDependencies(counts);
      if (blocking.length) {
        throw Object.assign(new Error(`연결된 기록이 있어 영구 삭제할 수 없습니다: ${blocking.map((item) => `${item.table} ${item.count}건`).join(", ")}`), { statusCode: 409 });
      }
      const credentials = await removeStudentCredentials(connection, id);
      await scrubImportedStudentData(connection, id, credentials, student.student_number);
      await removeStudentCustomFieldValues(connection, id);
      await connection.execute("DELETE FROM students WHERE id = ?", [id]);
      await connection.execute(
        `INSERT INTO audit_logs (actor_type, action, entity_type, entity_id, after_values)
         VALUES ('ADMIN', 'PERMANENT_DELETE', 'deleted_students', ?, ?)`,
        [student.public_id, JSON.stringify({ deletedAt: new Date().toISOString() })]
      );
    });
    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.post("/api/students/:id/anonymize", requireAuth, async (request, response, next) => {
  try {
    const id = Number(request.params.id);
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute("SELECT * FROM students WHERE id = ? FOR UPDATE", [id]);
      if (!rows.length) throw Object.assign(new Error("학생을 찾을 수 없습니다."), { statusCode: 404 });
      const student = rows[0];
      if (request.body.confirmation !== `개인정보삭제:${student.public_id}`) {
        throw Object.assign(new Error("개인정보 삭제 확인문구가 일치하지 않습니다."), { statusCode: 400 });
      }
      const counts = await studentDependencyCounts(connection, id);
      if (Number(counts.certificates || 0) > 0 || Number(counts.scholarship_applications || 0) > 0
        || Number(counts.student_scholarship_records || 0) > 0 || Number(counts.student_benefit_assessments || 0) > 0) {
        throw Object.assign(new Error("이수증 또는 장학금 신청·심사·지급기록이 있어 자동 개인정보 삭제가 차단되었습니다. 보존기간과 관련 증빙을 먼저 확인해주세요."), { statusCode: 409 });
      }

      await scrubPortalIdentity(connection, student);
      const credentials = await removeStudentCredentials(connection, id);
      await scrubImportedStudentData(connection, id, credentials, student.student_number);
      await removeStudentCustomFieldValues(connection, id);
      await connection.execute(
        `UPDATE applications
            SET motivation = NULL, ai_experience = NULL, internal_note = NULL, source_payload = NULL
          WHERE student_id = ?`,
        [id]
      );
      await connection.execute(
        `UPDATE ai_service_requests
            SET invitation_email = ?, internal_note = NULL
          WHERE student_id = ?`,
        [`deleted+${String(student.public_id).toLowerCase()}@invalid.local`, id]
      );
      await connection.execute(
        `UPDATE application_change_logs acl
            JOIN applications a ON a.id = acl.application_id
            SET acl.changed_fields = NULL, acl.before_values = NULL, acl.after_values = NULL
          WHERE a.student_id = ?`,
        [id]
      );
      await connection.execute(
        `UPDATE contest_individual_preferences cip
            JOIN applications a ON a.id = cip.application_id
            SET cip.internal_note = NULL
          WHERE a.student_id = ?`,
        [id]
      );
      await connection.execute("UPDATE enrollments SET completion_evidence = NULL, internal_note = NULL WHERE student_id = ?", [id]);
      await connection.execute("UPDATE program_completions SET basis_snapshot = NULL, internal_note = NULL WHERE student_id = ?", [id]);
      await connection.execute("UPDATE activity_participations SET internal_note = NULL WHERE student_id = ?", [id]);
      await connection.execute("UPDATE career_outcomes SET internal_note = NULL WHERE student_id = ?", [id]);
      await connection.execute("UPDATE scholarship_eligibilities SET basis_snapshot = NULL, internal_note = NULL WHERE student_id = ?", [id]);
      await connection.execute(
        `UPDATE mileage_ledger
            SET description = '개인정보 삭제 후 보존된 마일리지 기록', internal_note = NULL
          WHERE student_id = ?`,
        [id]
      );
      if (await tableExists(connection, "mileage_entry_details")) {
        await connection.execute(`UPDATE mileage_entry_details md JOIN mileage_ledger ml ON ml.id=md.ledger_id
          SET md.evidence_reference=NULL,md.source_reference=NULL WHERE ml.student_id=?`, [id]);
      }
      await connection.execute(
        `UPDATE students SET
           institution_id = NULL, department_id = NULL, student_number = NULL,
           name = ?, gender_code = NULL, birth_date = NULL, major_field_code = NULL,
           grade_label = NULL, course_years = NULL, admission_month = NULL,
           expected_graduation_month = NULL, academic_status = 'UNKNOWN',
           primary_phone = NULL, is_external_participant = TRUE,
           deleted_at = COALESCE(deleted_at, NOW(3))
         WHERE id = ?`,
        [`익명-${String(student.public_id).slice(-8)}`, id]
      );
      await connection.execute(
        `INSERT INTO audit_logs (actor_type, action, entity_type, entity_id, after_values)
         VALUES ('ADMIN', 'ANONYMIZE', 'students', ?, ?)`,
        [String(id), JSON.stringify({ anonymizedAt: new Date().toISOString() })]
      );
    });
    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.post("/api/imports/preview", requireAuth, upload.single("file"), async (request, response, next) => {
  try {
    if (!request.file) return response.status(400).json({ error: "가져올 .xlsx 파일을 선택해주세요." });
    const sheets = await previewWorkbook(request.file.buffer, parseSheetConfigs(request.body.sheetConfigs));
    response.json({ fileName: request.file.originalname, sheets });
  } catch (error) {
    next(error);
  }
});

app.post("/api/imports/validate", requireAuth, upload.single("file"), async (request, response, next) => {
  try {
    if (!request.file) return response.status(400).json({ error: "검증할 .xlsx 파일을 선택해주세요." });
    const result = await validateWorkbook(request.file.buffer, parseSheetConfigs(request.body.sheetConfigs));
    response.json(result);
  } catch (error) {
    next(error);
  }
});

app.post("/api/imports", requireAuth, upload.single("file"), async (request, response, next) => {
  try {
    if (!request.file) return response.status(400).json({ error: "가져올 .xlsx 파일을 선택해주세요." });
    const referenceYear = Number(request.body.referenceYear);
    if (!Number.isInteger(referenceYear) || referenceYear < 2000 || referenceYear > 2100) {
      return response.status(400).json({ error: "기준연도를 2000~2100 사이의 네 자리 숫자로 입력해주세요." });
    }
    const dataBundleName = cleanText(request.body.dataBundleName, 250);
    if (!dataBundleName) return response.status(400).json({ error: "데이터 묶음명을 입력해주세요." });
    const importNote = cleanText(request.body.importNote, 1000);
    const result = await importWorkbook({
      buffer: request.file.buffer,
      originalName: request.file.originalname,
      referenceYear,
      dataBundleName,
      importNote,
      sheetConfigs: parseSheetConfigs(request.body.sheetConfigs)
    });
    response.status(201).json(result);
  } catch (error) {
    next(error);
  }
});

app.get("/api/imports", requireAuth, async (_request, response, next) => {
  try {
    const pool = getPool();
    const [tables] = await pool.query(
      `SELECT COUNT(*) AS value FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = 'import_runs'`
    );
    if (Number(tables[0].value) === 1) {
      const [rows] = await pool.query(
        `SELECT ir.id, ir.reference_year, ir.data_bundle_name, ir.source_file_name,
                ir.import_note, ir.status, ir.total_sheets, ir.total_rows,
                ir.imported_rows, ir.failed_rows, ir.started_at, ir.completed_at, ir.created_at,
                GROUP_CONCAT(DISTINCT ib.data_category ORDER BY ib.data_category SEPARATOR '|') AS data_categories,
                (ir.status <> 'ROLLED_BACK' AND EXISTS(
                  SELECT 1 FROM import_batches rb
                   WHERE rb.import_run_id = ir.id AND rb.status <> 'ROLLED_BACK'
                )) AS rollback_available
           FROM import_runs ir
           LEFT JOIN import_batches ib ON ib.import_run_id = ir.id
          GROUP BY ir.id
          ORDER BY ir.id DESC LIMIT 100`
      );
      return response.json({ rows, mode: "RUNS" });
    }
    const [rows] = await pool.query(
      `SELECT id, source_file_name, source_sheet_name, source_revision, status,
              total_rows, imported_rows, failed_rows, started_at, completed_at, created_at,
              (source_revision LIKE '%|run=%' AND status <> 'ROLLED_BACK') AS rollback_available
         FROM import_batches ORDER BY id DESC LIMIT 100`
    );
    response.json({ rows, mode: "LEGACY" });
  } catch (error) {
    next(error);
  }
});

app.post("/api/import-runs/:id/rollback", requireAuth, async (request, response, next) => {
  try {
    const result = await rollbackImportUploadRun(Number(request.params.id));
    response.json(result);
  } catch (error) {
    next(error);
  }
});

app.post("/api/imports/:id/rollback", requireAuth, async (request, response, next) => {
  try {
    const result = await rollbackImportRun(Number(request.params.id));
    response.json(result);
  } catch (error) {
    next(error);
  }
});

app.get("/api/reviews", requireAuth, async (_request, response, next) => {
  try {
    const [rows] = await getPool().query(
      `SELECT id, review_type, candidate_payload, status, resolution, reviewed_at, created_at
         FROM migration_review_queue ORDER BY status = 'OPEN' DESC, id DESC LIMIT 200`
    );
    response.json({ rows });
  } catch (error) {
    next(error);
  }
});

app.post("/api/reviews/:id/student-identity", requireAuth, async (request, response, next) => {
  try {
    const decision = cleanText(request.body.decision, 30);
    if (!["MERGE", "CREATE_SEPARATE"].includes(decision)) {
      return response.status(400).json({ error: "동일인 병합 또는 별도 학생 등록 방식을 선택해주세요." });
    }
    const result = await resolveStudentIdentityReview(Number(request.params.id), {
      decision,
      targetStudentId: request.body.targetStudentId,
      overrides: {
        studentNumber: request.body.studentNumber,
        email: request.body.email
      },
      note: request.body.note
    });
    response.json(result);
  } catch (error) {
    next(error);
  }
});

app.post("/api/reviews/repair-resolved-related", requireAuth, async (_request, response, next) => {
  try {
    const result = await repairResolvedIdentityReviewRelations();
    response.json(result);
  } catch (error) {
    next(error);
  }
});

app.patch("/api/reviews/:id", requireAuth, async (request, response, next) => {
  try {
    const id = Number(request.params.id);
    const status = request.body.status;
    if (!["RESOLVED", "IGNORED"].includes(status)) {
      return response.status(400).json({ error: "검토 상태가 올바르지 않습니다." });
    }
    const [reviewRows] = await getPool().execute(
      "SELECT review_type FROM migration_review_queue WHERE id = ? LIMIT 1",
      [id]
    );
    if (!reviewRows.length) return response.status(404).json({ error: "검토 항목을 찾을 수 없습니다." });
    if (reviewRows[0].review_type === "STUDENT_IDENTITY_CONFLICT" && status === "RESOLVED") {
      return response.status(400).json({ error: "동일인 충돌은 동일인 병합 또는 별도 학생 등록으로 처리해주세요." });
    }
    const resolution = cleanText(request.body.resolution, 1000);
    await getPool().execute(
      `UPDATE migration_review_queue
          SET status = ?, resolution = ?, reviewed_at = NOW(3)
        WHERE id = ?`,
      [status, JSON.stringify({ note: resolution }), id]
    );
    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get("/api/database-summary", requireAuth, async (_request, response, next) => {
  try {
    const [rows] = await getPool().execute(
      `SELECT table_name AS tableName, table_type AS tableType, table_rows AS estimatedRows
         FROM information_schema.tables
        WHERE table_schema = ?
        ORDER BY table_type, table_name`,
      [process.env.DB_NAME || "bootcamp_student_management"]
    );
    response.json({ rows });
  } catch (error) {
    next(error);
  }
});

app.get("/api/data-management/status", requireAuth, async (_request, response, next) => {
  try {
    const pool = getPool();
    const [[studentRows], [deletedRows], [importRows], [applicationRows], [certificateRows], [scholarshipRows]] = await Promise.all([
      pool.query("SELECT COUNT(*) AS value FROM students WHERE deleted_at IS NULL"),
      pool.query("SELECT COUNT(*) AS value FROM students WHERE deleted_at IS NOT NULL"),
      pool.query("SELECT COUNT(*) AS value FROM import_batches WHERE status <> 'ROLLED_BACK'"),
      pool.query("SELECT COUNT(*) AS value FROM applications"),
      pool.query("SELECT COUNT(*) AS value FROM certificates"),
      pool.query("SELECT COUNT(*) AS value FROM scholarship_applications")
    ]);
    response.json({
      testResetEnabled: process.env.ENABLE_TEST_RESET === "true",
      counts: {
        activeStudents: studentRows[0].value,
        deletedStudents: deletedRows[0].value,
        activeImportBatches: importRows[0].value,
        applications: applicationRows[0].value,
        certificates: certificateRows[0].value,
        scholarshipApplications: scholarshipRows[0].value
      }
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/data-management/reset-test-data", requireAuth, async (request, response, next) => {
  const connection = await getPool().getConnection();
  try {
    if (process.env.ENABLE_TEST_RESET !== "true") {
      throw Object.assign(new Error(".env에서 ENABLE_TEST_RESET=true로 설정한 경우에만 테스트 데이터 초기화를 실행할 수 있습니다."), { statusCode: 403 });
    }
    if (request.body.confirmation !== "테스트 데이터 전체 삭제") {
      throw Object.assign(new Error("테스트 데이터 초기화 확인문구가 일치하지 않습니다."), { statusCode: 400 });
    }
    const [portalStudents] = await connection.execute("SELECT id FROM students");
    await assertPortalInactive(connection, portalStudents.map(row => row.id));
    const [tables] = await connection.execute(
      `SELECT TABLE_NAME AS tableName
         FROM information_schema.tables
        WHERE table_schema = ? AND table_type = 'BASE TABLE'`,
      [process.env.DB_NAME || "bootcamp_student_management"]
    );
    const preserved = new Set(["activity_types", "ai_services"]);
    const targets = tables
      .map((row) => row.tableName)
      .filter((name) => !preserved.has(name) && /^[a-z0-9_]+$/i.test(name));

    await connection.beginTransaction();
    await connection.query("SET FOREIGN_KEY_CHECKS = 0");
    try {
      for (const table of targets) await connection.query(`DELETE FROM \`${table}\``);
      await connection.query("SET FOREIGN_KEY_CHECKS = 1");
      await connection.execute(
        `INSERT INTO audit_logs (actor_type, action, entity_type, entity_id, after_values)
         VALUES ('ADMIN', 'RESET_TEST_DATA', 'database', ?, ?)`,
        [process.env.DB_NAME || "bootcamp_student_management", JSON.stringify({ resetAt: new Date().toISOString() })]
      );
      await connection.commit();
    } catch (error) {
      await connection.query("SET FOREIGN_KEY_CHECKS = 1");
      await connection.rollback();
      throw error;
    }
    response.json({ ok: true, clearedTables: targets.length });
  } catch (error) {
    next(error);
  } finally {
    try { await connection.query("SET FOREIGN_KEY_CHECKS = 1"); } catch {}
    connection.release();
  }
});

app.use(express.static(path.join(__dirname, "public")));

app.use((error, _request, response, _next) => {
  console.error(error);
  const duplicate = error.code === "ER_DUP_ENTRY";
  const status = error.statusCode || (duplicate ? 409 : 500);
  const message = duplicate
    ? "같은 학번·이메일·접수번호 또는 운영코드가 이미 등록되어 있습니다. 기존 기록을 확인해주세요."
    : error.message || "처리 중 오류가 발생했습니다.";
  response.status(status).json({ error: message });
});

app.listen(port, host, () => {
  console.log(`학생관리 관리자 프로그램: http://${host}:${port}`);
  if (!process.env.SESSION_SECRET) console.warn("경고: SESSION_SECRET이 없어 실행할 때마다 임시 값이 생성됩니다.");
});
