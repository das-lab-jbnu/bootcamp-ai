const crypto = require("crypto");
const { default: readExcelFile } = require("read-excel-file/node");
const { getPool, withTransaction } = require("./db");
const { normalizeCategory, decodeCategoryList, encodeCategoryList } = require("./categories");

const HEADER_ALIASES = {
  name: ["성명", "이름", "학생명", "name"],
  studentNumber: ["학번", "studentnumber", "studentid", "학생번호"],
  email: ["이메일", "email", "메일", "emailaddress"],
  phone: ["전화번호", "연락처", "휴대전화", "휴대폰", "phone"],
  institution: ["대학명", "대학교", "대학", "소속대학", "institution"],
  department: ["학과", "소속학과", "소속학과전공", "전공", "department", "affiliation"],
  gender: ["성별", "gender"],
  birthDate: ["생년월일", "birthdate"],
  grade: ["학년", "grade"],
  courseYears: ["수업연한", "courseyears"],
  admissionMonth: ["입학연월", "입학년월", "admissionmonth"],
  graduationMonth: ["졸업연월", "졸업년월", "졸업예정연월", "graduationmonth"],
  programName: ["프로그램명", "교육프로그램", "교육프로그램명", "교육과정명", "programname", "program_name", "program"],
  offeringName: ["운영과정명", "운영과목명", "과정명", "offeringname", "offering_name"],
  applicationCode: ["신청번호", "접수번호", "applicationid", "application_id", "applicationcode"],
  applicationStatus: ["신청상태", "접수상태", "applicationstatus", "application_status"],
  applicationType: ["신청유형", "접수유형", "applicationtype", "application_type"],
  submittedAt: ["신청일시", "접수일시", "submittedat", "submitted_at"],
  courseName: ["과목명", "교과목", "교과목명", "강좌명", "coursename", "course_name", "q"],
  enrollmentStatus: ["수강상태", "enrollmentstatus", "enrollment_status"],
  startsAt: ["시작일", "교육시작일", "수강시작일", "startdate", "starts_at"],
  endsAt: ["종료일", "교육종료일", "수강종료일", "enddate", "ends_at"],
  totalHours: ["교육시간", "총교육시간", "totalhours", "total_hours"],
  progressPercent: ["진도율", "progresspercent", "progress_percent"],
  attendancePercent: ["출석률", "attendancepercent", "attendance_percent"],
  levelCode: ["과정단계", "이수단계", "단계", "level", "levelcode", "level_code"],
  completionStatus: ["이수상태", "completionstatus", "completion_status"],
  completionDate: ["이수일", "이수일자", "completiondate", "completion_date"],
  coursePeriod: ["교육기간", "과정기간", "courseperiod", "course_period"],
  teamName: ["팀명", "팀이름", "teamname", "team_name"],
  teamRole: ["팀역할", "팀원역할", "memberrole", "teamrole", "member_role"],
  ideaTopic: ["신청주제", "아이디어주제", "제안주제", "ideatopic", "idea_topic"],
  applicationNote: ["신청메모", "접수메모", "내부메모", "applicationnote", "internal_note"],
  instructorName: ["강사명", "교수명", "담당교수", "instructor", "instructorname"],
  deliveryMethod: ["교육방식", "수업방식", "운영방식", "deliverymethod"],
  educationLocation: ["교육장소", "수업장소", "강의실", "educationlocation"],
  certificateNumber: ["이수증번호", "수료증번호", "증서번호", "certificatenumber", "certificate_number"],
  certificateIssueDate: ["이수증발급일", "수료증발급일", "발급일", "certificateissuedate", "issued_at"],
  activityType: ["활동유형", "행사유형", "구분", "activitytype", "activity_type"],
  activityTitle: ["활동명", "행사명", "특강명", "세미나명", "대회명", "activitytitle", "activity_title"],
  activityOrganizer: ["주관기관", "주최기관", "운영기관", "organizer"],
  activityDate: ["참여일자", "참여일", "활동일자", "행사일자", "activitydate"],
  activityEndDate: ["활동종료일", "행사종료일", "종료일자", "activityenddate"],
  activityLocation: ["활동장소", "행사장소", "장소", "location"],
  activityHours: ["참여시간", "활동시간", "행사시간", "activityhours"],
  participationStatus: ["참여상태", "참석상태", "participationstatus"],
  activityAttendancePercent: ["참여율", "활동출석률", "행사출석률", "activityattendancepercent"],
  activityResult: ["참여결과", "활동결과", "수상결과", "activityresult"],
  activityEvidenceStatus: ["증빙제출여부", "증빙서류제출여부", "activityevidencestatus"],
  activityPoints: ["부여마일리지", "활동마일리지", "activitypoints"],
  mileagePoints: ["마일리지점수", "마일리지", "점수", "mileagepoints", "points"],
  mileageStatus: ["마일리지상태", "승인상태", "mileagestatus"],
  mileageDate: ["마일리지발생일", "적립일", "발생일", "mileagedate", "occurred_on"],
  mileageDescription: ["마일리지사유", "적립사유", "마일리지내용", "mileagedescription"],
  scholarshipEligibility: ["장학금대상여부", "장학금자격", "scholarshipeligibility"],
  scholarshipRound: ["장학금차수", "장학금학기", "지급학기", "scholarshipround"],
  scholarshipAmount: ["장학금산정액", "장학금액", "지급예정액", "scholarshipamount"],
  scholarshipPaidTotal: ["현재까지지급된장학금", "누적장학금", "누적지급액", "scholarshippaidtotal"],
  scholarshipReceiptStatus: ["장학금수령여부", "장학금지급여부", "수령여부", "scholarshipreceiptstatus"],
  scholarshipPaymentDate: ["장학금지급일", "장학금수령일", "scholarshippaymentdate"],
  aiServiceName: ["신청ai", "ai서비스", "신청서비스", "구독ai", "aiservicename", "service_name"],
  aiRequestEmail: ["신청이메일", "등록이메일", "초대이메일", "airequestemail", "invitation_email"],
  aiRequestStatus: ["ai신청상태", "ai등록상태", "등록여부", "airequeststatus"],
  aiRequestedAt: ["ai신청일", "서비스신청일", "airequestedat"],
  aiRegisteredAt: ["ai등록일", "서비스등록일", "airegisteredat", "registered_at"],
  aiExpirationDate: ["ai이용종료일", "서비스종료일", "만료일", "aiexpirationdate"],
  aiProgramName: ["ai관련프로그램", "관련프로그램명", "aiprogramname"],
  privacyConsentStatus: ["개인정보동의서제출여부", "개인정보동의여부", "privacyconsentstatus", "privacy_consent"],
  privacyConsentDate: ["개인정보동의서제출일", "개인정보동의일", "privacyconsentdate"],
  activityPlanStatus: ["활동계획서제출여부", "계획서제출여부", "activityplanstatus"],
  activityPlanDate: ["활동계획서제출일", "계획서제출일", "activityplandate"],
  resultReportStatus: ["결과보고서제출여부", "보고서제출여부", "resultreportstatus"],
  resultReportDate: ["결과보고서제출일", "보고서제출일", "resultreportdate"],
  securityPledgeStatus: ["보안서약서제출여부", "보안서약여부", "securitypledgestatus"],
  securityPledgeDate: ["보안서약서제출일", "보안서약일", "securitypledgedate"],
  bankbookCopyStatus: ["통장사본제출여부", "통장사본여부", "bankbookcopystatus"],
  bankbookCopyDate: ["통장사본제출일", "bankbookcopydate"],
  otherDocumentName: ["기타서류명", "서류명", "otherdocumentname"],
  otherDocumentStatus: ["기타서류제출여부", "서류제출여부", "otherdocumentstatus"],
  otherDocumentDate: ["기타서류제출일", "서류제출일", "otherdocumentdate"],
  employmentTargetStatus: ["취업대상여부", "취업대상", "employmenttargetstatus"],
  outcomeType: ["진로구분", "진로유형", "성과유형", "outcometype", "outcome_type"],
  employmentStatus: ["취업상태", "취업여부", "employmentstatus"],
  organizationName: ["취업기관명", "취업기업명", "진학기관명", "기관명", "organizationname"],
  organizationType: ["취업기관유형", "기업유형", "기관유형", "organizationtype"],
  partnerCompanyEmployment: ["참여기업취업여부", "협약기업취업여부", "partnercompanyemployment"],
  employmentDate: ["취업시기", "취업일", "진학시기", "employmentdate", "outcome_month"],
  region: ["취업지역", "지역", "region"],
  jobTitle: ["직무", "직종", "담당업무", "jobtitle"],
  employmentType: ["고용형태", "근무형태", "employmenttype"],
  startupStatus: ["창업여부", "startupstatus"],
  furtherStudyInstitution: ["진학학교", "진학과정", "진학학교과정", "furtherstudyinstitution"],
  otherRecordName: ["정보항목명", "항목명", "otherrecordname"],
  otherRecordValue: ["정보값", "항목값", "otherrecordvalue"],
  otherRecordDate: ["기준일", "기록일", "otherrecorddate"],
  otherRecordNote: ["기타메모", "비고", "otherrecordnote"]
};

const TARGET_FIELDS = Object.keys(HEADER_ALIASES);

const BASIC_TARGET_FIELDS = new Set([
  "name", "studentNumber", "email", "phone", "institution", "department",
  "gender", "birthDate", "grade", "courseYears", "admissionMonth", "graduationMonth"
]);
const STUDENT_LINK_TARGET_FIELDS = new Set(["name", "studentNumber", "email"]);
const CATEGORY_CORE_TARGET_FIELDS = {
  APPLICATION: ["programName", "offeringName", "applicationCode", "applicationStatus", "applicationType", "submittedAt"],
  LEARNING: ["programName", "courseName", "enrollmentStatus", "levelCode", "startsAt", "endsAt", "totalHours", "progressPercent", "attendancePercent"],
  COMPLETION: ["programName", "offeringName", "levelCode", "completionStatus", "completionDate", "coursePeriod", "totalHours"]
};
const CATEGORY_EXTENSION_FIELDS = {
  APPLICATION: [
    ["teamName", "standard_application_team_name", "팀명", "TEXT"],
    ["teamRole", "standard_application_team_role", "팀 역할", "TEXT"],
    ["ideaTopic", "standard_application_idea_topic", "신청 주제·아이디어", "TEXT"],
    ["applicationNote", "standard_application_note", "신청 메모", "TEXT"]
  ],
  LEARNING: [
    ["instructorName", "standard_learning_instructor_name", "강사·교수명", "TEXT"],
    ["deliveryMethod", "standard_learning_delivery_method", "교육 방식", "TEXT"],
    ["educationLocation", "standard_learning_location", "교육 장소", "TEXT"]
  ],
  COMPLETION: [
    ["certificateNumber", "standard_completion_certificate_number", "이수증 번호", "TEXT"],
    ["certificateIssueDate", "standard_completion_certificate_issue_date", "이수증 발급일", "DATE"]
  ],
  ACTIVITY: [
    ["activityType", "standard_activity_type", "활동 유형", "TEXT"],
    ["activityTitle", "standard_activity_title", "특강·행사·세미나·대회명", "TEXT"],
    ["activityOrganizer", "standard_activity_organizer", "주관기관", "TEXT"],
    ["activityDate", "standard_activity_date", "참여일자", "DATE"],
    ["activityEndDate", "standard_activity_end_date", "종료일자", "DATE"],
    ["activityLocation", "standard_activity_location", "장소", "TEXT"],
    ["activityHours", "standard_activity_hours", "참여시간", "NUMBER"],
    ["participationStatus", "standard_activity_participation_status", "참여 상태", "TEXT"],
    ["activityAttendancePercent", "standard_activity_attendance_percent", "참여·출석률", "NUMBER"],
    ["activityResult", "standard_activity_result", "참여 결과", "TEXT"],
    ["activityEvidenceStatus", "standard_activity_evidence_status", "증빙 제출 여부", "TEXT"],
    ["activityPoints", "standard_activity_points", "부여 마일리지", "NUMBER"]
  ],
  BENEFIT: [
    ["mileagePoints", "standard_benefit_mileage_points", "마일리지 점수", "NUMBER"],
    ["mileageStatus", "standard_benefit_mileage_status", "마일리지 상태", "TEXT"],
    ["mileageDate", "standard_benefit_mileage_date", "마일리지 발생일", "DATE"],
    ["mileageDescription", "standard_benefit_mileage_description", "마일리지 사유", "TEXT"],
    ["scholarshipEligibility", "standard_benefit_scholarship_eligibility", "장학금 대상 여부", "TEXT"],
    ["scholarshipRound", "standard_benefit_scholarship_round", "장학금 차수·학기", "TEXT"],
    ["scholarshipAmount", "standard_benefit_scholarship_amount", "장학금 산정액", "NUMBER"],
    ["scholarshipPaidTotal", "standard_benefit_scholarship_paid_total", "현재까지 지급된 장학금", "NUMBER"],
    ["scholarshipReceiptStatus", "standard_benefit_scholarship_receipt_status", "장학금 수령 여부", "TEXT"],
    ["scholarshipPaymentDate", "standard_benefit_scholarship_payment_date", "장학금 지급일", "DATE"]
  ],
  AI_SERVICE: [
    ["aiServiceName", "standard_ai_service_name", "신청 AI", "TEXT"],
    ["aiRequestEmail", "standard_ai_request_email", "신청 이메일", "TEXT"],
    ["aiRequestStatus", "standard_ai_request_status", "신청·등록 상태", "TEXT"],
    ["aiRequestedAt", "standard_ai_requested_at", "신청일", "DATE"],
    ["aiRegisteredAt", "standard_ai_registered_at", "등록일", "DATE"],
    ["aiExpirationDate", "standard_ai_expiration_date", "이용 종료일", "DATE"],
    ["aiProgramName", "standard_ai_program_name", "관련 프로그램명", "TEXT"]
  ],
  DOCUMENT: [
    ["privacyConsentStatus", "standard_document_privacy_consent_status", "개인정보동의서 제출 여부", "TEXT"],
    ["privacyConsentDate", "standard_document_privacy_consent_date", "개인정보동의서 제출일", "DATE"],
    ["activityPlanStatus", "standard_document_activity_plan_status", "활동계획서 제출 여부", "TEXT"],
    ["activityPlanDate", "standard_document_activity_plan_date", "활동계획서 제출일", "DATE"],
    ["resultReportStatus", "standard_document_result_report_status", "결과보고서 제출 여부", "TEXT"],
    ["resultReportDate", "standard_document_result_report_date", "결과보고서 제출일", "DATE"],
    ["securityPledgeStatus", "standard_document_security_pledge_status", "보안서약서 제출 여부", "TEXT"],
    ["securityPledgeDate", "standard_document_security_pledge_date", "보안서약서 제출일", "DATE"],
    ["bankbookCopyStatus", "standard_document_bankbook_copy_status", "통장사본 제출 여부", "TEXT"],
    ["bankbookCopyDate", "standard_document_bankbook_copy_date", "통장사본 제출일", "DATE"],
    ["otherDocumentName", "standard_document_other_name", "기타 서류명", "TEXT"],
    ["otherDocumentStatus", "standard_document_other_status", "기타 서류 제출 여부", "TEXT"],
    ["otherDocumentDate", "standard_document_other_date", "기타 서류 제출일", "DATE"]
  ],
  OUTCOME: [
    ["employmentTargetStatus", "standard_outcome_employment_target", "취업 대상 여부", "TEXT"],
    ["outcomeType", "standard_outcome_type", "진로 구분", "TEXT"],
    ["employmentStatus", "standard_outcome_employment_status", "취업 상태", "TEXT"],
    ["organizationName", "standard_outcome_organization_name", "취업·진학 기관명", "TEXT"],
    ["organizationType", "standard_outcome_organization_type", "취업기관 유형", "TEXT"],
    ["partnerCompanyEmployment", "standard_outcome_partner_company", "참여기업 취업 여부", "BOOLEAN"],
    ["employmentDate", "standard_outcome_employment_date", "취업·진학 시기", "DATE"],
    ["region", "standard_outcome_region", "지역", "TEXT"],
    ["jobTitle", "standard_outcome_job_title", "직무·직종", "TEXT"],
    ["employmentType", "standard_outcome_employment_type", "고용 형태", "TEXT"],
    ["startupStatus", "standard_outcome_startup_status", "창업 여부", "TEXT"],
    ["furtherStudyInstitution", "standard_outcome_further_study", "진학 학교·과정", "TEXT"]
  ],
  OTHER: [
    ["otherRecordName", "standard_other_record_name", "정보 항목명", "TEXT"],
    ["otherRecordValue", "standard_other_record_value", "정보 값", "TEXT"],
    ["otherRecordDate", "standard_other_record_date", "기준일", "DATE"],
    ["otherRecordNote", "standard_other_record_note", "메모", "TEXT"]
  ]
};

