const state = {
  currentPage: "dashboard",
  studentPage: 1,
  studentLimit: 30,
  studentSearch: "",
  studentFilters: [],
  studentFilterLogic: "AND",
  studentFilterLogicDraft: "AND",
  studentFilterDraft: [],
  studentFilterFields: [],
  studentTrash: false,
  selectedStudentIds: new Set(),
  importFile: null,
  importSheets: [],
  importValidated: false,
  reviews: [],
  currentStudentDetails: null
};

const IMPORT_MAPPING_FIELDS = [
  ["name", "성명", true], ["studentNumber", "학번", false], ["email", "이메일", false],
  ["phone", "전화번호", false], ["institution", "대학명", false], ["department", "학과", false],
  ["gender", "성별", false], ["birthDate", "생년월일", false], ["grade", "학년", false],
  ["courseYears", "수업연한", false], ["admissionMonth", "입학연월", false],
  ["graduationMonth", "졸업예정연월", false]
];

const STUDENT_LINK_MAPPING_FIELDS = [
  ["name", "성명", true], ["studentNumber", "학번", false], ["email", "이메일", false]
];

const RELATED_IMPORT_MAPPING_FIELDS = {
  APPLICATION: [
    ["programName", "프로그램명", false], ["offeringName", "운영 과정명", false],
    ["applicationCode", "접수번호", false], ["applicationStatus", "신청 상태", false],
    ["applicationType", "신청 유형", false], ["submittedAt", "접수일시", false],
    ["teamName", "팀명", false], ["teamRole", "팀 역할", false],
    ["ideaTopic", "신청 주제·아이디어", false], ["applicationNote", "신청 메모", false]
  ],
  LEARNING: [
    ["programName", "교육프로그램명", false], ["courseName", "과목명", false],
    ["enrollmentStatus", "수강 상태", false], ["levelCode", "단계", false],
    ["startsAt", "시작일", false], ["endsAt", "종료일", false],
    ["totalHours", "교육시간", false], ["progressPercent", "진도율", false],
    ["attendancePercent", "출석률", false], ["instructorName", "강사·교수명", false],
    ["deliveryMethod", "교육 방식", false], ["educationLocation", "교육 장소", false]
  ],
  COMPLETION: [
    ["programName", "프로그램명", false], ["offeringName", "운영 과정명", false],
    ["levelCode", "이수 단계", false],
    ["completionStatus", "이수 상태", false], ["completionDate", "이수일", false],
    ["coursePeriod", "교육기간", false], ["totalHours", "교육시간", false],
    ["certificateNumber", "이수증 번호", false], ["certificateIssueDate", "이수증 발급일", false]
  ],
  ACTIVITY: [
    ["activityType", "활동 유형", false], ["activityTitle", "특강·행사·세미나·대회명", false],
    ["activityOrganizer", "주관기관", false], ["activityDate", "참여일자", false],
    ["activityEndDate", "종료일자", false], ["activityLocation", "장소", false],
    ["activityHours", "참여시간", false], ["participationStatus", "참여 상태", false],
    ["activityAttendancePercent", "참여·출석률", false], ["activityResult", "참여 결과", false],
    ["activityEvidenceStatus", "증빙 제출 여부", false], ["activityPoints", "부여 마일리지", false]
  ],
  BENEFIT: [
    ["mileagePoints", "마일리지 점수", false], ["mileageStatus", "마일리지 상태", false],
    ["mileageDate", "마일리지 발생일", false], ["mileageDescription", "마일리지 사유", false],
    ["scholarshipEligibility", "장학금 대상 여부", false], ["scholarshipRound", "장학금 차수·학기", false],
    ["scholarshipAmount", "장학금 산정액", false], ["scholarshipPaidTotal", "현재까지 지급된 장학금", false],
    ["scholarshipReceiptStatus", "장학금 수령 여부", false], ["scholarshipPaymentDate", "장학금 지급일", false]
  ],
  AI_SERVICE: [
    ["aiServiceName", "신청 AI", false], ["aiRequestEmail", "신청 이메일", false],
    ["aiRequestStatus", "신청·등록 상태", false], ["aiRequestedAt", "신청일", false],
    ["aiRegisteredAt", "등록일", false], ["aiExpirationDate", "이용 종료일", false],
    ["aiProgramName", "관련 프로그램명", false]
  ],
  DOCUMENT: [
    ["privacyConsentStatus", "개인정보동의서 제출 여부", false], ["privacyConsentDate", "개인정보동의서 제출일", false],
    ["activityPlanStatus", "활동계획서 제출 여부", false], ["activityPlanDate", "활동계획서 제출일", false],
    ["resultReportStatus", "결과보고서 제출 여부", false], ["resultReportDate", "결과보고서 제출일", false],
    ["securityPledgeStatus", "보안서약서 제출 여부", false], ["securityPledgeDate", "보안서약서 제출일", false],
    ["bankbookCopyStatus", "통장사본 제출 여부", false], ["bankbookCopyDate", "통장사본 제출일", false],
    ["otherDocumentName", "기타 서류명", false], ["otherDocumentStatus", "기타 서류 제출 여부", false],
    ["otherDocumentDate", "기타 서류 제출일", false]
  ],
  OUTCOME: [
    ["employmentTargetStatus", "취업 대상 여부", false], ["outcomeType", "진로 구분", false],
    ["employmentStatus", "취업 상태", false], ["organizationName", "취업·진학 기관명", false],
    ["organizationType", "취업기관 유형", false], ["partnerCompanyEmployment", "참여기업 취업 여부", false],
    ["employmentDate", "취업·진학 시기", false], ["region", "지역", false],
    ["jobTitle", "직무·직종", false], ["employmentType", "고용 형태", false],
    ["startupStatus", "창업 여부", false], ["furtherStudyInstitution", "진학 학교·과정", false]
  ],
  OTHER: [
    ["otherRecordName", "정보 항목명", false], ["otherRecordValue", "정보 값", false],
    ["otherRecordDate", "기준일", false], ["otherRecordNote", "메모", false]
  ]
};

const IMPORT_FIELD_HELP = {
  name: ["학생의 성명", "김철수"],
  studentNumber: ["학교에서 부여한 학번", "202612345"],
  email: ["학생에게 연락하거나 본인을 확인할 이메일", "student@jbnu.ac.kr"],
  phone: ["학생 연락처", "01012345678"],
  institution: ["학생이 소속된 대학·기관", "전북대학교"],
  department: ["학생이 소속된 학과·전공", "기계시스템공학부"],
  gender: ["학생의 성별", "남성, 여성"],
  birthDate: ["학생의 생년월일", "2003-05-12"],
  grade: ["현재 학년", "3학년"],
  courseYears: ["해당 학과의 정규 수업연한", "4"],
  admissionMonth: ["입학한 연월", "2023-03"],
  graduationMonth: ["졸업 또는 졸업 예정 연월", "2027-02"],

  programName: ["여러 과목·활동을 묶는 상위 프로그램명", "방산AI부트캠프사업단 중급프로그램"],
  offeringName: ["연도·회차가 구분되는 실제 운영 과정명", "2026 중급프로그램 1차"],
  applicationCode: ["신청 건을 구분하는 접수번호", "APP-2026-001"],
  applicationStatus: ["신청 건의 현재 처리 상태", "신청, 승인, 취소"],
  applicationType: ["개인·팀·팀 매칭 등 신청 방식", "개인, 팀"],
  submittedAt: ["신청서를 제출한 날짜와 시간", "2026-09-28 14:30"],
  teamName: ["경진대회 등에 신청한 팀 이름", "무궁팀"],
  teamRole: ["팀 안에서의 역할", "대표, 팀원"],
  ideaTopic: ["신청한 주제나 아이디어 제목", "AI 기반 정비지원 시스템"],
  applicationNote: ["신청 건과 관련된 비고·관리 메모", "서류 보완 완료"],

  courseName: ["학생이 실제 수강한 개별 과목명", "국방사업관리사"],
  enrollmentStatus: ["과목의 신청·수강·완료 상태", "신청, 수강 중, 완료, 미이수"],
  levelCode: ["과목 또는 과정의 난이도 단계", "초급, 중급, 고급"],
  startsAt: ["교육을 시작한 날짜", "2026-06-29"],
  endsAt: ["교육이 종료된 날짜", "2026-07-17"],
  totalHours: ["전체 교육시간을 숫자로 입력", "40"],
  progressPercent: ["학습 진도율이며 0~100 숫자를 사용", "85"],
  attendancePercent: ["출석률이며 0~100 숫자를 사용", "90"],
  instructorName: ["교육을 담당한 강사·교수 성명", "홍길동"],
  deliveryMethod: ["교육이 진행된 방식", "대면, 온라인, 혼합"],
  educationLocation: ["교육이 진행된 장소", "공과대학 8호관"],

  completionStatus: ["과정 이수 판정 결과", "이수, 미이수, 대기"],
  completionDate: ["과정 이수를 확정한 날짜", "2026-08-31"],
  coursePeriod: ["증명서 등에 표시할 전체 교육기간", "2026.06.29. ~ 07.17."],
  certificateNumber: ["발급된 이수증의 고유 번호", "2026-중-0001"],
  certificateIssueDate: ["이수증을 발급한 날짜", "2026-09-02"],

  activityType: ["활동의 종류", "특강, 견학, 세미나, 대회"],
  activityTitle: ["참여한 활동·행사의 공식 명칭", "방산기업 현장견학"],
  activityOrganizer: ["활동을 주관하거나 운영한 기관", "방산AI부트캠프사업단"],
  activityDate: ["활동에 참여한 날짜", "2026-09-10"],
  activityEndDate: ["여러 날 진행된 활동의 종료일", "2026-09-11"],
  activityLocation: ["활동이 진행된 장소", "한화에어로스페이스"],
  activityHours: ["활동 참여시간을 숫자로 입력", "4"],
  participationStatus: ["활동의 신청·참여·완료 상태", "참여, 불참, 완료"],
  activityAttendancePercent: ["활동 참여율·출석률이며 0~100 숫자를 사용", "100"],
  activityResult: ["수료·수상 등 활동 결과", "수료, 우수상"],
  activityEvidenceStatus: ["사진·확인서 등 증빙 제출 여부", "제출, 미제출"],
  activityPoints: ["해당 활동으로 부여한 마일리지", "10"],

  mileagePoints: ["해당 행에서 발생한 마일리지 증감 점수", "10, -5"],
  mileageStatus: ["마일리지의 승인·대기·취소 상태", "승인, 대기, 취소"],
  mileageDate: ["마일리지가 발생한 날짜", "2026-09-28"],
  mileageDescription: ["마일리지를 부여하거나 차감한 사유", "특강 참여"],
  scholarshipEligibility: ["장학금 지급 대상 판정 결과", "대상, 비대상"],
  scholarshipRound: ["장학금이 속한 차수 또는 학기", "2026-1학기, 2차"],
  scholarshipAmount: ["이번 차수에 산정한 장학금 금액", "1500000"],
  scholarshipPaidTotal: ["현재까지 실제 지급한 장학금 누적액", "2500000"],
  scholarshipReceiptStatus: ["장학금의 실제 지급·수령 상태", "지급, 미지급"],
  scholarshipPaymentDate: ["장학금을 실제 지급한 날짜", "2026-09-30"],

  aiServiceName: ["학생이 신청한 생성형 AI 서비스", "ChatGPT, Claude"],
  aiRequestEmail: ["AI 서비스 등록에 사용할 이메일", "student@jbnu.ac.kr"],
  aiRequestStatus: ["AI 서비스 신청·초대·등록 상태", "신청, 초대, 등록"],
  aiRequestedAt: ["AI 서비스를 신청한 날짜", "2026-09-01"],
  aiRegisteredAt: ["AI 서비스 계정 등록을 완료한 날짜", "2026-09-03"],
  aiExpirationDate: ["AI 서비스 지원이 종료되는 날짜", "2026-12-31"],
  aiProgramName: ["AI 서비스를 지원받은 관련 교육프로그램", "바이브코딩 입문"],

  privacyConsentStatus: ["개인정보 수집·이용 동의서 제출 여부", "제출, 미제출"],
  privacyConsentDate: ["개인정보동의서를 제출한 날짜", "2026-09-01"],
  activityPlanStatus: ["활동계획서 제출 여부", "제출, 미제출"],
  activityPlanDate: ["활동계획서를 제출한 날짜", "2026-09-02"],
  resultReportStatus: ["결과보고서 제출 여부", "제출, 미제출"],
  resultReportDate: ["결과보고서를 제출한 날짜", "2026-10-31"],
  securityPledgeStatus: ["보안서약서 제출 여부", "제출, 미제출"],
  securityPledgeDate: ["보안서약서를 제출한 날짜", "2026-09-01"],
  bankbookCopyStatus: ["통장사본 제출 여부", "제출, 미제출"],
  bankbookCopyDate: ["통장사본을 제출한 날짜", "2026-09-20"],
  otherDocumentName: ["정해진 항목 외에 관리할 서류명", "재학증명서"],
  otherDocumentStatus: ["기타 서류의 제출 여부", "제출, 미제출"],
  otherDocumentDate: ["기타 서류를 제출한 날짜", "2026-09-20"],

  employmentTargetStatus: ["취업 성과 조사 대상 여부", "대상, 비대상"],
  outcomeType: ["학생의 진로 유형", "취업, 창업, 진학"],
  employmentStatus: ["현재 취업 진행·확정 상태", "구직 중, 취업 확정"],
  organizationName: ["취업하거나 진학한 기관의 명칭", "한화시스템"],
  organizationType: ["취업기관의 유형", "참여기업, 대기업, 중소기업, 공공기관"],
  partnerCompanyEmployment: ["사업 참여기업 취업 여부", "Y, N"],
  employmentDate: ["취업·창업·진학이 확정된 시기", "2026-09"],
  region: ["취업·진학 기관의 소재 지역", "전북, 수도권"],
  jobTitle: ["취업한 직무 또는 직종", "AI 개발, 품질관리"],
  employmentType: ["고용 계약 형태", "정규직, 계약직, 인턴"],
  startupStatus: ["창업 여부 또는 진행 상태", "창업, 준비 중, 해당 없음"],
  furtherStudyInstitution: ["진학한 학교·대학원·과정", "전북대학교 대학원"],

  otherRecordName: ["다른 분류에 해당하지 않는 정보의 항목명", "오픈채팅방 참여 여부"],
  otherRecordValue: ["해당 정보 항목의 실제 값", "참여"],
  otherRecordDate: ["정보를 확인하거나 적용한 기준일", "2026-09-28"],
  otherRecordNote: ["해당 정보에 관한 추가 설명", "담당자 확인 완료"]
};

