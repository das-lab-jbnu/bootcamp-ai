const crypto = require("crypto");
const DEFAULT_POLICY = Object.freeze({ version: 2, lifetimeCap: 1500000, consumeMileage: false,
  tiers: [{ minimumMileage: 150, amount: 1500000 }, { minimumMileage: 100, amount: 1200000 },
    { minimumMileage: 60, amount: 750000 }] });
const REVIEW_CHECKS = Object.freeze({
  programCompleted: "중·고급 교육프로그램 이수 완료·이수증 확인",
  twoCourses: "중급 이상 과목 2개 이상 이수 확인",
  nonCredit: "지정 비교과 1개 이상 이수 확인",
  academic: "해당 지급 기준시점 재학 확인(휴학·졸업·졸업유예 제외)",
  notEmployed: "기취업·재직자 제외 확인",
  evidence: "항목별 증빙 및 생활비성 활동계획·결과보고 내부 검수 확인",
  noOverlap: "타 사업단 지급·학생인건비 등 중복 지원 제한 확인",
  participation: "지급 대상 학기 참여 확인"
});
const SEMESTERS = Object.freeze({ SPRING: "1학기", SUMMER: "여름계절", FALL: "2학기", WINTER: "겨울계절", UNKNOWN: "미확인" });
const RULES = Object.freeze([
  ["COURSE_BASIC", "초급 과목 이수", 20, "ENROLLMENT"],
  ["COURSE_MIDDLE", "중·고급 과목 이수", 50, "ENROLLMENT"],
  ["BRIEFING", "간담회·설명회·특강·세미나 참석", 5, "ACTIVITY"],
  ["VISIT", "기업탐방·현장견학", 30, "ACTIVITY"],
  ["EXHIBITION", "전시회 참여", 30, "ACTIVITY"],
  ["COMPETITION_1", "공모전 1등", 30, "AWARD"], ["COMPETITION_2", "공모전 2등", 20, "AWARD"],
  ["COMPETITION_3", "공모전 3등", 10, "AWARD"], ["CONTEST_1", "경진대회 1등", 50, "AWARD"],
  ["CONTEST_2", "경진대회 2등", 30, "AWARD"], ["CONTEST_3", "경진대회 3등", 10, "AWARD"],
  ["EQUIPMENT", "산학 공동활용장비교육", 20, "ACTIVITY"], ["COMPANY", "기업연계 프로그램", 30, "ACTIVITY"],
  ["CAREER", "취업연계 프로그램", 30, "ACTIVITY"], ["RESEARCH", "산학공동기술개발과제", 40, "ACTIVITY"]
].map(([code,name,points,sourceType])=>Object.freeze({ code,name,points,sourceType,version:1 })));
function object(value, fallback = null) {
  if (!value) return fallback;
  if (typeof value === "object") return value;
  try { return JSON.parse(value); } catch { return fallback; }
}
function basisHash(context) {
  return crypto.createHash("sha256").update(JSON.stringify({ academicStatus: context.student?.academic_status,
    completions: context.completions.map(x=>[x.id,x.level_code,x.status,x.completion_date]),
    courses: context.courses.map(x=>[x.id,x.status,x.course_name,x.level_code,x.education_category,x.completed_at,
      x.reference_year,x.semester,x.completion_reference,x.evidence_reference]),
    mileage: context.ledger.map(x=>[x.id,Number(x.points),x.status]) })).digest("hex");
}
function reviewStatus(checks) {
  const values=Object.keys(REVIEW_CHECKS).map(key=>checks[key]);
  return values.some(x=>x===false)?"NOT_ELIGIBLE":values.every(x=>x===true)?"ELIGIBLE":"UNDER_REVIEW";
}
function samePolicy(a,b) {
  const tiers=p=>(Array.isArray(p?.tiers)?p.tiers:[]).map(t=>[Number(t.minimumMileage),Number(t.amount)]);
  return Boolean(a&&b&&Number(a.version)===Number(b.version)&&Number(a.lifetimeCap)===Number(b.lifetimeCap)
    &&a.consumeMileage===b.consumeMileage&&JSON.stringify(tiers(a))===JSON.stringify(tiers(b)));
}
function benefitSummary(context, policy = DEFAULT_POLICY, excludingRecordId = null) {
  const approved=context.ledger.filter(x=>x.status==="APPROVED");
  const mileage=Math.round(approved.reduce((s,x)=>s+Number(x.points),0)*100)/100;
  const matched=policy.tiers.find(t=>mileage>=t.minimumMileage);
  const amount=Math.min(matched?.amount||0,policy.lifetimeCap);
  const records=context.payments.filter(x=>!(x.origin==="LOCAL" && Number(x.id)===Number(excludingRecordId)));
  const paid=records.filter(x=>x.status==="PAID").reduce((s,x)=>s+Number(x.amount),0);
  const pending=records.filter(x=>["APPROVED","PLANNED","PROCESSING"].includes(x.status)).reduce((s,x)=>s+Number(x.amount),0);
  const unknown=records.filter(x=>x.status==="UNVERIFIED");
  const review=context.assessments[0];
  const reviewedPolicy=object(review?.basis_snapshot)?.policy;
  const currentReview=Boolean(review && review.basis_hash===basisHash(context)
    && samePolicy(reviewedPolicy,policy));
  const qualified=currentReview && review.status==="ELIGIBLE";
  const additional=unknown.length?null:Math.max(0,amount-paid-pending);
  return { mileage,amount, minimumMileage:matched?.minimumMileage??null,
    earned:approved.filter(x=>Number(x.points)>0&&x.source_type!=="REVERSAL").reduce((s,x)=>s+Number(x.points),0),
    adjustment:approved.filter(x=>Number(x.points)<0||x.source_type==="REVERSAL").reduce((s,x)=>s+Number(x.points),0),
    pendingPoints:context.ledger.filter(x=>x.status==="PENDING").reduce((s,x)=>s+Number(x.points),0),
    paid,pending,unverifiedCount:unknown.length,unverifiedAmount:unknown.reduce((s,x)=>s+Number(x.amount),0),
    lifetimeCap:policy.lifetimeCap,remainingCap:Math.max(0,policy.lifetimeCap-paid-pending),
    capReached:paid>=policy.lifetimeCap,overCap:paid+pending>policy.lifetimeCap,
    additionalEstimate:additional,payableAmount:qualified?additional:null,
    reviewStatus:currentReview?review.status:"UNDER_REVIEW",reviewCurrent:currentReview,
    basisHash:basisHash(context),consumeMileage:false };
}
function completionDuplicates(existing,input) {
  const completed=existing.filter(x=>x.status==="COMPLETED");
  const exact=existing.filter(x=>Number(x.program_offering_id)===Number(input.programOfferingId));
  return { alreadyRegistered:exact.length>0,hasPreviousCompletion:completed.length>0,
    sameLevel:completed.some(x=>x.level_code===input.levelCode),
    message:exact.length?"동일 과정·운영회차 이수내역이 이미 등록돼 있습니다.":completed.length
      ?"기존 이수자입니다. 신규 이수이력은 보존하며 양성인원 집계 여부는 내부에서 판단합니다.":"기존 확정 이수내역이 없습니다.",records:completed };
}
function authorizePayment(context,policy,record,excludingId=null) {
  const summary=benefitSummary(context,policy,excludingId);
  const reject=message=>{throw Object.assign(new Error(message),{statusCode:409});};
  if(!["APPROVED","PAID"].includes(record.status))return {summary,assessmentId:null};
  if(summary.unverifiedCount)reject("과거 지급 여부가 미확인인 내역을 먼저 확인해주세요. 공란을 0원으로 처리하지 않습니다.");
  if(summary.paid+summary.pending+record.amount>policy.lifetimeCap)reject("학생당 사업 전체 누적 150만원 한도(지급 대기액 포함)를 초과합니다.");
  if(record.scholarshipType==="UNKNOWN")reject("등록금성·생활비성 구분을 확인해주세요.");
  if(record.status==="PAID"&&(!record.paidOn||!record.paymentReference))reject("지급 완료에는 실제 지급일과 이체·회계 확인 근거가 필요합니다.");
  if(record.status==="PAID"&&record.historicalVerification===true) {
    if(!record.note||!record.paymentReference)reject("과거 지급 완료 확인에는 확인 근거와 사유가 필요합니다.");
    return {summary,assessmentId:null};
  }
  const review=context.assessments[0];
  if(!summary.reviewCurrent||summary.reviewStatus!=="ELIGIBLE")reject("현재 자료 기준 장학금 자격 심사를 먼저 완료해주세요.");
  if(Number(review.reference_year)!==Number(record.referenceYear)||review.semester!==record.semester)reject("심사한 학기와 지급 대상 학기가 다릅니다.");
  if(record.amount>summary.additionalEstimate)reject("현재 점수에 따른 추가 산정액을 초과합니다.");
  return {summary,assessmentId:review.id};
}
module.exports={DEFAULT_POLICY,REVIEW_CHECKS,RULES,SEMESTERS,object,basisHash,reviewStatus,benefitSummary,completionDuplicates,authorizePayment};