function allowedMappingTargets(dataCategory) {
  if (dataCategory === "BASIC") return BASIC_TARGET_FIELDS;
  return new Set([
    ...STUDENT_LINK_TARGET_FIELDS,
    ...(CATEGORY_CORE_TARGET_FIELDS[dataCategory] || []),
    ...(CATEGORY_EXTENSION_FIELDS[dataCategory] || []).map(([target]) => target)
  ]);
}

function categoryStoredMappings(config) {
  return config.selectedCategories.flatMap((category) =>
    (CATEGORY_EXTENSION_FIELDS[category] || []).flatMap(
      ([target, fieldKey, displayName, dataType]) => config.categoryMappings?.[category]?.[target]
        ? [{
            sourceHeader: config.categoryMappings[category][target],
            fieldKey, displayName, dataType, category
          }]
        : []
    )
  );
}

const CONTROLLED_VALUE_FIELDS = {
  gender: {
    label: "성별",
    options: [["MALE", "남성"], ["FEMALE", "여성"]]
  },
  applicationStatus: {
    label: "신청 상태",
    options: [["SUBMITTED", "제출"], ["UNDER_REVIEW", "검토 중"], ["APPROVED", "승인"], ["REJECTED", "반려"], ["CANCELLED", "취소"]]
  },
  applicationType: {
    label: "신청 유형",
    options: [["INDIVIDUAL", "개인"], ["TEAM", "팀"], ["TEAM_MATCHING", "팀 매칭"]]
  },
  enrollmentStatus: {
    label: "수강 상태",
    options: [["APPLIED", "신청"], ["REGISTERED", "등록"], ["ONGOING", "수강 중"], ["COMPLETED", "완료"], ["NOT_COMPLETED", "미이수"], ["CANCELLED", "취소"]]
  },
  levelCode: {
    label: "과정 단계",
    options: [["BASIC", "초급"], ["INTERMEDIATE", "중급"], ["ADVANCED", "고급"]]
  },
  completionStatus: {
    label: "이수 상태",
    options: [["PENDING", "확인 중"], ["COMPLETED", "이수 완료"], ["NOT_COMPLETED", "미이수"], ["REVOKED", "이수 취소"]]
  }
};

const SHEET_MODES = new Set(["FORMAL", "RAW_ONLY", "EXCLUDE"]);
const CUSTOM_DATA_TYPES = new Set(["TEXT", "NUMBER", "DATE", "BOOLEAN", "JSON"]);

function normalizeHeader(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_*()\[\]{}·./\\-]/g, "");
}