const CATEGORY_IMPORT_HELP = {
  BASIC: "학생 명부에 저장할 기본정보 열을 연결합니다.",
  APPLICATION: "프로그램·경진대회 신청 당시의 접수 정보를 연결합니다.",
  LEARNING: "학생이 실제로 수강한 개별 과목과 수강 상태를 연결합니다.",
  COMPLETION: "초급·중급·고급 과정의 이수 판정과 이수증 정보를 연결합니다.",
  ACTIVITY: "특강·견학·세미나·대회 등 비교과 활동 참여 정보를 연결합니다.",
  BENEFIT: "마일리지 발생 내역과 장학금 산정·지급 정보를 연결합니다.",
  AI_SERVICE: "생성형 AI 서비스의 신청·등록·이용 정보를 연결합니다.",
  DOCUMENT: "개인정보동의서·계획서·보고서 등 서류 제출 정보를 연결합니다.",
  OUTCOME: "취업·창업·진학 등 학생의 진로 성과 정보를 연결합니다.",
  OTHER: "다른 분류에 해당하지 않는 관리 정보를 연결합니다."
};

const DATA_CATEGORIES = [
  ["BASIC", "학생 기본정보"], ["APPLICATION", "신청·접수"],
  ["LEARNING", "교육·수강"], ["COMPLETION", "이수·이수증"],
  ["ACTIVITY", "활동·행사"], ["BENEFIT", "장학금·마일리지"],
  ["AI_SERVICE", "AI 서비스"], ["DOCUMENT", "동의·제출서류"],
  ["OUTCOME", "진로·성과"], ["OTHER", "기타"]
];

const CATEGORY_LABELS = Object.fromEntries(DATA_CATEGORIES);
const CATEGORY_FROM_SHORT_CODE = {
  B: "BASIC", A: "APPLICATION", L: "LEARNING", C: "COMPLETION", T: "ACTIVITY",
  F: "BENEFIT", I: "AI_SERVICE", D: "DOCUMENT", O: "OUTCOME", X: "OTHER"
};

function decodeCategoryCodes(value) {
  const values = Array.isArray(value) ? value : [value];
  const result = [];
  for (const item of values) {
    const raw = String(item || "").trim();
    if (!raw) continue;
    if (raw.startsWith("MULTI:")) {
      for (const shortCode of raw.slice(6).split(",")) {
        if (CATEGORY_FROM_SHORT_CODE[shortCode]) result.push(CATEGORY_FROM_SHORT_CODE[shortCode]);
      }
    } else {
      result.push(canonicalCategory(raw));
    }
  }
  return [...new Set(result)];
}

function canonicalCategory(value) {
  const raw = String(value || "").trim();
  if (CATEGORY_LABELS[raw]) return raw;
  const normalized = raw.toLowerCase().replace(/[\s_·ㆍ,./\\()\[\]{}-]+/g, "");
  if (["studentbasic", "basic", "학생기본정보", "기본정보"].includes(normalized)) return "BASIC";
  if (["aiservice", "ai서비스"].includes(normalized) || /llm|chatgpt|claude|ai서비스|구독ai/.test(normalized)) return "AI_SERVICE";
  if (["document", "동의제출서류"].includes(normalized) || /동의|서류|제출|보안서약|개인정보/.test(normalized)) return "DOCUMENT";
  if (["mileage", "scholarship", "benefit", "장학금마일리지"].includes(normalized) || /장학|마일리지|지원금/.test(normalized)) return "BENEFIT";
  if (["completion", "certificate", "이수이수증"].includes(normalized) || /이수|수료|증명서/.test(normalized)) return "COMPLETION";
  if (["activity", "활동행사"].includes(normalized) || /견학|특강|세미나|행사|활동/.test(normalized)) return "ACTIVITY";
  if (["outcome", "careeroutcomes", "진로성과"].includes(normalized) || /진로|취업|창업|성과/.test(normalized)) return "OUTCOME";
  if (["enrollment", "learning", "교육수강", "수강과목"].includes(normalized) || /수강|과목|교육/.test(normalized)) return "LEARNING";
  if (["programapplication", "contestteam", "contestmember", "contestindividual", "application", "신청접수", "프로그램신청"].includes(normalized) || /경진|대회|신청|접수/.test(normalized)) return "APPLICATION";
  return "OTHER";
}

function categoryLabel(value) {
  return CATEGORY_LABELS[canonicalCategory(value)];
}

const PAGE_TITLES = {
  dashboard: "대시보드",
  students: "학생 관리",
  benefits: "장학금·마일리지",
  portal: "홈페이지 연동",
  imports: "Google Sheet 이관",
  reviews: "충돌 검토",
  database: "DB 구조",
  data: "데이터 관리"
};

const STATUS_LABELS = {
  APPLIED: "신청", REGISTERED: "등록", ONGOING: "수강 중", COMPLETED: "완료",
  NOT_COMPLETED: "미이수", CANCELLED: "취소", BASIC: "초급", INTERMEDIATE: "중급",
  ADVANCED: "고급", SUBMITTED: "제출", UNDER_REVIEW: "검토 중", RECEIVED: "접수", APPROVED: "승인",
  REJECTED: "반려", PAID: "지급", OPEN: "검토 필요", RESOLVED: "처리 완료",
  IGNORED: "제외", FAILED: "실패", PENDING: "대기", RUNNING: "처리 중",
  ROLLED_BACK: "롤백 완료", FORMAL: "정식 이관", RAW_ONLY: "원본만 보관", EXCLUDE: "제외",
  MOBILE: "휴대전화", HOME: "자택", WORK: "업무", UNKNOWN: "미분류",
  INDIVIDUAL: "개인", TEAM: "팀", TEAM_MATCHING: "팀 매칭",
  EDUCATION: "교육프로그램", CONTEST: "경진대회"
};

function $(selector) { return document.querySelector(selector); }
function $all(selector) { return [...document.querySelectorAll(selector)]; }

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function number(value) {
  return new Intl.NumberFormat("ko-KR").format(Number(value || 0));
}

function completionMark(value) {
  return Number(value || 0) > 0 ? "○" : "-";
}

function statusLabel(value) {
  return STATUS_LABELS[value] || value || "-";
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.remove("hidden");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.add("hidden"), 3500);
}

async function api(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && url !== "/api/login") showLogin();
    throw new Error(data.error || `요청 실패 (${response.status})`);
  }
  return data;
}

function showLogin() {
  $("#appView").classList.add("hidden");
  $("#loginView").classList.remove("hidden");
}

function showApp() {
  $("#loginView").classList.add("hidden");
  $("#appView").classList.remove("hidden");
  navigate("dashboard");
}

async function checkSetup() {
  const setup = await api("/api/setup-status");
  const issues = [];
  if (!setup.adminPasswordConfigured) issues.push("ADMIN_PASSWORD 미설정");
  if (!setup.databaseUserConfigured) issues.push("DB_USER 미설정");
  if (!setup.databasePasswordConfigured) issues.push("DB_PASSWORD 미설정");
  if (!setup.databaseConnected) issues.push(`DB 연결 실패: ${setup.databaseError}`);
  if (issues.length) {
    const hint = $("#setupHint");
    hint.innerHTML = `<strong>설정 확인 필요</strong><br>${issues.map(escapeHtml).join("<br>")}<br>.env 파일을 확인한 뒤 프로그램을 다시 실행하세요.`;
    hint.classList.remove("hidden");
  }
}

async function navigate(page) {
  state.currentPage = page;
  $all(".page").forEach((element) => element.classList.toggle("active", element.id === `page-${page}`));
  $all(".nav-item").forEach((element) => element.classList.toggle("active", element.dataset.page === page));
  $("#pageTitle").textContent = PAGE_TITLES[page];
  try {
    if (page === "dashboard") await loadDashboard();
    if (page === "students") await loadStudents();
    if (page === "benefits") await window.Benefits.loadOverview();
    if (page === "portal") await window.Portal.load();
    if (page === "imports") await loadImports();
    if (page === "reviews") await loadReviews();
    if (page === "database") await loadDatabaseSummary();
    if (page === "data") await loadDataManagement();
  } catch (error) {
    showToast(error.message);
  }
}

function renderMiniStats(element, rows, emptyText = "아직 데이터가 없습니다.") {
  if (!rows.length) {
    element.innerHTML = `<div class="empty-state">${escapeHtml(emptyText)}</div>`;
    return;
  }
  element.innerHTML = rows.map((item) => `
    <div class="mini-stat"><span>${escapeHtml(statusLabel(item.label))}</span><strong>${number(item.value)}</strong></div>
  `).join("");
}

function renderImports(element, rows, { allowRollback = false } = {}) {
  if (!rows.length) {
    element.innerHTML = '<div class="empty-state">이관 기록이 없습니다.</div>';
    return;
  }
  element.innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>파일</th><th>탭</th><th>상태</th><th>전체</th><th>반영</th><th>검토·실패</th><th>일시</th>${allowRollback ? "<th></th>" : ""}</tr></thead>
    <tbody>${rows.map((row) => `<tr>
      <td>${escapeHtml(row.source_file_name)}</td><td>${escapeHtml(row.source_sheet_name)}</td>
      <td><span class="status-chip ${String(row.status).toLowerCase()}">${escapeHtml(statusLabel(row.status))}</span></td>
      <td>${number(row.total_rows)}</td><td>${number(row.imported_rows)}</td><td>${number(row.failed_rows)}</td>
      <td>${escapeHtml(row.created_at || "-")}</td>
      ${allowRollback ? `<td>${Number(row.rollback_available) ? `<button class="row-action" data-rollback-import="${row.id}">파일 전체 롤백</button>` : (row.status === "ROLLED_BACK" ? "롤백 완료" : "-")}</td>` : ""}
    </tr>`).join("")}</tbody></table></div>`;
}

function renderImportRuns(element, rows) {
  if (!rows.length) {
    element.innerHTML = '<div class="empty-state">업로드 실행 이력이 없습니다.</div>';
    return;
  }
  element.innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>기준연도·묶음명</th><th>원본 파일</th><th>이관 분류</th><th>상태</th><th>탭</th><th>전체</th><th>반영</th><th>검토·실패</th><th>일시</th><th></th></tr></thead>
    <tbody>${rows.map((row) => {
      const categories = [...new Set(
        String(row.data_categories || "").split("|").flatMap(decodeCategoryCodes).map(categoryLabel)
      )].join(", ") || "-";
      return `<tr>
        <td><strong>${escapeHtml(row.reference_year || "-")} · ${escapeHtml(row.data_bundle_name || "-")}</strong>${row.import_note ? `<br><span class="muted">${escapeHtml(row.import_note)}</span>` : ""}</td>
        <td>${escapeHtml(row.source_file_name)}</td><td>${escapeHtml(categories)}</td>
        <td><span class="status-chip ${String(row.status).toLowerCase()}">${escapeHtml(statusLabel(row.status))}</span></td>
        <td>${number(row.total_sheets)}</td><td>${number(row.total_rows)}</td><td>${number(row.imported_rows)}</td><td>${number(row.failed_rows)}</td>
        <td>${escapeHtml(row.created_at || "-")}</td>
        <td>${Number(row.rollback_available) ? `<button class="row-action" data-rollback-run="${row.id}">업로드 전체 롤백</button>` : (row.status === "ROLLED_BACK" ? "롤백 완료" : "-")}</td>
      </tr>`;
    }).join("")}</tbody></table></div>`;
}

async function loadDashboard() {
  const data = await api("/api/dashboard");
  const metrics = [
    ["등록 학생", data.metrics.students, "활성 학생 마스터"],
    ["승인 마일리지", data.metrics.mileage, "전체 누적 점수"],
    ["검토 필요", data.metrics.openReviews, "자동 병합 보류"],
    ["장학금 신청", data.metrics.scholarships, "전체 회차 누적"]
  ];
  $("#metricCards").innerHTML = metrics.map(([label, value, note]) => `
    <article class="metric-card"><span>${label}</span><strong>${number(value)}</strong><small>${note}</small></article>
  `).join("");

  const max = Math.max(...data.institutions.map((item) => Number(item.value)), 1);
  $("#institutionChart").classList.toggle("empty-state", !data.institutions.length);
  $("#institutionChart").innerHTML = data.institutions.length ? data.institutions.map((item) => `
    <div class="bar-row"><span>${escapeHtml(item.label)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.max(4, Number(item.value) / max * 100)}%"></div></div><strong class="bar-value">${number(item.value)}</strong></div>
  `).join("") : "아직 등록된 학생이 없습니다.";
  renderMiniStats($("#completionChart"), data.completions);
  renderMiniStats($("#enrollmentChart"), data.enrollments);
  renderImports($("#recentImports"), data.recentImports);
}

const FILTER_OPERATOR_LABELS = {
  CONTAINS: "포함", EQUALS: "같음", NOT_CONTAINS: "포함하지 않음", NOT_EQUALS: "같지 않음",
  GTE: "이상", LTE: "이하", HAS_VALUE: "값 있음", NO_VALUE: "값 없음"
};

