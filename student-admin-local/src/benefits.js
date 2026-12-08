const crypto = require("crypto");
const ListTools=require('../public/list-tools');
const { RULES, REVIEW_CHECKS, SEMESTERS, object, basisHash, reviewStatus, benefitSummary, authorizePayment } = require("./benefit-policy");
const { loadScholarshipMileagePolicy } = require("./scholarship");

const NEW_TABLES = ["mileage_entry_details","course_offering_benefit_settings","student_benefit_assessments","student_scholarship_records"];
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
function text(value, max = 1000) { return String(value ?? "").trim().slice(0,max) || null; }
function positiveId(value) {
  const n=Number(value); if (!Number.isSafeInteger(n)||n<=0) throw fail("학생·내역 번호를 확인해주세요."); return n;
}
function numeric(value,{integer=false,negative=false,max=10000000}={}) {
  if(value===null||value===undefined||String(value).trim()==="") throw fail("금액·점수를 입력해주세요.");
  const n=Number(value);
  if(!Number.isFinite(n)||!n||(!negative&&n<0)||Math.abs(n)>max||(integer&&!Number.isSafeInteger(n))
    || Math.abs(Math.round(n*100)-n*100)>0.00001) throw fail("금액·점수의 범위 또는 형식을 확인해주세요.");
  return n;
}
function dateOnly(value,required=true) {
  const v=text(value,40);
  if(!v&&!required)return null;
  const parsed=new Date(`${v}T00:00:00Z`);
  if(!v||!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==v)
    throw fail("발생일·지급일은 유효한 YYYY-MM-DD 형식으로 입력해주세요.");
  return v;
}
function year(value) { const n=Number(value);if(!Number.isInteger(n)||n<2000||n>2100)throw fail("기준연도를 확인해주세요.");return n; }
function semester(value,allowUnknown=false) {
  if(!SEMESTERS[value]||(!allowUnknown&&value==="UNKNOWN"))throw fail("해당 학기를 선택해주세요.");return value;
}
async function schemaReady(db) {
  const [rows]=await db.execute(`SELECT table_name FROM information_schema.tables
    WHERE table_schema=DATABASE() AND table_name IN (${NEW_TABLES.map(()=>"?").join(",")})`,NEW_TABLES);
  return rows.length===NEW_TABLES.length;
}
async function assertReady(db) {
  if(!await schemaReady(db))throw fail("장학금·마일리지 DB 설정이 필요합니다. migrations/20261204_benefits.sql을 먼저 적용해주세요.",503);
}
async function audit(db,action,entity,id,before,after) {
  await db.execute(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,before_values,after_values)
    VALUES ('ADMIN',?,?,?,?,?)`,[action,entity,String(id),before?JSON.stringify(before):null,after?JSON.stringify(after):null]);
}
async function lockStudent(db,id) {
  const [rows]=await db.execute("SELECT id FROM students WHERE id=? AND deleted_at IS NULL FOR UPDATE",[id]);
  if(!rows.length)throw fail("학생을 찾을 수 없습니다.",404);
}
async function contexts(db,id=null,{ready=true}={}) {
  const filter=column=>id===null?column+' IN (SELECT id FROM students WHERE deleted_at IS NULL)':column+'=?';
  const params=id===null?[]:[id];
  const [students]=await db.execute(`SELECT s.id,s.name,s.student_number,s.academic_status,i.name AS institution_name,d.name AS department_name,
    (SELECT email FROM student_emails se WHERE se.student_id=s.id ORDER BY se.is_primary DESC,se.id DESC LIMIT 1) AS email
    FROM students s LEFT JOIN institutions i ON i.id=s.institution_id LEFT JOIN departments d ON d.id=s.department_id
    WHERE ${id===null?'1=1':'s.id=?'} AND s.deleted_at IS NULL`,params);
  if(id!==null&&!students.length)throw fail("학생을 찾을 수 없습니다.",404);
  const [ledger]=await db.execute(`SELECT ml.*,mr.rule_code,${ready?"md.event_code,md.quantity,md.evidence_reference,md.source_reference,md.rule_snapshot":"NULL AS event_code,NULL AS quantity,NULL AS evidence_reference,NULL AS source_reference,NULL AS rule_snapshot"}
    FROM mileage_ledger ml LEFT JOIN mileage_rules mr ON mr.id=ml.mileage_rule_id
    ${ready?"LEFT JOIN mileage_entry_details md ON md.ledger_id=ml.id":""}
    WHERE ${filter('ml.student_id')} ORDER BY ml.id DESC`,params);
  const [courses]=await db.execute(`SELECT e.student_id,e.id,e.status,e.completed_at,e.course_offering_id,c.name AS course_name,
    CASE WHEN JSON_UNQUOTE(JSON_EXTRACT(e.completion_evidence,'$.benefitLevelCode')) IN ('BASIC','INTERMEDIATE','ADVANCED')
      THEN JSON_UNQUOTE(JSON_EXTRACT(e.completion_evidence,'$.benefitLevelCode')) ELSE COALESCE(c.level_code,p.level_code) END AS level_code,
    JSON_UNQUOTE(JSON_EXTRACT(e.completion_evidence,'$.benefitEvidenceReference')) AS completion_reference,
    c.course_type,co.starts_at,co.ends_at,po.year,
    ${ready?"bs.education_category,bs.reference_year,bs.semester,bs.evidence_reference":"NULL AS education_category,NULL AS reference_year,NULL AS semester,NULL AS evidence_reference"}
    FROM enrollments e JOIN course_offerings co ON co.id=e.course_offering_id JOIN courses c ON c.id=co.course_id
    LEFT JOIN program_offerings po ON po.id=co.program_offering_id LEFT JOIN programs p ON p.id=po.program_id
    ${ready?"LEFT JOIN course_offering_benefit_settings bs ON bs.course_offering_id=co.id":""}
    WHERE ${filter('e.student_id')} ORDER BY e.id`,params);
  const [completions]=await db.execute(`SELECT pc.student_id,pc.id,pc.level_code,pc.status,pc.completion_date,pc.program_offering_id,
    p.name AS program_name,po.year,po.round_code FROM program_completions pc JOIN program_offerings po ON po.id=pc.program_offering_id
    JOIN programs p ON p.id=po.program_id WHERE ${filter('pc.student_id')} ORDER BY pc.id`,params);
  const [legacy]=await db.execute(`SELECT sa.student_id,sp.id,sp.payment_amount AS amount,sp.status,sp.paid_at AS paid_on,
    sp.payment_reference,sp.internal_note,sr.name AS title,sr.academic_year AS reference_year,sr.semester,
    sa.id AS application_id FROM scholarship_payments sp JOIN scholarship_applications sa ON sa.id=sp.scholarship_application_id
    JOIN scholarship_rounds sr ON sr.id=sa.scholarship_round_id WHERE ${filter('sa.student_id')} ORDER BY sp.id DESC`,params);
  const [applications]=await db.execute(`SELECT sa.student_id,sa.id,sa.status,sa.requested_amount,sr.name AS title,
    sr.academic_year AS reference_year,sr.semester FROM scholarship_applications sa
    JOIN scholarship_rounds sr ON sr.id=sa.scholarship_round_id
    WHERE ${filter('sa.student_id')} AND sa.status IN ('APPROVED','PAID')`,params);
  const allPayments=legacy.map(x=>({...x,origin:"LEGACY",scholarship_type:"UNKNOWN"}));
  // 승인 신청서에 아직 지급행이 없더라도 이미 승인한 금액을 다시 배정하지 않습니다.
  for(const app of applications) {
    const rows=legacy.filter(x=>Number(x.application_id)===Number(app.id));
    const allocated=rows.filter(x=>["PAID","PLANNED","PROCESSING"].includes(x.status)).reduce((s,x)=>s+Number(x.amount),0);
    const remainder=Math.max(0,Number(app.requested_amount||0)-allocated);
    if(remainder>0 || app.requested_amount===null)allPayments.push({...app,id:`application-${app.id}`,origin:"LEGACY_APPLICATION",
      amount:remainder,status:app.status==="PAID"||app.requested_amount===null?"UNVERIFIED":"APPROVED"});
  }
  let assessments=[];
  if(ready) {
    const [local]=await db.execute(`SELECT * FROM student_scholarship_records WHERE ${filter('student_id')} ORDER BY id DESC`,params);
    allPayments.unshift(...local.map(x=>({...x,origin:"LOCAL"})));
    [assessments]=await db.execute(`SELECT * FROM student_benefit_assessments WHERE ${filter('student_id')} ORDER BY id DESC`,params);
  }
  const group=rows=>{const map=new Map();for(const row of rows){const key=Number(row.student_id);if(!map.has(key))map.set(key,[]);map.get(key).push(row);}return map;};
  const groups=[ledger,courses,completions,allPayments,assessments].map(group);
  return students.map(student=>({student,...Object.fromEntries(['ledger','courses','completions','payments','assessments'].map((key,index)=>[key,groups[index].get(Number(student.id))||[]]))}));
}
async function context(db,id,options){return (await contexts(db,id,options))[0];}
async function listBenefitStudents(db){
  const ready=await schemaReady(db),policy=await loadScholarshipMileagePolicy(db);
  const rows=(await contexts(db,null,{ready})).map(c=>({...c.student,...benefitSummary(c,policy)}));
  return {rows,ready,policy};
}

function activeLegacyBase(c) {
  const cancelled=new Set(c.ledger.filter(x=>x.status==="APPROVED"&&x.reverses_entry_id).map(x=>Number(x.reverses_entry_id)));
  return c.ledger.filter(x=>x.status==="APPROVED"&&Number(x.points)===100&&x.source_type==="COMPLETION"
    && !cancelled.has(Number(x.id)) && (String(x.idempotency_key).startsWith("INTERMEDIATE_COMPLETION_100:")
      ||x.rule_code==="INTERMEDIATE_COMPLETION"||x.description==="중급 과정 이수 마일리지"));
}
function coursePlan(c,policy) {
  const completed=c.courses.filter(x=>x.status==="COMPLETED");
  const reversed=new Set(c.ledger.filter(x=>x.status==="APPROVED"&&x.reverses_entry_id).map(x=>Number(x.reverses_entry_id)));
  const items=completed.map(row=>{
    const rule=RULES.find(r=>r.code===(row.level_code==="BASIC"?"COURSE_BASIC":"COURSE_MIDDLE"));
    const history=c.ledger.filter(x=>(x.source_type==="ENROLLMENT"&&Number(x.source_id)===Number(row.id))
      ||String(x.idempotency_key).startsWith(`COURSE_ENROLLMENT:${row.id}:`)||x.idempotency_key===`COURSE_ENROLLMENT:${row.id}`);
    const existing=history.find(x=>["APPROVED","PENDING"].includes(x.status)&&!reversed.has(Number(x.id)));
    const rawDate=row.completed_at||row.ends_at;
    const occurredOn=rawDate?String(rawDate).slice(0,10):null;
    const issue=!["BASIC","INTERMEDIATE","ADVANCED"].includes(row.level_code)?"교육단계 확인 필요":!occurredOn?"이수일 확인 필요":null;
    return {...row,points:rule.points,rule,occurredOn,existingId:existing?.id||null,issue,
      entryKey:history.length?`COURSE_ENROLLMENT:${row.id}:V${history.length+1}`:`COURSE_ENROLLMENT:${row.id}`};
  });
  const legacy=activeLegacyBase(c);
  const pending=items.filter(x=>!x.existingId&&!x.issue);
  const canReplace=completed.filter(x=>["INTERMEDIATE","ADVANCED"].includes(x.level_code)).length>=2;
  const current=benefitSummary(c,policy).mileage;
  const delta=pending.reduce((s,x)=>s+x.points,0)-legacy.reduce((s,x)=>s+Number(x.points),0);
  const plan={items,legacy,canReplace,current,proposed:current+delta,delta};
  plan.token=crypto.createHash("sha256").update(JSON.stringify({hash:basisHash(c),plan})).digest("hex");
  return plan;
}
async function insertLedger(db,{studentId,rule=null,sourceType,sourceId=null,key,points,status="PENDING",occurredOn,description,
  evidence=null,source=null,eventCode=null,quantity=null,reverses=null,note=null}) {
  if(status==="APPROVED"&&!evidence&&!source)throw fail("승인 적립에는 증빙 또는 확인된 원본 근거가 필요합니다.");
  if(eventCode) {
    const [duplicates]=await db.execute(`SELECT ml.id FROM mileage_ledger ml JOIN mileage_entry_details md ON md.ledger_id=ml.id
      WHERE ml.student_id=? AND md.event_code=? AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(md.rule_snapshot,'$.code')),'ADJUSTMENT')=? LIMIT 1`,
      [studentId,eventCode,rule?.code||"ADJUSTMENT"]);
    if(duplicates.length)throw fail("같은 학생·활동·항목의 적립 내역이 이미 있습니다. 원본을 확인해주세요.",409);
  }
  const [result]=await db.execute(`INSERT INTO mileage_ledger (student_id,source_type,source_id,idempotency_key,points,status,
    occurred_on,approved_at,reverses_entry_id,description,internal_note) VALUES (?,?,?,?,?,?,?,${status==="APPROVED"?"NOW(3)":"NULL"},?,?,?)`,
    [studentId,sourceType,sourceId,key,points,status,occurredOn,reverses,description,note]);
  await db.execute(`INSERT INTO mileage_entry_details (ledger_id,event_code,quantity,rule_snapshot,evidence_reference,source_reference)
    VALUES (?,?,?,?,?,?)`,[result.insertId,eventCode,quantity,rule?JSON.stringify(rule):null,evidence,source]);
  await audit(db,"MILEAGE_CREATE","mileage_ledger",result.insertId,null,{studentId,sourceType,points,status,description,key});
  return result.insertId;
}
async function reverseEntry(db,entry,{reason,evidence,date,keyPrefix="REVERSE"}) {
  const [existing]=await db.execute("SELECT id FROM mileage_ledger WHERE reverses_entry_id=? AND status='APPROVED'",[entry.id]);
  if(existing.length)throw fail("이미 취소·정정된 적립 내역입니다.",409);
  if(entry.status!=="APPROVED")throw fail("승인된 마일리지 내역만 취소할 수 있습니다.");
  return insertLedger(db,{studentId:entry.student_id,sourceType:"REVERSAL",key:`${keyPrefix}:${entry.id}`,
    points:-Number(entry.points),status:"APPROVED",occurredOn:date,description:reason,evidence,reverses:entry.id});
}
async function loadStudentBenefits(db,id) {
  const ready=await schemaReady(db);
  const c=await context(db,id,{ready});
  const policy=await loadScholarshipMileagePolicy(db);
  return {...c,ready,policy,summary:benefitSummary(c,policy),coursePlan:coursePlan(c,policy),rules:RULES,reviewChecks:REVIEW_CHECKS,semesters:SEMESTERS};
}

function mileageInput(studentId,b) {
  const occurredOn=dateOnly(b.occurredOn),eventCode=text(b.eventCode,120),description=text(b.description,500);
  if(!eventCode||!description)throw fail("활동 고유번호와 적립·정정 사유를 입력해주세요.");
  if(!["APPROVED","PENDING"].includes(b.status||"PENDING"))throw fail("승인 대기 또는 승인 상태를 선택해주세요.");
  const status=b.status||"PENDING",rule=RULES.find(x=>x.code===b.ruleCode);
  if(rule?.sourceType==="ENROLLMENT")throw fail("과목 이수점수는 '이수과목 점수 반영'을 이용해주세요.");
  if(!rule&&b.ruleCode!=="ADJUSTMENT")throw fail("마일리지 항목을 선택해주세요.");
  const quantity=rule?numeric(b.quantity,{integer:true,max:100}):null;
  const points=rule?quantity*rule.points:numeric(b.points,{negative:true,max:10000});
  if(!rule&&!text(b.evidenceReference))throw fail("수동 정정에는 정정 근거를 입력해주세요.");
  return {studentId,rule,sourceType:rule?.sourceType||"MANUAL",
    key:`ENTRY:${studentId}:${crypto.createHash("sha256").update(`${eventCode}:${rule?.code||"ADJUSTMENT"}`).digest("hex")}`,
    points,status,occurredOn,description,evidence:text(b.evidenceReference),source:text(b.sourceReference),eventCode,quantity,note:text(b.note)};
}

function registerBenefitRoutes(app,{getPool,withTransaction,requireAuth,upload}) {
  const wrap=fn=>async(req,res,next)=>{try{await fn(req,res);}catch(e){next(e);}};
  app.get("/api/benefits/status",requireAuth,wrap(async(_req,res)=>res.json({ready:await schemaReady(getPool()),
    policy:await loadScholarshipMileagePolicy(getPool()),rules:RULES,reviewChecks:REVIEW_CHECKS,semesters:SEMESTERS})));
  app.get("/api/benefits/migration",requireAuth,(_req,res)=>res.download(require("path").join(__dirname,"../migrations/20261204_benefits.sql")));
  app.get("/api/students/:id/benefits",requireAuth,wrap(async(req,res)=>res.json(await loadStudentBenefits(getPool(),positiveId(req.params.id)))));
  app.get("/api/benefits/students",requireAuth,wrap(async(req,res)=>{
    const {rows,ready,policy}=await listBenefitStudents(getPool()),filtered=ListTools.filterRows(rows,req.query);
    if(req.query.idsOnly==='true')return res.json({listQueryVersion:1,ids:filtered.map(r=>Number(r.id)),total:filtered.length});
    res.json({listQueryVersion:1,...ListTools.pageRows(filtered,req.query),ready,policy,rules:RULES,reviewChecks:REVIEW_CHECKS,semesters:SEMESTERS});
  }));
  app.post("/api/students/:id/mileage",requireAuth,wrap(async(req,res)=>{
    const studentId=positiveId(req.params.id),b=req.body;
    const entry=mileageInput(studentId,b);
    const id=await withTransaction(async db=>{
      await lockStudent(db,studentId);await assertReady(db);
      return insertLedger(db,entry);
    });res.status(201).json({id});
  }));
  app.post("/api/benefits/mileage/batch",requireAuth,wrap(async(req,res)=>{
    if(!Array.isArray(req.body.studentIds)||!req.body.studentIds.length||req.body.studentIds.length>100)throw fail("1~100명의 학생을 선택해주세요.");
    const ids=[...new Set(req.body.studentIds.map(positiveId))].sort((a,b)=>a-b);
    const entries=ids.map(id=>mileageInput(id,req.body));
    const inserted=await withTransaction(async db=>{
      await assertReady(db);
      for(const id of ids)await lockStudent(db,id);
      const records=[];for(const entry of entries)records.push(await insertLedger(db,entry));
      return records;
    });res.status(201).json({ids:inserted,count:inserted.length});
  }));
  app.post("/api/students/:id/mileage/:entryId/approve",requireAuth,wrap(async(req,res)=>{
    const id=positiveId(req.params.id),entryId=positiveId(req.params.entryId);
    await withTransaction(async db=>{
      await lockStudent(db,id);await assertReady(db);
      const [rows]=await db.execute("SELECT * FROM mileage_ledger WHERE id=? AND student_id=? FOR UPDATE",[entryId,id]);
      const entry=rows[0];if(!entry||entry.status!=="PENDING")throw fail("승인 대기 중인 내역이 아닙니다.",409);
      const evidence=text(req.body.evidenceReference);if(!evidence)throw fail("확인한 증빙을 입력해주세요.");
      await db.execute("UPDATE mileage_ledger SET status='APPROVED',approved_at=NOW(3) WHERE id=?",[entryId]);
      await db.execute(`INSERT INTO mileage_entry_details (ledger_id,evidence_reference) VALUES (?,?)
        ON DUPLICATE KEY UPDATE evidence_reference=VALUES(evidence_reference)`,[entryId,evidence]);
      await audit(db,"MILEAGE_APPROVE","mileage_ledger",entryId,entry,{status:"APPROVED",evidence});
    });res.json({ok:true});
  }));
  app.post("/api/students/:id/mileage/:entryId/cancel",requireAuth,wrap(async(req,res)=>{
    const id=positiveId(req.params.id),entryId=positiveId(req.params.entryId);
    const reason=text(req.body.reason,500),evidence=text(req.body.evidenceReference),date=dateOnly(req.body.occurredOn);
    if(!reason||!evidence)throw fail("취소 사유와 근거를 입력해주세요.");
    await withTransaction(async db=>{
      await lockStudent(db,id);await assertReady(db);
      const [rows]=await db.execute("SELECT * FROM mileage_ledger WHERE id=? AND student_id=? FOR UPDATE",[entryId,id]);
      const entry=rows[0];if(!entry)throw fail("마일리지 내역을 찾을 수 없습니다.",404);
      if(entry.status==="PENDING"){
        await db.execute("UPDATE mileage_ledger SET status='REJECTED' WHERE id=?",[entryId]);
        await audit(db,"MILEAGE_REJECT","mileage_ledger",entryId,entry,{reason,evidence});
      } else await reverseEntry(db,entry,{reason,evidence,date});
    });res.json({ok:true});
  }));
  app.post("/api/students/:id/course-mileage",requireAuth,wrap(async(req,res)=>{
    const id=positiveId(req.params.id);
    await withTransaction(async db=>{
      await lockStudent(db,id);await assertReady(db);
      const c=await context(db,id),policy=await loadScholarshipMileagePolicy(db),plan=coursePlan(c,policy);
      if(req.body.token!==plan.token)throw fail("자료가 변경되었습니다. 이수과목 점수 미리보기를 다시 확인해주세요.",409);
      if(plan.items.some(x=>x.issue))throw fail("교육단계·이수일 확인이 필요한 과목이 있습니다. 먼저 수강 이력을 확인해주세요.");
      if(plan.legacy.length&&(!req.body.replaceLegacy||!plan.canReplace))
        throw fail("기본 100점과 중복됩니다. 중급 이상 이수과목 2개 이상을 확인한 뒤 기존 기본점수 대조·전환에 동의해주세요.");
      for(const entry of plan.legacy)await reverseEntry(db,entry,{reason:"기본 100점 → 과목별 점수 전환",
        evidence:"이수과목 대조 후 관리자 승인",date:dateOnly(req.body.occurredOn),keyPrefix:"COURSE_RECONCILE"});
      for(const row of plan.items.filter(x=>!x.existingId))await insertLedger(db,{studentId:id,rule:row.rule,
        sourceType:"ENROLLMENT",sourceId:row.id,key:row.entryKey,points:row.points,status:"APPROVED",
        occurredOn:dateOnly(row.occurredOn),description:`${row.course_name} 이수`,source:`DB 수강이수 #${row.id}`,
        eventCode:row.entryKey,quantity:1,evidence:row.completion_reference||row.evidence_reference||null});
    });res.json({ok:true});
  }));
  app.put("/api/students/:id/course-settings/:offeringId",requireAuth,wrap(async(req,res)=>{
    const id=positiveId(req.params.id),offeringId=positiveId(req.params.offeringId),b=req.body;
    if(!["CREDIT","NON_CREDIT","UNKNOWN"].includes(b.educationCategory))throw fail("교과·비교과 구분을 선택해주세요.");
    await withTransaction(async db=>{
      await lockStudent(db,id);await assertReady(db);
      const [rows]=await db.execute("SELECT id FROM enrollments WHERE student_id=? AND course_offering_id=?",[id,offeringId]);
      if(!rows.length)throw fail("학생의 수강과목을 찾을 수 없습니다.",404);
      const [before]=await db.execute("SELECT * FROM course_offering_benefit_settings WHERE course_offering_id=?",[offeringId]);
      await db.execute(`INSERT INTO course_offering_benefit_settings (course_offering_id,education_category,reference_year,semester,evidence_reference)
        VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE education_category=VALUES(education_category),reference_year=VALUES(reference_year),
        semester=VALUES(semester),evidence_reference=VALUES(evidence_reference)`,
        [offeringId,b.educationCategory,year(b.referenceYear),semester(b.semester,true),text(b.evidenceReference)]);
      await audit(db,"COURSE_CATEGORY","course_offering_benefit_settings",offeringId,before[0],b);
    });res.json({ok:true});
  }));
  app.put("/api/students/:id/learning-records/:enrollmentId",requireAuth,wrap(async(req,res)=>{
    const id=positiveId(req.params.id),enrollmentId=positiveId(req.params.enrollmentId),b=req.body;
    if(!["APPLIED","REGISTERED","ONGOING","COMPLETED","NOT_COMPLETED","CANCELLED"].includes(b.status))throw fail("수강 상태를 확인해주세요.");
    if(!["BASIC","INTERMEDIATE","ADVANCED"].includes(b.levelCode))throw fail("해당 과목의 교육단계를 확인해주세요.");
    const completedOn=b.status==="COMPLETED"?dateOnly(b.completedOn):null,evidence=text(b.evidenceReference);
    if(!evidence)throw fail("수강·이수정보 확인 근거를 입력해주세요.");
    await withTransaction(async db=>{
      await lockStudent(db,id);await assertReady(db);const c=await context(db,id);
      const before=c.courses.find(x=>Number(x.id)===enrollmentId);if(!before)throw fail("수강내역을 찾을 수 없습니다.",404);
      const reversed=new Set(c.ledger.filter(x=>x.status==="APPROVED"&&x.reverses_entry_id).map(x=>Number(x.reverses_entry_id)));
      const credited=c.ledger.some(x=>x.source_type==="ENROLLMENT"&&Number(x.source_id)===enrollmentId
        &&["APPROVED","PENDING"].includes(x.status)&&!reversed.has(Number(x.id)));
      if(credited&&(before.status!==b.status||before.level_code!==b.levelCode||String(before.completed_at||"").slice(0,10)!==(completedOn||"")))
        throw fail("이미 점수가 반영된 과목입니다. 해당 과목 적립을 먼저 취소·반려한 뒤 이수정보를 수정해주세요.",409);
      await db.execute(`UPDATE enrollments SET status=?,completed_at=?,
        completion_evidence=JSON_SET(COALESCE(completion_evidence,JSON_OBJECT()),'$.benefitLevelCode',?,'$.benefitEvidenceReference',?)
        WHERE id=? AND student_id=?`,[b.status,completedOn,b.levelCode,evidence,enrollmentId,id]);
      await audit(db,"LEARNING_EVIDENCE_UPDATE","enrollments",enrollmentId,before,{status:b.status,completedOn,levelCode:b.levelCode,evidence});
    });res.json({ok:true});
  }));
  app.post("/api/students/:id/benefit-assessments",requireAuth,wrap(async(req,res)=>{
    const id=positiveId(req.params.id),b=req.body,evidence=text(b.evidenceReference);
    if(!evidence)throw fail("심사에 사용한 근거 문서·담당자 확인 정보를 입력해주세요.");
    const checks=Object.fromEntries(Object.keys(REVIEW_CHECKS).map(k=>[k,b.checks?.[k]===true?true:b.checks?.[k]===false?false:null]));
    const result=await withTransaction(async db=>{
      await lockStudent(db,id);await assertReady(db);const c=await context(db,id),policy=await loadScholarshipMileagePolicy(db);
      const snapshot={summary:benefitSummary(c,policy),courseIds:c.courses.map(x=>x.id),completionIds:c.completions.map(x=>x.id),policy};
      const [insert]=await db.execute(`INSERT INTO student_benefit_assessments
        (student_id,assessed_on,reference_year,semester,status,checks_json,basis_hash,basis_snapshot,evidence_reference,internal_note)
        VALUES (?,?,?,?,?,?,?,?,?,?)`,[id,dateOnly(b.assessedOn),year(b.referenceYear),semester(b.semester),reviewStatus(checks),
        JSON.stringify(checks),basisHash(c),JSON.stringify(snapshot),evidence,text(b.note)]);
      await audit(db,"BENEFIT_ASSESS","student_benefit_assessments",insert.insertId,null,{checks,evidence,status:reviewStatus(checks)});
      return insert.insertId;
    });res.status(201).json({id:result});
  }));

  async function savePayment(req,res,updating) {
    const studentId=positiveId(req.params.id),b=req.body,id=updating?positiveId(req.params.recordId):null;
    const result=await withTransaction(async db=>{
      await lockStudent(db,studentId);await assertReady(db);const c=await context(db,studentId),policy=await loadScholarshipMileagePolicy(db);
      const before=id?c.payments.find(x=>x.origin==="LOCAL"&&Number(x.id)===id):null;
      if(id&&!before)throw fail("지급내역을 찾을 수 없습니다.",404);
      if(before?.status==="PAID")throw fail("지급 완료 내역은 수정할 수 없습니다. 정정은 회계 확인 후 별도로 처리해주세요.",409);
      const status=b.status||"UNVERIFIED";
      if(!["UNVERIFIED","APPROVED","PAID","CANCELLED","FAILED"].includes(status))throw fail("지급 상태를 확인해주세요.");
      const title=text(b.title,250),code=text(b.recordCode,100),amount=numeric(b.amount,{integer:true,max:1500000});
      if(!title||!code)throw fail("지급명과 고유 지급번호를 입력해주세요.");
      const referenceYear=year(b.referenceYear),term=semester(b.semester,status==="UNVERIFIED"||status==="CANCELLED"||status==="FAILED");
      const type=["TUITION","LIVING","UNKNOWN"].includes(b.scholarshipType)?b.scholarshipType:"UNKNOWN";
      const paidOn=dateOnly(b.paidOn,false),reference=text(b.paymentReference),source=text(b.sourceReference),note=text(b.note);
      if(before&&(before.status!==status||Number(before.amount)!==amount)&&!note)throw fail("지급 상태·금액 변경 사유를 입력해주세요.");
      if(status==="PAID"&&paidOn>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul"}).format(new Date()))throw fail("미래 날짜를 실제 지급 완료일로 기록할 수 없습니다.");
      const {summary,assessmentId}=authorizePayment(c,policy,{status,amount,scholarshipType:type,paidOn,paymentReference:reference,
        historicalVerification:b.historicalVerification===true,note,referenceYear,semester:term},id);
      const recordKey=`PAYMENT:${studentId}:${crypto.createHash("sha256").update(code).digest("hex")}`;
      const snapshot=JSON.stringify({policy,summary,recordCode:code,historicalVerification:b.historicalVerification===true,
        verifiedAt:new Date().toISOString(),assessmentId});
      let recordId=id;
      if(id)await db.execute(`UPDATE student_scholarship_records SET record_key=?,title=?,reference_year=?,semester=?,scholarship_type=?,
        amount=?,status=?,paid_on=?,payment_reference=?,assessment_id=?,calculation_snapshot=?,source_reference=?,internal_note=? WHERE id=? AND student_id=?`,
        [recordKey,title,referenceYear,term,type,amount,status,paidOn,reference,assessmentId,snapshot,source,note,id,studentId]);
      else {const [created]=await db.execute(`INSERT INTO student_scholarship_records
        (student_id,record_key,title,reference_year,semester,scholarship_type,amount,status,paid_on,payment_reference,assessment_id,
        calculation_snapshot,source_reference,internal_note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [studentId,recordKey,title,referenceYear,term,type,amount,status,paidOn,reference,assessmentId,snapshot,source,note]);recordId=created.insertId;}
      await audit(db,id?"SCHOLARSHIP_UPDATE":"SCHOLARSHIP_CREATE","student_scholarship_records",recordId,before,
        {studentId,title,amount,status,paidOn,reference,source,note,assessmentId,historicalVerification:b.historicalVerification===true});
      return recordId;
    });res.status(updating?200:201).json({id:result});
  }
  app.post("/api/students/:id/scholarship-records",requireAuth,wrap((req,res)=>savePayment(req,res,false)));
  app.put("/api/students/:id/scholarship-records/:recordId",requireAuth,wrap((req,res)=>savePayment(req,res,true)));
}
module.exports={registerBenefitRoutes,loadStudentBenefits,context,schemaReady,assertReady,coursePlan,activeLegacyBase,
  listBenefitStudents,contexts,insertLedger,reverseEntry,lockStudent,audit,text,dateOnly,positiveId,numeric,mileageInput,fail};
