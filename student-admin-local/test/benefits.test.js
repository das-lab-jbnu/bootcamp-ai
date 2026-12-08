const test=require("node:test");
const assert=require("node:assert/strict");
const {DEFAULT_POLICY,REVIEW_CHECKS,basisHash,reviewStatus,benefitSummary,completionDuplicates,authorizePayment}=require("../src/benefit-policy");
const {coursePlan,dateOnly,numeric}=require("../src/benefits");
const {scholarshipEstimate,normalizeScholarshipMileagePolicy}=require("../src/scholarship");
function sample(points=100) {
  return {student:{id:1,academic_status:"ENROLLED"},completions:[],courses:[],assessments:[],payments:[],
    ledger:[{id:1,student_id:1,source_type:"ENROLLMENT",points,status:"APPROVED"}]};
}
function eligible(c){c.assessments=[{id:1,status:"ELIGIBLE",basis_hash:basisHash(c),basis_snapshot:{policy:DEFAULT_POLICY}}];return c;}
test("grade boundaries include B without paying for point-only eligibility",()=>{
  for(const [points,amount] of [[0,0],[59,0],[60,750000],[99,750000],[100,1200000],[149,1200000],[150,1500000],[1000,1500000]]) {
    const s=benefitSummary(sample(points));assert.equal(s.amount,amount);assert.equal(s.payableAmount,null);
    assert.equal(scholarshipEstimate(points,DEFAULT_POLICY).amount,amount);
  }
});
test("semester and year changes do not reset the lifetime scholarship cap",()=>{
  const c=eligible(sample(250));c.payments=[{id:1,origin:"LOCAL",amount:1200000,status:"PAID",reference_year:2026,semester:"SPRING"}];
  assert.equal(benefitSummary(c).additionalEstimate,300000);
  c.payments.push({id:2,origin:"LOCAL",amount:300000,status:"PAID",reference_year:2027,semester:"FALL"});
  const s=benefitSummary(c);assert.equal(s.payableAmount,0);assert.equal(s.capReached,true);assert.equal(s.mileage,250);
});
test("approved unpaid money is reserved and not deducted twice on transition to paid",()=>{
  const c=eligible(sample(150));c.payments=[{id:1,origin:"LOCAL",amount:1200000,status:"PAID"},{id:2,origin:"LOCAL",amount:300000,status:"APPROVED"}];
  assert.equal(benefitSummary(c).additionalEstimate,0);assert.equal(benefitSummary(c,DEFAULT_POLICY,2).additionalEstimate,300000);
  c.payments[1].status="PAID";assert.equal(benefitSummary(c).paid,1500000);assert.equal(benefitSummary(c).pending,0);
});
test("unknown historical amounts remain unknown, not zero or paid",()=>{
  const c=eligible(sample(150));c.payments=[{id:1,origin:"LOCAL",amount:1200000,status:"UNVERIFIED"}];
  const s=benefitSummary(c);assert.equal(s.paid,0);assert.equal(s.unverifiedAmount,1200000);
  assert.equal(s.additionalEstimate,null);assert.equal(s.payableAmount,null);
  assert.equal(benefitSummary(c,DEFAULT_POLICY,1).additionalEstimate,1500000);
});
test("failed and cancelled payments do not consume the cap; legacy payments do",()=>{
  const c=sample(150);c.payments=[{id:1,origin:"LEGACY",amount:1200000,status:"PAID"},
    {id:2,origin:"LOCAL",amount:300000,status:"FAILED"},{id:3,origin:"LOCAL",amount:300000,status:"CANCELLED"}];
  assert.equal(benefitSummary(c).additionalEstimate,300000);
});
test("pending or rejected points do not count and signed reversals cancel exactly once",()=>{
  const c=sample(100);c.ledger.push({id:2,points:30,status:"PENDING"},{id:3,points:50,status:"REJECTED"},
    {id:4,source_type:"REVERSAL",reverses_entry_id:1,points:-100,status:"APPROVED"});
  const s=benefitSummary(c);assert.equal(s.mileage,0);assert.equal(s.pendingPoints,30);assert.equal(s.consumeMileage,false);
});
test("more than one hundred ledger rows are all included",()=>{
  const c=sample();c.ledger=Array.from({length:150},(_,i)=>({id:i+1,points:5,status:"APPROVED",source_type:"ACTIVITY"}));
  assert.equal(benefitSummary(c).mileage,750);
});
test("changed evidence basis invalidates an assessment until reviewed again",()=>{
  const c=eligible(sample(150));assert.equal(benefitSummary(c).payableAmount,1500000);
  c.ledger.push({id:2,points:5,status:"PENDING"});assert.equal(benefitSummary(c).reviewCurrent,false);
  c.assessments[0].basis_hash=basisHash(c);c.student.academic_status="LEAVE";assert.equal(benefitSummary(c).payableAmount,null);
});
test("changing the scholarship rule invalidates old eligibility snapshots",()=>{
  const c=eligible(sample(150));const changed={...DEFAULT_POLICY,version:3};
  assert.equal(benefitSummary(c,changed).reviewCurrent,false);
  assert.equal(benefitSummary(c,changed).payableAmount,null);
});
test("MySQL JSON key reordering does not invalidate an unchanged policy",()=>{
  const c=eligible(sample(150));c.assessments[0].basis_snapshot=JSON.stringify({policy:{
    tiers:DEFAULT_POLICY.tiers.map(t=>({amount:t.amount,minimumMileage:t.minimumMileage})),
    consumeMileage:false,lifetimeCap:1500000,version:2}});
  assert.equal(benefitSummary(c).reviewCurrent,true);assert.equal(benefitSummary(c).payableAmount,1500000);
});
test("all manual eligibility checks are required, including two-course and non-credit conditions",()=>{
  const checks=Object.fromEntries(Object.keys(REVIEW_CHECKS).map(k=>[k,true]));assert.equal(reviewStatus(checks),"ELIGIBLE");
  delete checks.twoCourses;assert.equal(reviewStatus(checks),"UNDER_REVIEW");checks.twoCourses=false;assert.equal(reviewStatus(checks),"NOT_ELIGIBLE");
});
test("course preview reconciles old 100-point base instead of stacking new per-course points",()=>{
  const c=sample();Object.assign(c.ledger[0],{source_type:"COMPLETION",idempotency_key:"INTERMEDIATE_COMPLETION_100:1"});
  c.courses=Array.from({length:3},(_,i)=>({id:i+1,course_name:`Course${i}`,status:"COMPLETED",level_code:"INTERMEDIATE",completed_at:"2026-08-31"}));
  const p=coursePlan(c,DEFAULT_POLICY);assert.equal(p.current,100);assert.equal(p.proposed,150);assert.equal(p.delta,50);assert.equal(p.canReplace,true);
  c.ledger.push({id:2,source_type:"REVERSAL",reverses_entry_id:1,points:-100,status:"APPROVED"},
    ...c.courses.map((r,i)=>({id:i+3,student_id:1,source_type:"ENROLLMENT",source_id:r.id,points:50,status:"APPROVED"})));
  const second=coursePlan(c,DEFAULT_POLICY);assert.equal(second.delta,0);assert.equal(second.proposed,150);assert.equal(second.legacy.length,0);
});
test("partial or undated course history is surfaced for review",()=>{
  const c=sample();Object.assign(c.ledger[0],{source_type:"COMPLETION",idempotency_key:"INTERMEDIATE_COMPLETION_100:1"});
  c.courses=[{id:1,course_name:"C",level_code:"INTERMEDIATE",status:"COMPLETED"}];
  const p=coursePlan(c,DEFAULT_POLICY);assert.equal(p.canReplace,false);assert.ok(p.items[0].issue);
});
test("corrected course evidence may be recredited once after an explicit reversal",()=>{
  const c=sample(50);Object.assign(c.ledger[0],{source_type:"ENROLLMENT",source_id:3,idempotency_key:"COURSE_ENROLLMENT:3"});
  c.courses=[{id:3,status:"COMPLETED",level_code:"BASIC",completed_at:"2026-08-31",course_name:"Corrected course"}];
  assert.equal(coursePlan(c,DEFAULT_POLICY).items[0].existingId,1);
  c.ledger.push({id:2,points:-50,status:"APPROVED",source_type:"REVERSAL",reverses_entry_id:1});
  const p=coursePlan(c,DEFAULT_POLICY);assert.equal(p.items[0].existingId,null);assert.equal(p.items[0].points,20);
  assert.equal(p.items[0].entryKey,"COURSE_ENROLLMENT:3:V2");assert.equal(p.proposed,20);
});
test("person overlap is distinct from repeated same-course completion",()=>{
  const prior=[{id:1,status:"COMPLETED",level_code:"BASIC",program_offering_id:10}];
  const next=completionDuplicates(prior,{levelCode:"INTERMEDIATE",programOfferingId:11});
  assert.equal(next.hasPreviousCompletion,true);assert.equal(next.alreadyRegistered,false);assert.equal(next.sameLevel,false);
  assert.equal(completionDuplicates(prior,{programOfferingId:10}).alreadyRegistered,true);
  assert.equal(completionDuplicates([],{programOfferingId:10}).hasPreviousCompletion,false);
});
test("input validation rejects impossible dates and blank or non-finite money",()=>{
  assert.equal(dateOnly("2024-02-29"),"2024-02-29");
  for(const date of ["2026-02-29","2026-13-01","2026-06.30","2026-01-01extra",""])assert.throws(()=>dateOnly(date));
  for(const value of [null,undefined,"",0,Infinity,"NaN",1.25])assert.throws(()=>numeric(value,{integer:true}));
  assert.equal(numeric(-5,{negative:true}),-5);
});
test("a stored policy cannot turn on consumption or raise the internal lifetime cap",()=>{
  const p=normalizeScholarshipMileagePolicy({lifetimeCap:6000000,consumeMileage:true,tiers:[{minimumMileage:150,amount:6000000}]});
  assert.equal(p.lifetimeCap,1500000);assert.equal(p.consumeMileage,false);assert.equal(scholarshipEstimate(150,p).amount,1500000);
});
test("new payments require current verified eligibility, matching term and available tier amount",()=>{
  const c=eligible(sample(150));Object.assign(c.assessments[0],{reference_year:2026,semester:"FALL"});
  c.payments=[{id:1,origin:"LOCAL",amount:1200000,status:"PAID"}];
  const r={status:"APPROVED",amount:300000,scholarshipType:"LIVING",referenceYear:2026,semester:"FALL"};
  assert.equal(authorizePayment(c,DEFAULT_POLICY,r).assessmentId,1);
  assert.throws(()=>authorizePayment(c,DEFAULT_POLICY,{...r,amount:300001}),/150/);
  assert.throws(()=>authorizePayment(c,DEFAULT_POLICY,{...r,semester:"SUMMER"}),/학기/);
  c.ledger[0].points=100;c.assessments[0].basis_hash=basisHash(c);
  assert.throws(()=>authorizePayment(c,DEFAULT_POLICY,r),/산정액/);
});
test("unknown payment records prevent approving a second payment",()=>{
  const c=eligible(sample(150));Object.assign(c.assessments[0],{reference_year:2026,semester:"FALL"});
  c.payments=[{id:1,origin:"LOCAL",amount:1200000,status:"UNVERIFIED"}];
  const r={status:"APPROVED",amount:300000,scholarshipType:"LIVING",referenceYear:2026,semester:"FALL"};
  assert.throws(()=>authorizePayment(c,DEFAULT_POLICY,r),/미확인/);
  assert.equal(authorizePayment(c,DEFAULT_POLICY,{...r,amount:1200000},1).assessmentId,1);
});
test("historical bank-confirmed payments are distinct from new approvals and still respect the cap",()=>{
  const c=sample(100),r={status:"PAID",amount:1500000,scholarshipType:"LIVING",historicalVerification:true,
    paidOn:"2026-08-31",paymentReference:"회계확인",note:"과거 실지급 기록"};
  assert.equal(authorizePayment(c,DEFAULT_POLICY,r).assessmentId,null);
  assert.throws(()=>authorizePayment(c,DEFAULT_POLICY,{...r,paymentReference:null}),/근거/);
  assert.throws(()=>authorizePayment(c,DEFAULT_POLICY,{...r,historicalVerification:false}),/심사/);
  c.payments=[{id:1,origin:"LEGACY",amount:1200000,status:"PAID"}];
  assert.throws(()=>authorizePayment(c,DEFAULT_POLICY,r),/150/);
});