async function ensureStudentFilterFields() {
  if (state.studentFilterFields.length) return;
  const data = await api("/api/student-filter-fields");
  state.studentFilterFields = data.fields || [];
}

function studentFilterOperators(field) {
  return field?.type === "NUMBER"
    ? ["EQUALS", "GTE", "LTE", "HAS_VALUE", "NO_VALUE"]
    : ["CONTAINS", "EQUALS", "NOT_CONTAINS", "NOT_EQUALS", "HAS_VALUE", "NO_VALUE"];
}

function studentFilterFieldOptions(selectedKey) {
  const groups = new Map();
  for (const field of state.studentFilterFields) {
    const label = field.categoryLabel || categoryLabel(field.category);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(field);
  }
  return [...groups.entries()].map(([label, fields]) => `<optgroup label="${escapeHtml(label)}">${fields.map((field) =>
    `<option value="${escapeHtml(field.key)}" ${field.key === selectedKey ? "selected" : ""}>${escapeHtml(field.label)}</option>`
  ).join("")}</optgroup>`).join("");
}

function newStudentFilter() {
  const field = state.studentFilterFields[0];
  return { id: `${Date.now()}-${Math.random()}`, field: field?.key || "", operator: "CONTAINS", value: "" };
}

function renderStudentFilters() {
  const container = $("#studentFilterRows");
  const isOr = state.studentFilterLogicDraft === "OR";
  const appliedIsOr = state.studentFilterLogic === "OR";
  $("#studentFilterLogic").value = state.studentFilterLogicDraft;
  $("#studentFilterLogicHelp").textContent = isOr
    ? "조건 중 하나 이상을 만족하는 학생을 표시합니다."
    : "모든 조건을 동시에 만족하는 학생만 표시합니다.";
  if (!state.studentFilterDraft.length) {
    container.innerHTML = `<div class="empty-state compact">조건을 추가하면 ${isOr ? "하나 이상 만족하는" : "모두 만족하는"} 학생을 표시합니다.</div>`;
  } else {
    container.innerHTML = state.studentFilterDraft.map((rule) => {
      const field = state.studentFilterFields.find((item) => item.key === rule.field) || state.studentFilterFields[0];
      const operators = studentFilterOperators(field);
      if (!operators.includes(rule.operator)) rule.operator = operators[0];
      const valueDisabled = ["HAS_VALUE", "NO_VALUE"].includes(rule.operator);
      const valueControl = Array.isArray(field?.options) && !valueDisabled
        ? `<select data-filter-part="value" aria-label="필터 값"><option value="">값 선택</option>${field.options.map(([value, label]) => `<option value="${escapeHtml(value)}" ${String(rule.value) === String(value) ? "selected" : ""}>${escapeHtml(label)}</option>`).join("")}</select>`
        : `<input data-filter-part="value" ${field?.type === "NUMBER" ? 'type="number" step="any"' : 'type="text"'} value="${escapeHtml(rule.value)}" placeholder="필터 값" ${valueDisabled ? "disabled" : ""}>`;
      return `<div class="student-filter-row" data-filter-id="${escapeHtml(rule.id)}">
        <select data-filter-part="field" aria-label="필터 항목">${studentFilterFieldOptions(field?.key)}</select>
        <select data-filter-part="operator" aria-label="필터 조건">${operators.map((operator) => `<option value="${operator}" ${operator === rule.operator ? "selected" : ""}>${FILTER_OPERATOR_LABELS[operator]}</option>`).join("")}</select>
        ${valueControl}
        <button class="row-action" type="button" data-remove-student-filter="${escapeHtml(rule.id)}">삭제</button>
      </div>`;
    }).join("");
  }
  $("#studentFilterSummary").textContent = state.studentFilters.length
    ? `현재 ${number(state.studentFilters.length)}개 조건 · ${appliedIsOr ? "하나 이상 만족(OR)" : "모두 만족(AND)"} 적용 중`
    : "현재 적용된 상세 필터가 없습니다.";
  $("#toggleStudentFiltersButton").textContent = state.studentFilters.length
    ? `상세 필터 (${number(state.studentFilters.length)})`
    : "상세 필터";
}

function readStudentFilterDraft() {
  return state.studentFilterDraft.map((rule) => ({
    field: rule.field,
    operator: rule.operator,
    value: ["HAS_VALUE", "NO_VALUE"].includes(rule.operator) ? "" : String(rule.value || "").trim()
  })).filter((rule) => rule.field && rule.operator && (rule.value || ["HAS_VALUE", "NO_VALUE"].includes(rule.operator)));
}

async function loadStudentPaidTotals(rows) {
  // 현재 실행 중인 서버도 기존 지급내역 API로 표시합니다. 다음 재시작부터 목록 응답의 합계를 사용합니다.
  const missing = rows.filter(row => row.scholarship_paid === undefined);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, missing.length) }, async () => {
    while (next < missing.length) {
      const row = missing[next++];
      try {
        const benefit = await api(`/api/students/${row.id}/benefits`);
        row.scholarship_paid = benefit.summary.paid;
        row.scholarship_paid_count = benefit.payments.filter(payment => payment.status === "PAID").length;
      } catch {
        row.scholarship_paid = null;
        row.scholarship_paid_count = null;
      }
    }
  }));
}

ListControls.mount('studentFinanceControls',{fields:{mileage:'마일리지',amount:'예상 장학금',paid:'기지급 장학금'}});
$('#studentFinanceControls').addEventListener('click',event=>{
  if(event.target.matches('[data-list-reset]'))ListControls.reset('studentFinanceControls');
  if(event.target.matches('[data-list-reset],[data-list-apply]'))loadStudents(1).catch(error=>showToast(error.message));
});
$('#selectMatchingStudents').addEventListener('click',async()=>{
  try{const params=new URLSearchParams(state.lastStudentListParams);params.set('idsOnly','true');const data=ListTools.assertResponse(await api(`/api/students?${params}`));
    state.selectedStudentIds=new Set(data.ids.map(Number));$all('[data-select-student]').forEach(input=>{input.checked=state.selectedStudentIds.has(Number(input.dataset.selectStudent));});updateStudentBulkControls();
  }catch(error){showToast(error.message);}
});
async function loadStudents(page = state.studentPage,keepSelection=false) {
  await ensureStudentFilterFields();
  state.studentPage = page;
  const params = new URLSearchParams({ page, limit: state.studentLimit, search: state.studentSearch, deleted: state.studentTrash });
  const financeFilters=ListControls.values('studentFinanceControls');delete financeFilters.limit;
  for(const [key,value]of Object.entries(financeFilters))params.set(key,value);
  state.studentFinanceQuery=financeFilters;
  if (state.studentFilters.length) {
    params.set("filters", JSON.stringify(state.studentFilters));
    params.set("filterLogic", state.studentFilterLogic);
  }
  const data = await api(`/api/students?${params}`);
  try{ListTools.assertResponse(data);$('#studentQueryMessage').hidden=true;}
  catch(error){$('#studentQueryMessage').textContent=error.message;$('#studentQueryMessage').className='notice warning';$('#studentQueryMessage').hidden=false;throw error;}
  state.lastStudentListParams=params.toString();
  const totalPages = Math.max(Math.ceil(data.total / data.limit), 1);
  if (page > totalPages) return loadStudents(totalPages,keepSelection);
  if (!state.studentTrash) await loadStudentPaidTotals(data.rows);
  if(!keepSelection)state.selectedStudentIds.clear();
  $("#selectAllStudents").checked = false;
  $("#selectAllStudents").indeterminate = false;
  $("#studentCount").textContent = `${state.studentTrash ? "휴지통" : "활성 학생"} 총 ${number(data.total)}명 · ${number(page)}/${number(totalPages)}페이지${state.studentFilters.length ? ` · 필터 ${number(state.studentFilters.length)}개` : ""}`;
  const policyTiers = [...(data.scholarshipPolicy?.tiers || [])]
    .sort((left, right) => Number(left.minimumMileage) - Number(right.minimumMileage));
  const policySummary = $("#scholarshipPolicySummary");
  if (!state.studentTrash && policyTiers.length) {
    policySummary.textContent = `점수 기준 예상액 · ${policyTiers.map((tier) => `${number(tier.minimumMileage)}점 이상 ${number(tier.amount)}원`).join(" · ")} · 학생당 누적 지급한도 150만원 · 자격 심사·기지급액 별도 확인`;
    policySummary.classList.remove("hidden");
  } else {
    policySummary.classList.add("hidden");
  }
  $("#trashStudentsButton").textContent = state.studentTrash ? "활성 학생 보기" : "휴지통 보기";
  $("#newStudentButton").classList.toggle("hidden", state.studentTrash);
  $("#exportStudentsButton").classList.toggle("hidden", state.studentTrash);
  $("#bulkDeactivateStudentsButton").classList.toggle("hidden", state.studentTrash);
  $("#bulkRestoreStudentsButton").classList.toggle("hidden", !state.studentTrash);
  $("#bulkDeleteStudentsButton").classList.toggle("hidden", !state.studentTrash);
  $("#studentRows").innerHTML = data.rows.length ? data.rows.map((row, index) => `
    <tr>
      <td class="select-column"><input class="student-select" type="checkbox" data-select-student="${row.id}" ${state.selectedStudentIds.has(Number(row.id))?'checked':''} aria-label="${escapeHtml(row.name)} 선택"></td>
      <td class="student-sequence-cell">${number((page - 1) * data.limit + index + 1)}</td>
      <td class="name-cell"><strong>${escapeHtml(row.name)}</strong><span>DB #${row.id} · ${escapeHtml(statusLabel(row.academic_status))}</span></td>
      <td>${escapeHtml(row.student_number || "-")}</td>
      <td>${escapeHtml(row.institution_name || "-")}<br><span class="muted">${escapeHtml(row.department_name || "")}</span></td>
      <td>${escapeHtml(row.email || "-")}</td>
      <td class="student-metric-cell">${number(row.basic_enrollment_count)}</td>
      <td class="student-metric-cell">${number(row.intermediate_enrollment_count)}</td>
      <td class="student-metric-cell">${number(row.advanced_enrollment_count)}</td>
      <td class="student-metric-cell student-completion-cell student-completion-start">${completionMark(row.basic_completion_count)}</td>
      <td class="student-metric-cell student-completion-cell">${completionMark(row.intermediate_completion_count)}</td>
      <td class="student-metric-cell student-completion-cell">${completionMark(row.advanced_completion_count)}</td>
      <td class="student-metric-cell student-mileage-cell">${number(row.mileage)}</td>
      <td class="student-metric-cell student-scholarship-cell">${Number(row.scholarship_estimate) > 0 ? `${number(row.scholarship_estimate)}원` : "-"}</td>
      <td class="student-metric-cell student-scholarship-paid-cell" title="DB 지급 완료 내역 합계 · 미확인·지급 대기 금액은 제외">${row.scholarship_paid === null || row.scholarship_paid === undefined
        ? "확인 불가" : `${number(row.scholarship_paid)}원${Number(row.scholarship_paid_count) === 0 ? '<br><small class="muted">완료 내역 미등록</small>' : ""}`}</td>
      <td>${state.studentTrash
        ? `<div class="button-row"><button class="row-action" data-restore-student="${row.id}">복구</button><button class="row-action" data-permanent-delete-student="${row.id}">영구 삭제</button></div>`
        : `<button class="row-action" data-edit-student="${row.id}">보기·수정</button>`}</td>
    </tr>`).join("") : '<tr><td colspan="16" class="empty-state">검색 결과가 없습니다.</td></tr>';

  const pages = [];
  for (let value = Math.max(1, page - 2); value <= Math.min(totalPages, page + 2); value += 1) pages.push(value);
  $("#studentPagination").innerHTML = `
    <button data-student-page="1" aria-label="첫 페이지" title="첫 페이지" ${page === 1 ? "disabled" : ""}>처음</button>
    <button data-student-page="${Math.max(1, page - 1)}" aria-label="이전 페이지" title="이전 페이지" ${page === 1 ? "disabled" : ""}>이전</button>
    ${pages.map((value) => `<button class="${value === page ? "active" : ""}" data-student-page="${value}">${value}</button>`).join("")}
    <button data-student-page="${Math.min(totalPages, page + 1)}" aria-label="다음 페이지" title="다음 페이지" ${page === totalPages ? "disabled" : ""}>다음</button>
    <button data-student-page="${totalPages}" aria-label="마지막 페이지" title="마지막 페이지" ${page === totalPages ? "disabled" : ""}>마지막</button>`;
  updateStudentBulkControls();
}

function updateStudentBulkControls() {
  const selected = state.selectedStudentIds.size;
  const checkboxes = $all("[data-select-student]");
  $("#selectedStudentCount").textContent = `${number(selected)}명 선택${selected>100?' · 일괄 변경은 100명 이하로 선택':''}`;
  $("#bulkDeactivateStudentsButton").disabled = selected === 0||selected>100;
  $("#bulkRestoreStudentsButton").disabled = selected === 0||selected>100;
  $("#bulkDeleteStudentsButton").disabled = selected === 0||selected>100;
  const visibleSelected=checkboxes.filter(input=>input.checked).length;
  $("#selectAllStudents").checked = checkboxes.length > 0 && visibleSelected === checkboxes.length;
  $("#selectAllStudents").indeterminate = visibleSelected > 0 && visibleSelected < checkboxes.length;
}

function resetStudentForm() {
  state.currentStudentDetails = null;
  $("#studentForm").reset();
  $("#studentId").value = "";
  $("#studentDialogTitle").textContent = "학생 추가";
  $("#deleteStudentButton").classList.add("hidden");
  $("#anonymizeStudentButton").classList.add("hidden");
  $("#studentFormMessage").textContent = "";
  $("#academicStatus").value = "UNKNOWN";
  $("#studentRelatedDetails").classList.add("hidden");
  $("#studentRelatedSections").innerHTML = "";
}

