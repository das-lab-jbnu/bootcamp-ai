const fs=require("fs/promises");
const path=require("path");
const crypto=require("crypto");
const mysql=require("mysql2/promise");
require("dotenv").config({path:path.join(__dirname,"../.env"),quiet:true});

const BASE_AMOUNT=1200000,COUNT=49,TOTAL=60600000,PREFIX="HISTORICAL_INTERMEDIATE_2026:";
const normalize=v=>String(v??"").normalize("NFC").replace(/\s/g,"");
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul"}).format(new Date());
function planAction({local=[],legacy=[],applications=[]},key,expectedAmount) {
  if(![BASE_AMOUNT,1500000].includes(expectedAmount))throw new Error("확정 지급액이 올바르지 않습니다.");
  const paid=[...local,...legacy].filter(x=>x.status==="PAID");
  const total=paid.reduce((s,x)=>s+Number(x.amount),0);
  if(!Number.isFinite(total))throw new Error("기존 지급금액 형식을 확인해주세요.");
  if(total===expectedAmount)return {action:"SKIP",paid:total};
  if(paid.length)throw new Error(`기존 기지급액 ${total.toLocaleString()}원이 확정액 ${expectedAmount.toLocaleString()}원과 다릅니다.`);
  if(local.some(x=>x.record_key===key))throw new Error("동일 기초잔액 기록이 이미 있습니다. 취소·정정 이력을 확인해주세요.");
  if([...local,...legacy].some(x=>["UNVERIFIED","APPROVED","PLANNED","PROCESSING"].includes(x.status))
    || applications.some(x=>["APPROVED","PAID"].includes(x.status)))
    throw new Error("미확인·지급 대기 또는 기존 승인 신청내역이 있습니다. 먼저 대조해주세요.");
  return {action:"INSERT",paid:0};
}
function validateTargets(data) {
  const approved=data.approvedFullPaidStudents;
  if(!Array.isArray(approved)||approved.length!==6||new Set(approved.map(s=>s.studentNumber)).size!==6)
    throw new Error("로컬 전용 반영 자료에 사용자 확인을 받은 150만원 기지급 대상 6명이 필요합니다.");
  const FULLY_PAID_STUDENTS=new Map(approved.map(s=>[s.studentNumber,s.name]));
  if(data.students?.length!==COUNT||data.expectedCount!==COUNT||data.total!==TOTAL
    ||data.students.reduce((sum,s)=>sum+s.requestedPaidAmount,0)!==TOTAL)
    throw new Error("고정 대상 49명·43명 120만원·6명 150만원·총 6,060만원을 확인해주세요.");
  if(new Set(data.students.map(x=>x.studentNumber)).size!==COUNT)throw new Error("대상 학번이 중복돼 있습니다.");
  if(data.students.some(x=>!/^\d{9}$/.test(x.studentNumber)||!x.name||x.institution!=="전북대학교"
    ||x.requestedPaidAmount!==(FULLY_PAID_STUDENTS.has(x.studentNumber)?1500000:BASE_AMOUNT)))
    throw new Error("대상 학생의 대학·학번·성명·금액을 확인해주세요.");
  for(const [studentNumber,name] of FULLY_PAID_STUDENTS) {
    const student=data.students.find(s=>s.studentNumber===studentNumber);
    if(!student||normalize(student.name)!==normalize(name))throw new Error(`${name}(${studentNumber}): 150만원 기지급 대상 학번·성명을 확인해주세요.`);
  }
}
async function resolveStudents(db,targets) {
  const placeholders=targets.map(()=>"?").join(",");
  const [rows]=await db.execute(`SELECT s.id,s.name,s.student_number,
    EXISTS(SELECT 1 FROM program_completions pc WHERE pc.student_id=s.id AND pc.level_code='INTERMEDIATE' AND pc.status='COMPLETED') AS middle_completed
    FROM students s JOIN institutions i ON i.id=s.institution_id
    WHERE s.deleted_at IS NULL AND i.name='전북대학교' AND s.student_number IN (${placeholders})`,targets.map(x=>x.studentNumber));
  return targets.map(t=>{
    const matches=rows.filter(x=>x.student_number===t.studentNumber);
    if(matches.length!==1||normalize(matches[0].name)!==normalize(t.name)||!Number(matches[0].middle_completed))
      throw new Error(`${t.name}(${t.studentNumber}): 기존 중급 이수자와 정확히 연결되지 않습니다.`);
    return {...t,studentId:matches[0].id,recordKey:`${PREFIX}${matches[0].id}`};
  });
}
async function state(db,id) {
  const [local]=await db.execute(`SELECT id,record_key,title,amount,status,paid_on,payment_reference,calculation_snapshot,source_reference
    FROM student_scholarship_records WHERE student_id=? ORDER BY id`,[id]);
  const [legacy]=await db.execute(`SELECT sp.id,sp.payment_amount AS amount,sp.status,sp.paid_at,sp.payment_reference
    FROM scholarship_payments sp JOIN scholarship_applications sa ON sa.id=sp.scholarship_application_id
    WHERE sa.student_id=? ORDER BY sp.id`,[id]);
  const [applications]=await db.execute("SELECT id,status,requested_amount FROM scholarship_applications WHERE student_id=? AND status IN ('APPROVED','PAID')",[id]);
  return {local,legacy,applications};
}
async function createPlan(db,students) {
  const result=[];
  for(const student of students) {
    const before=await state(db,student.studentId);
    try{result.push({...student,...planAction(before,student.recordKey,student.requestedPaidAmount),before});}
    catch(error){throw new Error(`${student.name}(${student.studentNumber}): ${error.message}`);}
  }
  return result;
}
async function ensureOpeningBalanceConstraint(db) {
  const [[row]]=await db.execute(`SELECT cc.CHECK_CLAUSE AS clause_text FROM information_schema.CHECK_CONSTRAINTS cc
    JOIN information_schema.TABLE_CONSTRAINTS tc ON tc.CONSTRAINT_SCHEMA=cc.CONSTRAINT_SCHEMA AND tc.CONSTRAINT_NAME=cc.CONSTRAINT_NAME
    WHERE tc.CONSTRAINT_SCHEMA=DATABASE() AND tc.TABLE_NAME='student_scholarship_records' AND tc.CONSTRAINT_NAME='chk_ssr_paid'`);
  if(!row)throw new Error("장학금 지급 테이블 설정을 찾을 수 없습니다. apply-benefits.cmd를 먼저 실행해주세요.");
  if(row.clause_text.includes("CONFIRMED_OPENING_BALANCE"))return;
  // 일반 지급은 종전처럼 실제 지급일을 요구합니다. 고정 기초잔액에만 지급일 미상을 허용합니다.
  await db.query(`ALTER TABLE student_scholarship_records DROP CHECK chk_ssr_paid,
    ADD CONSTRAINT chk_ssr_paid CHECK (status <> 'PAID' OR
      (payment_reference IS NOT NULL AND (paid_on IS NOT NULL OR
        (LEFT(record_key,CHAR_LENGTH('HISTORICAL_INTERMEDIATE_2026:'))='HISTORICAL_INTERMEDIATE_2026:'
          AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(calculation_snapshot,'$.kind')),'')='CONFIRMED_OPENING_BALANCE'))))`);
}
async function main() {
  if(!process.env.BENEFIT_MIGRATION_PASSWORD)throw new Error("record-intermediate-paid.cmd를 실행해 DB 관리자 비밀번호를 입력해주세요.");
  if((process.env.DB_NAME||"bootcamp_student_management")!=="bootcamp_student_management")throw new Error("대상 DB 이름이 다릅니다. 중단합니다.");
  const targetPath=path.join(__dirname,"../outputs/historical-scholarship-20261204/targets.json");
  const targetBytes=await fs.readFile(targetPath),data=JSON.parse(targetBytes);validateTargets(data);
  const db=await mysql.createConnection({host:process.env.DB_HOST||"localhost",port:Number(process.env.DB_PORT||3306),
    user:process.env.BENEFIT_MIGRATION_USER||"root",password:process.env.BENEFIT_MIGRATION_PASSWORD,
    database:"bootcamp_student_management",charset:"utf8mb4",dateStrings:true,decimalNumbers:true});
  let transaction=false,committed=false;
  const runId=crypto.randomUUID();
  const backupDir=path.join(__dirname,"../outputs/historical-scholarship-20261204",runId);
  try {
    const students=await resolveStudents(db,data.students);
    const preview=await createPlan(db,students);
    await fs.mkdir(backupDir,{recursive:true});
    await fs.writeFile(path.join(backupDir,"before.json"),JSON.stringify({runId,source:data.sourceFile,sourceSha256:data.sourceSha256,
      instruction:data.instruction,confirmedOn:today(),targetsSha256:crypto.createHash("sha256").update(targetBytes).digest("hex"),students:preview},null,2));
    if(preview.some(x=>x.action==="INSERT"))await ensureOpeningBalanceConstraint(db);
    await db.beginTransaction();transaction=true;
    for(const student of [...students].sort((a,b)=>a.studentId-b.studentId))await db.execute("SELECT id FROM students WHERE id=? FOR UPDATE",[student.studentId]);
    const plan=await createPlan(db,students);
    const [[pointsBefore]]=await db.execute("SELECT COUNT(*) AS entries,COALESCE(SUM(CASE WHEN status='APPROVED' THEN points ELSE 0 END),0) AS points FROM mileage_ledger");
    let inserted=0,skipped=0;
    for(const student of plan) {
      if(student.action==="SKIP"){skipped++;continue;}
      const amount=student.requestedPaidAmount;
      const discrepancy=student.sourceRecordedAmount!==amount;
      const reference=`사용자 직접 확인 (${today()}): 기존 중급 이수자 43명 120만원, 지정 6명 150만원 기지급 반영 요청; 해당 학생 ${amount.toLocaleString()}원`;
      const note="기지급 누적액 초기 반영. 실제 지급일·지급학기·장학금 유형은 미상. 확인일을 지급일로 대체하지 않음."
        +(discrepancy?` 원본 관리대장 기재액 ${student.sourceRecordedAmount}원과 요청액 ${amount}원이 달라, 원본 금액을 별도 보존함.`:"");
      const snapshot={kind:"CONFIRMED_OPENING_BALANCE",amount,confirmedOn:today(),actualPaidOn:null,
        recordCode:student.recordKey,confirmationSource:"USER_INSTRUCTION",instruction:data.instruction,
        originalRecordedAmount:student.sourceRecordedAmount,sourceAmountDiffers:discrepancy,
        referenceYearMeaning:"확인 기준연도",runId};
      const [result]=await db.execute(`INSERT INTO student_scholarship_records
        (student_id,record_key,title,reference_year,semester,scholarship_type,amount,status,paid_on,payment_reference,
          calculation_snapshot,source_reference,internal_note)
        VALUES (?,?,?,?,'UNKNOWN','UNKNOWN',?,'PAID',NULL,?,?,?,?)`,
        [student.studentId,student.recordKey,"기존 중급 이수 장학금 기지급 누적액",Number(today().slice(0,4)),amount,reference,
          JSON.stringify(snapshot),`${data.sourceFile} · 학번 ${student.studentNumber}`,note]);
      await db.execute(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,before_values,after_values)
        VALUES ('ADMIN','HISTORICAL_PAID_CONFIRM','student_scholarship_records',?,?,?)`,
        [String(result.insertId),JSON.stringify(student.before),JSON.stringify({studentId:student.studentId,studentNumber:student.studentNumber,
          amount,status:"PAID",actualPaidOn:null,confirmationSource:"USER_INSTRUCTION",sourceAmountDiffers:discrepancy,runId})]);
      inserted++;
    }
    const after=[];
    for(const student of students) {
      const current=await state(db,student.studentId),paid=[...current.local,...current.legacy].filter(x=>x.status==="PAID").reduce((s,x)=>s+Number(x.amount),0);
      if(paid!==student.requestedPaidAmount)throw new Error(`${student.name}: 반영 후 기지급 합계가 확정액 ${student.requestedPaidAmount.toLocaleString()}원과 다릅니다. 전체 취소합니다.`);
      after.push({studentId:student.studentId,studentNumber:student.studentNumber,name:student.name,paid});
    }
    const [[pointsAfter]]=await db.execute("SELECT COUNT(*) AS entries,COALESCE(SUM(CASE WHEN status='APPROVED' THEN points ELSE 0 END),0) AS points FROM mileage_ledger");
    if(JSON.stringify(pointsBefore)!==JSON.stringify(pointsAfter))throw new Error("마일리지 기록 변화가 감지되어 중단했습니다.");
    const report={runId,confirmedOn:today(),targetCount:students.length,inserted,alreadyRecorded:skipped,totalPaid:after.reduce((s,x)=>s+x.paid,0),
      actualPaidDate:"UNKNOWN",pointsBefore,pointsAfter,sourceDiscrepancies:students.filter(x=>x.sourceRecordedAmount!==x.requestedPaidAmount)
        .map(x=>({studentNumber:x.studentNumber,name:x.name,originalAmount:x.sourceRecordedAmount,confirmedAmount:x.requestedPaidAmount})),students:after};
    await fs.writeFile(path.join(backupDir,"verified-before-commit.json"),JSON.stringify(report,null,2));
    await db.commit();transaction=false;committed=true;
    try{await fs.writeFile(path.join(backupDir,"COMMITTED.json"),JSON.stringify(report,null,2));}
    catch(error){console.warn(`DB 반영은 완료됐지만 완료 보고서 저장에 실패했습니다. 재반영 전에 검증 기록을 확인해주세요: ${backupDir}; ${error.message}`);}
    console.log(`완료: 대상 ${students.length}명 / 새 기지급 기록 ${inserted}명 / 기존 동일 기록 ${skipped}명 / 합계 ${report.totalPaid.toLocaleString()}원`);
    console.log(`마일리지 유지: ${pointsAfter.points}점. 실제 지급일은 미상으로 보관했습니다.`);
    console.log(`검증·변경 전 기록: ${backupDir}`);
  } catch(error) {
    if(transaction)await db.rollback();
    if(committed)error.message=`DB 반영 완료 후 처리 오류입니다. 중복 반영하지 말고 결과를 확인해주세요: ${error.message}`;
    throw error;
  } finally {await db.end();}
}
if(require.main===module)main().catch(error=>{console.error(`반영 중단: ${error.message}`);process.exitCode=1;});
module.exports={planAction,validateTargets};