function normalizeText(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

function normalizeEmail(value) {
  return normalizeText(value).toLowerCase();
}

function normalizePhone(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (!digits) return null;
  return digits.startsWith("10") && digits.length === 10 ? `0${digits}` : digits;
}

function normalizeMonth(value) {
  const text = normalizeText(value);
  const match = text.match(/(20\d{2})\D*(0?[1-9]|1[0-2])/);
  return match ? `${match[1]}-${String(match[2]).padStart(2, "0")}` : null;
}

function normalizeDate(value) {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const text = normalizeText(value);
  const match = text.match(/(19\d{2}|20\d{2})\D*(0?[1-9]|1[0-2])\D*(0?[1-9]|[12]\d|3[01])/);
  if (!match) return null;
  return `${match[1]}-${String(match[2]).padStart(2, "0")}-${String(match[3]).padStart(2, "0")}`;
}

function detectHeaderRow(sheetRows) {
  let best = { rowNumber: 1, values: [], score: -1 };
  const maxRow = Math.min(sheetRows.length, 30);
  for (let rowNumber = 1; rowNumber <= maxRow; rowNumber += 1) {
    const row = sheetRows[rowNumber - 1] || [];
    const values = row.map((value) => normalizeText(value));
    const nonEmpty = values.filter(Boolean);
    const known = nonEmpty.filter((value) => {
      const normalized = normalizeHeader(value);
      return Object.values(HEADER_ALIASES).some((aliases) => aliases.includes(normalized));
    }).length;
    const score = known * 10 + Math.min(nonEmpty.length, 15);
    if (score > best.score) best = { rowNumber, values, score };
  }
  return best;
}

function uniqueHeaders(values, width = values.length) {
  const used = new Map();
  const headers = [];
  const duplicateHeaders = [];
  const blankColumns = [];
  for (let index = 0; index < width; index += 1) {
    const value = values[index];
    const base = normalizeText(value) || `열_${index + 1}`;
    if (!normalizeText(value)) blankColumns.push(index + 1);
    const count = (used.get(base) || 0) + 1;
    used.set(base, count);
    if (count > 1) duplicateHeaders.push(base);
    headers.push(count === 1 ? base : `${base}_${count}`);
  }
  return { headers, duplicateHeaders, blankColumns };
}

function worksheetRows(sheetRows, requestedHeaderRow = null) {
  const detected = detectHeaderRow(sheetRows);
  const headerRow = Number(requestedHeaderRow) || detected.rowNumber;
  if (headerRow < 1 || headerRow > Math.max(sheetRows.length, 1)) {
    throw new Error(`헤더 행 번호(${headerRow})가 탭 범위를 벗어났습니다.`);
  }
  const headerValues = (sheetRows[headerRow - 1] || []).map((value) => normalizeText(value));
  const maxWidth = Math.max(
    headerValues.length,
    ...sheetRows.slice(headerRow).map((row) => (row || []).length),
    1
  );
  const headerInfo = uniqueHeaders(headerValues, maxWidth);
  const headers = headerInfo.headers;
  const rows = [];
  let rowsWithGeneratedHeaders = 0;
  for (let rowNumber = headerRow + 1; rowNumber <= sheetRows.length; rowNumber += 1) {
    const row = sheetRows[rowNumber - 1] || [];
    const payload = {};
    let nonEmpty = 0;
    let generatedHeaderHasValue = false;
    headers.forEach((header, index) => {
      const value = row[index];
      const normalized = value instanceof Date ? value.toISOString() : normalizeText(value);
      payload[header] = normalized;
      if (normalized !== "") nonEmpty += 1;
      if (header.startsWith("열_") && normalized !== "") generatedHeaderHasValue = true;
    });
    if (nonEmpty > 0) {
      if (generatedHeaderHasValue) rowsWithGeneratedHeaders += 1;
      rows.push({ rowNumber, payload });
    }
  }
  const warnings = [];
  if (headerInfo.blankColumns.length) {
    warnings.push(`헤더가 비어 있는 열 ${headerInfo.blankColumns.join(", ")}번을 임시 열 이름으로 보존합니다.`);
  }
  if (headerInfo.duplicateHeaders.length) {
    warnings.push(`중복 헤더(${[...new Set(headerInfo.duplicateHeaders)].join(", ")})에 번호를 붙여 구분합니다.`);
  }
  if (rowsWithGeneratedHeaders) {
    warnings.push(`${rowsWithGeneratedHeaders}개 행에 이름 없는 열의 값이 있습니다. 열 연결을 확인하세요.`);
  }
  return { headerRow, detectedHeaderRow: detected.rowNumber, headers, rows, warnings };
}

function findValue(payload, aliases) {
  const entries = Object.entries(payload);
  for (const [header, value] of entries) {
    if (aliases.includes(normalizeHeader(header)) && normalizeText(value)) return value;
  }
  return null;
}

function automaticMapping(headers) {
  const mapping = {};
  for (const target of TARGET_FIELDS) {
    const matched = headers.find((header) => HEADER_ALIASES[target].includes(normalizeHeader(header)));
    if (matched) mapping[target] = matched;
  }
  return mapping;
}

function candidateFromPayload(payload, mapping = {}, valueMappings = {}) {
  const value = (key) => {
    const mappedHeader = mapping[key];
    if (mappedHeader && Object.prototype.hasOwnProperty.call(payload, mappedHeader)) {
      return payload[mappedHeader];
    }
    return findValue(payload, HEADER_ALIASES[key]);
  };
  const genderText = normalizeText(value("gender"));
  return {
    name: normalizeText(value("name")),
    studentNumber: normalizeText(value("studentNumber")) || null,
    email: normalizeEmail(value("email")) || null,
    phone: normalizePhone(value("phone")),
    institution: normalizeText(value("institution")) || null,
    department: normalizeText(value("department")) || null,
    genderCode: controlledStandardValue("gender", genderText, valueMappings, suggestedGender),
    birthDate: normalizeDate(value("birthDate")),
    gradeLabel: normalizeText(value("grade")) || null,
    courseYears: Number.parseInt(value("courseYears"), 10) || null,
    admissionMonth: normalizeMonth(value("admissionMonth")),
    expectedGraduationMonth: normalizeMonth(value("graduationMonth"))
  };
}

function mappedValue(payload, mapping, key) {
  const mappedHeader = mapping[key];
  if (mappedHeader && Object.prototype.hasOwnProperty.call(payload, mappedHeader)) return payload[mappedHeader];
  return findValue(payload, HEADER_ALIASES[key] || []);
}

function normalizedNumber(value) {
  const numberValue = Number(String(value ?? "").replaceAll(",", "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(numberValue) ? numberValue : null;
}

function suggestedGender(value) {
  const text = normalizeHeader(value);
  if (["male", "m", "남", "남성"].includes(text)) return "MALE";
  if (["female", "f", "여", "여성"].includes(text)) return "FEMALE";
  return null;
}

function normalizedLevel(value) {
  const text = normalizeHeader(value);
  if (["basic", "초급", "초급과정"].includes(text)) return "BASIC";
  if (["intermediate", "중급", "중급과정"].includes(text)) return "INTERMEDIATE";
  if (["advanced", "고급", "고급과정"].includes(text)) return "ADVANCED";
  return null;
}

function inferredLevelFromText(...values) {
  const text = normalizeHeader(values.filter(Boolean).join(" "));
  if (text.includes("advanced") || text.includes("고급")) return "ADVANCED";
  if (text.includes("intermediate") || text.includes("중급")) return "INTERMEDIATE";
  if (text.includes("basic") || text.includes("초급")) return "BASIC";
  return null;
}

function normalizedApplicationStatus(value, fallback = "SUBMITTED") {
  const text = normalizeHeader(value);
  if (["submitted", "제출", "신청", "접수"].includes(text)) return "SUBMITTED";
  if (["approved", "승인", "접수완료", "신청완료"].includes(text)) return "APPROVED";
  if (["underreview", "검토중"].includes(text)) return "UNDER_REVIEW";
  if (["rejected", "반려"].includes(text)) return "REJECTED";
  if (["cancelled", "canceled", "취소", "신청취소"].includes(text)) return "CANCELLED";
  return fallback;
}

function normalizedApplicationType(value, fallback = "INDIVIDUAL") {
  const text = normalizeHeader(value);
  if (["team", "팀", "팀신청"].includes(text)) return "TEAM";
  if (["teammatching", "팀매칭", "개별매칭"].includes(text)) return "TEAM_MATCHING";
  if (["individual", "개인", "개별"].includes(text)) return "INDIVIDUAL";
  return fallback;
}

function normalizedEnrollmentStatus(value, fallback = "APPLIED") {
  const text = normalizeHeader(value);
  if (["applied", "신청"].includes(text)) return "APPLIED";
  if (["registered", "등록", "수강등록"].includes(text)) return "REGISTERED";
  if (["ongoing", "수강중", "진행중"].includes(text)) return "ONGOING";
  if (["completed", "완료", "이수", "수료", "y", "yes", "true", "1", "o"].includes(text)) return "COMPLETED";
  if (["notcompleted", "미이수", "n", "no", "false", "0", "x"].includes(text)) return "NOT_COMPLETED";
  if (["cancelled", "canceled", "취소"].includes(text)) return "CANCELLED";
  return fallback;
}

function normalizedCompletionStatus(value, fallback = "PENDING") {
  const text = normalizeHeader(value);
  if (["pending", "확인중", "대기"].includes(text)) return "PENDING";
  if (["completed", "완료", "이수", "이수완료", "y", "yes", "true", "1"].includes(text)) return "COMPLETED";
  if (["notcompleted", "미이수", "n", "no", "false", "0"].includes(text)) return "NOT_COMPLETED";
  if (["revoked", "취소"].includes(text)) return "REVOKED";
  return fallback;
}

function suggestedControlledValue(target, value) {
  if (!normalizeText(value)) return null;
  if (target === "gender") return suggestedGender(value);
  if (target === "applicationStatus") return normalizedApplicationStatus(value, null);
  if (target === "applicationType") return normalizedApplicationType(value, null);
  if (target === "enrollmentStatus") return normalizedEnrollmentStatus(value, null);
  if (target === "levelCode") return normalizedLevel(value);
  if (target === "completionStatus") return normalizedCompletionStatus(value, null);
  return null;
}

function controlledStandardValue(target, rawValue, valueMappings, fallbackFunction) {
  const rawText = normalizeText(rawValue);
  if (!rawText) return fallbackFunction(rawValue);
  const configured = valueMappings?.[target]?.[rawText];
  const allowed = new Set((CONTROLLED_VALUE_FIELDS[target]?.options || []).map(([value]) => value));
  if (configured && allowed.has(configured)) return configured;
  return fallbackFunction(rawValue);
}

function relationFromPayload(payload, mapping, dataCategory, sheetName, referenceYear, valueMappings = {}) {
  const value = (key) => mappedValue(payload, mapping, key);
  const normalizedSheetName = normalizeText(sheetName).toLowerCase();
  const isContest = normalizedSheetName.includes("idea_contest") || normalizedSheetName.includes("경진대회");
  const defaultApplicationType = normalizedSheetName.includes("member")
    ? "TEAM" : normalizedSheetName.includes("individual") ? "TEAM_MATCHING" : "INDIVIDUAL";
  const programName = normalizeText(value("programName"))
    || (isContest ? "방산AI 아이디어 경진대회" : normalizeText(sheetName));
  const courseName = normalizeText(value("courseName")) || null;
  const mappedOfferingName = normalizeText(value("offeringName"));
  const levelCode = controlledStandardValue("levelCode", value("levelCode"), valueMappings, normalizedLevel)
    || inferredLevelFromText(programName, mappedOfferingName, courseName, sheetName);
  return {
    dataCategory,
    referenceYear,
    programName,
    programType: isContest ? "CONTEST" : "EDUCATION",
    offeringName: mappedOfferingName
      || (dataCategory === "LEARNING" && courseName ? `${referenceYear} ${courseName}` : `${referenceYear} ${programName}`),
    applicationCode: normalizeText(value("applicationCode")) || null,
    applicationStatus: controlledStandardValue(
      "applicationStatus", value("applicationStatus"), valueMappings, normalizedApplicationStatus
    ),
    applicationType: controlledStandardValue(
      "applicationType", value("applicationType"), valueMappings,
      (rawValue) => normalizedApplicationType(rawValue, defaultApplicationType)
    ),
    submittedAt: normalizeDate(value("submittedAt")),
    courseName,
    enrollmentStatus: controlledStandardValue(
      "enrollmentStatus", value("enrollmentStatus"), valueMappings, normalizedEnrollmentStatus
    ),
    startsAt: normalizeDate(value("startsAt")),
    endsAt: normalizeDate(value("endsAt")),
    totalHours: normalizedNumber(value("totalHours")),
    progressPercent: normalizedNumber(value("progressPercent")),
    attendancePercent: normalizedNumber(value("attendancePercent")),
    levelCode,
    completionStatus: controlledStandardValue(
      "completionStatus", value("completionStatus"), valueMappings, normalizedCompletionStatus
    ),
    completionDate: normalizeDate(value("completionDate")),
    coursePeriod: normalizeText(value("coursePeriod")) || null
  };
}

function normalizedSheetConfig(config = {}) {
  const mode = SHEET_MODES.has(config.mode) ? config.mode : "EXCLUDE";
  const selectedCategories = decodeCategoryList(
    Array.isArray(config.selectedCategories) && config.selectedCategories.length
      ? config.selectedCategories
      : [config.dataCategory || config.editingCategory || "OTHER"]
  );
  const editingCategory = normalizeCategory(config.editingCategory || config.dataCategory || selectedCategories[0]);
  const identityMapping = {};
  const identitySource = config.identityMapping || config.mapping || {};
  const identityTargets = selectedCategories.includes("BASIC") ? BASIC_TARGET_FIELDS : STUDENT_LINK_TARGET_FIELDS;
  for (const target of identityTargets) {
    if (identitySource[target]) identityMapping[target] = String(identitySource[target]);
  }
  const categoryMappings = {};
  for (const category of [...new Set([...selectedCategories, editingCategory])]) {
    if (category === "BASIC") continue;
    const supplied = config.categoryMappings?.[category] || config.mapping || {};
    const allowed = allowedMappingTargets(category);
    categoryMappings[category] = {};
    for (const target of allowed) {
      if (!STUDENT_LINK_TARGET_FIELDS.has(target) && supplied[target]) {
        categoryMappings[category][target] = String(supplied[target]);
      }
    }
  }
  const customMappings = Array.isArray(config.customMappings)
    ? config.customMappings.slice(0, 100).map((item) => ({
      sourceHeader: normalizeText(item.sourceHeader),
      fieldKey: normalizeText(item.fieldKey).slice(0, 150),
      displayName: normalizeText(item.displayName).slice(0, 150),
      dataType: CUSTOM_DATA_TYPES.has(item.dataType) ? item.dataType : "TEXT",
      category: normalizeCategory(item.category || editingCategory)
    })).filter((item) => item.sourceHeader)
    : [];
  const categoryValueMappings = {};
  for (const category of [...new Set([...selectedCategories, editingCategory])]) {
    const categoryMappingsSource = config.categoryValueMappings?.[category]
      || (selectedCategories.length === 1 ? config.valueMappings : null)
      || {};
    categoryValueMappings[category] = {};
    for (const [target, definition] of Object.entries(CONTROLLED_VALUE_FIELDS)) {
      const allowed = new Set(definition.options.map(([value]) => value));
      const supplied = categoryMappingsSource?.[target];
      if (!supplied || typeof supplied !== "object" || Array.isArray(supplied)) continue;
      categoryValueMappings[category][target] = {};
      for (const [sourceValue, standardValue] of Object.entries(supplied).slice(0, 300)) {
        const normalizedSource = normalizeText(sourceValue).slice(0, 500);
        if (normalizedSource && allowed.has(standardValue)) {
          categoryValueMappings[category][target][normalizedSource] = standardValue;
        }
      }
    }
  }
  return {
    sheetName: String(config.sheetName || ""),
    mode,
    dataCategory: editingCategory,
    editingCategory,
    selectedCategories,
    headerRow: Math.max(Number(config.headerRow || 1), 1),
    identityMapping,
    categoryMappings,
    customMappings,
    categoryValueMappings
  };
}

function normalizedName(value) {
  return normalizeText(value).toLowerCase().replace(/\s+/g, "");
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
  const normalized = normalizedName(name);
  const [rows] = await connection.execute(
    "SELECT id FROM institutions WHERE normalized_name = ? LIMIT 1",
    [normalized]
  );
  if (rows.length) return rows[0].id;
  const [result] = await connection.execute(
    "INSERT INTO institutions (name, normalized_name, institution_type) VALUES (?, ?, 'UNIVERSITY')",
    [name, normalized]
  );
  return result.insertId;
}

async function findOrCreateDepartment(connection, institutionId, name) {
  if (!institutionId || !name) return null;
  const normalized = normalizedName(name);
  const [rows] = await connection.execute(
    "SELECT id FROM departments WHERE institution_id = ? AND normalized_name = ? LIMIT 1",
    [institutionId, normalized]
  );
  if (rows.length) return rows[0].id;
  const [result] = await connection.execute(
    "INSERT INTO departments (institution_id, name, normalized_name) VALUES (?, ?, ?)",
    [institutionId, name, normalized]
  );
  return result.insertId;
}

function generatedCode(prefix, value, length = 16) {
  return `${prefix}-${crypto.createHash("sha256").update(String(value)).digest("hex").slice(0, length)}`.toUpperCase();
}

async function findOrCreateImportedProgramOffering(connection, relation, batchId) {
  const programName = relation.programName;
  const programType = relation.programType || "EDUCATION";
  const [programRows] = await connection.execute(
    "SELECT id FROM programs WHERE name = ? AND program_type = ? LIMIT 1",
    [programName, programType]
  );
  let programId = programRows[0]?.id;
  if (!programId) {
    const [created] = await connection.execute(
      "INSERT INTO programs (code, name, program_type, level_code) VALUES (?, ?, ?, ?)",
      [generatedCode("PG", `${programType}:${programName}`), programName, programType, relation.levelCode]
    );
    programId = created.insertId;
    const [afterRows] = await connection.execute("SELECT * FROM programs WHERE id = ?", [programId]);
    await recordImportChange(connection, batchId, "CREATE", "programs", programId, null, afterRows[0]);
  }
  const roundCode = generatedCode("R", `${relation.referenceYear}:${relation.offeringName}`, 20);
  const [offeringRows] = await connection.execute(
    "SELECT id FROM program_offerings WHERE program_id = ? AND year = ? AND display_name = ? LIMIT 1",
    [programId, relation.referenceYear, relation.offeringName]
  );
  if (offeringRows.length) return offeringRows[0].id;
  const [created] = await connection.execute(
    `INSERT INTO program_offerings
      (program_id, year, round_code, display_name, operation_start_at,
       operation_end_at, total_hours, application_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'CLOSED')`,
    [
      programId, relation.referenceYear, roundCode, relation.offeringName,
      relation.startsAt, relation.endsAt, relation.totalHours
    ]
  );
  const [afterRows] = await connection.execute("SELECT * FROM program_offerings WHERE id = ?", [created.insertId]);
  await recordImportChange(connection, batchId, "CREATE", "program_offerings", created.insertId, null, afterRows[0]);
  return created.insertId;
}

async function findOrCreateImportedCourseOffering(connection, relation, batchId) {
  const normalized = normalizedName(relation.courseName);
  const [courseRows] = await connection.execute(
    "SELECT id FROM courses WHERE normalized_name = ? LIMIT 1",
    [normalized]
  );
  let courseId = courseRows[0]?.id;
  if (!courseId) {
    const [created] = await connection.execute(
      `INSERT INTO courses (code, name, normalized_name, level_code, course_type)
       VALUES (?, ?, ?, ?, 'LECTURE')`,
      [generatedCode("CS", relation.courseName), relation.courseName, normalized, relation.levelCode]
    );
    courseId = created.insertId;
    const [afterRows] = await connection.execute("SELECT * FROM courses WHERE id = ?", [courseId]);
    await recordImportChange(connection, batchId, "CREATE", "courses", courseId, null, afterRows[0]);
  }
  const programOfferingId = relation.programName
    ? await findOrCreateImportedProgramOffering(connection, {
      ...relation,
      offeringName: `${relation.referenceYear} ${relation.programName}`
    }, batchId)
    : null;
  const offeringCode = generatedCode(
    "CO",
    `${relation.referenceYear}:${normalized}:${relation.offeringName}`,
    24
  );
  const [offeringRows] = await connection.execute(
    "SELECT id FROM course_offerings WHERE offering_code = ? AND course_id = ? LIMIT 1",
    [offeringCode, courseId]
  );
  if (offeringRows.length) return offeringRows[0].id;
  const [created] = await connection.execute(
    `INSERT INTO course_offerings
      (course_id, program_offering_id, offering_code, title_snapshot, starts_at, ends_at, total_hours, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'COMPLETED')`,
    [courseId, programOfferingId, offeringCode, relation.offeringName, relation.startsAt, relation.endsAt, relation.totalHours]
  );
  const [afterRows] = await connection.execute("SELECT * FROM course_offerings WHERE id = ?", [created.insertId]);
  await recordImportChange(connection, batchId, "CREATE", "course_offerings", created.insertId, null, afterRows[0]);
  return created.insertId;
}

async function importStudentRelatedRecord(connection, studentId, relation, batchId, sourceRowNumber) {
  if (relation.dataCategory === "APPLICATION") {
    const programOfferingId = await findOrCreateImportedProgramOffering(connection, relation, batchId);
    const [existing] = await connection.execute(
      `SELECT id FROM applications
        WHERE student_id = ? AND program_offering_id = ? LIMIT 1`,
      [studentId, programOfferingId]
    );
    if (existing.length) return { entityType: "applications", entityId: existing[0].id, reused: true };
    let applicationCode = relation.applicationCode || `MIG-${batchId}-${sourceRowNumber}`;
    const [codeOwners] = await connection.execute(
      "SELECT id FROM applications WHERE application_code = ? LIMIT 1",
      [applicationCode]
    );
    if (codeOwners.length) applicationCode = `MIG-${batchId}-${sourceRowNumber}`;
    const [created] = await connection.execute(
      `INSERT INTO applications
        (application_code, student_id, program_offering_id, application_type,
         status, submitted_at, source_payload)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        applicationCode, studentId, programOfferingId, relation.applicationType,
        relation.applicationStatus, relation.submittedAt || new Date(),
        JSON.stringify({ importBatchId: batchId, sourceRowNumber })
      ]
    );
    const [afterRows] = await connection.execute("SELECT * FROM applications WHERE id = ?", [created.insertId]);
    await recordImportChange(connection, batchId, "CREATE", "applications", created.insertId, null, afterRows[0]);
    return { entityType: "applications", entityId: created.insertId };
  }
  if (relation.dataCategory === "LEARNING") {
    if (!relation.courseName) return null;
    const courseOfferingId = await findOrCreateImportedCourseOffering(connection, relation, batchId);
    const [existing] = await connection.execute(
      "SELECT id FROM enrollments WHERE student_id = ? AND course_offering_id = ? LIMIT 1",
      [studentId, courseOfferingId]
    );
    if (existing.length) return { entityType: "enrollments", entityId: existing[0].id, reused: true };
    const [created] = await connection.execute(
      `INSERT INTO enrollments
        (student_id, course_offering_id, status, progress_percent, attendance_percent,
         enrolled_at, completed_at, completion_evidence)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        studentId, courseOfferingId, relation.enrollmentStatus,
        relation.progressPercent, relation.attendancePercent, relation.startsAt || new Date(),
        relation.enrollmentStatus === "COMPLETED" ? (relation.endsAt || new Date()) : null,
        JSON.stringify({ importBatchId: batchId, sourceRowNumber })
      ]
    );
    const [afterRows] = await connection.execute("SELECT * FROM enrollments WHERE id = ?", [created.insertId]);
    await recordImportChange(connection, batchId, "CREATE", "enrollments", created.insertId, null, afterRows[0]);
    return { entityType: "enrollments", entityId: created.insertId };
  }
  if (relation.dataCategory === "COMPLETION") {
    if (!relation.levelCode) return null;
    const programOfferingId = await findOrCreateImportedProgramOffering(connection, relation, batchId);
    const [existing] = await connection.execute(
      "SELECT id FROM program_completions WHERE student_id = ? AND program_offering_id = ? LIMIT 1",
      [studentId, programOfferingId]
    );
    if (existing.length) return { entityType: "program_completions", entityId: existing[0].id, reused: true };
    const [created] = await connection.execute(
      `INSERT INTO program_completions
        (student_id, program_offering_id, level_code, status, completion_date,
         course_period_snapshot, total_hours_snapshot,
         basis_snapshot, confirmed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        studentId, programOfferingId, relation.levelCode, relation.completionStatus,
        relation.completionDate, relation.coursePeriod, relation.totalHours,
        JSON.stringify({ importBatchId: batchId, sourceRowNumber }),
        relation.completionStatus === "COMPLETED" ? new Date() : null
      ]
    );
    const [afterRows] = await connection.execute("SELECT * FROM program_completions WHERE id = ?", [created.insertId]);
    await recordImportChange(connection, batchId, "CREATE", "program_completions", created.insertId, null, afterRows[0]);
    return { entityType: "program_completions", entityId: created.insertId };
  }
  return null;
}

async function recordImportChange(connection, batchId, operation, entityType, entityId, beforeValues, afterValues) {
  await connection.execute(
    `INSERT INTO audit_logs
      (actor_type, action, entity_type, entity_id, before_values, after_values)
     VALUES ('MIGRATION', ?, ?, ?, ?, ?)`,
    [
      `IMPORT:${batchId}:${operation}`,
      entityType,
      String(entityId),
      beforeValues ? JSON.stringify(beforeValues) : null,
      afterValues ? JSON.stringify(afterValues) : null
    ]
  );
}

async function studentSnapshot(connection, studentId) {
  const [rows] = await connection.execute("SELECT * FROM students WHERE id = ? LIMIT 1", [studentId]);
  return rows[0] || null;
}

async function emailSnapshot(connection, emailId) {
  const [rows] = await connection.execute("SELECT * FROM student_emails WHERE id = ? LIMIT 1", [emailId]);
  return rows[0] || null;
}

async function phoneSnapshot(connection, phoneId) {
  const [rows] = await connection.execute("SELECT * FROM student_phones WHERE id = ? LIMIT 1", [phoneId]);
  return rows[0] || null;
}

async function saveStudentPhone(connection, studentId, phone, sourceName, batchId = null) {
  const normalized = normalizePhone(phone);
  if (!normalized) return null;
  const [phoneTableRows] = await connection.execute(
    `SELECT COUNT(*) AS value FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name = 'student_phones'`
  );
  if (Number(phoneTableRows[0].value) !== 1) return null;
  const [existing] = await connection.execute(
    "SELECT id FROM student_phones WHERE student_id = ? AND phone_normalized = ? LIMIT 1",
    [studentId, normalized]
  );
  if (existing.length) return existing[0].id;
  const [primaryRows] = await connection.execute(
    "SELECT COUNT(*) AS value FROM student_phones WHERE student_id = ? AND is_primary = TRUE",
    [studentId]
  );
  const [result] = await connection.execute(
    `INSERT INTO student_phones
      (student_id, phone_number, phone_normalized, phone_type, is_primary, is_verified, source_system)
     VALUES (?, ?, ?, 'MOBILE', ?, FALSE, ?)`,
    [studentId, normalized, normalized, Number(primaryRows[0].value) === 0, String(sourceName).slice(0, 80)]
  );
  if (batchId) {
    await recordImportChange(
      connection, batchId, "CREATE", "student_phones", result.insertId, null,
      await phoneSnapshot(connection, result.insertId)
    );
  }
  return result.insertId;
}

function dbDate(value) {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function identityMatchSummary(student, matchedBy = []) {
  return {
    id: Number(student.id),
    publicId: student.public_id,
    name: student.name,
    studentNumber: student.student_number,
    institution: student.institution_name || null,
    department: student.department_name || null,
    email: student.primary_email || null,
    phone: student.primary_phone || null,
    birthDate: dbDate(student.birth_date),
    deleted: Boolean(student.deleted_at),
    matchedBy
  };
}

async function findIdentityMatches(connection, candidate, institutionId) {
  const matches = new Map();
  const addRows = (rows, evidence) => {
    for (const row of rows) {
      const existing = matches.get(Number(row.id)) || { student: row, matchedBy: new Set() };
      existing.matchedBy.add(evidence);
      matches.set(Number(row.id), existing);
    }
  };
  const selectStudent = `SELECT s.*, i.name AS institution_name, d.name AS department_name,
      (SELECT se.email_normalized FROM student_emails se
        WHERE se.student_id = s.id
        ORDER BY se.is_primary DESC, se.id LIMIT 1) AS primary_email
    FROM students s
    LEFT JOIN institutions i ON i.id = s.institution_id
    LEFT JOIN departments d ON d.id = s.department_id`;

  if (candidate.studentNumber && institutionId) {
    const [rows] = await connection.execute(
      `${selectStudent} WHERE s.deleted_at IS NULL AND s.institution_id = ? AND s.student_number = ? LIMIT 3`,
      [institutionId, candidate.studentNumber]
    );
    addRows(rows, "INSTITUTION_STUDENT_NUMBER");
  } else if (candidate.studentNumber) {
    const [rows] = await connection.execute(
      `${selectStudent} WHERE s.deleted_at IS NULL AND s.student_number = ? LIMIT 10`,
      [candidate.studentNumber]
    );
    addRows(rows, "STUDENT_NUMBER");
  }

  if (candidate.email) {
    const [rows] = await connection.execute(
      `${selectStudent}
       JOIN student_emails matched_email ON matched_email.student_id = s.id
       WHERE s.deleted_at IS NULL AND matched_email.email_normalized = ? LIMIT 3`,
      [candidate.email]
    );
    addRows(rows, "EMAIL");
  }

  return [...matches.values()].map(({ student, matchedBy }) => ({
    student,
    matchedBy: [...matchedBy]
  }));
}

function identityConflicts(student, candidate, institutionId, departmentId, matchedBy) {
  const critical = [];
  const auxiliary = [];
  if (normalizedName(student.name) !== normalizedName(candidate.name)) critical.push("성명");
  if (candidate.studentNumber && student.student_number && candidate.studentNumber !== student.student_number) critical.push("학번");
  if (institutionId && student.institution_id && Number(institutionId) !== Number(student.institution_id)) critical.push("대학");
  if (candidate.birthDate && student.birth_date && candidate.birthDate !== dbDate(student.birth_date)) critical.push("생년월일");
  if (candidate.phone && student.primary_phone && candidate.phone !== normalizePhone(student.primary_phone)) auxiliary.push("전화번호");
  if (departmentId && student.department_id && Number(departmentId) !== Number(student.department_id)) auxiliary.push("학과");
  if (student.deleted_at) critical.push("휴지통 상태");
  if (candidate.email && !matchedBy.includes("EMAIL") && student.primary_email) auxiliary.push("이메일");
  return { critical, auxiliary };
}

function reviewResult(reason, matches = [], conflicts = []) {
  return {
    status: "REVIEW",
    reason,
    studentId: matches.length === 1 ? matches[0].student.id : null,
    matches: matches.map(({ student, matchedBy }) => identityMatchSummary(student, matchedBy)),
    conflicts
  };
}

async function linkExistingStudent(connection, candidate, sourceName, batchId) {
  if (!candidate.name || (!candidate.studentNumber && !candidate.email)) {
    return { status: "SKIPPED", reason: "성명과 학번 또는 이메일이 필요합니다." };
  }
  const matches = await findIdentityMatches(connection, candidate, null);
  const distinctIds = new Set(matches.map(({ student }) => Number(student.id)));
  if (!distinctIds.size) {
    return upsertStudent(connection, candidate, sourceName, batchId);
  }
  if (distinctIds.size > 1) {
    return reviewResult("학번 또는 이메일에 해당하는 학생이 여러 명입니다.", matches, ["식별자 충돌"]);
  }
  const selectedMatch = matches[0];
  const conflicts = identityConflicts(selectedMatch.student, candidate, null, null, selectedMatch.matchedBy);
  if (conflicts.critical.length || conflicts.auxiliary.length) {
    const allConflicts = [...conflicts.critical, ...conflicts.auxiliary];
    return reviewResult(
      `기존 학생의 식별정보와 다릅니다: ${allConflicts.join(", ")}`,
      matches,
      allConflicts
    );
  }
  return { status: "IMPORTED", studentId: selectedMatch.student.id };
}

async function upsertStudent(connection, candidate, sourceName, batchId) {
  if (!candidate.name || (!candidate.studentNumber && !candidate.email)) {
    return { status: "SKIPPED", reason: "성명과 학번 또는 이메일이 필요합니다." };
  }

  const institutionId = await findOrCreateInstitution(connection, candidate.institution);
  const departmentId = await findOrCreateDepartment(connection, institutionId, candidate.department);
  const matches = await findIdentityMatches(connection, candidate, institutionId);
  const distinctIds = new Set(matches.map(({ student }) => Number(student.id)));
  if (distinctIds.size > 1) {
    return reviewResult("학번과 이메일이 서로 다른 학생을 가리키거나 같은 학번의 후보가 여러 명입니다.", matches, ["식별자 충돌"]);
  }

  const selectedMatch = matches[0] || null;
  const student = selectedMatch?.student || null;
  if (student) {
    const conflicts = identityConflicts(student, candidate, institutionId, departmentId, selectedMatch.matchedBy);
    if (conflicts.critical.length) {
      return reviewResult(
        `동일인 후보의 핵심 정보가 다릅니다: ${conflicts.critical.join(", ")}`,
        matches,
        conflicts.critical
      );
    }
    if (selectedMatch.matchedBy.length === 1 && conflicts.auxiliary.length) {
      return reviewResult(
        `하나의 식별자만 일치하고 보조 정보가 다릅니다: ${conflicts.auxiliary.join(", ")}`,
        matches,
        conflicts.auxiliary
      );
    }
  }

  let existingEmail = null;
  if (candidate.email) {
    const [emailRows] = await connection.execute(
      "SELECT * FROM student_emails WHERE email_normalized = ? LIMIT 1",
      [candidate.email]
    );
    existingEmail = emailRows[0] || null;
    if (existingEmail && (!student || Number(existingEmail.student_id) !== Number(student.id))) {
      return reviewResult("이메일이 다른 학생 또는 휴지통 학생에게 이미 연결되어 있습니다.", matches, ["이메일"]);
    }
  }

  let studentId = student?.id;
  if (!studentId) {
    const [result] = await connection.execute(
      `INSERT INTO students
        (public_id, institution_id, department_id, student_number, name, gender_code,
         birth_date, grade_label, course_years, admission_month,
         expected_graduation_month, primary_phone, academic_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'UNKNOWN')`,
      [
        newPublicId(), institutionId, departmentId, candidate.studentNumber, candidate.name,
        candidate.genderCode, candidate.birthDate, candidate.gradeLabel, candidate.courseYears,
        candidate.admissionMonth, candidate.expectedGraduationMonth, candidate.phone
      ]
    );
    studentId = result.insertId;
    const afterStudent = await studentSnapshot(connection, studentId);
    await recordImportChange(connection, batchId, "CREATE", "students", studentId, null, afterStudent);
  } else {
    const beforeStudent = await studentSnapshot(connection, studentId);
    await connection.execute(
      `UPDATE students SET
         institution_id = COALESCE(institution_id, ?),
         department_id = COALESCE(department_id, ?),
         student_number = COALESCE(student_number, ?),
         gender_code = COALESCE(gender_code, ?),
         birth_date = COALESCE(birth_date, ?),
         grade_label = COALESCE(grade_label, ?),
         course_years = COALESCE(course_years, ?),
         admission_month = COALESCE(admission_month, ?),
         expected_graduation_month = COALESCE(expected_graduation_month, ?),
         primary_phone = COALESCE(primary_phone, ?)
       WHERE id = ?`,
      [
        institutionId, departmentId, candidate.studentNumber, candidate.genderCode,
        candidate.birthDate, candidate.gradeLabel, candidate.courseYears, candidate.admissionMonth,
        candidate.expectedGraduationMonth, candidate.phone, studentId
      ]
    );
    const afterStudent = await studentSnapshot(connection, studentId);
    await recordImportChange(connection, batchId, "UPDATE", "students", studentId, beforeStudent, afterStudent);
  }

  if (candidate.email) {
    if (!existingEmail) {
      const [primaryRows] = await connection.execute(
        "SELECT COUNT(*) AS value FROM student_emails WHERE student_id = ? AND is_primary = TRUE",
        [studentId]
      );
      const [emailResult] = await connection.execute(
        `INSERT INTO student_emails
          (student_id, email, email_normalized, is_primary, is_verified, source_system)
         VALUES (?, ?, ?, ?, FALSE, ?)`,
        [studentId, candidate.email, candidate.email, Number(primaryRows[0].value) === 0, String(sourceName).slice(0, 80)]
      );
      const afterEmail = await emailSnapshot(connection, emailResult.insertId);
      await recordImportChange(connection, batchId, "CREATE", "student_emails", emailResult.insertId, null, afterEmail);
    }
  }

  if (candidate.phone) {
    await saveStudentPhone(connection, studentId, candidate.phone, sourceName, batchId);
  }

  return { status: "IMPORTED", studentId };
}

function resolutionCandidate(original, overrides = {}) {
  const email = overrides.email !== undefined ? normalizeEmail(overrides.email) : normalizeEmail(original.email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Object.assign(new Error("이메일 형식을 확인해주세요."), { statusCode: 400 });
  }
  return {
    ...original,
    name: normalizeText(original.name),
    studentNumber: normalizeText(overrides.studentNumber !== undefined ? overrides.studentNumber : original.studentNumber) || null,
    email: email || null,
    phone: normalizePhone(original.phone),
    institution: normalizeText(original.institution) || null,
    department: normalizeText(original.department) || null,
    birthDate: normalizeDate(original.birthDate)
  };
}

async function linkResolvedImportRow(connection, payload, studentId) {
  if (!payload.importBatchId || !payload.sourceRowNumber) return null;
  const [rows] = await connection.execute(
    `SELECT id, migration_status, raw_payload FROM import_row_links
      WHERE import_batch_id = ? AND source_row_number = ? FOR UPDATE`,
    [Number(payload.importBatchId), Number(payload.sourceRowNumber)]
  );
  await connection.execute(
    `UPDATE import_row_links
        SET target_entity_type = 'students', target_entity_id = ?,
            migration_status = 'IMPORTED', error_message = NULL
      WHERE import_batch_id = ? AND source_row_number = ?`,
    [String(studentId), Number(payload.importBatchId), Number(payload.sourceRowNumber)]
  );
  if (rows.length && rows[0].migration_status !== "IMPORTED") {
    await connection.execute(
      `UPDATE import_batches SET
         imported_rows = imported_rows + 1,
         failed_rows = GREATEST(failed_rows - 1, 0)
       WHERE id = ?`,
      [Number(payload.importBatchId)]
    );
    if (await tableExists(connection, "import_runs")) {
      await connection.execute(
        `UPDATE import_runs ir
          JOIN import_batches ib ON ib.import_run_id = ir.id
           SET ir.imported_rows = ir.imported_rows + 1,
               ir.failed_rows = GREATEST(ir.failed_rows - 1, 0)
         WHERE ib.id = ?`,
        [Number(payload.importBatchId)]
      );
    }
  }
  return rows[0] || null;
}

async function relatedRecordsForResolvedReview(connection, payload, linkedImportRow) {
  if (Array.isArray(payload.relatedRecords)) {
    return payload.relatedRecords.map((record) => ({
      ...record,
      dataCategory: normalizeCategory(record.dataCategory)
    }));
  }
  if (payload.relatedRecord && typeof payload.relatedRecord === "object") {
    return [{
      ...payload.relatedRecord,
      dataCategory: normalizeCategory(payload.relatedRecord.dataCategory || payload.dataCategory)
    }];
  }
  if (!linkedImportRow || !payload.importBatchId) return [];
  const rawPayload = typeof linkedImportRow.raw_payload === "object"
    ? linkedImportRow.raw_payload
    : JSON.parse(linkedImportRow.raw_payload);
  const [batchRows] = await connection.execute(
    `SELECT ib.data_category, ib.source_sheet_name,
            ir.reference_year, ir.data_bundle_name
       FROM import_batches ib
       LEFT JOIN import_runs ir ON ir.id = ib.import_run_id
      WHERE ib.id = ? LIMIT 1`,
    [Number(payload.importBatchId)]
  );
  if (!batchRows.length) return [];
  const batch = batchRows[0];
  const categories = decodeCategoryList(payload.selectedCategories || payload.dataCategory || batch.data_category)
    .filter((category) => category !== "BASIC");
  const fallbackMapping = payload.mapping && typeof payload.mapping === "object"
    ? payload.mapping : automaticMapping(Object.keys(rawPayload));
  return categories.map((category) => relationFromPayload(
    rawPayload,
    payload.categoryMappings?.[category] || fallbackMapping,
    category,
    batch.data_bundle_name || payload.sourceSheet || batch.source_sheet_name,
    Number(batch.reference_year || new Date().getFullYear()),
    payload.categoryValueMappings?.[category] || payload.valueMappings || {}
  ));
}

async function recordIdentityResolution(connection, action, studentId, beforeValues, afterValues) {
  await connection.execute(
    `INSERT INTO audit_logs
      (actor_type, action, entity_type, entity_id, before_values, after_values)
     VALUES ('ADMIN', ?, 'students', ?, ?, ?)`,
    [
      action,
      String(studentId),
      beforeValues ? JSON.stringify(beforeValues) : null,
      afterValues ? JSON.stringify(afterValues) : null
    ]
  );
}

async function mergeStudentMasterRecord(connection, sourceStudentId, targetStudentId) {
  const sourceId = Number(sourceStudentId);
  const targetId = Number(targetStudentId);
  if (!sourceId || !targetId || sourceId === targetId) return false;
  const [students] = await connection.execute(
    "SELECT * FROM students WHERE id IN (?, ?) FOR UPDATE",
    [sourceId, targetId]
  );
  const source = students.find((row) => Number(row.id) === sourceId);
  const target = students.find((row) => Number(row.id) === targetId);
  if (!source || !target) return false;
  if (source.deleted_at) return false;
  if (normalizedName(source.name) !== normalizedName(target.name)) return false;
  if (source.student_number && target.student_number && source.student_number !== target.student_number) return false;
  if (source.birth_date && target.birth_date && dbDate(source.birth_date) !== dbDate(target.birth_date)) return false;
  if (source.institution_id && target.institution_id && Number(source.institution_id) !== Number(target.institution_id)) return false;

  if (await tableExists(connection, "student_portal_links")) {
    const [portalLinks] = await connection.execute("SELECT student_id FROM student_portal_links WHERE student_id IN (?,?) AND status='ACTIVE'", [sourceId,targetId]);
    if (portalLinks.length) throw new Error("홈페이지 조회 계정이 연결돼 있습니다. 홈페이지 연동에서 조회를 먼저 차단한 뒤 학생을 병합해주세요.");
  }

  const beforeTarget = await studentSnapshot(connection, targetId);
  await connection.execute(
    "UPDATE students SET student_number = NULL, deleted_at = COALESCE(deleted_at, NOW(3)) WHERE id = ?",
    [sourceId]
  );
  await connection.execute(
    `UPDATE students SET
       institution_id = COALESCE(institution_id, ?), department_id = COALESCE(department_id, ?),
       student_number = COALESCE(student_number, ?), gender_code = COALESCE(gender_code, ?),
       birth_date = COALESCE(birth_date, ?), grade_label = COALESCE(grade_label, ?),
       course_years = COALESCE(course_years, ?), admission_month = COALESCE(admission_month, ?),
       expected_graduation_month = COALESCE(expected_graduation_month, ?),
       primary_phone = COALESCE(primary_phone, ?),
       academic_status = CASE WHEN academic_status IS NULL OR academic_status = 'UNKNOWN'
         THEN COALESCE(?, academic_status) ELSE academic_status END
     WHERE id = ?`,
    [
      source.institution_id, source.department_id, source.student_number, source.gender_code,
      source.birth_date, source.grade_label, source.course_years, source.admission_month,
      source.expected_graduation_month, source.primary_phone, source.academic_status, targetId
    ]
  );

  if (await tableExists(connection, "student_emails")) {
    const [primaryRows] = await connection.execute(
      `SELECT id FROM student_emails WHERE student_id IN (?, ?)
       ORDER BY student_id = ? DESC, is_primary DESC, valid_to IS NULL DESC, id LIMIT 1`,
      [targetId, sourceId, targetId]
    );
    await connection.execute("UPDATE student_emails SET student_id = ?, is_primary = FALSE WHERE student_id = ?", [targetId, sourceId]);
    await connection.execute("UPDATE student_emails SET is_primary = FALSE WHERE student_id = ?", [targetId]);
    if (primaryRows.length) await connection.execute("UPDATE student_emails SET is_primary = TRUE WHERE id = ?", [primaryRows[0].id]);
  }
  if (await tableExists(connection, "student_phones")) {
    await connection.execute(
      `DELETE source_phone FROM student_phones source_phone
       JOIN student_phones target_phone
         ON target_phone.student_id = ? AND target_phone.phone_normalized = source_phone.phone_normalized
       WHERE source_phone.student_id = ?`,
      [targetId, sourceId]
    );
    await connection.execute("UPDATE student_phones SET student_id = ?, is_primary = FALSE WHERE student_id = ?", [targetId, sourceId]);
  }

  const directTables = [
    "email_verification_challenges", "student_sessions", "applications", "ai_service_requests",
    "career_outcomes", "certificate_access_logs", "mileage_ledger", "student_custom_field_values",
    "student_benefit_assessments", "student_scholarship_records"
  ];
  for (const tableName of directTables) {
    if (await tableExists(connection, tableName)) {
      await connection.execute(`UPDATE IGNORE ${tableName} SET student_id = ? WHERE student_id = ?`, [targetId, sourceId]);
    }
  }

  const deduplicatedTables = [
    "contest_team_members", "enrollments", "program_completions",
    "activity_participations", "scholarship_eligibilities", "scholarship_applications"
  ];
  for (const tableName of deduplicatedTables) {
    if (!await tableExists(connection, tableName)) continue;
    await connection.execute(
      `UPDATE IGNORE ${tableName} SET student_id = ? WHERE student_id = ?`,
      [targetId, sourceId]
    );
  }

  if (await tableExists(connection, "import_row_links")) {
    await connection.execute(
      `UPDATE import_row_links SET target_entity_id = ?
        WHERE target_entity_type = 'students' AND target_entity_id = ?`,
      [String(targetId), String(sourceId)]
    );
  }
  const afterTarget = await studentSnapshot(connection, targetId);
  await connection.execute(
    `INSERT INTO audit_logs
      (actor_type, action, entity_type, entity_id, before_values, after_values)
     VALUES ('ADMIN', 'MERGE_STUDENT_MASTER', 'students', ?, ?, ?)`,
    [
      String(targetId),
      JSON.stringify({ sourceStudent: source, targetStudent: beforeTarget }),
      JSON.stringify({ sourceStudentId: sourceId, targetStudent: afterTarget })
    ]
  );
  return true;
}

async function duplicateStudentIdsForMerge(connection, payload, targetStudentId) {
  const targetId = Number(targetStudentId);
  const ids = new Set((Array.isArray(payload.matches) ? payload.matches : [])
    .map((match) => Number(match.id))
    .filter((id) => id && id !== targetId));
  const [targetRows] = await connection.execute(
    "SELECT id, name, student_number FROM students WHERE id = ? LIMIT 1",
    [targetId]
  );
  const target = targetRows[0];
  if (target?.student_number) {
    const [sameNumberRows] = await connection.execute(
      `SELECT id, name FROM students
        WHERE id <> ? AND deleted_at IS NULL AND student_number = ?`,
      [targetId, target.student_number]
    );
    for (const row of sameNumberRows) {
      if (normalizedName(row.name) === normalizedName(target.name)) ids.add(Number(row.id));
    }
  }
  return [...ids];
}

async function resolveStudentIdentityReview(reviewId, options = {}) {
  return withTransaction(async (connection) => {
    const [reviewRows] = await connection.execute(
      "SELECT * FROM migration_review_queue WHERE id = ? FOR UPDATE",
      [reviewId]
    );
    if (!reviewRows.length) throw Object.assign(new Error("검토 항목을 찾을 수 없습니다."), { statusCode: 404 });
    const review = reviewRows[0];
    if (review.review_type !== "STUDENT_IDENTITY_CONFLICT") {
      throw Object.assign(new Error("학생 동일인 판별 항목이 아닙니다."), { statusCode: 400 });
    }
    if (review.status !== "OPEN") {
      throw Object.assign(new Error("이미 처리된 검토 항목입니다."), { statusCode: 409 });
    }

    const payload = typeof review.candidate_payload === "object"
      ? review.candidate_payload
      : JSON.parse(review.candidate_payload);
    const candidate = resolutionCandidate(payload.candidate || {}, options.overrides || {});
    if (!candidate.name || (!candidate.studentNumber && !candidate.email)) {
      throw Object.assign(new Error("성명과 학번 또는 이메일이 필요합니다."), { statusCode: 400 });
    }

    let studentId;
    let skippedIdentifiers = [];
    const mergedStudentIds = [];
    if (options.decision === "MERGE") {
      studentId = Number(options.targetStudentId);
      if (!studentId) throw Object.assign(new Error("병합할 기존 학생을 선택해주세요."), { statusCode: 400 });
      const [students] = await connection.execute("SELECT * FROM students WHERE id = ? AND deleted_at IS NULL FOR UPDATE", [studentId]);
      if (!students.length) throw Object.assign(new Error("병합할 활성 학생을 찾을 수 없습니다."), { statusCode: 404 });
      const student = students[0];
      const beforeStudent = await studentSnapshot(connection, studentId);
      const institutionId = await findOrCreateInstitution(connection, candidate.institution);
      const departmentId = await findOrCreateDepartment(connection, institutionId, candidate.department);

      let safeStudentNumber = null;
      if (!student.student_number && candidate.studentNumber) {
        const [owners] = institutionId
          ? await connection.execute(
            "SELECT id FROM students WHERE institution_id = ? AND student_number = ? AND id <> ? LIMIT 1",
            [institutionId, candidate.studentNumber, studentId]
          )
          : await connection.execute(
            "SELECT id FROM students WHERE student_number = ? AND id <> ? LIMIT 1",
            [candidate.studentNumber, studentId]
          );
        if (!owners.length) safeStudentNumber = candidate.studentNumber;
        else skippedIdentifiers.push("학번");
      } else if (candidate.studentNumber && student.student_number !== candidate.studentNumber) {
        skippedIdentifiers.push("학번");
      }

      await connection.execute(
        `UPDATE students SET
           institution_id = COALESCE(institution_id, ?),
           department_id = COALESCE(department_id, ?),
           student_number = COALESCE(student_number, ?),
           gender_code = COALESCE(gender_code, ?),
           birth_date = COALESCE(birth_date, ?),
           grade_label = COALESCE(grade_label, ?),
           course_years = COALESCE(course_years, ?),
           admission_month = COALESCE(admission_month, ?),
           expected_graduation_month = COALESCE(expected_graduation_month, ?),
           primary_phone = COALESCE(primary_phone, ?)
         WHERE id = ?`,
        [
          institutionId, departmentId, safeStudentNumber, candidate.genderCode || null,
          candidate.birthDate || null, candidate.gradeLabel || null, candidate.courseYears || null,
          candidate.admissionMonth || null, candidate.expectedGraduationMonth || null,
          candidate.phone || null, studentId
        ]
      );

      if (candidate.email) {
        const [emailOwners] = await connection.execute(
          "SELECT * FROM student_emails WHERE email_normalized = ? LIMIT 1",
          [candidate.email]
        );
        if (!emailOwners.length) {
          const [primaryRows] = await connection.execute(
            "SELECT COUNT(*) AS value FROM student_emails WHERE student_id = ? AND is_primary = TRUE",
            [studentId]
          );
          await connection.execute(
            `INSERT INTO student_emails
              (student_id, email, email_normalized, is_primary, is_verified, source_system)
             VALUES (?, ?, ?, ?, FALSE, 'IDENTITY_REVIEW')`,
            [studentId, candidate.email, candidate.email, Number(primaryRows[0].value) === 0]
          );
        } else if (Number(emailOwners[0].student_id) !== studentId) {
          skippedIdentifiers.push("이메일");
        }
      }

      if (candidate.phone) {
        await saveStudentPhone(connection, studentId, candidate.phone, "IDENTITY_REVIEW");
      }

      const duplicateIds = await duplicateStudentIdsForMerge(connection, payload, studentId);
      for (const duplicateId of duplicateIds) {
        if (await mergeStudentMasterRecord(connection, duplicateId, studentId)) {
          mergedStudentIds.push(duplicateId);
        }
      }

      const afterStudent = await studentSnapshot(connection, studentId);
      await recordIdentityResolution(connection, "RESOLVE_IDENTITY_REVIEW_MERGE", studentId, beforeStudent, afterStudent);
    } else if (options.decision === "CREATE_SEPARATE") {
      const institutionId = await findOrCreateInstitution(connection, candidate.institution);
      const departmentId = await findOrCreateDepartment(connection, institutionId, candidate.department);
      if (candidate.studentNumber) {
        const [owners] = institutionId
          ? await connection.execute(
            "SELECT id FROM students WHERE institution_id = ? AND student_number = ? LIMIT 1",
            [institutionId, candidate.studentNumber]
          )
          : await connection.execute(
            "SELECT id FROM students WHERE student_number = ? LIMIT 1",
            [candidate.studentNumber]
          );
        if (owners.length) {
          throw Object.assign(new Error("입력한 학번이 기존 학생에게 사용 중입니다. 별도 학생의 올바른 학번을 입력해주세요."), { statusCode: 409 });
        }
      }
      if (candidate.email) {
        const [owners] = await connection.execute(
          "SELECT id FROM student_emails WHERE email_normalized = ? LIMIT 1",
          [candidate.email]
        );
        if (owners.length) {
          throw Object.assign(new Error("입력한 이메일이 기존 학생에게 사용 중입니다. 별도 학생의 올바른 이메일을 입력해주세요."), { statusCode: 409 });
        }
      }

      const [created] = await connection.execute(
        `INSERT INTO students
          (public_id, institution_id, department_id, student_number, name, gender_code,
           birth_date, grade_label, course_years, admission_month,
           expected_graduation_month, primary_phone, academic_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'UNKNOWN')`,
        [
          newPublicId(), institutionId, departmentId, candidate.studentNumber, candidate.name,
          candidate.genderCode || null, candidate.birthDate || null, candidate.gradeLabel || null,
          candidate.courseYears || null, candidate.admissionMonth || null,
          candidate.expectedGraduationMonth || null, candidate.phone || null
        ]
      );
      studentId = created.insertId;
      if (candidate.email) {
        await connection.execute(
          `INSERT INTO student_emails
            (student_id, email, email_normalized, is_primary, is_verified, source_system)
           VALUES (?, ?, ?, TRUE, FALSE, 'IDENTITY_REVIEW')`,
          [studentId, candidate.email, candidate.email]
        );
      }
      if (candidate.phone) {
        await saveStudentPhone(connection, studentId, candidate.phone, "IDENTITY_REVIEW");
      }
      await recordIdentityResolution(
        connection,
        "RESOLVE_IDENTITY_REVIEW_CREATE_SEPARATE",
        studentId,
        null,
        await studentSnapshot(connection, studentId)
      );
    } else {
      throw Object.assign(new Error("동일인 병합 또는 별도 학생 등록 방식을 선택해주세요."), { statusCode: 400 });
    }

    const linkedImportRow = await linkResolvedImportRow(connection, payload, studentId);
    if (linkedImportRow && Array.isArray(payload.customMappings) && payload.customMappings.length) {
      await assertCustomFieldStorage(connection);
      const rawPayload = typeof linkedImportRow.raw_payload === "object"
        ? linkedImportRow.raw_payload
        : JSON.parse(linkedImportRow.raw_payload);
      await saveCustomFieldValues(
        connection,
        studentId,
        linkedImportRow.id,
        rawPayload,
        payload.customMappings
      );
    }
    const relatedRecords = await relatedRecordsForResolvedReview(connection, payload, linkedImportRow);
    const related = [];
    for (const relatedRecord of relatedRecords) {
      const importedRelated = await importStudentRelatedRecord(
        connection,
        studentId,
        relatedRecord,
        Number(payload.importBatchId),
        Number(payload.sourceRowNumber)
      );
      if (importedRelated) related.push(importedRelated);
    }
    const resolution = {
      decision: options.decision,
      studentId,
      skippedIdentifiers,
      mergedStudentIds,
      related,
      note: normalizeText(options.note) || null,
      resolvedAt: new Date().toISOString()
    };
    await connection.execute(
      `UPDATE migration_review_queue
          SET status = 'RESOLVED', resolution = ?, reviewed_at = NOW(3)
        WHERE id = ?`,
      [JSON.stringify(resolution), reviewId]
    );
    return resolution;
  });
}

async function loadWorkbook(buffer) {
  return readExcelFile(buffer);
}

function configMap(sheetConfigs = []) {
  return new Map(sheetConfigs.map((config) => {
    const normalized = normalizedSheetConfig(config);
    return [normalized.sheetName, normalized];
  }));
}

function rawPreviewRows(rows, limit = 30) {
  return rows.slice(0, limit).map((row) => row.map((value) => {
    if (value instanceof Date) return value.toISOString();
    return value == null ? "" : String(value);
  }));
}

function suggestedSheetMode(sheetName, mapping) {
  const normalized = String(sheetName || "").trim().toLowerCase();
  const formalSheets = new Set([
    "idea_contest_members",
    "idea_contest_individuals",
    "program_applications",
    "학생 기본정보",
    "sheet1",
    "시트2"
  ]);
  const rawOnlySheets = new Set([
    "idea_contest_teams",
    "application_change_log",
    "운영설정",
    "방위산업육성개론",
    "llm신청명단",
    "benefits",
    "scholarship_applications",
    "certificate_issuance_log",
    "certificate_access_log",
    "국방사업관리사"
  ]);
  if (formalSheets.has(normalized) && mapping.name && (mapping.studentNumber || mapping.email)) return "FORMAL";
  if (rawOnlySheets.has(normalized)) return "RAW_ONLY";
  return "EXCLUDE";
}

function suggestedDataCategory(sheetName) {
  const normalized = String(sheetName || "").trim().toLowerCase();
  if (normalized.includes("학생기본") || normalized.includes("학생 기본") || normalized.includes("학생최종") || normalized.includes("학생 최종")) return "BASIC";
  if (normalized.includes("idea_contest") || normalized === "program_applications") return "APPLICATION";
  if (["방위산업육성개론", "국방사업관리사", "sheet1", "시트2"].includes(normalized)) return "LEARNING";
  if (normalized.includes("benefit") || normalized.includes("이수")) return "COMPLETION";
  if (normalized.includes("certificate") || normalized.includes("이수증")) return "COMPLETION";
  if (normalized.includes("scholarship") || normalized.includes("장학")) return "BENEFIT";
  if (normalized.includes("llm") || normalized.includes("ai서비스") || normalized.includes("ai_service")) return "AI_SERVICE";
  if (normalized.includes("마일리지")) return "BENEFIT";
  if (normalized.includes("견학") || normalized.includes("특강") || normalized.includes("세미나")) return "ACTIVITY";
  if (normalized.includes("동의") || normalized.includes("서류") || normalized.includes("서약")) return "DOCUMENT";
  if (normalized.includes("진로") || normalized.includes("취업") || normalized.includes("성과")) return "OUTCOME";
  if (normalized.includes("설정") || normalized.includes("change_log")) return "OTHER";
  return "OTHER";
}

function defaultCustomFieldKey(sheetName, sourceHeader) {
  const identity = `${sheetName}:${sourceHeader}`.normalize("NFKC").trim().toLowerCase();
  const ascii = identity.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "field";
  let hash = 2166136261;
  for (let index = 0; index < identity.length; index += 1) {
    hash ^= identity.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(16).padStart(8, "0");
  return `custom_${ascii.slice(0, 134)}_${suffix}`;
}

function analyzeControlledValues(parsed, mapping, configuredMappings = {}) {
  const fields = [];
  const valueMappings = {};
  for (const [target, definition] of Object.entries(CONTROLLED_VALUE_FIELDS)) {
    const sourceHeader = mapping[target];
    if (!sourceHeader) continue;
    const counts = new Map();
    for (const row of parsed.rows) {
      const sourceValue = normalizeText(row.payload[sourceHeader]);
      if (!sourceValue) continue;
      counts.set(sourceValue, (counts.get(sourceValue) || 0) + 1);
    }
    const allowed = new Set(definition.options.map(([value]) => value));
    const values = [...counts.entries()].map(([sourceValue, count]) => {
      const configuredValue = configuredMappings?.[target]?.[sourceValue];
      const suggestedValue = suggestedControlledValue(target, sourceValue);
      const mappedValue = allowed.has(configuredValue)
        ? configuredValue
        : allowed.has(suggestedValue) ? suggestedValue : "";
      return { sourceValue, count, mappedValue, automaticallySuggested: !configuredValue && Boolean(mappedValue) };
    });
    valueMappings[target] = Object.fromEntries(
      values.filter((item) => item.mappedValue).map((item) => [item.sourceValue, item.mappedValue])
    );
    fields.push({
      target,
      label: definition.label,
      sourceHeader,
      options: definition.options.map(([value, label]) => ({ value, label })),
      values
    });
  }
  return { fields, valueMappings };
}

function analyzeSheet(sheet, config = null) {
  const parsed = worksheetRows(sheet.data, config?.headerRow);
  const detectedMapping = automaticMapping(parsed.headers);
  const suggestedCategory = suggestedDataCategory(sheet.sheet);
  const selectedCategories = decodeCategoryList(
    config?.selectedCategories?.length ? config.selectedCategories : [config?.dataCategory || suggestedCategory]
  );
  const editingCategory = normalizeCategory(config?.editingCategory || config?.dataCategory || selectedCategories[0]);
  const identityTargets = selectedCategories.includes("BASIC") ? BASIC_TARGET_FIELDS : STUDENT_LINK_TARGET_FIELDS;
  const identityMapping = {};
  for (const target of identityTargets) {
    const supplied = config?.identityMapping?.[target];
    const sourceHeader = supplied && parsed.headers.includes(supplied) ? supplied : detectedMapping[target];
    if (sourceHeader) identityMapping[target] = sourceHeader;
  }
  const categoryMappings = {};
  for (const category of [...new Set([...selectedCategories, editingCategory])]) {
    if (category === "BASIC") continue;
    categoryMappings[category] = {};
    const allowed = allowedMappingTargets(category);
    for (const target of allowed) {
      if (STUDENT_LINK_TARGET_FIELDS.has(target)) continue;
      const supplied = config?.categoryMappings?.[category]?.[target];
      const sourceHeader = supplied && parsed.headers.includes(supplied) ? supplied : detectedMapping[target];
      if (sourceHeader) categoryMappings[category][target] = sourceHeader;
    }
  }
  const customFieldKeyCounts = new Map();
  for (const item of config?.customMappings || []) {
    if (item.fieldKey) customFieldKeyCounts.set(item.fieldKey, (customFieldKeyCounts.get(item.fieldKey) || 0) + 1);
  }
  const customMappings = (config?.customMappings || []).map((item) => ({
    ...item,
    fieldKey: !item.fieldKey || customFieldKeyCounts.get(item.fieldKey) > 1
      ? defaultCustomFieldKey(sheet.sheet, item.sourceHeader)
      : item.fieldKey,
    category: normalizeCategory(item.category || editingCategory)
  }));
  const suggestedMode = suggestedSheetMode(sheet.sheet, detectedMapping);
  const mode = config?.mode || suggestedMode;
  const categoryValueMappings = {};
  const valueMappingFields = [];
  for (const category of selectedCategories) {
    const mapping = category === "BASIC" ? identityMapping : categoryMappings[category] || {};
    const controlledValues = analyzeControlledValues(
      parsed, mapping, config?.categoryValueMappings?.[category] || {}
    );
    categoryValueMappings[category] = controlledValues.valueMappings;
    valueMappingFields.push(...controlledValues.fields.map((field) => ({ ...field, category })));
  }
  const warnings = [...parsed.warnings];
  const errors = [];
  let missingNameRows = 0;
  let missingIdentifierRows = 0;

  if (mode === "FORMAL") {
    if (!identityMapping.name) errors.push("성명 열을 연결해야 합니다.");
    if (!identityMapping.studentNumber && !identityMapping.email) errors.push("학번 또는 이메일 열을 하나 이상 연결해야 합니다.");
    for (const row of parsed.rows) {
      const candidate = candidateFromPayload(
        row.payload, identityMapping, categoryValueMappings.BASIC || {}
      );
      if (!candidate.name) missingNameRows += 1;
      if (!candidate.studentNumber && !candidate.email) missingIdentifierRows += 1;
    }
    if (missingNameRows) warnings.push(`성명이 비어 있는 ${missingNameRows}개 행은 정식 이관에서 제외됩니다.`);
    if (missingIdentifierRows) warnings.push(`학번과 이메일이 모두 비어 있는 ${missingIdentifierRows}개 행은 정식 이관에서 제외됩니다.`);
    for (const category of selectedCategories) {
      if (category === "BASIC") continue;
      const categoryMapping = categoryMappings[category] || {};
      if (!Object.keys(categoryMapping).length) errors.push(`${category}: 연결된 항목이 없습니다.`);
      if (category === "LEARNING" && !categoryMapping.courseName) errors.push("교육·수강: 과목명 열을 연결해야 합니다.");
      if (category === "COMPLETION" && !categoryMapping.levelCode) errors.push("이수·이수증: 이수 단계 열을 연결해야 합니다.");
    }
    const standardHeaders = new Set([
      ...Object.values(identityMapping),
      ...Object.values(categoryMappings).flatMap((mapping) => Object.values(mapping))
    ]);
    const customKeys = new Set();
    for (const item of customMappings) {
      if (!parsed.headers.includes(item.sourceHeader)) errors.push(`사용자 정의 원본 열(${item.sourceHeader})을 찾을 수 없습니다.`);
      if (!item.displayName) errors.push(`${item.sourceHeader}: 표시 이름을 입력해주세요.`);
      if (standardHeaders.has(item.sourceHeader)) errors.push(`${item.sourceHeader}: 표준 연결 항목과 사용자 정의 항목에 동시에 연결할 수 없습니다.`);
      if (customKeys.has(item.fieldKey)) errors.push(`${item.sourceHeader}: 사용자 정의 항목 내부 키가 중복됩니다.`);
      customKeys.add(item.fieldKey);
    }
    for (const field of valueMappingFields) {
      for (const item of field.values) {
        if (!item.mappedValue) {
          errors.push(`${field.category} · ${field.label}의 원본 값 '${item.sourceValue}'에 저장할 표준값을 지정해주세요.`);
        }
      }
    }
  }

  return {
    sheetName: sheet.sheet,
    mode,
    dataCategory: editingCategory,
    editingCategory,
    selectedCategories,
    suggestedMode,
    headerRow: parsed.headerRow,
    detectedHeaderRow: parsed.detectedHeaderRow,
    headers: parsed.headers,
    identityMapping,
    categoryMappings,
    mapping: { ...identityMapping, ...(categoryMappings[editingCategory] || {}) },
    customMappings,
    categoryValueMappings,
    valueMappings: categoryValueMappings[editingCategory] || {},
    valueMappingFields,
    rowCount: parsed.rows.length,
    sampleRows: parsed.rows.slice(0, 3).map((row) => row.payload),
    rawRows: rawPreviewRows(sheet.data),
    warnings,
    errors,
    missingNameRows,
    missingIdentifierRows
  };
}

async function previewWorkbook(buffer, sheetConfigs = []) {
  const sheets = await loadWorkbook(buffer);
  const configs = configMap(sheetConfigs);
  return sheets.map((sheet) => analyzeSheet(sheet, configs.get(sheet.sheet)));
}

async function validateWorkbook(buffer, sheetConfigs = []) {
  const sheets = await loadWorkbook(buffer);
  const configs = configMap(sheetConfigs);
  const analyses = sheets.map((sheet) => analyzeSheet(sheet, configs.get(sheet.sheet) || {
    mode: "EXCLUDE",
    headerRow: detectHeaderRow(sheet.data).rowNumber,
    mapping: {}
  }));
  const selected = analyses.filter((sheet) => sheet.mode !== "EXCLUDE");
  const errors = selected.flatMap((sheet) => sheet.errors.map((message) => `${sheet.sheetName}: ${message}`));
  if (!selected.length) errors.push("정식 이관 또는 원본만 보관할 탭을 하나 이상 선택해주세요.");
  const completionDuplicates = [];
  const completionLookup = new Map();
  for (const sheet of sheets) {
    const config = configs.get(sheet.sheet);
    if (config?.mode !== "FORMAL" || !config.selectedCategories?.includes("COMPLETION")) continue;
    const parsed = worksheetRows(sheet.data, config.headerRow);
    for (const sourceRow of parsed.rows) {
      const candidate = candidateFromPayload(sourceRow.payload, config.identityMapping, config.categoryValueMappings?.BASIC || {});
      if (!candidate.name || (!candidate.studentNumber && !candidate.email)) continue;
      const matches = await findIdentityMatches(getPool(), candidate, null);
      const ids = [...new Set(matches.map(({ student }) => Number(student.id)))];
      if (ids.length !== 1) continue;
      const selectedMatch = matches[0];
      if (identityConflicts(selectedMatch.student, candidate, null, null, selectedMatch.matchedBy).critical.length) continue;
      if (candidate.institution && selectedMatch.student.institution_name
        && normalizedName(candidate.institution) !== normalizedName(selectedMatch.student.institution_name)) continue;
      const studentId = ids[0];
      if (!completionLookup.has(studentId)) {
        const [prior] = await getPool().execute(`SELECT pc.level_code,pc.completion_date,p.name AS program_name
          FROM program_completions pc JOIN program_offerings po ON po.id=pc.program_offering_id
          JOIN programs p ON p.id=po.program_id WHERE pc.student_id=? AND pc.status='COMPLETED' ORDER BY pc.id`, [studentId]);
        completionLookup.set(studentId, prior);
      }
      const prior = completionLookup.get(studentId);
      if (prior.length) completionDuplicates.push({ sheet: sheet.sheet, row: sourceRow.rowNumber,
        studentId, name: candidate.name, studentNumber: candidate.studentNumber, previous: prior });
    }
  }
  return {
    valid: errors.length === 0,
    errors,
    completionDuplicates,
    sheets: analyses,
    totals: {
      selectedSheets: selected.length,
      formalSheets: selected.filter((sheet) => sheet.mode === "FORMAL").length,
      rawOnlySheets: selected.filter((sheet) => sheet.mode === "RAW_ONLY").length,
      excludedSheets: analyses.filter((sheet) => sheet.mode === "EXCLUDE").length,
      rows: selected.reduce((sum, sheet) => sum + sheet.rowCount, 0),
      warnings: selected.reduce((sum, sheet) => sum + sheet.warnings.length, 0)
    }
  };
}

async function assertCustomFieldStorage(connection) {
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS value FROM information_schema.tables
      WHERE table_schema = DATABASE()
        AND table_name IN ('custom_field_definitions', 'student_custom_field_values')`
  );
  if (Number(rows[0].value) !== 2) {
    throw Object.assign(
      new Error("사용자 정의 항목 테이블이 없습니다. docs/STUDENT_MANAGEMENT_CUSTOM_FIELDS_MIGRATION.sql을 Workbench에서 먼저 실행해주세요."),
      { statusCode: 409 }
    );
  }
}

async function tableExists(connection, tableName) {
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS value FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name = ?`,
    [tableName]
  );
  return Number(rows[0].value) === 1;
}

function customTypedValue(rawValue, dataType) {
  const raw = rawValue instanceof Date ? rawValue.toISOString() : normalizeText(rawValue);
  if (!raw) return null;
  const result = {
    valueText: null,
    valueNumber: null,
    valueDate: null,
    valueBoolean: null,
    valueJson: null,
    rawValue: raw
  };
  if (dataType === "NUMBER") {
    const numberValue = Number(String(raw).replaceAll(",", ""));
    if (Number.isFinite(numberValue)) result.valueNumber = numberValue;
  } else if (dataType === "DATE") {
    result.valueDate = normalizeDate(raw);
  } else if (dataType === "BOOLEAN") {
    const normalized = normalizeHeader(raw);
    if (["1", "true", "yes", "y", "o", "예", "해당", "완료", "수강", "신청", "제출", "수령"].includes(normalized)) result.valueBoolean = true;
    if (["0", "false", "no", "n", "x", "아니오", "미해당", "미수강", "취소", "미제출", "미수령"].includes(normalized)) result.valueBoolean = false;
  } else if (dataType === "JSON") {
    try { result.valueJson = JSON.stringify(JSON.parse(raw)); } catch { result.valueJson = JSON.stringify(raw); }
  } else {
    result.valueText = raw;
  }
  return result;
}

async function saveCustomFieldValues(connection, studentId, importRowLinkId, payload, customMappings) {
  for (const mapping of customMappings) {
    const typed = customTypedValue(payload[mapping.sourceHeader], mapping.dataType);
    if (!typed) continue;
    const [definitionResult] = await connection.execute(
      `INSERT INTO custom_field_definitions
        (field_key, display_name, data_type, category)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         id = LAST_INSERT_ID(id), display_name = VALUES(display_name),
         data_type = VALUES(data_type), category = VALUES(category), is_active = TRUE`,
      [mapping.fieldKey, mapping.displayName, mapping.dataType, mapping.category]
    );
    const definitionId = Number(definitionResult.insertId);
    await connection.execute(
      `INSERT INTO student_custom_field_values
        (student_id, custom_field_definition_id, source_import_row_link_id,
         value_text, value_number, value_date, value_boolean, value_json, raw_value)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        studentId, definitionId, importRowLinkId, typed.valueText, typed.valueNumber,
        typed.valueDate, typed.valueBoolean, typed.valueJson, typed.rawValue
      ]
    );
  }
}