function fillStudentForm(student) {
  $("#studentId").value = student.id;
  $("#studentName").value = student.name || "";
  $("#studentNumber").value = student.student_number || "";
  $("#institutionName").value = student.institution_name || "";
  $("#departmentName").value = student.department_name || "";
  $("#studentEmail").value = student.email || "";
  $("#studentPhone").value = student.primary_phone || "";
  $("#genderCode").value = student.gender_code || "";
  $("#birthDate").value = student.birth_date || "";
  $("#gradeLabel").value = student.grade_label || "";
  $("#courseYears").value = student.course_years || "";
  $("#admissionMonth").value = student.admission_month || "";
  $("#graduationMonth").value = student.expected_graduation_month || "";
  $("#academicStatus").value = student.academic_status || "UNKNOWN";
  $("#studentDialogTitle").textContent = "학생 정보 수정";
  $("#deleteStudentButton").classList.remove("hidden");
  $("#anonymizeStudentButton").classList.remove("hidden");
}

function studentPayload() {
  return {
    name: $("#studentName").value,
    studentNumber: $("#studentNumber").value,
    institutionName: $("#institutionName").value,
    departmentName: $("#departmentName").value,
    email: $("#studentEmail").value,
    phone: $("#studentPhone").value,
    genderCode: $("#genderCode").value || null,
    birthDate: $("#birthDate").value || null,
    gradeLabel: $("#gradeLabel").value,
    courseYears: $("#courseYears").value || null,
    admissionMonth: $("#admissionMonth").value || null,
    expectedGraduationMonth: $("#graduationMonth").value || null,
    academicStatus: $("#academicStatus").value
  };
}

