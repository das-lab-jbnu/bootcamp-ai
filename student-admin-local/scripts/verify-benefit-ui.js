// Runs against synthetic data only. Does not connect to the student's MySQL database.
const assert=require("node:assert/strict");
const path=require("path");
const fs=require("fs/promises");
const os=require("os");
const express=require("express");
const {DEFAULT_POLICY,REVIEW_CHECKS,RULES,SEMESTERS,basisHash,reviewStatus,benefitSummary}=require("../src/benefit-policy");
const {coursePlan,mileageInput}=require("../src/benefits");
const {scholarshipEstimate}=require("../src/scholarship");
const {chromium}=require(path.join(os.homedir(),".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright"));
async function main(){
  const c={student:{id:1,name:"검증용 가상학생",student_number:"TEST-001",institution_name:"검증용 대학",academic_status:"ENROLLED"},
    ledger:[{id:1,student_id:1,points:100,status:"APPROVED",source_type:"COMPLETION",idempotency_key:"INTERMEDIATE_COMPLETION_100:1",description:"중급 과정 이수 마일리지",occurred_on:"2026-08-31"}],
    courses:Array.from({length:3},(_,i)=>({id:i+1,course_offering_id:i+1,course_name:`검증용 과목 ${i+1}`,status:"COMPLETED",level_code:"INTERMEDIATE",completed_at:"2026-08-31",education_category:"NON_CREDIT",year:2026})),
    completions:[{id:1,program_offering_id:1,level_code:"INTERMEDIATE",status:"COMPLETED",program_name:"검증용 프로그램",completion_date:"2026-08-31"}],
    payments:[{id:1,origin:"LOCAL",title:"검증용 기지급",amount:1200000,status:"PAID",scholarship_type:"LIVING",reference_year:2026,semester:"SUMMER",paid_on:"2026-09-01",payment_reference:"검증용"}],assessments:[]};
  const benefits=()=>({...c,ready:true,policy:DEFAULT_POLICY,summary:benefitSummary(c),coursePlan:coursePlan(c,DEFAULT_POLICY),rules:RULES,reviewChecks:REVIEW_CHECKS,semesters:SEMESTERS});
  c.courses[0].completed_at=null;
  const student=()=>({student:c.student,benefits:benefits(),scholarshipEstimate:scholarshipEstimate(benefitSummary(c).mileage,DEFAULT_POLICY),
    scholarshipPolicy:DEFAULT_POLICY,enrollments:[],completions:c.completions,mileage:c.ledger,applications:[],contestTeams:[],activities:[],
    certificates:[],scholarships:[],aiServices:[],careerOutcomes:[],imports:[],customFields:[],studentEmails:[],studentPhones:[],phoneHistoryReady:true,customFieldsReady:true});
  const app=express();app.use(express.json());
  let includeListPaidTotals=false,benefitDetailRequests=0;
  app.get("/api/setup-status",(_q,r)=>r.json({databaseConnected:true,adminPasswordConfigured:true}));
  app.get("/api/session",(_q,r)=>r.json({authenticated:true}));
  app.get("/api/dashboard",(_q,r)=>r.json({metrics:{students:1,mileage:100,openReviews:0,scholarships:0},institutions:[],completions:[],enrollments:[],recentImports:[]}));
  app.get("/api/benefits/students",(_q,r)=>r.json({rows:[{...c.student,...benefitSummary(c)}],total:1,page:1,limit:20,ready:true,policy:DEFAULT_POLICY,rules:RULES,reviewChecks:REVIEW_CHECKS,semesters:SEMESTERS}));
  app.get("/api/students/1",(_q,r)=>r.json(student()));
  app.get("/api/student-filter-fields",(_q,r)=>r.json({fields:[]}));
  app.get("/api/students",(_q,r)=>{
    const summary=benefitSummary(c);
    const row={...c.student,mileage:summary.mileage,scholarship_estimate:summary.amount,intermediate_completion_count:1};
    if(includeListPaidTotals)Object.assign(row,{scholarship_paid:summary.paid,scholarship_paid_count:c.payments.filter(p=>p.status==="PAID").length});
    r.json({rows:[row],total:1,page:1,limit:30,scholarshipPolicy:DEFAULT_POLICY});
  });
  app.get("/api/students/1/benefits",(_q,r)=>{benefitDetailRequests++;r.json(benefits());});
  app.put("/api/students/1/learning-records/:id",(q,r)=>{
    const row=c.courses.find(x=>x.id===Number(q.params.id));assert.equal(q.body.status,"COMPLETED");assert.equal(q.body.levelCode,"INTERMEDIATE");
    row.completion_reference=q.body.evidenceReference;row.completed_at=q.body.completedOn;r.json({ok:true});
  });
  app.post("/api/students/1/course-mileage",(q,r)=>{
    const plan=coursePlan(c,DEFAULT_POLICY);assert.equal(q.body.token,plan.token);assert.equal(q.body.replaceLegacy,true);
    c.ledger.push({id:2,student_id:1,points:-100,status:"APPROVED",source_type:"REVERSAL",reverses_entry_id:1,description:"검증용 전환",occurred_on:"2026-12-04"},
      ...c.courses.map((x,i)=>({id:i+3,student_id:1,points:50,status:"APPROVED",source_type:"ENROLLMENT",source_id:x.id,description:x.course_name,occurred_on:"2026-08-31"})));
    r.json({ok:true});
  });
  app.post("/api/students/1/mileage",(q,r)=>{const entry=mileageInput(1,q.body);c.ledger.push({...entry,id:10,student_id:1,source_type:entry.sourceType,occurred_on:entry.occurredOn});r.status(201).json({id:10});});
  app.post("/api/students/1/benefit-assessments",(q,r)=>{
    assert.ok(Object.values(q.body.checks).every(x=>x===true));c.assessments.unshift({id:1,checks_json:q.body.checks,basis_hash:basisHash(c),status:reviewStatus(q.body.checks),assessed_on:q.body.assessedOn,
      reference_year:q.body.referenceYear,semester:q.body.semester,evidence_reference:q.body.evidenceReference,basis_snapshot:{policy:DEFAULT_POLICY}});r.status(201).json({id:1});
  });
  app.post("/api/students/1/scholarship-records",(q,r)=>{
    assert.equal(q.body.status,"UNVERIFIED");c.payments.push({id:2,origin:"LOCAL",title:q.body.title,amount:Number(q.body.amount),status:q.body.status,semester:q.body.semester,
      scholarship_type:q.body.scholarshipType,reference_year:q.body.referenceYear,calculation_snapshot:{recordCode:q.body.recordCode}});r.status(201).json({id:2});
  });
  app.use(express.static(path.join(__dirname,"../public")));
  const server=await new Promise(resolve=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s));});
  let browser;
  try{
    browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
    const page=await browser.newPage({viewport:{width:1440,height:1050}});const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.locator('[data-page="benefits"]').click();
    await page.getByRole("button",{name:"상세 관리",exact:true}).click();
    await page.locator("#studentBenefitDetails").waitFor({state:"visible"});
    assert.ok((await page.locator("#studentBenefitDetails").innerText()).includes("1,200,000원"));
    await page.locator('[data-benefit-action="courses"]').click();
    assert.equal(await page.locator("#benefitSave").isDisabled(),true);
    assert.ok((await page.locator("#benefitFormExtra").innerText()).includes("기존 점수는 유지됩니다"));
    await page.locator("#benefitDialog [data-benefit-close]").first().click();
    await page.locator('summary').filter({hasText:"과목별 운영학기·교과/비교과 구분"}).click();
    await page.locator('[data-benefit-action="learning"]').first().click();
    await page.locator('[name="completedOn"]').fill("2026-08-31");
    await page.locator('[name="evidenceReference"]').fill("검증용 수료명단");await page.locator("#benefitSave").click();
    await page.locator("#benefitDialog").waitFor({state:"hidden"});assert.equal(c.courses[0].completion_reference,"검증용 수료명단");
    await page.locator('[data-benefit-action="courses"]').click();
    assert.ok((await page.locator("#benefitFormExtra").innerText()).includes("150점"));
    await page.locator('[name="replaceLegacy"]').check();await page.locator("#benefitSave").click();
    await page.locator("#benefitDialog").waitFor({state:"hidden"});assert.equal(benefitSummary(c).mileage,150);
    await page.locator('[data-benefit-action="mileage"]').click();
    await page.locator('[name="eventCode"]').fill("TEST-EVENT");await page.locator('[name="description"]').fill("검증용 특강");
    await page.locator("#benefitSave").click();await page.locator("#benefitDialog").waitFor({state:"hidden"});
    assert.equal(benefitSummary(c).pendingPoints,5);assert.equal(benefitSummary(c).mileage,150);
    await page.locator('[data-benefit-action="assessment"]').click();
    for(const key of Object.keys(REVIEW_CHECKS))await page.locator(`[name="check_${key}"]`).selectOption("YES");
    await page.locator('[name="evidenceReference"]').fill("검증용 증빙 확인");await page.locator("#benefitSave").click();
    await page.locator("#benefitDialog").waitFor({state:"hidden"});assert.equal(benefitSummary(c).payableAmount,300000);
    await page.locator('[data-benefit-action="payment"][data-benefit-id=""]').click();
    await page.locator('[name="recordCode"]').fill("TEST-UNKNOWN");await page.locator('[name="title"]').fill("검증용 미확인 지급액");
    await page.locator('[name="amount"]').fill("300000");await page.locator("#benefitSave").click();
    await page.locator("#benefitDialog").waitFor({state:"hidden"});assert.equal(benefitSummary(c).paid,1200000);assert.equal(benefitSummary(c).additionalEstimate,null);
    assert.ok((await page.locator("#studentBenefitDetails").innerText()).includes("지급 여부 미확인"));
    const dir=path.join(__dirname,"../outputs/benefits-20261204");await fs.mkdir(dir,{recursive:true});
    await page.locator("#studentBenefitDetails").screenshot({path:path.join(dir,"benefit-ui.png")});
    await page.setViewportSize({width:1024,height:800});
    await page.locator("#studentDialog").screenshot({path:path.join(dir,"benefit-dialog.png")});
    await page.locator("#closeStudentDialog").click();
    await page.setViewportSize({width:1920,height:1080});
    await page.locator('[data-page="students"]').click();
    await page.locator(".student-scholarship-paid-cell").filter({hasText:"1,200,000원"}).waitFor();
    assert.ok((await page.locator(".student-scholarship-cell").innerText()).includes("1,500,000원"));
    assert.ok(benefitDetailRequests>0,"running old server uses existing read-only benefits API");
    const requestsBefore=benefitDetailRequests;includeListPaidTotals=true;
    await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname==="/api/students"),
      page.locator('#studentSearchForm [type="submit"]').click()]);
    assert.equal(benefitDetailRequests,requestsBefore,"optimized server uses list totals directly");
    await page.locator("#page-students").screenshot({path:path.join(dir,"student-list-paid.png")});
    c.payments=[];includeListPaidTotals=false;
    await page.locator('#studentSearchForm [type="submit"]').click();
    await page.locator(".student-scholarship-paid-cell").filter({hasText:"완료 내역 미등록"}).waitFor();
    assert.deepEqual(errors,[]);
    console.log("PASS: benefit workflows and main student-list paid column (legacy API fallback, optimized totals, unregistered payment label). Synthetic data only.");
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
