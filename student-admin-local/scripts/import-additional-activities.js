const fs=require("fs/promises");
const path=require("path");
const crypto=require("crypto");
const ExcelJS=require("exceljs");
const mysql=require("mysql2/promise");
const {RULES,object}=require("../src/benefit-policy");
const {assertReady,dateOnly,mileageInput,insertLedger,loadStudentBenefits,activeLegacyBase}=require("../src/benefits");
require("dotenv").config({path:path.join(__dirname,"../.env"),quiet:true});

const OUTPUT=path.join(__dirname,"../outputs/additional-activities-20261204");
const CONFIG=path.join(OUTPUT,"import-config.json");
const ACTIVITY_RULES=new Map([
  ["간담회·설명회 참여","BRIEFING"],["기업탐방 참여","VISIT"],
  ["경진대회 1등","CONTEST_1"],["경진대회 3등","CONTEST_3"]
]);
const normalize=v=>String(v??"").normalize("NFC").replace(/\s/g,"");
const sha=v=>crypto.createHash("sha256").update(v).digest("hex");
function cellValue(value) {
  if(value&&typeof value==="object"&&!(value instanceof Date)) {
    if("result" in value)return cellValue(value.result);
    if("formula" in value)return null;
    if("text" in value)return value.text;
  }
  return value??null;
}
function normalizeDate(value) {
  if(value===null||value===undefined||String(value).trim()==="")return null;
  if(value instanceof Date)return dateOnly(value.toISOString().slice(0,10));
  const text=String(value).trim();
  if(/^\d{4}-\d{2}\.\d{2}$/.test(text))return dateOnly(text.replace(".","-"));
  return dateOnly(text);
}
function prepareRows(rawRows,config) {
  const rows=rawRows.map(raw=>{
    const row={...raw,institution:config.institution,issues:[],resolution:config.resolutions?.[raw.row]||null};
    row.studentNumber=String(raw.studentNumber??"").trim();
    row.name=String(raw.name??"").trim();
    if(!/^\d{9}$/.test(row.studentNumber)||!row.name)row.issues.push("학번·성명 확인 필요");
    const rule=RULES.find(r=>r.code===ACTIVITY_RULES.get(raw.activity));
    row.ruleCode=rule?.code||null;
    if(!rule)row.issues.push("활동 항목 확인 필요");
    const q=Number(raw.quantity);
    if(!Number.isSafeInteger(q)||q<1||q>100)row.issues.push("횟수/건수 확인 필요");
    row.quantity=q;
    row.points=rule&&Number.isSafeInteger(q)?rule.points*q:null;
    if(raw.points===null||raw.points===""||!Number.isFinite(Number(raw.points))||row.points!==Number(raw.points))
      row.issues.push("원본 점수와 항목별 계산 점수 불일치");
    const resolution=row.resolution;
    if(resolution&&(!resolution.reason||!String(resolution.reason).trim()))row.issues.push("사용자 확인 근거 필요");
    try{row.occurredOn=normalizeDate(resolution?.occurredOn??raw.date);}
    catch{row.occurredOn=null;row.issues.push("활동일자 형식 확인 필요");}
    if(!row.occurredOn)row.issues.push("활동일자 미확인");
    row.excluded=Boolean(resolution?.exclude&&String(resolution.reason??"").trim());
    row.eventCode=row.occurredOn&&row.ruleCode?`LEGACY_XLSX_ACTIVITY:${row.occurredOn}:${row.ruleCode}`:null;
    row.sourceReference=`${config.sourceFile} · ${config.sheet}!A${raw.row}:H${raw.row} · SHA256 ${config.sourceSha256}`;
    return row;
  });
  const groups=new Map();
  for(const row of rows.filter(r=>!r.issues.length&&!r.excluded)) {
    const key=`${row.studentNumber}:${row.eventCode}`;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
  }
  for(const group of groups.values())if(group.length>1)for(const row of group)row.issues.push("원본 내 동일 학생·일자·활동 중복: 별도 행사 여부 확인 필요");
  return rows;
}
async function readSource(configPath=CONFIG) {
  const configBytes=await fs.readFile(configPath),config=JSON.parse(configBytes);
  if(config.institution!=="전북대학교"||config.sheet!=="추가활동_입력"||config.firstRow!==4||config.lastRow!==503
    ||config.expectedRows!==60||config.expectedStudents!==44||config.expectedPoints!==1075)
    throw new Error("확인한 원본 범위·인원·점수와 설정이 다릅니다.");
  const bytes=await fs.readFile(config.sourceFile);
  if(sha(bytes)!==config.sourceSha256)throw new Error("원본 파일이 변경됐습니다. 최신 파일을 다시 대조해야 합니다.");
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(bytes);
  const sheet=workbook.getWorksheet(config.sheet);
  if(!sheet)throw new Error("추가활동_입력 탭을 찾을 수 없습니다.");
  const rawRows=[];
  for(let n=config.firstRow;n<=config.lastRow;n++) {
    const v=Array.from({length:8},(_,i)=>cellValue(sheet.getCell(n,i+1).value));
    if([v[0],v[1],v[3],v[6],v[7]].every(x=>x===null||x===""))continue;
    rawRows.push({row:n,date:v[0],studentNumber:v[1],name:v[2],activity:v[3],quantity:v[4],points:v[5],evidence:v[6],note:v[7]});
  }
  if(rawRows.length!==config.expectedRows||new Set(rawRows.map(r=>String(r.studentNumber).trim())).size!==config.expectedStudents
    ||rawRows.reduce((s,r)=>s+Number(r.points),0)!==config.expectedPoints)
    throw new Error("원본 60건·44명·1,075점 대조에 실패했습니다.");
  const unknownResolutions=Object.keys(config.resolutions||{}).filter(k=>!rawRows.some(r=>String(r.row)===k));
  if(unknownResolutions.length)throw new Error("원본에 없는 행의 확인 내용이 있습니다.");
  return {config,configSha256:sha(configBytes),rows:prepareRows(rawRows,config)};
}
function entryFor(row,studentId,config) {
  const entry=mileageInput(studentId,{occurredOn:row.occurredOn,eventCode:row.eventCode,ruleCode:row.ruleCode,
    quantity:row.quantity,status:"APPROVED",description:row.activity,evidenceReference:row.evidence,
    sourceReference:row.sourceReference,note:["담당자 제공 관리대장의 추가활동 이관. 사용자 반영 요청에 따라 원본을 근거로 승인 적립.",
      row.date instanceof Date?null:`원본 일자: ${row.date??"공란"}`,
      row.resolution?`사용자 확인: ${row.resolution.reason}`:null,row.note].filter(Boolean).join(" ")});
  entry.rule={...entry.rule,import:{sourceSha256:config.sourceSha256,sheet:config.sheet,row:row.row,
    rawDate:row.date,occurredOn:row.occurredOn,resolution:row.resolution,confirmation:config.confirmation}};
  return entry;
}
function planRow(row,students,ledger,config) {
  if(row.excluded)return {...row,action:"EXCLUDED",reason:row.resolution.reason};
  if(row.issues.length)return {...row,action:"HOLD",reason:row.issues.join("; ")};
  const matches=students.filter(s=>String(s.student_number)===row.studentNumber&&s.institution_name===row.institution);
  if(matches.length!==1||normalize(matches[0].name)!==normalize(row.name))
    return {...row,action:"HOLD",reason:"DB 대학·학번·성명이 정확히 연결되지 않음"};
  const studentId=Number(matches[0].id),entry=entryFor(row,studentId,config);
  const history=ledger.filter(x=>Number(x.student_id)===studentId);
  const same=history.filter(x=>x.idempotency_key===entry.key);
  const base={...row,studentId,entry};
  if(same.length) {
    const x=same[0],code=object(x.rule_snapshot)?.code||x.rule_code;
    const reversed=history.some(r=>r.status==="APPROVED"&&Number(r.reverses_entry_id)===Number(x.id));
    if(same.length===1&&x.status==="APPROVED"&&!reversed&&Number(x.points)===entry.points
      &&String(x.occurred_on).slice(0,10)===row.occurredOn&&code===row.ruleCode&&x.source_type===entry.sourceType)
      return {...base,action:"SKIP",existingId:x.id,reason:"이미 동일 활동이 승인 적립됨"};
    return {...base,action:"HOLD",reason:"동일 활동 기록의 상태·점수·취소 이력 확인 필요"};
  }
  const collision=history.find(x=>{
    const code=object(x.rule_snapshot)?.code||x.rule_code;
    return String(x.occurred_on).slice(0,10)===row.occurredOn
      &&(x.event_code===row.eventCode||code===row.ruleCode||(!code
        &&["ACTIVITY","AWARD","CONTEST","MANUAL","MIGRATION_ADJUSTMENT"].includes(x.source_type)&&Number(x.points)===entry.points));
  });
  if(collision)return {...base,action:"HOLD",reason:`같은 일자·항목의 기존 기록 #${collision.id}: 중복 여부 확인 필요`};
  return {...base,action:"INSERT"};
}
async function dbPlan(db,source) {
  const numbers=[...new Set(source.rows.map(r=>r.studentNumber))],marks=numbers.map(()=>"?").join(",");
  const [students]=await db.execute(`SELECT s.id,s.name,s.student_number,i.name AS institution_name FROM students s
    JOIN institutions i ON i.id=s.institution_id WHERE s.deleted_at IS NULL AND i.name=? AND s.student_number IN (${marks}) ORDER BY s.id`,
    [source.config.institution,...numbers]);
  const ids=students.map(s=>s.id);
  let ledger=[];
  if(ids.length)[ledger]=await db.execute(`SELECT ml.*,md.event_code,md.rule_snapshot,mr.rule_code FROM mileage_ledger ml
    LEFT JOIN mileage_entry_details md ON md.ledger_id=ml.id LEFT JOIN mileage_rules mr ON mr.id=ml.mileage_rule_id
    WHERE ml.student_id IN (${ids.map(()=>"?").join(",")}) ORDER BY ml.id`,ids);
  return {students,ledger,rows:source.rows.map(r=>planRow(r,students,ledger,source.config))};
}
function summarize(rows) {
  const result={};
  for(const action of ["INSERT","SKIP","HOLD","EXCLUDED"]) {
    const chosen=rows.filter(r=>r.action===action);
    result[action]={rows:chosen.length,students:new Set(chosen.map(r=>r.studentNumber)).size,points:chosen.reduce((s,r)=>s+(r.points||0),0)};
  }
  return result;
}
async function paymentsSnapshot(db,ids) {
  if(!ids.length)return {local:[],legacy:[],applications:[]};
  const marks=ids.map(()=>"?").join(",");
  const [local]=await db.execute(`SELECT * FROM student_scholarship_records WHERE student_id IN (${marks}) ORDER BY id`,ids);
  const [legacy]=await db.execute(`SELECT sp.* FROM scholarship_payments sp JOIN scholarship_applications sa ON sa.id=sp.scholarship_application_id
    WHERE sa.student_id IN (${marks}) ORDER BY sp.id`,ids);
  const [applications]=await db.execute(`SELECT * FROM scholarship_applications WHERE student_id IN (${marks}) ORDER BY id`,ids);
  return {local,legacy,applications};
}
function pointTotal(ledger,id) {return ledger.filter(r=>Number(r.student_id)===Number(id)&&r.status==="APPROVED").reduce((s,r)=>s+Number(r.points),0);}
async function main() {
  const source=await readSource();
  if(process.argv.includes("--preview")) {
    const rows=source.rows.map(r=>({...r,action:r.excluded?"EXCLUDED":r.issues.length?"HOLD":"INSERT"}));
    await fs.mkdir(OUTPUT,{recursive:true});
    await fs.writeFile(path.join(OUTPUT,"prepared.json"),JSON.stringify({source:source.config,summary:summarize(rows),rows},null,2));
    console.log(JSON.stringify(summarize(rows),null,2));return;
  }
  if(!process.env.BENEFIT_MIGRATION_PASSWORD)throw new Error("import-additional-activities.cmd를 실행해 DB 관리자 비밀번호를 입력해주세요.");
  if((process.env.DB_NAME||"bootcamp_student_management")!=="bootcamp_student_management")throw new Error("대상 DB 이름이 다릅니다.");
  const db=await mysql.createConnection({host:process.env.DB_HOST||"127.0.0.1",port:Number(process.env.DB_PORT||3306),
    user:process.env.BENEFIT_MIGRATION_USER||"root",password:process.env.BENEFIT_MIGRATION_PASSWORD,
    database:"bootcamp_student_management",charset:"utf8mb4",dateStrings:true,decimalNumbers:true});
  let transaction=false;
  const runId=crypto.randomUUID(),backupDir=path.join(OUTPUT,runId);
  try {
    await assertReady(db);
    const initial=await dbPlan(db,source);
    await db.beginTransaction();transaction=true;
    const ids=[...new Set(initial.rows.filter(r=>r.studentId).map(r=>r.studentId))].sort((a,b)=>a-b);
    for(const id of ids)await db.execute("SELECT id FROM students WHERE id=? AND deleted_at IS NULL FOR UPDATE",[id]);
    const before=await dbPlan(db,source);
    if(JSON.stringify(initial.students)!==JSON.stringify(before.students))throw new Error("학생 연결 정보가 변경돼 중단했습니다.");
    const paymentsBefore=await paymentsSnapshot(db,ids);
    await fs.mkdir(backupDir,{recursive:true});
    await fs.writeFile(path.join(backupDir,"before.json"),JSON.stringify({runId,source:source.config,configSha256:source.configSha256,
      summary:summarize(before.rows),...before,payments:paymentsBefore},null,2));
    const inserted=[];
    for(const row of before.rows.filter(r=>r.action==="INSERT")) {
      const id=await insertLedger(db,row.entry);inserted.push({row:row.row,ledgerId:id,studentId:row.studentId,points:row.points});
    }
    const after=await dbPlan(db,source);
    for(const row of before.rows.filter(r=>["INSERT","SKIP"].includes(r.action))) {
      const verified=after.rows.find(r=>r.row===row.row);
      if(verified?.action!=="SKIP")throw new Error(`원본 ${row.row}행 반영 검증 실패. 전체 등록을 취소합니다.`);
    }
    for(const id of ids) {
      const added=inserted.filter(r=>r.studentId===id).reduce((s,r)=>s+r.points,0);
      if(pointTotal(after.ledger,id)!==pointTotal(before.ledger,id)+added)throw new Error(`학생 #${id} 누적점수 검증 실패`);
    }
    const originalIds=new Set(before.ledger.map(r=>Number(r.id)));
    if(JSON.stringify(before.ledger)!==JSON.stringify(after.ledger.filter(r=>originalIds.has(Number(r.id)))))
      throw new Error("기존 마일리지 이력 변화가 감지돼 전체 취소합니다.");
    const paymentsAfter=await paymentsSnapshot(db,ids);
    if(JSON.stringify(paymentsBefore)!==JSON.stringify(paymentsAfter))throw new Error("장학금 지급내역 변화가 감지돼 전체 취소합니다.");
    const students=[];
    for(const id of ids) {
      const c=await loadStudentBenefits(db,id);
      students.push({id,name:c.student.name,studentNumber:c.student.student_number,beforePoints:pointTotal(before.ledger,id),
        addedPoints:inserted.filter(r=>r.studentId===id).reduce((s,r)=>s+r.points,0),afterPoints:c.summary.mileage,
        paid:c.summary.paid,pending:c.summary.pending,unverifiedCount:c.summary.unverifiedCount,
        additionalEstimate:c.summary.additionalEstimate,reviewStatus:c.summary.reviewStatus,
        paidRecordCount:c.payments.filter(r=>r.status==="PAID").length,legacyBasePoints:activeLegacyBase(c).reduce((s,r)=>s+Number(r.points),0),
        courseReconcile:c.coursePlan.items.filter(r=>r.issue).length?"과목 이수정보 확인 필요":c.coursePlan.delta?"과목별 점수 대조 필요":""});
    }
    const report={runId,source:source.config,configSha256:source.configSha256,summary:summarize(before.rows),
      inserted,addedPoints:inserted.reduce((s,r)=>s+r.points,0),held:before.rows.filter(r=>r.action==="HOLD"),
      excluded:before.rows.filter(r=>r.action==="EXCLUDED"),students,paymentRecordsUnchanged:true,existingMileageUnchanged:true};
    await fs.writeFile(path.join(backupDir,"verified-before-commit.json"),JSON.stringify(report,null,2));
    await db.commit();transaction=false;
    try{await fs.writeFile(path.join(backupDir,"COMMITTED.json"),JSON.stringify(report,null,2));}
    catch(error){console.warn(`DB 반영은 완료됐지만 완료 보고서 저장에 실패했습니다: ${error.message}; 검증 기록 ${backupDir}`);}
    console.log(`추가활동 반영 완료: 신규 ${inserted.length}건 / ${report.addedPoints}점 / 기존 동일 기록 ${report.summary.SKIP.rows}건 / 확인 대기 ${report.summary.HOLD.rows}건`);
    console.log("기존 과목·기본점수와 장학금 지급내역은 유지했습니다.");
    for(const row of report.held)console.log(`확인 대기: ${row.name}(${row.studentNumber}) ${row.activity} ${row.points}점 — ${row.reason}`);
    if(students.some(s=>!s.paidRecordCount))console.log("안내: 지급 완료 기록이 없는 학생이 있습니다. 기지급액을 먼저 등록해야 추가 예상액이 정확합니다.");
    if(students.some(s=>s.legacyBasePoints&&s.courseReconcile))console.log("안내: 기존 기본 100점과 과목별 점수 대조가 필요한 학생이 있습니다. 활동점수와 별도로 확인해주세요.");
    console.log(`변경 전·검증 기록: ${backupDir}`);
  } catch(error) {if(transaction)await db.rollback();throw error;}
  finally{await db.end();}
}
if(require.main===module)main().catch(error=>{console.error(`추가활동 반영 중단: ${error.message}`);process.exitCode=1;});
module.exports={normalizeDate,cellValue,prepareRows,readSource,entryFor,planRow,summarize};