function detailValue(value) {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function detailTable(rows, columns) {
  if (!rows?.length) return '<div class="empty-state compact">등록된 정보가 없습니다.</div>';
  const hasWidths = columns.some(([, , options]) => options?.width);
  const colgroup = hasWidths
    ? `<colgroup>${columns.map(([, , options]) => `<col${options?.width ? ` style="width:${escapeHtml(options.width)}"` : ""}>`).join("")}</colgroup>`
    : "";
  return `<div class="table-wrap"><table class="detail-table">${colgroup}<thead><tr>${columns.map(([, label]) => `<th>${escapeHtml(label)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${columns.map(([key, , options]) => {
    const value = typeof key === "function" ? key(row) : row[key];
    return `<td>${options?.html ? String(value || "") : escapeHtml(detailValue(value))}</td>`;
  }).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function relatedSection(title, count, content) {
  return `<details class="student-related-section"><summary><span>${escapeHtml(title)}</span><strong>${number(count)}건</strong></summary><div class="student-related-content">${content}</div></details>`;
}

function relatedPart(title, rows, content) {
  if (!rows?.length) return "";
  return `<section class="student-related-part"><h4>${escapeHtml(title)} <span>${number(rows.length)}건</span></h4>${content}</section>`;
}

function customFieldValue(row) {
  if (row.data_type === "NUMBER" && row.value_number !== null) return row.value_number;
  if (row.data_type === "DATE" && row.value_date) return String(row.value_date).slice(0, 10);
  if (row.data_type === "BOOLEAN" && row.value_boolean !== null) return Number(row.value_boolean) ? "예" : "아니요";
  if (row.data_type === "JSON" && row.value_json !== null) return detailValue(row.value_json);
  return row.value_text ?? row.raw_value ?? "-";
}

function groupedCustomFieldRows(rows) {
  const groups = new Map();
  for (const row of rows || []) {
    const displayName = String(row.display_name || "").normalize("NFKC").trim().replace(/\s+/g, " ");
    const displayValue = String(customFieldValue(row)).normalize("NFKC").trim().replace(/\s+/g, " ");
    const key = JSON.stringify([
      canonicalCategory(row.category), displayName, String(row.data_type || "TEXT"), displayValue
    ]);
    if (!groups.has(key)) {
      groups.set(key, { ...row, grouped_source_rows: [row] });
    } else {
      groups.get(key).grouped_source_rows.push(row);
    }
  }

  return [...groups.values()].map((row) => {
    const sourceRows = row.grouped_source_rows;
    const sourceSheets = [...new Set(
      sourceRows.map((item) => String(item.source_sheet_name || "").trim()).filter(Boolean)
    )];
    const sourceSheetSummary = sourceSheets.length <= 2
      ? sourceSheets.join(", ")
      : `${sourceSheets[0]} 외 ${number(sourceSheets.length - 1)}개 탭`;
    return {
      ...row,
      source_sheet_name: sourceSheetSummary || "-",
      source_row_number: sourceRows.length === 1 ? row.source_row_number : `${number(sourceRows.length)}건`,
      grouped_count: sourceRows.length
    };
  });
}

function renderStudentRelated(data) {
  state.currentStudentDetails = data;
  const customRows = data.customFields || [];
  const importRows = data.imports || [];
  const standardFieldsByCategory = Object.fromEntries(DATA_CATEGORIES.map(([code]) => [code, []]));
  const customByCategory = Object.fromEntries(DATA_CATEGORIES.map(([code]) => [code, []]));
  for (const row of customRows) {
    const target = String(row.field_key || "").startsWith("standard_")
      ? standardFieldsByCategory
      : customByCategory;
    target[canonicalCategory(row.category)].push(row);
  }
  for (const [code] of DATA_CATEGORIES) {
    standardFieldsByCategory[code] = groupedCustomFieldRows(standardFieldsByCategory[code]);
    customByCategory[code] = groupedCustomFieldRows(customByCategory[code]);
  }
  const importsByCategory = Object.fromEntries(DATA_CATEGORIES.map(([code]) => [code, []]));
  for (const row of importRows) {
    for (const category of decodeCategoryCodes(row.data_category)) {
      importsByCategory[category].push(row);
    }
  }

  const fieldPart = (title, rows) => relatedPart(title, rows, detailTable(rows, [
    ["display_name", "항목", { width: "26%" }], [customFieldValue, "값", { width: "30%" }],
    ["source_sheet_name", "원본 탭", { width: "24%" }], ["source_row_number", "원본 행·건수", { width: "10%" }],
    [(row) => `<button class="row-action" type="button" data-edit-custom-field="${Number(row.id)}">수정</button>`, "관리", { width: "10%", html: true }]
  ]));
  const importPart = (code) => {
    const rows = importsByCategory[code];
    return relatedPart("원본 이관 내역", rows, rows.map((row) => {
      const raw = payloadObject(row.raw_payload);
      return `<details class="raw-import-row"><summary>${escapeHtml(row.source_file_name)} · ${escapeHtml(row.source_sheet_name)} · ${number(row.source_row_number)}행</summary><pre>${escapeHtml(JSON.stringify(raw, null, 2))}</pre></details>`;
    }).join(""));
  };
  const categorySection = (code, parts) => {
    const activeParts = parts.filter((part) => part.count > 0 && part.html);
    if (!activeParts.length) return "";
    return relatedSection(categoryLabel(code), activeParts.reduce((sum, part) => sum + part.count, 0), activeParts.map((part) => part.html).join(""));
  };
  const phoneContent = data.phoneHistoryReady
    ? detailTable(data.studentPhones, [
      ["phone_number", "전화번호"], [(row) => Number(row.is_primary) ? "대표" : "추가", "구분"],
      [(row) => statusLabel(row.phone_type), "유형"], ["source_system", "출처"], ["created_at", "등록일"]
    ])
    : '<div class="notice warning"><strong>초기 설정 필요</strong><span>전화번호 이력 테이블을 추가하면 여러 번호를 확인할 수 있습니다.</span></div>';
  const applicationRows = (data.applications || []).map((row) => ({ ...row }));
  for (const team of data.contestTeams || []) {
    const existing = applicationRows.find((row) => Number(row.id) === Number(team.application_id));
    if (existing) {
      Object.assign(existing, {
        team_name: team.team_name,
        member_role: team.member_role,
        idea_topic: team.idea_topic
      });
    } else {
      applicationRows.push({ ...team, id: team.application_id });
    }
  }

  const emailPart = relatedPart("이메일 이력", data.studentEmails || [], detailTable(data.studentEmails, [
    ["email", "이메일"], [(row) => Number(row.is_primary) ? "대표" : "추가", "구분"],
    [(row) => Number(row.is_verified) ? "인증" : "미인증", "인증"], ["source_system", "출처"], ["created_at", "등록일"]
  ]));
  const phonePart = relatedPart("전화번호 이력", data.studentPhones || [], phoneContent);
  const applicationPart = relatedPart("신청 내역", applicationRows, detailTable(applicationRows, [
      ["program_name", "프로그램"], ["offering_name", "운영 과정"], ["application_code", "접수번호"],
      [(row) => statusLabel(row.application_type), "유형"], [(row) => statusLabel(row.status), "상태"], ["submitted_at", "접수일"],
      ["team_name", "팀 이름"], ["member_role", "팀 역할"], ["idea_topic", "아이디어 주제"]
    ]));
  const learningPart = relatedPart("수강 내역", data.enrollments || [], detailTable(data.enrollments, [
      ["program_name", "교육프로그램"], ["course_name", "과목"],
      [(row) => statusLabel(row.status), "상태"], ["progress_percent", "진도율"],
      ["attendance_percent", "출석률"], ["starts_at", "시작"], ["ends_at", "종료"]
    ]));
  const completionPart = relatedPart("이수 내역", data.completions || [], detailTable(data.completions, [
      [(row) => statusLabel(row.level_code), "단계"], ["program_name", "프로그램명"],
      [(row) => statusLabel(row.status), "상태"], ["completion_date", "이수일"], ["total_hours_snapshot", "시간"]
    ]));
  const certificatePart = relatedPart("이수증", data.certificates || [], detailTable(data.certificates, [
      ["certificate_number", "이수증 번호"], [(row) => statusLabel(row.level_code), "단계"],
      ["program_name", "프로그램명"], [(row) => statusLabel(row.status), "상태"], ["issued_at", "발급일"]
    ]));
  const activityPart = relatedPart("활동 내역", data.activities || [], detailTable(data.activities, [
      ["activity_type", "유형"], ["title", "활동명"], [(row) => statusLabel(row.status), "상태"],
      ["attendance_percent", "참여율"], ["starts_at", "시작일"]
    ]));
  const scholarshipPart = relatedPart("장학금 신청내역", data.scholarships || [], detailTable(data.scholarships, [
      ["round_name", "회차"], ["semester", "학기"], ["application_code", "신청번호"],
      ["requested_amount", "신청금액"], [(row) => statusLabel(row.status), "상태"], ["submitted_at", "신청일"]
    ]));
  const aiPart = relatedPart("AI 서비스 내역", data.aiServices || [], detailTable(data.aiServices, [
      ["program_name", "프로그램"], ["service_name", "서비스"], ["invitation_email", "등록 이메일"],
      [(row) => statusLabel(row.status), "상태"], ["registered_at", "등록일"]
    ]));
  const outcomePart = relatedPart("진로·성과 내역", data.careerOutcomes || [], detailTable(data.careerOutcomes, [
      ["outcome_type", "구분"], ["organization_name", "기관"], ["region", "지역"],
      ["outcome_month", "기준월"], [(row) => statusLabel(row.status), "상태"]
    ]));

  const standardParts = (code, parts) => [
    ...parts,
    { count: standardFieldsByCategory[code].length, html: fieldPart("분류별 관리 항목", standardFieldsByCategory[code]) },
    { count: customByCategory[code].length, html: fieldPart("사용자 정의 항목", customByCategory[code]) },
    { count: importsByCategory[code].length, html: importPart(code) }
  ];
  const sections = [
    categorySection("BASIC", standardParts("BASIC", [
      { count: data.studentEmails?.length || 0, html: emailPart },
      { count: data.studentPhones?.length || 0, html: phonePart }
    ])),
    categorySection("APPLICATION", standardParts("APPLICATION", [{ count: applicationRows.length, html: applicationPart }])),
    categorySection("LEARNING", standardParts("LEARNING", [{ count: data.enrollments?.length || 0, html: learningPart }])),
    categorySection("COMPLETION", standardParts("COMPLETION", [
      { count: data.completions?.length || 0, html: completionPart },
      { count: data.certificates?.length || 0, html: certificatePart }
    ])),
    categorySection("ACTIVITY", standardParts("ACTIVITY", [{ count: data.activities?.length || 0, html: activityPart }])),
    categorySection("BENEFIT", standardParts("BENEFIT", [
      { count: data.scholarships?.length || 0, html: scholarshipPart }
    ])),
    categorySection("AI_SERVICE", standardParts("AI_SERVICE", [{ count: data.aiServices?.length || 0, html: aiPart }])),
    categorySection("DOCUMENT", standardParts("DOCUMENT", [])),
    categorySection("OUTCOME", standardParts("OUTCOME", [{ count: data.careerOutcomes?.length || 0, html: outcomePart }])),
    categorySection("OTHER", standardParts("OTHER", []))
  ].filter(Boolean);
  $("#studentRelatedSections").innerHTML = sections.length
    ? sections.join("")
    : '<div class="empty-state compact">아직 입력된 관련 정보가 없습니다.</div>';
  $("#studentRelatedDetails").classList.remove("hidden");
  if (window.Benefits && data.benefits) window.Benefits.renderStudent(data.benefits);
}

function relatedLevelOptions() {
  return '<option value="">단계 없음</option><option value="BASIC">초급</option><option value="INTERMEDIATE">중급</option><option value="ADVANCED">고급</option>';
}

function openRelatedRecord(type) {
  const studentId = $("#studentId").value;
  if (!studentId) return;
  const year = new Date().getFullYear();
  $("#relatedRecordForm").reset();
  $("#relatedRecordType").value = type;
  $("#customFieldValueId").value = "";
  $("#relatedRecordMessage").textContent = "";
  if (type === "APPLICATION") {
    $("#relatedRecordTitle").textContent = "신청·접수 추가";
    $("#relatedRecordFields").innerHTML = `
      <label><span class="field-label">프로그램명 <span class="required">필수</span></span><input name="programName" required placeholder="예: 방산AI 아이디어 경진대회"></label>
      <label>프로그램 유형<select name="programType"><option value="EDUCATION">교육프로그램</option><option value="CONTEST">경진대회</option><option value="ACTIVITY">활동</option><option value="OTHER">기타</option></select></label>
      <label>기준연도<input name="referenceYear" type="number" min="2000" max="2100" value="${year}" required></label>
      <label>운영 과정명<input name="offeringName" placeholder="비우면 연도와 프로그램명으로 생성"></label>
      <label>신청 유형<select name="applicationType"><option value="INDIVIDUAL">개인</option><option value="TEAM">팀</option><option value="TEAM_MATCHING">팀 매칭</option></select></label>
      <label>상태<select name="status"><option value="SUBMITTED">제출</option><option value="UNDER_REVIEW">검토 중</option><option value="APPROVED">승인</option><option value="REJECTED">반려</option><option value="CANCELLED">취소</option></select></label>
      <label>접수일시<input name="submittedAt" type="datetime-local"></label>
      <label>접수번호<input name="applicationCode" placeholder="비우면 자동 생성"></label>
      <label class="span-2">내부 메모<input name="internalNote"></label>`;
  } else if (type === "ENROLLMENT") {
    $("#relatedRecordTitle").textContent = "수강 과목 추가";
    $("#relatedRecordFields").innerHTML = `
      <label><span class="field-label">과목명 <span class="required">필수</span></span><input name="courseName" required></label>
      <label>단계<select name="levelCode">${relatedLevelOptions()}</select></label>
      <label>기준연도<input name="referenceYear" type="number" min="2000" max="2100" value="${year}" required></label>
      <label>상태<select name="status"><option value="APPLIED">신청</option><option value="REGISTERED" selected>등록</option><option value="ONGOING">수강 중</option><option value="COMPLETED">완료</option><option value="NOT_COMPLETED">미이수</option><option value="CANCELLED">취소</option></select></label>
      <label>교육시간<input name="totalHours" type="number" min="0" step="0.5"></label>
      <label>시작일<input name="startsAt" type="date"></label><label>종료일<input name="endsAt" type="date"></label>
      <label>진도율<input name="progressPercent" type="number" min="0" max="100" step="0.1"></label>
      <label>출석률<input name="attendancePercent" type="number" min="0" max="100" step="0.1"></label>
      <label class="span-2">내부 메모<input name="internalNote"></label>`;
  } else {
    $("#relatedRecordTitle").textContent = "이수 내역 추가";
    $("#relatedRecordFields").innerHTML = `
      <label><span class="field-label">프로그램명 <span class="required">필수</span></span><input name="programName" required></label>
      <label><span class="field-label">이수 단계 <span class="required">필수</span></span><select name="levelCode" required><option value="">선택</option><option value="BASIC">초급</option><option value="INTERMEDIATE">중급</option><option value="ADVANCED">고급</option></select></label>
      <label>프로그램 유형<select name="programType"><option value="EDUCATION">교육프로그램</option><option value="CONTEST">경진대회</option><option value="ACTIVITY">활동</option><option value="OTHER">기타</option></select></label>
      <label>기준연도<input name="referenceYear" type="number" min="2000" max="2100" value="${year}" required></label>
      <label>운영 과정명<input name="offeringName" placeholder="비우면 자동 생성"></label>
      <label>상태<select name="status"><option value="COMPLETED">이수</option><option value="PENDING">확인 중</option><option value="NOT_COMPLETED">미이수</option><option value="REVOKED">취소</option></select></label>
      <label>이수일<input name="completionDate" type="date"></label>
      <label>교육기간<input name="coursePeriod" placeholder="예: 2026.06.29. ~ 07.17."></label>
      <label>교육시간<input name="totalHours" type="number" min="0" step="0.5"></label>
      <label class="span-2">내부 메모<input name="internalNote"></label>`;
  }
  $("#relatedRecordDialog").showModal();
}

function customFieldEditorValue(row) {
  if (row.data_type === "NUMBER") return row.value_number ?? "";
  if (row.data_type === "DATE") return row.value_date ? String(row.value_date).slice(0, 10) : "";
  if (row.data_type === "BOOLEAN") return Number(row.value_boolean) ? "true" : "false";
  if (row.data_type === "JSON") {
    if (row.value_json === null || row.value_json === undefined || row.value_json === "") return "";
    try {
      const parsed = typeof row.value_json === "string" ? JSON.parse(row.value_json) : row.value_json;
      return JSON.stringify(parsed, null, 2);
    } catch {
      return String(row.value_json);
    }
  }
  return row.value_text ?? row.raw_value ?? "";
}

function openCustomFieldEditor(valueId) {
  const row = state.currentStudentDetails?.customFields?.find((item) => Number(item.id) === Number(valueId));
  if (!row) return;
  $("#relatedRecordForm").reset();
  $("#relatedRecordType").value = "CUSTOM_FIELD";
  $("#customFieldValueId").value = String(row.id);
  $("#relatedRecordTitle").textContent = "관련 정보 값 수정";
  $("#relatedRecordMessage").textContent = "";
  const value = customFieldEditorValue(row);
  let editor;
  if (row.data_type === "BOOLEAN") {
    editor = `<select name="value"><option value="true" ${value === "true" ? "selected" : ""}>예</option><option value="false" ${value === "false" ? "selected" : ""}>아니요</option></select>`;
  } else if (row.data_type === "DATE") {
    editor = `<input name="value" type="date" value="${escapeHtml(value)}">`;
  } else if (row.data_type === "NUMBER") {
    editor = `<input name="value" type="number" step="any" value="${escapeHtml(value)}">`;
  } else if (row.data_type === "JSON") {
    editor = `<textarea name="value" rows="8">${escapeHtml(value)}</textarea>`;
  } else {
    editor = `<textarea name="value" rows="4" maxlength="50000">${escapeHtml(value)}</textarea>`;
  }
  $("#relatedRecordFields").innerHTML = `
    <label>분류<input value="${escapeHtml(categoryLabel(row.category))}" disabled></label>
    <label>항목<input value="${escapeHtml(row.display_name)}" disabled></label>
    <label class="span-2">값${editor}</label>
    <p class="fine-print span-2">원본 이관 행은 감사·대조용으로 유지되고, 관리용 값만 변경됩니다.</p>`;
  $("#relatedRecordDialog").showModal();
}

async function saveRelatedRecord(event) {
  event.preventDefault();
  const type = $("#relatedRecordType").value;
  const studentId = $("#studentId").value;
  const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
  const button = $("#saveRelatedRecordButton");
  button.disabled = true;
  try {
    if (type === "CUSTOM_FIELD") {
      const valueId = $("#customFieldValueId").value;
      await api(`/api/students/${studentId}/custom-fields/${valueId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ value: payload.value })
      });
    } else {
      const endpoint = type === "APPLICATION" ? "applications" : type === "ENROLLMENT" ? "enrollments" : "completions";
      if (type === "COMPLETION") {
        const check = await api(`/api/students/${studentId}/completion-check`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
        });
        if (check.alreadyRegistered) throw new Error(check.message);
        if (check.hasPreviousCompletion) {
          const previous = check.records.map(row => `${statusLabel(row.level_code)} · ${row.program_name} · ${row.completion_date || "이수일 미입력"}`).join("\n");
          if (!window.confirm(`${check.message}\n\n기존 이수내역:\n${previous}\n\n새로운 이수내역으로 등록할까요?`)) return;
          payload.acknowledgeDuplicate = true;
        }
      }
      await api(`/api/students/${studentId}/${endpoint}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
      });
    }
    $("#relatedRecordDialog").close();
    const data = await api(`/api/students/${studentId}`);
    renderStudentRelated(data);
    showToast(type === "CUSTOM_FIELD" ? "관련 정보 값을 수정했습니다." : "관련 정보를 추가했습니다.");
  } catch (error) {
    $("#relatedRecordMessage").textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function openStudent(id = null) {
  resetStudentForm();
  if (id) {
    const data = await api(`/api/students/${id}`);
    fillStudentForm(data.student);
    renderStudentRelated(data);
  }
  $("#studentDialog").showModal();
}

function importConfigs() {
  return state.importSheets.map((sheet) => ({
    sheetName: sheet.sheetName,
    mode: sheet.mode,
    dataCategory: sheet.editingCategory || sheet.dataCategory,
    editingCategory: sheet.editingCategory || sheet.dataCategory,
    selectedCategories: sheet.selectedCategories || [sheet.dataCategory],
    headerRow: Number(sheet.headerRow),
    identityMapping: sheet.identityMapping || {},
    categoryMappings: sheet.categoryMappings || {},
    customMappings: repairCustomFieldKeys(sheet),
    categoryValueMappings: sheet.categoryValueMappings || {}
  }));
}

function setImportValidation(valid, html = "") {
  state.importValidated = valid;
  $("#executeImportButton").disabled = !valid;
  const summary = $("#importValidationSummary");
  if (!html) {
    summary.classList.add("hidden");
    summary.innerHTML = "";
    return;
  }
  summary.className = `validation-summary ${valid ? "success" : "error"}`;
  summary.innerHTML = html;
}

function mappingSelect(sheet, target, label, required, mapping, scope) {
  const selected = mapping?.[target] || "";
  const [description, example] = IMPORT_FIELD_HELP[target] || ["", ""];
  const options = ['<option value="">연결 안 함</option>', ...sheet.headers.map((header) =>
    `<option value="${escapeHtml(header)}" ${selected === header ? "selected" : ""}>${escapeHtml(header)}</option>`
  )].join("");
  const helpText = `${description}${example ? ` · 예: ${example}` : ""}`;
  const help = description
    ? `<span class="mapping-help-icon" role="button" tabindex="0" aria-label="${escapeHtml(`${label} 도움말: ${helpText}`)}" data-tooltip="${escapeHtml(helpText)}">ⓘ</span>`
    : "";
  return `<label class="mapping-field"><span class="field-label"><span>${escapeHtml(label)} ${required ? '<span class="mapping-required">필수</span>' : ""}</span>${help}</span><select data-mapping-target="${target}" data-mapping-scope="${escapeHtml(scope)}">${options}</select></label>`;
}

function relatedImportFields(sheet) {
  return RELATED_IMPORT_MAPPING_FIELDS[sheet.editingCategory || sheet.dataCategory] || [];
}

function mappingSection(title, description, sheet, fields, mapping, scope) {
  if (!fields.length) return "";
  return `<section class="mapping-section">
    <header><strong>${escapeHtml(title)}</strong><span>${escapeHtml(description)}</span></header>
    <div class="mapping-grid">${fields.map(([target, label, required]) => mappingSelect(sheet, target, label, required, mapping, scope)).join("")}</div>
  </section>`;
}

function customFieldKey(sheetName, sourceHeader) {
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

function repairCustomFieldKeys(sheet) {
  const rows = sheet.customMappings || [];
  const counts = new Map();
  for (const item of rows) {
    if (item.fieldKey) counts.set(item.fieldKey, (counts.get(item.fieldKey) || 0) + 1);
  }
  return rows.map((item) => ({
    ...item,
    fieldKey: !item.fieldKey || counts.get(item.fieldKey) > 1
      ? customFieldKey(sheet.sheetName, item.sourceHeader)
      : item.fieldKey
  }));
}

function customMappingEditor(sheet) {
  const rows = sheet.customMappings || [];
  const sourceOptions = (selected) => ['<option value="">원본 열 선택</option>', ...sheet.headers.map((header) =>
    `<option value="${escapeHtml(header)}" ${selected === header ? "selected" : ""}>${escapeHtml(header)}</option>`
  )].join("");
  const categoryOptions = (selected) => DATA_CATEGORIES.map(([value, label]) =>
    `<option value="${value}" ${canonicalCategory(selected) === value ? "selected" : ""}>${escapeHtml(label)}</option>`
  ).join("");
  return `<details class="custom-mapping-panel" ${sheet.customMappingOpen ? "open" : ""}>
    <summary>사용자 정의 항목 ${rows.length ? `(${rows.length}개)` : "추가"}</summary>
    <p class="fine-print">기본정보에 없는 원본 열을 표시 이름·자료형과 함께 저장합니다. 분류는 위 데이터 분류를 기본으로 사용하며 학생 상세보기의 같은 분류 안에 표시됩니다.</p>
    <div class="custom-mapping-list">${rows.length ? rows.map((item, customIndex) => `
      <div class="custom-mapping-row" data-custom-index="${customIndex}">
        <label>원본 열<select data-custom-source>${sourceOptions(item.sourceHeader)}</select></label>
        <label>표시 이름<input data-custom-name value="${escapeHtml(item.displayName || item.sourceHeader || "")}" placeholder="예: 팀 이름"></label>
        <label>자료형<select data-custom-type>
          <option value="TEXT" ${item.dataType === "TEXT" ? "selected" : ""}>문자</option>
          <option value="NUMBER" ${item.dataType === "NUMBER" ? "selected" : ""}>숫자</option>
          <option value="DATE" ${item.dataType === "DATE" ? "selected" : ""}>날짜</option>
          <option value="BOOLEAN" ${item.dataType === "BOOLEAN" ? "selected" : ""}>예/아니요</option>
          <option value="JSON" ${item.dataType === "JSON" ? "selected" : ""}>JSON</option>
        </select></label>
        <label>분류<select data-custom-category>${categoryOptions(item.category || sheet.editingCategory || sheet.dataCategory)}</select></label>
        <button class="row-action" type="button" data-remove-custom="${customIndex}">삭제</button>
      </div>`).join("") : '<div class="empty-state compact">추가된 사용자 정의 항목이 없습니다.</div>'}</div>
    <button class="button secondary" type="button" data-add-custom>사용자 정의 항목 추가</button>
  </details>`;
}

function valueMappingEditor(sheet) {
  const editingCategory = sheet.editingCategory || sheet.dataCategory;
  const fields = (sheet.valueMappingFields || []).filter((field) => field.category === editingCategory);
  if (!fields.length) return "";
  const unresolved = fields.reduce(
    (sum, field) => sum + field.values.filter((item) => !item.mappedValue).length,
    0
  );
  return `<details class="value-mapping-panel" ${unresolved ? "open" : ""}>
    <summary>표준값 변환 ${unresolved ? `<span class="mapping-alert">미지정 ${number(unresolved)}개</span>` : `<span class="mapping-ok">설정 완료</span>`}</summary>
    <p class="fine-print">원본 표현을 MySQL 표준값에 연결합니다. 자동 제안값을 확인하고, 미지정 값은 반드시 선택해주세요.</p>
    <div class="value-mapping-groups">${fields.map((field) => `
      <section class="value-mapping-group">
        <header><strong>${escapeHtml(field.label)}</strong><span>원본 열: ${escapeHtml(field.sourceHeader)}</span></header>
        <div class="value-mapping-list">${field.values.length ? field.values.map((item) => `
          <label class="value-mapping-row">
            <span class="source-value"><strong>${escapeHtml(item.sourceValue)}</strong><small>${number(item.count)}행</small></span>
            <select data-standard-value data-value-category="${escapeHtml(field.category)}" data-value-target="${escapeHtml(field.target)}" data-source-value="${escapeHtml(item.sourceValue)}">
              <option value="">표준값 선택</option>
              ${field.options.map((option) => `<option value="${escapeHtml(option.value)}" ${item.mappedValue === option.value ? "selected" : ""}>${escapeHtml(option.label)} (${escapeHtml(option.value)})</option>`).join("")}
            </select>
          </label>`).join("") : '<div class="empty-state compact">변환할 원본 값이 없습니다.</div>'}</div>
      </section>`).join("")}</div>
  </details>`;
}

function renderImportPreview() {
  const element = $("#importPreview");
  element.classList.remove("empty-state");
  if (!state.importSheets.length) {
    element.classList.add("empty-state");
    element.innerHTML = "데이터가 있는 탭을 찾지 못했습니다.";
    return;
  }
  element.innerHTML = state.importSheets.map((sheet, index) => {
    const warnings = sheet.warnings || [];
    const errors = sheet.errors || [];
    const editingCategory = sheet.editingCategory || sheet.dataCategory || "OTHER";
    const selectedCategories = decodeCategoryCodes(sheet.selectedCategories?.length ? sheet.selectedCategories : [sheet.dataCategory]);
    const identityMapping = sheet.identityMapping || Object.fromEntries(
      Object.entries(sheet.mapping || {}).filter(([target]) => IMPORT_MAPPING_FIELDS.some(([key]) => key === target))
    );
    const categoryMappings = sheet.categoryMappings || {};
    const currentCategoryMapping = categoryMappings[editingCategory] || {};
    const selectedLabels = selectedCategories.map(categoryLabel).join(", ") || "없음";
    const modeDescription = sheet.mode === "FORMAL"
      ? `학생을 한 번 연결하고 설정된 분류(${selectedLabels})를 함께 저장합니다.`
      : sheet.mode === "RAW_ONLY"
        ? "학생 테이블에는 반영하지 않고 원본 JSON만 보관합니다."
        : "이 탭은 읽거나 저장하지 않습니다.";
    const hasBasicCategory = selectedCategories.includes("BASIC") || editingCategory === "BASIC";
    const identityFields = hasBasicCategory ? IMPORT_MAPPING_FIELDS : STUDENT_LINK_MAPPING_FIELDS;
    const identityTitle = hasBasicCategory ? "학생 기본정보·연결 기준" : "학생 연결 기준";
    const identityDescription = selectedCategories.includes("BASIC")
      ? "학생 명부에 등록하거나 보완할 기본정보 열을 연결합니다."
      : "학생 연결에 사용하며, 일치하는 학생이 없을 때만 최소 식별정보로 등록합니다.";
    const categoryFields = relatedImportFields(sheet);
    const categorySummary = selectedCategories.length
      ? `<div class="selected-category-list"><strong>이관 대상</strong>${selectedCategories.map((category) => {
          const count = category === "BASIC"
            ? Object.keys(identityMapping).length
            : Object.keys(categoryMappings[category] || {}).length;
          return `<span>${escapeHtml(categoryLabel(category))} ${number(count)}개</span>`;
        }).join("")}</div>`
      : '<div class="selected-category-list warning"><strong>이관 대상</strong><span>선택된 분류 없음</span></div>';
    const previewHeaders = sheet.headers.slice(0, 12);
    const sampleTable = sheet.sampleRows?.length ? `<details class="sample-preview"><summary>샘플 행과 열 정렬 확인</summary><div class="table-wrap"><table><thead><tr>${previewHeaders.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead><tbody>${sheet.sampleRows.map((row) => `<tr>${previewHeaders.map((header) => `<td>${escapeHtml(row[header] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>` : "";
    return `<section class="preview-sheet sheet-config" data-sheet-index="${index}">
      <header><div><h3>${escapeHtml(sheet.sheetName)}</h3><p>데이터 ${number(sheet.rowCount)}행 · 자동 감지 헤더 ${sheet.detectedHeaderRow}행</p></div><span class="status-chip">${escapeHtml(statusLabel(sheet.mode))}</span></header>
      <div class="sheet-config-controls">
        <label>처리 방식<select data-sheet-mode>
          <option value="FORMAL" ${sheet.mode === "FORMAL" ? "selected" : ""}>정식 이관</option>
          <option value="RAW_ONLY" ${sheet.mode === "RAW_ONLY" ? "selected" : ""}>원본만 보관</option>
          <option value="EXCLUDE" ${sheet.mode === "EXCLUDE" ? "selected" : ""}>제외</option>
        </select></label>
        <div class="category-editor-control"><label>설정할 분류<select data-editing-category>
          ${DATA_CATEGORIES.map(([value, label]) => `<option value="${value}" ${editingCategory === value ? "selected" : ""}>${escapeHtml(label)}</option>`).join("")}
        </select></label><button class="row-action" type="button" data-toggle-category="${editingCategory}">${selectedCategories.includes(editingCategory) ? "이 분류 제외" : "이 분류 사용"}</button></div>
        <label>헤더 행<input data-header-row type="number" min="1" max="30" value="${sheet.headerRow}"></label>
      </div>
      <p class="mode-description">${modeDescription}</p>
      ${sheet.mode === "FORMAL" ? categorySummary : ""}
      ${sampleTable}
      ${sheet.mode === "FORMAL" ? `${mappingSection(identityTitle, `${identityDescription} 원본에 해당 열이 없으면 연결 안 함으로 두세요.`, sheet, identityFields, identityMapping, "identity")}${editingCategory !== "BASIC" ? mappingSection(`${categoryLabel(editingCategory)} 항목`, `${CATEGORY_IMPORT_HELP[editingCategory] || "해당 분류의 관리 정보를 연결합니다."} 원본에 같은 의미의 열이 있을 때만 연결하세요.`, sheet, categoryFields, currentCategoryMapping, editingCategory) : ""}${valueMappingEditor(sheet)}${customMappingEditor(sheet)}` : ""}
      ${warnings.length ? `<ul class="sheet-warning-list">${warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
      ${errors.length ? `<ul class="sheet-error-list">${errors.map((error) => `<li>${escapeHtml(error)}</li>`).join("")}</ul>` : ""}
    </section>`;
  }).join("");
}

function importFormData(includeConfigs = true) {
  const form = new FormData();
  form.append("file", state.importFile);
  form.append("referenceYear", $("#referenceYear").value);
  form.append("dataBundleName", $("#dataBundleName").value);
  form.append("importNote", $("#importNote").value);
  if (includeConfigs) form.append("sheetConfigs", JSON.stringify(importConfigs()));
  return form;
}

async function previewImport(event) {
  event.preventDefault();
  const file = $("#importFile").files[0];
  if (!file) return;
  state.importFile = file;
  state.importSheets = [];
  setImportValidation(false);
  $("#validateImportButton").disabled = true;
  $("#reanalyzeImportButton").classList.add("hidden");
  $("#importPreview").classList.add("empty-state");
  $("#importPreview").innerHTML = "파일을 분석하고 있습니다.";
  const data = await api("/api/imports/preview", { method: "POST", body: importFormData(false) });
  state.importSheets = data.sheets;
  renderImportPreview();
  $("#validateImportButton").disabled = !data.sheets.length;
  $("#reanalyzeImportButton").classList.toggle("hidden", !data.sheets.length);
}

async function reanalyzeImport() {
  if (!state.importFile) return;
  setImportValidation(false);
  $("#importPreview").innerHTML = '<div class="empty-state">지정한 헤더 행과 열 연결을 다시 분석하고 있습니다.</div>';
  const data = await api("/api/imports/preview", { method: "POST", body: importFormData(true) });
  state.importSheets = data.sheets;
  renderImportPreview();
}

async function validateImport() {
  if (!state.importFile) return;
  setImportValidation(false, "이관 설정을 검증하고 있습니다.");
  const data = await api("/api/imports/validate", { method: "POST", body: importFormData(true) });
  state.importSheets = data.sheets;
  renderImportPreview();
  if (data.valid) {
    const duplicates = data.completionDuplicates || [];
    const duplicateHtml = duplicates.length ? `<div class="notice warning"><strong>기존 이수자 중복 ${number(new Set(duplicates.map(row => row.studentId)).size)}명 · ${number(duplicates.length)}행</strong><span>신규 이수이력은 보존하며 양성인원 집계는 내부에서 확인합니다.</span></div>${detailTable(duplicates, [["sheet", "원본 탭"], ["row", "행"], ["name", "성명"], ["studentNumber", "학번"], [(row) => row.previous.map(p => `${statusLabel(p.level_code)} · ${p.program_name} · ${p.completion_date || ""}`).join(" / "), "기존 이수내역"]])}` : "";
    setImportValidation(true, `<strong>검증 통과</strong><br>정식 이관 ${number(data.totals.formalSheets)}개 탭 · 원본 보관 ${number(data.totals.rawOnlySheets)}개 탭 · 제외 ${number(data.totals.excludedSheets)}개 탭 · 총 ${number(data.totals.rows)}행${duplicateHtml}`);
  } else {
    setImportValidation(false, `<strong>검증 실패</strong><br>${data.errors.map(escapeHtml).join("<br>")}`);
  }
}

async function executeImport() {
  if (!state.importFile || !state.importValidated) return;
  if (!window.confirm("검증을 통과한 설정으로 로컬 MySQL에 이관할까요? 원본 Google Sheet는 변경되지 않습니다.")) return;
  const button = $("#executeImportButton");
  button.disabled = true;
  button.textContent = "이관 중…";
  try {
    const result = await api("/api/imports", { method: "POST", body: importFormData(true) });
    showToast(`이관 완료: ${result.imported}행 반영, ${result.review}행 검토, ${result.skipped}행 원본 보관·제외`);
    setImportValidation(false, "이관이 완료되었습니다. 같은 파일을 다시 이관하려면 다시 검증해주세요.");
    await loadImports();
  } finally {
    button.textContent = "3. DB에 이관";
  }
}

async function loadImports() {
  const data = await api("/api/imports");
  if (data.mode === "RUNS") renderImportRuns($("#importHistory"), data.rows);
  else renderImports($("#importHistory"), data.rows, { allowRollback: true });
}

function payloadObject(value) {
  if (!value) return {};
  if (typeof value === "object") return value;
  try { return JSON.parse(value); } catch { return { value }; }
}

async function loadReviews() {
  const data = await api("/api/reviews");
  state.reviews = data.rows.map((row) => ({ ...row, payload: payloadObject(row.candidate_payload) }));
  $("#reviewList").innerHTML = state.reviews.length ? state.reviews.map((row) => {
    const payload = row.payload;
    const candidate = payload.candidate || {};
    const matches = Array.isArray(payload.matches) ? payload.matches : [];
    const identityDetails = row.review_type === "STUDENT_IDENTITY_CONFLICT" ? `
      <div class="identity-review-grid">
        <div><strong>원본 학생</strong><span>${escapeHtml(candidate.name || "-")} · ${escapeHtml(candidate.studentNumber || "학번 없음")} · ${escapeHtml(candidate.email || "이메일 없음")}</span></div>
        <div><strong>판별 결과</strong><span>${escapeHtml(payload.reason || "동일인 여부 확인 필요")}</span></div>
        <div><strong>기존 후보</strong><span>${matches.length ? matches.map((match) => `#${match.id} ${match.name || "-"} / ${match.studentNumber || "학번 없음"} / ${match.email || "이메일 없음"} (${(match.matchedBy || []).join("+")})`).map(escapeHtml).join("<br>") : "자동으로 특정된 후보 없음"}</span></div>
      </div>` : "";
    const openActions = row.status === "OPEN"
      ? row.review_type === "STUDENT_IDENTITY_CONFLICT"
        ? `<div class="review-actions"><button class="button secondary" data-review-id="${row.id}" data-review-status="IGNORED">이관 제외</button><button class="button secondary" data-review-id="${row.id}" data-review-decision="CREATE_SEPARATE">별도 학생 등록</button><button class="button primary" data-review-id="${row.id}" data-review-decision="MERGE">동일인으로 병합</button></div>`
        : `<div class="review-actions"><button class="button secondary" data-review-id="${row.id}" data-review-status="IGNORED">이관 제외</button><button class="button primary" data-review-id="${row.id}" data-review-status="RESOLVED">확인 완료</button></div>`
      : "";
    return `<article class="review-item">
      <header><div><h3>${escapeHtml(row.review_type)}</h3><span class="muted">#${row.id} · ${escapeHtml(row.created_at)}</span></div><span class="status-chip ${String(row.status).toLowerCase()}">${escapeHtml(statusLabel(row.status))}</span></header>
      ${identityDetails}
      <pre>${escapeHtml(JSON.stringify(payload, null, 2))}</pre>
      ${openActions}
    </article>`;
  }).join("") : '<div class="empty-state">검토할 충돌 항목이 없습니다.</div>';
}

async function loadDatabaseSummary() {
  const data = await api("/api/database-summary");
  $("#databaseSummary").innerHTML = data.rows.map((row) => `
    <div class="database-item"><strong title="${escapeHtml(row.tableName)}">${escapeHtml(row.tableName)}</strong><span>${row.tableType === "VIEW" ? "조회 View" : `테이블 · 약 ${number(row.estimatedRows)}행`}</span></div>
  `).join("");
}

async function loadDataManagement() {
  const data = await api("/api/data-management/status");
  const metrics = [
    ["활성 학생", data.counts.activeStudents],
    ["휴지통 학생", data.counts.deletedStudents],
    ["프로그램 신청", data.counts.applications],
    ["활성 이관 탭", data.counts.activeImportBatches],
    ["이수증", data.counts.certificates],
    ["장학금 신청", data.counts.scholarshipApplications]
  ];
  $("#dataManagementMetrics").innerHTML = metrics.map(([label, value]) => `
    <article class="metric-card"><span>${escapeHtml(label)}</span><strong>${number(value)}</strong><small>현재 MySQL 기준</small></article>
  `).join("");
  $("#resetTestDataButton").disabled = !data.testResetEnabled;
  $("#resetTestDataStatus").textContent = data.testResetEnabled
    ? "테스트 데이터 초기화가 활성화되어 있습니다. 사용 후 반드시 다시 false로 변경하세요."
    : "현재 비활성화 상태입니다.";
}

async function restoreStudent(id) {
  await api(`/api/students/${id}/restore`, { method: "POST" });
  showToast("학생을 활성 목록으로 복구했습니다.");
  await loadStudents();
}

async function permanentlyDeleteStudent(id) {
  const impact = await api(`/api/students/${id}/delete-impact`);
  if (!impact.permanentDeleteAllowed) {
    const details = impact.blocking.length
      ? impact.blocking.map((item) => `${item.table} ${item.count}건`).join(", ")
      : "먼저 학생을 비활성화해야 합니다.";
    throw new Error(`영구 삭제할 수 없습니다: ${details}`);
  }
  const phrase = `영구삭제:${impact.student.public_id}`;
  const entered = window.prompt(`영구 삭제하면 복구할 수 없습니다. 계속하려면 아래 문구를 그대로 입력하세요.\n${phrase}`);
  if (entered !== phrase) {
    if (entered !== null) showToast("확인문구가 일치하지 않아 삭제하지 않았습니다.");
    return;
  }
  await api(`/api/students/${id}/permanent`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmation: entered })
  });
  showToast("학생 개인정보와 기본정보를 영구 삭제했습니다.");
  await loadStudents();
}

async function anonymizeStudent(id) {
  const impact = await api(`/api/students/${id}/delete-impact`);
  if (impact.anonymizeBlocked) {
    throw new Error("이수증 또는 장학금 신청정보가 있어 자동 개인정보 삭제가 차단되었습니다.");
  }
  const phrase = `개인정보삭제:${impact.student.public_id}`;
  const entered = window.prompt(`학생의 신청·수강 이력은 익명 상태로 남고 개인정보는 복구할 수 없습니다. 계속하려면 아래 문구를 입력하세요.\n${phrase}`);
  if (entered !== phrase) {
    if (entered !== null) showToast("확인문구가 일치하지 않아 처리하지 않았습니다.");
    return;
  }
  await api(`/api/students/${id}/anonymize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmation: entered })
  });
  $("#studentDialog").close();
  showToast("학생 개인정보를 삭제하고 연결 이력을 익명화했습니다.");
  await loadStudents();
}

function selectedStudentIds() {
  return [...state.selectedStudentIds];
}

async function bulkDeactivateStudents() {
  const ids = selectedStudentIds();
  if (!ids.length) return;
  if (!window.confirm(`선택한 ${ids.length}명을 비활성화하여 휴지통으로 이동할까요? 관련 이력은 삭제되지 않습니다.`)) return;
  const result = await api("/api/students/bulk-deactivate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids })
  });
  showToast(`${number(result.count)}명을 비활성화했습니다.`);
  await loadStudents();
}

async function bulkRestoreStudents() {
  const ids = selectedStudentIds();
  if (!ids.length) return;
  if (!window.confirm(`선택한 ${ids.length}명을 활성 학생 목록으로 복구할까요?`)) return;
  const result = await api("/api/students/bulk-restore", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids })
  });
  showToast(`${number(result.count)}명을 복구했습니다.`);
  await loadStudents();
}

async function bulkPermanentlyDeleteStudents() {
  const ids = selectedStudentIds();
  if (!ids.length) return;
  const impact = await api("/api/students/bulk-delete-impact", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids })
  });
  if (!impact.permanentDeleteAllowed) {
    const details = impact.blocked.map((student) => `${student.name}: ${student.reasons.join(", ")}`).join("\n");
    throw new Error(`선택 학생 전체를 삭제할 수 없습니다.\n${details}`);
  }
  const entered = window.prompt(`선택한 ${ids.length}명의 개인정보와 기본정보를 영구 삭제합니다. 한 명이라도 연결 기록이 있으면 전체 작업이 취소됩니다.\n계속하려면 아래 문구를 그대로 입력하세요.\n${impact.confirmation}`);
  if (entered !== impact.confirmation) {
    if (entered !== null) showToast("확인문구가 일치하지 않아 삭제하지 않았습니다.");
    return;
  }
  const result = await api("/api/students/bulk-permanent-delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids, confirmation: entered })
  });
  showToast(`${number(result.count)}명을 영구 삭제했습니다.`);
  await Promise.all([loadStudents(), loadDataManagement()]);
}