async function assertImportStorage(connection) {
  const [tableRows] = await connection.execute(
    `SELECT COUNT(*) AS value FROM information_schema.tables
      WHERE table_schema = DATABASE()
        AND table_name IN ('student_phones', 'import_runs')`
  );
  const [columnRows] = await connection.execute(
    `SELECT COUNT(*) AS value FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'import_batches'
        AND column_name IN ('import_run_id', 'data_category')`
  );
  if (Number(tableRows[0].value) !== 2 || Number(columnRows[0].value) !== 2) {
    throw Object.assign(
      new Error("새 이관 구조가 아직 DB에 없습니다. docs/STUDENT_MANAGEMENT_IMPORT_RUNS_AND_PHONES_MIGRATION.sql을 Workbench에서 먼저 실행해주세요."),
      { statusCode: 409 }
    );
  }
}

async function importWorkbook({ buffer, originalName, referenceYear, dataBundleName, importNote, sheetConfigs = [] }) {
  const validation = await validateWorkbook(buffer, sheetConfigs);
  if (!validation.valid) {
    const error = new Error(validation.errors.join(" "));
    error.statusCode = 400;
    throw error;
  }

  const sheets = await loadWorkbook(buffer);
  const configs = configMap(sheetConfigs);
  const fileHash = crypto.createHash("sha256").update(buffer).digest("hex");
  const runUid = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
  const sourceRevision = `run=${runUid}`.slice(0, 255);
  const selectedSheets = validation.sheets.filter((sheet) => sheet.mode !== "EXCLUDE" && sheet.rowCount > 0);
  let importRunId;
  await withTransaction(async (connection) => {
    await assertImportStorage(connection);
    const [result] = await connection.execute(
      `INSERT INTO import_runs
        (run_uid, source_file_id, source_file_name, reference_year, data_bundle_name,
         import_note, status, total_sheets, total_rows)
       VALUES (?, ?, ?, ?, ?, ?, 'RUNNING', ?, ?)`,
      [
        runUid, fileHash, originalName, referenceYear, dataBundleName, importNote || null,
        selectedSheets.length, selectedSheets.reduce((sum, sheet) => sum + sheet.rowCount, 0)
      ]
    );
    importRunId = Number(result.insertId);
  });
  const summary = { runId: importRunId, runUid, batches: [], imported: 0, review: 0, skipped: 0, failed: 0 };

  try {
    const orderedSheets = sheets
      .map((sheet, index) => ({
        sheet, index,
        priority: configs.get(sheet.sheet)?.selectedCategories?.includes("BASIC") ? 0 : 1
      }))
      .sort((left, right) => left.priority - right.priority || left.index - right.index)
      .map((item) => item.sheet);
    for (const sheet of orderedSheets) {
    const config = configs.get(sheet.sheet) || {
      mode: "EXCLUDE", dataCategory: "OTHER", editingCategory: "OTHER",
      selectedCategories: ["OTHER"], headerRow: 1, identityMapping: {},
      categoryMappings: { OTHER: {} }, categoryValueMappings: {}, customMappings: []
    };
    if (config.mode === "EXCLUDE") continue;
    const parsed = worksheetRows(sheet.data, config.headerRow);
    if (!parsed.rows.length) continue;

    const batchSummary = await withTransaction(async (connection) => {
      const storedMappings = [...config.customMappings, ...categoryStoredMappings(config)];
      if (storedMappings.length) await assertCustomFieldStorage(connection);
      const [batchResult] = await connection.execute(
        `INSERT INTO import_batches
          (import_run_id, source_file_id, source_file_name, source_sheet_name, source_revision,
           data_category, status, total_rows, started_at)
         VALUES (?, ?, ?, ?, ?, ?, 'RUNNING', ?, NOW(3))`,
        [
          importRunId, fileHash, originalName, sheet.sheet, sourceRevision,
          encodeCategoryList(config.selectedCategories), parsed.rows.length
        ]
      );
      const batchId = batchResult.insertId;
      const counts = { imported: 0, review: 0, skipped: 0, failed: 0 };

      for (const sourceRow of parsed.rows) {
        const rowJson = JSON.stringify(sourceRow.payload);
        const rowHash = crypto.createHash("sha256").update(rowJson).digest("hex");
        const candidate = candidateFromPayload(
          sourceRow.payload, config.identityMapping, config.categoryValueMappings.BASIC || {}
        );
        let result;
        if (config.mode === "RAW_ONLY") {
          result = { status: "SKIPPED", reason: "원본만 보관하도록 지정된 탭입니다." };
        } else {
          const relations = config.selectedCategories
            .filter((category) => category !== "BASIC")
            .map((category) => relationFromPayload(
              sourceRow.payload,
              config.categoryMappings[category] || {},
              category,
              dataBundleName || sheet.sheet,
              referenceYear,
              config.categoryValueMappings[category] || {}
            ));
          await connection.query("SAVEPOINT import_source_row");
          try {
            result = config.selectedCategories.includes("BASIC")
              ? await upsertStudent(connection, candidate, `${originalName}/${sheet.sheet}`, batchId)
              : await linkExistingStudent(
                connection, candidate, `${originalName}/${sheet.sheet}`, batchId
              );
            if (result.status === "IMPORTED" && result.studentId) {
              result.related = [];
              for (const relation of relations) {
                const related = await importStudentRelatedRecord(
                  connection, result.studentId, relation, batchId, sourceRow.rowNumber
                );
                if (related) result.related.push(related);
              }
            }
            if (result.status !== "IMPORTED") {
              await connection.query("ROLLBACK TO SAVEPOINT import_source_row");
            }
          } catch (error) {
            await connection.query("ROLLBACK TO SAVEPOINT import_source_row");
            result = { status: "FAILED", reason: error.message };
          } finally {
            await connection.query("RELEASE SAVEPOINT import_source_row");
          }
        }

        const statusKey = result.status.toLowerCase();
        counts[statusKey] += 1;
        const linkedStudentId = result.status === "IMPORTED" ? result.studentId : null;
        const [rowLinkResult] = await connection.execute(
          `INSERT INTO import_row_links
            (import_batch_id, source_row_number, source_primary_key, source_row_hash,
             raw_payload, target_entity_type, target_entity_id, migration_status, error_message)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            batchId,
            sourceRow.rowNumber,
            candidate.studentNumber || candidate.email || candidate.name || null,
            rowHash,
            rowJson,
            linkedStudentId ? "students" : null,
            linkedStudentId ? String(linkedStudentId) : null,
            result.status,
            result.reason || null
          ]
        );

        if (result.status === "IMPORTED" && result.studentId && storedMappings.length) {
          await saveCustomFieldValues(
            connection,
            result.studentId,
            rowLinkResult.insertId,
            sourceRow.payload,
            storedMappings
          );
        }

        if (result.status === "REVIEW") {
          await connection.execute(
            `INSERT INTO migration_review_queue (review_type, candidate_payload)
             VALUES ('STUDENT_IDENTITY_CONFLICT', ?)`,
            [JSON.stringify({
              importBatchId: batchId,
              importRunId,
              sourceSheet: sheet.sheet,
              sourceRowNumber: sourceRow.rowNumber,
              candidate,
              dataCategory: encodeCategoryList(config.selectedCategories),
              selectedCategories: config.selectedCategories,
              identityMapping: config.identityMapping,
              categoryMappings: config.categoryMappings,
              relatedRecords: config.selectedCategories
                .filter((category) => category !== "BASIC")
                .map((category) => relationFromPayload(
                  sourceRow.payload,
                  config.categoryMappings[category] || {},
                  category,
                  dataBundleName || sheet.sheet,
                  referenceYear,
                  config.categoryValueMappings[category] || {}
                )),
              customMappings: storedMappings,
              categoryValueMappings: config.categoryValueMappings,
              reason: result.reason,
              conflicts: result.conflicts || [],
              matches: result.matches || []
            })]
          );
        }
      }

      await connection.execute(
        `UPDATE import_batches SET
           status = ?, imported_rows = ?, failed_rows = ?, completed_at = NOW(3)
         WHERE id = ?`,
         [counts.failed ? "FAILED" : "COMPLETED", counts.imported, counts.failed + counts.review, batchId]
      );
      return {
        id: batchId, sheetName: sheet.sheet, dataCategory: encodeCategoryList(config.selectedCategories),
        total: parsed.rows.length, ...counts
      };
    });

    summary.batches.push(batchSummary);
    summary.imported += batchSummary.imported;
    summary.review += batchSummary.review;
    summary.skipped += batchSummary.skipped;
      summary.failed += batchSummary.failed;
    }
  } catch (error) {
    await withTransaction((connection) => connection.execute(
      "UPDATE import_runs SET status = 'FAILED', completed_at = NOW(3) WHERE id = ?",
      [importRunId]
    ));
    throw error;
  }
  await withTransaction((connection) => connection.execute(
    `UPDATE import_runs SET status = ?, imported_rows = ?, failed_rows = ?, completed_at = NOW(3)
      WHERE id = ?`,
    [summary.failed ? "FAILED" : "COMPLETED", summary.imported, summary.failed + summary.review, importRunId]
  ));
  return summary;
}

function parseJsonValue(value) {
  if (value == null) return null;
  if (typeof value === "object") return value;
  return JSON.parse(value);
}

const STUDENT_RESTORE_COLUMNS = [
  "public_id", "institution_id", "department_id", "student_number", "name", "gender_code",
  "birth_date", "major_field_code", "grade_label", "course_years", "admission_month",
  "expected_graduation_month", "academic_status", "primary_phone", "is_external_participant",
  "deleted_at"
];

const EMAIL_RESTORE_COLUMNS = [
  "student_id", "email", "email_normalized", "is_primary", "is_verified", "verified_at",
  "source_system", "valid_from", "valid_to"
];

const PHONE_RESTORE_COLUMNS = [
  "student_id", "phone_number", "phone_normalized", "phone_type", "is_primary",
  "is_verified", "verified_at", "source_system", "valid_from", "valid_to"
];

const APPLICATION_RESTORE_COLUMNS = [
  "application_code", "student_id", "program_offering_id", "application_type", "status",
  "motivation", "ai_experience", "privacy_consented_at", "security_pledged_at",
  "submitted_at", "reviewed_at", "internal_note", "source_payload"
];

const ENROLLMENT_RESTORE_COLUMNS = [
  "student_id", "course_offering_id", "application_id", "status", "progress_percent",
  "attendance_percent", "enrolled_at", "completed_at", "cancelled_at",
  "completion_evidence", "internal_note"
];

const COMPLETION_RESTORE_COLUMNS = [
  "student_id", "program_offering_id", "completion_policy_id", "level_code", "status",
  "completion_date", "course_period_snapshot", "total_hours_snapshot",
  "basis_snapshot", "confirmed_by_admin_id", "confirmed_at", "internal_note"
];

const PROGRAM_RESTORE_COLUMNS = ["code", "name", "program_type", "level_code", "description", "is_active"];
const PROGRAM_OFFERING_RESTORE_COLUMNS = [
  "program_id", "year", "round_code", "display_name", "application_open_at",
  "application_close_at", "operation_start_at", "operation_end_at", "total_hours",
  "capacity", "application_status"
];
const COURSE_RESTORE_COLUMNS = ["code", "name", "normalized_name", "level_code", "course_type", "is_active"];
const COURSE_OFFERING_RESTORE_COLUMNS = [
  "course_id", "program_offering_id", "offering_code", "title_snapshot", "starts_at",
  "ends_at", "total_hours", "completion_progress_percent", "status"
];

async function restoreRecord(connection, table, id, beforeValues, columns) {
  const assignments = columns.map((column) => `\`${column}\` = ?`).join(", ");
  await connection.execute(
    `UPDATE \`${table}\` SET ${assignments} WHERE id = ?`,
    [...columns.map((column) => beforeValues[column] ?? null), id]
  );
}

function comparableValue(value) {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

async function assertRecordUnchanged(connection, table, id, afterValues, columns) {
  const [rows] = await connection.execute(`SELECT * FROM \`${table}\` WHERE id = ? LIMIT 1`, [id]);
  if (!rows.length) {
    throw Object.assign(new Error("이관 후 데이터가 별도로 삭제되어 자동 롤백을 중단했습니다."), { statusCode: 409 });
  }
  const current = rows[0];
  const changed = columns.some((column) => comparableValue(current[column]) !== comparableValue(afterValues?.[column]));
  if (changed) {
    throw Object.assign(new Error("이관 후 관리자가 수정한 데이터가 있어 덮어쓰지 않고 롤백을 중단했습니다."), { statusCode: 409 });
  }
}

async function rollbackImportRun(batchId) {
  return withTransaction(async (connection) => {
    const [selectedRows] = await connection.execute(
      "SELECT * FROM import_batches WHERE id = ? FOR UPDATE",
      [batchId]
    );
    if (!selectedRows.length) throw Object.assign(new Error("이관 기록을 찾을 수 없습니다."), { statusCode: 404 });
    const selected = selectedRows[0];
    if (!String(selected.source_revision || "").includes("run=")) {
      throw Object.assign(new Error("개선 전 이관 기록은 변경 전 값이 없어 자동 롤백할 수 없습니다."), { statusCode: 409 });
    }
    if (selected.status === "ROLLED_BACK") {
      throw Object.assign(new Error("이미 롤백된 이관 파일입니다."), { statusCode: 409 });
    }

    const [batches] = await connection.execute(
      `SELECT id FROM import_batches
        WHERE source_file_id = ? AND source_revision = ? AND status <> 'ROLLED_BACK'
        ORDER BY id DESC FOR UPDATE`,
      [selected.source_file_id, selected.source_revision]
    );
    const batchIds = batches.map((batch) => Number(batch.id));
    if (!batchIds.length) throw Object.assign(new Error("롤백할 탭이 없습니다."), { statusCode: 409 });

    for (const id of batchIds) {
      const [resolvedReviews] = await connection.execute(
        `SELECT id FROM migration_review_queue
          WHERE status = 'RESOLVED'
            AND JSON_UNQUOTE(JSON_EXTRACT(candidate_payload, '$.importBatchId')) = ?
          LIMIT 1`,
        [String(id)]
      );
      if (resolvedReviews.length) {
        throw Object.assign(new Error("관리자가 동일인 충돌을 직접 처리한 이관 파일은 자동 롤백할 수 없습니다."), { statusCode: 409 });
      }
    }

    const [customTableRows] = await connection.execute(
      `SELECT COUNT(*) AS value FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = 'student_custom_field_values'`
    );
    if (Number(customTableRows[0].value) === 1) {
      const customBatchPlaceholders = batchIds.map(() => "?").join(", ");
      await connection.execute(
        `DELETE scfv FROM student_custom_field_values scfv
          JOIN import_row_links irl ON irl.id = scfv.source_import_row_link_id
         WHERE irl.import_batch_id IN (${customBatchPlaceholders})`,
        batchIds
      );
    }

    const actions = batchIds.flatMap((id) => [`IMPORT:${id}:CREATE`, `IMPORT:${id}:UPDATE`]);
    const placeholders = actions.map(() => "?").join(", ");
    const [changes] = await connection.execute(
      `SELECT * FROM audit_logs WHERE action IN (${placeholders}) ORDER BY id DESC`,
      actions
    );
    let restored = 0;
    let removed = 0;
    for (const change of changes) {
      const operation = String(change.action).split(":").pop();
      const entityId = Number(change.entity_id);
      const beforeValues = parseJsonValue(change.before_values);
      const afterValues = parseJsonValue(change.after_values);
      if (change.entity_type === "program_offerings") {
        await assertRecordUnchanged(connection, "program_offerings", entityId, afterValues, PROGRAM_OFFERING_RESTORE_COLUMNS);
        if (operation === "CREATE") {
          const [result] = await connection.execute("DELETE FROM program_offerings WHERE id = ?", [entityId]);
          removed += result.affectedRows;
        } else if (beforeValues) {
          await restoreRecord(connection, "program_offerings", entityId, beforeValues, PROGRAM_OFFERING_RESTORE_COLUMNS);
          restored += 1;
        }
      } else if (change.entity_type === "programs") {
        await assertRecordUnchanged(connection, "programs", entityId, afterValues, PROGRAM_RESTORE_COLUMNS);
        if (operation === "CREATE") {
          const [result] = await connection.execute("DELETE FROM programs WHERE id = ?", [entityId]);
          removed += result.affectedRows;
        } else if (beforeValues) {
          await restoreRecord(connection, "programs", entityId, beforeValues, PROGRAM_RESTORE_COLUMNS);
          restored += 1;
        }
      } else if (change.entity_type === "course_offerings") {
        await assertRecordUnchanged(connection, "course_offerings", entityId, afterValues, COURSE_OFFERING_RESTORE_COLUMNS);
        if (operation === "CREATE") {
          const [result] = await connection.execute("DELETE FROM course_offerings WHERE id = ?", [entityId]);
          removed += result.affectedRows;
        } else if (beforeValues) {
          await restoreRecord(connection, "course_offerings", entityId, beforeValues, COURSE_OFFERING_RESTORE_COLUMNS);
          restored += 1;
        }
      } else if (change.entity_type === "courses") {
        await assertRecordUnchanged(connection, "courses", entityId, afterValues, COURSE_RESTORE_COLUMNS);
        if (operation === "CREATE") {
          const [result] = await connection.execute("DELETE FROM courses WHERE id = ?", [entityId]);
          removed += result.affectedRows;
        } else if (beforeValues) {
          await restoreRecord(connection, "courses", entityId, beforeValues, COURSE_RESTORE_COLUMNS);
          restored += 1;
        }
      } else if (change.entity_type === "applications") {
        await assertRecordUnchanged(connection, "applications", entityId, afterValues, APPLICATION_RESTORE_COLUMNS);
        if (operation === "CREATE") {
          const [result] = await connection.execute("DELETE FROM applications WHERE id = ?", [entityId]);
          removed += result.affectedRows;
        } else if (beforeValues) {
          await restoreRecord(connection, "applications", entityId, beforeValues, APPLICATION_RESTORE_COLUMNS);
          restored += 1;
        }
      } else if (change.entity_type === "enrollments") {
        await assertRecordUnchanged(connection, "enrollments", entityId, afterValues, ENROLLMENT_RESTORE_COLUMNS);
        if (operation === "CREATE") {
          const [result] = await connection.execute("DELETE FROM enrollments WHERE id = ?", [entityId]);
          removed += result.affectedRows;
        } else if (beforeValues) {
          await restoreRecord(connection, "enrollments", entityId, beforeValues, ENROLLMENT_RESTORE_COLUMNS);
          restored += 1;
        }
      } else if (change.entity_type === "program_completions") {
        await assertRecordUnchanged(connection, "program_completions", entityId, afterValues, COMPLETION_RESTORE_COLUMNS);
        if (operation === "CREATE") {
          const [result] = await connection.execute("DELETE FROM program_completions WHERE id = ?", [entityId]);
          removed += result.affectedRows;
        } else if (beforeValues) {
          await restoreRecord(connection, "program_completions", entityId, beforeValues, COMPLETION_RESTORE_COLUMNS);
          restored += 1;
        }
      } else if (change.entity_type === "student_phones") {
        await assertRecordUnchanged(connection, "student_phones", entityId, afterValues, PHONE_RESTORE_COLUMNS);
        if (operation === "CREATE") {
          const [result] = await connection.execute("DELETE FROM student_phones WHERE id = ?", [entityId]);
          removed += result.affectedRows;
        } else if (beforeValues) {
          await restoreRecord(connection, "student_phones", entityId, beforeValues, PHONE_RESTORE_COLUMNS);
          restored += 1;
        }
      } else if (change.entity_type === "student_emails") {
        await assertRecordUnchanged(connection, "student_emails", entityId, afterValues, EMAIL_RESTORE_COLUMNS);
        if (operation === "CREATE") {
          const [result] = await connection.execute("DELETE FROM student_emails WHERE id = ?", [entityId]);
          removed += result.affectedRows;
        } else if (beforeValues) {
          await restoreRecord(connection, "student_emails", entityId, beforeValues, EMAIL_RESTORE_COLUMNS);
          restored += 1;
        }
      } else if (change.entity_type === "students") {
        await assertRecordUnchanged(connection, "students", entityId, afterValues, STUDENT_RESTORE_COLUMNS);
        if (operation === "CREATE") {
          try {
            const [result] = await connection.execute("DELETE FROM students WHERE id = ?", [entityId]);
            removed += result.affectedRows;
          } catch (error) {
            if (error.code === "ER_ROW_IS_REFERENCED_2") {
              throw Object.assign(new Error("이관 후 연결된 신청·수강 기록이 생긴 학생이 있어 롤백을 중단했습니다."), { statusCode: 409 });
            }
            throw error;
          }
        } else if (beforeValues) {
          await restoreRecord(connection, "students", entityId, beforeValues, STUDENT_RESTORE_COLUMNS);
          restored += 1;
        }
      }
    }

    for (const id of batchIds) {
      await connection.execute(
        `UPDATE migration_review_queue
            SET status = 'IGNORED', resolution = ?, reviewed_at = NOW(3)
          WHERE status = 'OPEN'
            AND JSON_UNQUOTE(JSON_EXTRACT(candidate_payload, '$.importBatchId')) = ?`,
        [JSON.stringify({ note: "원본 파일 전체 롤백" }), String(id)]
      );
    }

    const batchPlaceholders = batchIds.map(() => "?").join(", ");
    await connection.execute(
      `UPDATE import_batches SET status = 'ROLLED_BACK', completed_at = NOW(3)
        WHERE id IN (${batchPlaceholders})`,
      batchIds
    );
    if (selected.import_run_id) {
      await connection.execute(
        "UPDATE import_runs SET status = 'ROLLED_BACK', completed_at = NOW(3) WHERE id = ?",
        [selected.import_run_id]
      );
    }
    await connection.execute(
      `INSERT INTO audit_logs
        (actor_type, action, entity_type, entity_id, before_values, after_values)
       VALUES ('ADMIN', 'ROLLBACK_IMPORT', 'import_runs', ?, ?, ?)`,
      [
        selected.source_revision,
        JSON.stringify({ batchIds }),
        JSON.stringify({ restored, removed, rolledBackAt: new Date().toISOString() })
      ]
    );
    return { batchIds, restored, removed };
  });
}

async function rollbackImportUploadRun(importRunId) {
  const pool = getPool();
  const [runs] = await pool.execute(
    "SELECT id, status FROM import_runs WHERE id = ? LIMIT 1",
    [importRunId]
  );
  if (!runs.length) throw Object.assign(new Error("업로드 실행 기록을 찾을 수 없습니다."), { statusCode: 404 });
  if (runs[0].status === "ROLLED_BACK") {
    throw Object.assign(new Error("이미 롤백된 업로드입니다."), { statusCode: 409 });
  }
  const [batches] = await pool.execute(
    "SELECT id FROM import_batches WHERE import_run_id = ? AND status <> 'ROLLED_BACK' ORDER BY id LIMIT 1",
    [importRunId]
  );
  if (!batches.length) throw Object.assign(new Error("롤백할 탭 이관 기록이 없습니다."), { statusCode: 409 });
  const result = await rollbackImportRun(Number(batches[0].id));
  return { ...result, importRunId };
}

async function repairResolvedIdentityReviewRelations() {
  const pool = getPool();
  const [reviews] = await pool.execute(
    `SELECT id, candidate_payload, resolution
       FROM migration_review_queue
      WHERE review_type = 'STUDENT_IDENTITY_CONFLICT' AND status = 'RESOLVED'
      ORDER BY id`
  );
  const summary = { total: reviews.length, repaired: 0, reused: 0, skipped: 0, mergedStudents: 0, failed: 0, errors: [] };
  for (const review of reviews) {
    try {
      const result = await withTransaction(async (connection) => {
        const payload = typeof review.candidate_payload === "object"
          ? review.candidate_payload
          : JSON.parse(review.candidate_payload);
        const resolution = typeof review.resolution === "object"
          ? review.resolution
          : JSON.parse(review.resolution || "{}");
        const studentId = Number(resolution.studentId);
        if (!studentId || !payload.importBatchId || !payload.sourceRowNumber) return null;
        let mergedStudents = 0;
        if (resolution.decision === "MERGE") {
          const duplicateIds = await duplicateStudentIdsForMerge(connection, payload, studentId);
          for (const duplicateId of duplicateIds) {
            if (await mergeStudentMasterRecord(connection, duplicateId, studentId)) mergedStudents += 1;
          }
        }
        const [rows] = await connection.execute(
          `SELECT id, raw_payload FROM import_row_links
            WHERE import_batch_id = ? AND source_row_number = ?
              AND target_entity_type = 'students' AND target_entity_id = ?
            LIMIT 1`,
          [Number(payload.importBatchId), Number(payload.sourceRowNumber), String(studentId)]
        );
        if (!rows.length) return { related: null, mergedStudents };
        const relations = await relatedRecordsForResolvedReview(connection, payload, rows[0]);
        const related = [];
        for (const relation of relations) {
          const imported = await importStudentRelatedRecord(
            connection,
            studentId,
            relation,
            Number(payload.importBatchId),
            Number(payload.sourceRowNumber)
          );
          if (imported) related.push(imported);
        }
        return { related, mergedStudents };
      });
      if (!result) summary.skipped += 1;
      else {
        summary.mergedStudents += Number(result.mergedStudents || 0);
        if (!result.related?.length) summary.skipped += 1;
        else {
          summary.reused += result.related.filter((item) => item.reused).length;
          summary.repaired += result.related.filter((item) => !item.reused).length;
        }
      }
    } catch (error) {
      summary.failed += 1;
      summary.errors.push({ reviewId: review.id, message: error.message });
    }
  }
  return summary;
}

module.exports = {
  TARGET_FIELDS,
  previewWorkbook,
  validateWorkbook,
  importWorkbook,
  rollbackImportRun,
  rollbackImportUploadRun,
  resolveStudentIdentityReview,
  repairResolvedIdentityReviewRelations
};
