const test=require('node:test'),assert=require('node:assert/strict');
const {contexts,context,listBenefitStudents}=require('../src/benefits');
function fixture(){const data={
  students:[{id:1,name:'테스트 A',academic_status:'ENROLLED'},{id:2,name:'테스트 B',academic_status:'ENROLLED'}],
  ledger:[{id:3,student_id:1,status:'PENDING',points:50},{id:2,student_id:2,status:'APPROVED',points:100},{id:1,student_id:1,status:'APPROVED',points:150}],
  courses:[],completions:[],legacy:[],applications:[{id:1,student_id:2,status:'APPROVED',requested_amount:500000}],
  local:[{id:1,student_id:1,status:'PAID',amount:1200000}],assessments:[]};
  const calls=[];return {calls,db:{execute:async(sql,params=[])=>{calls.push(sql);
    if(sql.includes('information_schema'))return [[{},{},{},{}]];if(sql.includes('FROM system_settings'))return [[]];
    let key=sql.startsWith('SELECT s.id')?'students':sql.includes('FROM mileage_ledger')?'ledger':sql.includes('FROM enrollments')?'courses':sql.includes('FROM program_completions')?'completions':sql.includes('FROM scholarship_payments')?'legacy':sql.includes('FROM scholarship_applications')?'applications':sql.includes('FROM student_scholarship_records')?'local':sql.includes('FROM student_benefit_assessments')?'assessments':null;
    assert.ok(key,'Unexpected SQL: '+sql);return [data[key].filter(row=>!params.length||Number(key==='students'?row.id:row.student_id)===Number(params[0]))];
  }}};
}
test('bulk contexts preserve the same per-student accounting and review basis as individual detail queries',async()=>{
  const f=fixture(),all=await contexts(f.db);assert.equal(all.length,2);assert.equal(f.calls.length,8);
  for(const row of all)assert.deepEqual(row,await context(f.db,row.student.id));
  const result=await listBenefitStudents(f.db);assert.equal(result.rows[0].mileage,150);assert.equal(result.rows[0].paid,1200000);assert.equal(result.rows[0].additionalEstimate,300000);
  assert.equal(result.rows[1].paid,0);assert.equal(result.rows[1].pending,500000);assert.equal(result.rows[1].additionalEstimate,700000);
});