function openStudentExport() {
  const selectedOption = $("#studentExportScope option[value='SELECTED']");
  selectedOption.disabled = state.selectedStudentIds.size === 0;
  const financial=state.studentFinanceQuery||{},financialActive=Boolean(financial.min||financial.max||financial.searchField&&financial.searchField!=='all');
  $("#studentExportScope").value = state.selectedStudentIds.size ? "SELECTED" : (state.studentSearch || state.studentFilters.length||financialActive ? "SEARCH" : "ALL");
  $("#studentExportMessage").textContent = state.selectedStudentIds.size
    ? `현재 선택한 학생 ${number(state.selectedStudentIds.size)}명을 추출할 수 있습니다.`
    : "";
  $("#studentExportDialog").showModal();
}

async function exportStudentExcel(event) {
  event.preventDefault();
  const button = $("#executeStudentExportButton");
  const scope = $("#studentExportScope").value;
  if (scope === "SELECTED" && state.selectedStudentIds.size === 0) {
    $("#studentExportMessage").textContent = "추출할 학생을 먼저 선택해주세요.";
    return;
  }
  const include = $all("#studentExportForm input[type='checkbox']:checked").map((input) => input.value);
  button.disabled = true;
  button.textContent = "Excel 생성 중…";
  $("#studentExportMessage").textContent = "";
  try {
    const response = await fetch("/api/students/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scope,
        search: state.studentSearch,
        financeFilters: state.studentFinanceQuery,
        filters: state.studentFilters,
        filterLogic: state.studentFilterLogic,
        studentIds: [...state.selectedStudentIds],
        include
      })
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || `Excel 추출 실패 (${response.status})`);
    }
    const blob = await response.blob();
    const disposition = response.headers.get("content-disposition") || "";
    const matched = disposition.match(/filename\*=UTF-8''([^;]+)/i);
    const fileName = matched ? decodeURIComponent(matched[1]) : "학생정보.xlsx";
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    $("#studentExportDialog").close();
    showToast("Excel 파일을 생성했습니다.");
  } catch (error) {
    $("#studentExportMessage").textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = "Excel 파일 만들기";
  }
}

