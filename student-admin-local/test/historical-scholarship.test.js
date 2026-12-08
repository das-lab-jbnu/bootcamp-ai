const test=require("node:test"),assert=require("node:assert/strict");
const {planAction,validateTargets}=require("../scripts/record-intermediate-paid");
const FULLY_PAID_STUDENTS=new Map(Array.from({length:6},(_,i)=>[String(900000001+i),`테스트 학생 ${i+1}`]));
test("new historical balance requires no existing paid or pending records",()=>{
  for(const amount of [1200000,1500000]) {
    assert.equal(planAction({local:[],legacy:[],applications:[]},"KEY",amount).action,"INSERT");
    assert.equal(planAction({local:[{amount,status:"CANCELLED"}],legacy:[]},"KEY",amount).action,"INSERT");
  }
});
test("matching confirmed amount is skipped rather than duplicated",()=>{
  for(const amount of [1200000,1500000])assert.equal(planAction({local:[{amount,status:"PAID"}]},"KEY",amount).action,"SKIP");
  assert.equal(planAction({legacy:[{amount:1200000,status:"PAID"},{amount:300000,status:"PAID"}]},"KEY",1500000).action,"SKIP");
});
test("different existing payments and unknown records require reconciliation",()=>{
  for(const value of [1500000,300000,0])assert.throws(()=>planAction({local:[{amount:value,status:"PAID"}]},"KEY",1200000));
  assert.throws(()=>planAction({local:[{amount:1200000,status:"PAID"}]},"KEY",1500000));
  for(const status of ["UNVERIFIED","APPROVED","PLANNED","PROCESSING"])assert.throws(()=>planAction({local:[{amount:1200000,status}]},"KEY",1200000));
  assert.throws(()=>planAction({applications:[{status:"PAID"}]},"KEY",1200000));
  assert.throws(()=>planAction({},"KEY"));
});
test("cancelled same opening-balance key cannot be silently resurrected",()=>{
  assert.throws(()=>planAction({local:[{record_key:"KEY",status:"CANCELLED",amount:1200000}]},"KEY",1200000));
});
test("targets pin the six 1500000 recipients by university, student number and name",()=>{
  const students=[...FULLY_PAID_STUDENTS].map(([studentNumber,name])=>({studentNumber,name,institution:"전북대학교",requestedPaidAmount:1500000}));
  students.push(...Array.from({length:43},(_,i)=>({studentNumber:String(202000000+i),name:`학생${i}`,institution:"전북대학교",requestedPaidAmount:1200000})));
  const good={students,expectedCount:49,total:60600000,approvedFullPaidStudents:[...FULLY_PAID_STUDENTS].map(([studentNumber,name])=>({studentNumber,name}))};assert.doesNotThrow(()=>validateTargets(good));
  assert.throws(()=>validateTargets({...good,students:students.slice(1)}));
  assert.throws(()=>validateTargets({...good,students:students.map((s,i)=>i===7?{...s,studentNumber:students[6].studentNumber}:s)}));
  assert.throws(()=>validateTargets({...good,students:students.map((s,i)=>i===0?{...s,name:"동명이인 확인 필요"}:s)}));
  const swapped=students.map((s,i)=>i===0?{...s,requestedPaidAmount:1200000}:i===6?{...s,requestedPaidAmount:1500000}:s);
  assert.throws(()=>validateTargets({...good,students:swapped}));
});