$("#loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#loginMessage").textContent = "";
  try {
    await api("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: $("#loginPassword").value })
    });
    $("#loginPassword").value = "";
    showApp();
  } catch (error) {
    $("#loginMessage").textContent = error.message;
  }
});

$all(".nav-item").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.page)));
$("#logoutButton").addEventListener("click", async () => { await api("/api/logout", { method: "POST" }); showLogin(); });
$("#studentSearchForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  state.studentSearch = $("#studentSearch").value.trim();
  try { await loadStudents(1); } catch (error) { showToast(`검색 실패: ${error.message}`); }
});
$("#toggleStudentFiltersButton").addEventListener("click", async () => {
  await ensureStudentFilterFields();
  const panel = $("#studentFilterPanel");
  panel.classList.toggle("hidden");
  if (!panel.classList.contains("hidden")) {
    state.studentFilterDraft = state.studentFilters.map((rule) => ({ ...rule, id: `${Date.now()}-${Math.random()}` }));
    state.studentFilterLogicDraft = state.studentFilterLogic;
    renderStudentFilters();
  }
});
$("#addStudentFilterButton").addEventListener("click", async () => {
  await ensureStudentFilterFields();
  if (state.studentFilterDraft.length >= 10) return showToast("상세 필터는 최대 10개까지 추가할 수 있습니다.");
  state.studentFilterDraft.push(newStudentFilter());
  renderStudentFilters();
});
$("#studentFilterRows").addEventListener("change", (event) => {
  const row = event.target.closest("[data-filter-id]");
  if (!row) return;
  const rule = state.studentFilterDraft.find((item) => item.id === row.dataset.filterId);
  if (!rule) return;
  const part = event.target.dataset.filterPart;
  if (part === "field") {
    rule.field = event.target.value;
    rule.operator = "CONTAINS";
    rule.value = "";
    renderStudentFilters();
  } else if (part === "operator") {
    rule.operator = event.target.value;
    renderStudentFilters();
  } else if (part === "value") {
    rule.value = event.target.value;
  }
});
$("#studentFilterRows").addEventListener("input", (event) => {
  if (event.target.dataset.filterPart !== "value") return;
  const row = event.target.closest("[data-filter-id]");
  const rule = state.studentFilterDraft.find((item) => item.id === row?.dataset.filterId);
  if (rule) rule.value = event.target.value;
});
$("#studentFilterRows").addEventListener("click", (event) => {
  const id = event.target.dataset.removeStudentFilter;
  if (!id) return;
  state.studentFilterDraft = state.studentFilterDraft.filter((item) => item.id !== id);
  renderStudentFilters();
});
$("#studentFilterLogic").addEventListener("change", (event) => {
  state.studentFilterLogicDraft = event.target.value === "OR" ? "OR" : "AND";
  renderStudentFilters();
});
$("#applyStudentFiltersButton").addEventListener("click", async () => {
  state.studentFilters = readStudentFilterDraft();
  state.studentFilterLogic = state.studentFilterLogicDraft;
  renderStudentFilters();
  try { await loadStudents(1); } catch (error) { showToast(`필터 적용 실패: ${error.message}`); }
});
$("#resetStudentFiltersButton").addEventListener("click", async () => {
  state.studentFilters = [];
  state.studentFilterLogic = "AND";
  state.studentFilterLogicDraft = "AND";
  state.studentFilterDraft = [];
  renderStudentFilters();
  try { await loadStudents(1); } catch (error) { showToast(`필터 초기화 실패: ${error.message}`); }
});
$("#newStudentButton").addEventListener("click", () => openStudent());
$("#exportStudentsButton").addEventListener("click", openStudentExport);
$all("[data-close-export]").forEach((button) => button.addEventListener("click", () => $("#studentExportDialog").close()));
$("#studentExportForm").addEventListener("submit", exportStudentExcel);
$("#studentPageSize").addEventListener("change", () => {
  state.studentLimit = Number($("#studentPageSize").value) || 30;
  loadStudents(1).catch((error) => showToast(error.message));
});
$("#trashStudentsButton").addEventListener("click", async () => {
  state.studentTrash = !state.studentTrash;
  state.studentPage = 1;
  try {
    await loadStudents();
  } catch (error) {
    state.studentTrash = !state.studentTrash;
    showToast(error.message);
  }
});
$("#closeStudentDialog").addEventListener("click", () => $("#studentDialog").close());
$all("[data-close-dialog]").forEach((button) => button.addEventListener("click", () => $("#studentDialog").close()));
$("#studentRelatedDetails").addEventListener("click", (event) => {
  const type = event.target.dataset.addRelated;
  if (type) openRelatedRecord(type);
  const customFieldId = event.target.dataset.editCustomField;
  if (customFieldId) openCustomFieldEditor(customFieldId);
});
$all("[data-close-related]").forEach((button) => button.addEventListener("click", () => $("#relatedRecordDialog").close()));
$("#relatedRecordForm").addEventListener("submit", saveRelatedRecord);
$("#studentRows").addEventListener("click", (event) => {
  const editId = event.target.dataset.editStudent;
  const restoreId = event.target.dataset.restoreStudent;
  const permanentDeleteId = event.target.dataset.permanentDeleteStudent;

  if (editId) openStudent(editId).catch((error) => showToast(error.message));
  if (restoreId) restoreStudent(restoreId).catch((error) => showToast(error.message));
  if (permanentDeleteId) permanentlyDeleteStudent(permanentDeleteId).catch((error) => showToast(error.message));
});
$("#studentRows").addEventListener("change", (event) => {
  const id = Number(event.target.dataset.selectStudent);
  if (!id) return;
  if (event.target.checked) state.selectedStudentIds.add(id);
  else state.selectedStudentIds.delete(id);
  updateStudentBulkControls();
});
$("#selectAllStudents").addEventListener("change", (event) => {
  $all("[data-select-student]").forEach((checkbox) => {
    checkbox.checked = event.target.checked;
    if (checkbox.checked) state.selectedStudentIds.add(Number(checkbox.dataset.selectStudent));
    else state.selectedStudentIds.delete(Number(checkbox.dataset.selectStudent));
  });
  updateStudentBulkControls();
});
$("#bulkDeactivateStudentsButton").addEventListener("click", () => bulkDeactivateStudents().catch((error) => showToast(error.message)));
$("#bulkRestoreStudentsButton").addEventListener("click", () => bulkRestoreStudents().catch((error) => showToast(error.message)));
$("#bulkDeleteStudentsButton").addEventListener("click", () => bulkPermanentlyDeleteStudents().catch((error) => showToast(error.message)));
$("#studentPagination").addEventListener("click", (event) => {
  if (event.target.disabled) return;
  const page = Number(event.target.dataset.studentPage);
  if (page) loadStudents(page,true).catch((error) => showToast(error.message));
});

$("#studentForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = $("#studentId").value;
  $("#studentFormMessage").textContent = "";
  try {
    await api(id ? `/api/students/${id}` : "/api/students", {
      method: id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(studentPayload())
    });
    $("#studentDialog").close();
    showToast(id ? "학생 정보를 수정했습니다." : "학생을 추가했습니다.");
    await loadStudents();
  } catch (error) {
    $("#studentFormMessage").textContent = error.message;
  }
});

$("#deleteStudentButton").addEventListener("click", async () => {
  const id = $("#studentId").value;
  if (!id || !window.confirm("이 학생을 비활성화할까요? 관련 이력은 삭제되지 않습니다.")) return;
  try {
    await api(`/api/students/${id}`, { method: "DELETE" });
    $("#studentDialog").close();
    showToast("학생을 비활성화했습니다.");
    await loadStudents();
  } catch (error) { showToast(error.message); }
});

$("#anonymizeStudentButton").addEventListener("click", () => {
  const id = $("#studentId").value;
  if (id) anonymizeStudent(id).catch((error) => showToast(error.message));
});

$("#resetTestDataButton").addEventListener("click", async () => {
  const phrase = "테스트 데이터 전체 삭제";
  const entered = window.prompt(`모든 학생·신청·수강·이수·장학금·이관 기록을 삭제합니다. 복구할 수 없습니다.\n계속하려면 아래 문구를 그대로 입력하세요.\n${phrase}`);
  if (entered !== phrase) {
    if (entered !== null) showToast("확인문구가 일치하지 않아 초기화하지 않았습니다.");
    return;
  }

  try {
    await api("/api/data-management/reset-test-data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmation: entered })
    });
    showToast("테스트 데이터를 모두 삭제했습니다. ENABLE_TEST_RESET을 다시 false로 변경하세요.");
    state.studentTrash = false;
    await Promise.all([loadDataManagement(), loadDashboard()]);
  } catch (error) {
    showToast(error.message);
  }
});

$("#importForm").addEventListener("submit", (event) => previewImport(event).catch((error) => showToast(error.message)));
$("#reanalyzeImportButton").addEventListener("click", () => reanalyzeImport().catch((error) => showToast(error.message)));
$("#validateImportButton").addEventListener("click", () => validateImport().catch((error) => showToast(error.message)));
$("#executeImportButton").addEventListener("click", () => executeImport().catch((error) => showToast(error.message)));
$("#importPreview").addEventListener("change", (event) => {
  const card = event.target.closest("[data-sheet-index]");
  if (!card) return;
  const sheet = state.importSheets[Number(card.dataset.sheetIndex)];
  if (!sheet) return;
  if (event.target.matches("[data-sheet-mode]")) {
    sheet.mode = event.target.value;
    renderImportPreview();
  } else if (event.target.matches("[data-editing-category]")) {
    sheet.editingCategory = event.target.value;
    sheet.dataCategory = event.target.value;
    sheet.categoryMappings ||= {};
    sheet.categoryMappings[sheet.editingCategory] ||= {};
    renderImportPreview();
  } else if (event.target.matches("[data-header-row]")) {
    sheet.headerRow = Math.max(Number(event.target.value || 1), 1);
  } else if (event.target.matches("[data-mapping-target]")) {
    const target = event.target.dataset.mappingTarget;
    const scope = event.target.dataset.mappingScope;
    if (scope === "identity") {
      sheet.identityMapping ||= {};
      if (event.target.value) sheet.identityMapping[target] = event.target.value;
      else delete sheet.identityMapping[target];
      if ((sheet.editingCategory || sheet.dataCategory) === "BASIC" && event.target.value) {
        sheet.selectedCategories = [...new Set([...(sheet.selectedCategories || []), "BASIC"])];
      }
    } else {
      sheet.categoryMappings ||= {};
      sheet.categoryMappings[scope] ||= {};
      if (event.target.value) {
        sheet.categoryMappings[scope][target] = event.target.value;
        sheet.selectedCategories = [...new Set([...(sheet.selectedCategories || []), scope])];
      } else {
        delete sheet.categoryMappings[scope][target];
      }
    }
    const valueCategory = scope === "identity"
      ? ((sheet.editingCategory || sheet.dataCategory) === "BASIC" ? "BASIC" : null)
      : scope;
    sheet.categoryValueMappings ||= {};
    if (valueCategory) sheet.categoryValueMappings[valueCategory] = {};
    sheet.valueMappingFields = [];
    renderImportPreview();
  } else if (event.target.matches("[data-standard-value]")) {
    const category = event.target.dataset.valueCategory;
    const target = event.target.dataset.valueTarget;
    const sourceValue = event.target.dataset.sourceValue;
    sheet.categoryValueMappings ||= {};
    sheet.categoryValueMappings[category] ||= {};
    sheet.categoryValueMappings[category][target] ||= {};
    if (event.target.value) sheet.categoryValueMappings[category][target][sourceValue] = event.target.value;
    else delete sheet.categoryValueMappings[category][target][sourceValue];
    const field = (sheet.valueMappingFields || []).find((item) => item.category === category && item.target === target);
    const item = field?.values.find((value) => value.sourceValue === sourceValue);
    if (item) item.mappedValue = event.target.value;
  } else if (event.target.closest("[data-custom-index]")) {
    const row = event.target.closest("[data-custom-index]");
    const item = sheet.customMappings?.[Number(row.dataset.customIndex)];
    if (!item) return;
    if (event.target.matches("[data-custom-source]")) {
      item.sourceHeader = event.target.value;
      item.fieldKey = customFieldKey(sheet.sheetName, item.sourceHeader);
      if (!item.displayName) {
        item.displayName = item.sourceHeader;
        const nameInput = row.querySelector("[data-custom-name]");
        if (nameInput) nameInput.value = item.displayName;
      }
    }
    if (event.target.matches("[data-custom-name]")) item.displayName = event.target.value.trim();
    if (event.target.matches("[data-custom-type]")) item.dataType = event.target.value;
    if (event.target.matches("[data-custom-category]")) item.category = canonicalCategory(event.target.value);
  }
  setImportValidation(false, "설정이 변경되었습니다. 이관 전 검증을 다시 실행해주세요.");
});
$("#importPreview").addEventListener("click", (event) => {
  const helpIcon = event.target.closest(".mapping-help-icon");
  const wasOpen = helpIcon?.classList.contains("is-open");
  $all(".mapping-help-icon.is-open").forEach((icon) => icon.classList.remove("is-open"));
  if (helpIcon) {
    event.preventDefault();
    event.stopPropagation();
    if (!wasOpen) helpIcon.classList.add("is-open");
    return;
  }
  const card = event.target.closest("[data-sheet-index]");
  if (!card) return;
  const sheet = state.importSheets[Number(card.dataset.sheetIndex)];
  if (!sheet) return;
  if (event.target.matches("[data-toggle-category]")) {
    const category = event.target.dataset.toggleCategory;
    const selected = new Set(sheet.selectedCategories || []);
    if (selected.has(category)) {
      if (selected.size === 1) {
        showToast("정식 이관에는 이관할 분류가 하나 이상 필요합니다.");
        return;
      }
      selected.delete(category);
    } else selected.add(category);
    sheet.selectedCategories = [...selected];
    renderImportPreview();
    setImportValidation(false, "이관 대상 분류가 변경되었습니다. 이관 전 검증을 다시 실행해주세요.");
  }
  if (event.target.matches("[data-add-custom]")) {
    sheet.customMappings ||= [];
    sheet.customMappingOpen = true;
    sheet.customMappings.push({
      sourceHeader: "", fieldKey: "", displayName: "", dataType: "TEXT",
      category: canonicalCategory(sheet.editingCategory || sheet.dataCategory) === "BASIC"
        ? "OTHER" : canonicalCategory(sheet.editingCategory || sheet.dataCategory)
    });
    renderImportPreview();
    setImportValidation(false, "사용자 정의 항목이 추가되었습니다. 원본 열과 표시 이름을 설정해주세요.");
  }
  if (event.target.matches("[data-remove-custom]")) {
    sheet.customMappingOpen = true;
    sheet.customMappings.splice(Number(event.target.dataset.removeCustom), 1);
    renderImportPreview();
    setImportValidation(false, "사용자 정의 항목이 삭제되었습니다. 이관 전 검증을 다시 실행해주세요.");
  }
});
$("#importHistory").addEventListener("click", async (event) => {
  const runId = event.target.dataset.rollbackRun;
  const batchId = event.target.dataset.rollbackImport;
  if (!runId && !batchId) return;
  if (!window.confirm("이 업로드 실행에 포함된 모든 탭 이관을 되돌릴까요? 이관 후 별도로 연결된 신청·수강 기록이 있으면 안전을 위해 중단됩니다.")) return;
  event.target.disabled = true;
  try {
    const endpoint = runId ? `/api/import-runs/${runId}/rollback` : `/api/imports/${batchId}/rollback`;
    const result = await api(endpoint, { method: "POST" });
    showToast(`업로드 롤백 완료: 생성 ${number(result.removed)}건 제거, 기존 정보 ${number(result.restored)}건 복원`);
    await loadImports();
    await loadDashboard();
  } catch (error) {
    showToast(error.message);
    event.target.disabled = false;
  }
});
$("#repairResolvedReviewsButton").addEventListener("click", async (event) => {
  if (!window.confirm("이전에 병합 완료한 충돌 건의 중복 학생 마스터와 신청·수강·이수 관련정보를 보완할까요? 대표 학생에 정보를 모으고, 중복 학생은 활성 목록에서 제외합니다.")) return;
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const result = await api("/api/reviews/repair-resolved-related", { method: "POST" });
    showToast(`기존 병합 보완: 중복 학생 ${number(result.mergedStudents)}명 통합 · 관련정보 신규 ${number(result.repaired)}건 · 기존 유지 ${number(result.reused)}건 · 실패 ${number(result.failed)}건`);
    await Promise.all([loadReviews(), loadDashboard(), loadStudents(1)]);
  } catch (error) {
    showToast(error.message);
  } finally {
    button.disabled = false;
  }
});
$("#reviewList").addEventListener("click", async (event) => {
  const id = event.target.dataset.reviewId;
  const status = event.target.dataset.reviewStatus;
  const decision = event.target.dataset.reviewDecision;
  if (!id || (!status && !decision)) return;
  try {
    if (decision) {
      const review = state.reviews.find((item) => Number(item.id) === Number(id));
      const candidate = review?.payload?.candidate || {};
      const matches = Array.isArray(review?.payload?.matches) ? review.payload.matches : [];
      if (decision === "MERGE") {
        const choices = matches.map((match) => `#${match.id} ${match.name || "-"} (${match.studentNumber || "학번 없음"}, ${match.email || "이메일 없음"})`).join("\n");
        const defaultTarget = matches.length === 1 ? String(matches[0].id) : "";
        const targetStudentId = window.prompt(`병합할 기존 학생의 DB 번호를 입력하세요.\n${choices || "후보가 자동 표시되지 않았습니다. 학생 관리에서 DB 번호를 확인하세요."}`, defaultTarget);
        if (targetStudentId === null) return;
        if (!/^\d+$/.test(targetStudentId.trim())) throw new Error("병합할 학생의 DB 번호를 숫자로 입력해주세요.");
        if (!window.confirm("선택한 기존 학생에게 이 원본 행을 연결할까요? 충돌하는 학번·이메일은 자동으로 덮어쓰지 않습니다.")) return;
        const result = await api(`/api/reviews/${id}/student-identity`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision, targetStudentId: Number(targetStudentId) })
        });
        showToast(result.skippedIdentifiers?.length
          ? `동일인으로 연결했습니다. 충돌 정보는 유지하지 않았습니다: ${result.skippedIdentifiers.join(", ")}`
          : "동일인으로 연결했습니다.");
      } else {
        const studentNumber = window.prompt("별도 학생의 학번을 입력하세요. 기존 학생과 중복되지 않아야 합니다.", candidate.studentNumber || "");
        if (studentNumber === null) return;
        const email = window.prompt("별도 학생의 이메일을 입력하세요. 기존 학생과 중복되지 않아야 합니다.", candidate.email || "");
        if (email === null) return;
        if (!studentNumber.trim() && !email.trim()) throw new Error("학번 또는 이메일을 하나 이상 입력해주세요.");
        if (!window.confirm("입력한 식별정보로 별도 학생을 새로 등록할까요?")) return;
        await api(`/api/reviews/${id}/student-identity`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision, studentNumber, email })
        });
        showToast("별도 학생으로 등록했습니다.");
      }
      await Promise.all([loadReviews(), loadDashboard()]);
      return;
    }

    const resolution = window.prompt("처리 메모를 입력하세요.", "관리자 확인");
    if (resolution === null) return;
    await api(`/api/reviews/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, resolution })
    });
    await loadReviews();
  } catch (error) { showToast(error.message); }
});

(async function initialize() {
  try {
    await checkSetup();
    const session = await api("/api/session");
    if (session.authenticated) showApp(); else showLogin();
  } catch (error) {
    $("#loginMessage").textContent = `프로그램 초기화 실패: ${error.message}`;
  }
})();
