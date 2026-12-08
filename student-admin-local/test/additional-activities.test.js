const test=require("node:test"),assert=require("node:assert/strict");
const {normalizeDate,prepareRows,entryFor,planRow}=require("../scripts/import-additional-activities");
const config={institution:"전북대학교",sourceFile:"source.xlsx",sourceSha256:"a".repeat(64),sheet:"추가활동_입력",confirmation:"사용자 반영 요청",resolutions:{}};
const raw={row:4,date:"2026-06.30",studentNumber:"900000001",name:"테스트 학생",activity:"간담회·설명회 참여",quantity:1,points:5,evidence:null,note:null};
const student={id:1,name:"테스트 학생",student_number:"900000001",institution_name:"전북대학교"};
const ready=()=>prepareRows([raw],config)[0];
test("date formatting is normalized without inventing missing dates",()=>{
  assert.equal(normalizeDate("2026-06.30"),"2026-06-30");
  assert.equal(normalizeDate(new Date("2026-08-18T00:00:00Z")),"2026-08-18");
  assert.equal(normalizeDate(null),null);
  assert.throws(()=>normalizeDate("2026-02.30"));
  const r=prepareRows([{...raw,date:null}],config)[0];
  assert.equal(planRow(r,[student],[],config).action,"HOLD");
  assert.equal(r.occurredOn,null);
});
test("source cached points must agree with the activity rule and quantity",()=>{
  for(const bad of [{points:30},{quantity:0},{quantity:1.5},{activity:"알 수 없는 활동"}])
    assert.equal(planRow(prepareRows([{...raw,...bad}],config)[0],[student],[],config).action,"HOLD");
  const row=prepareRows([{...raw,activity:"경진대회 1등",points:100,quantity:2}],config)[0];
  assert.equal(row.points,100);assert.equal(row.issues.length,0);
});
test("identity requires the same university, number and name",()=>{
  assert.equal(planRow(ready(),[student],[],config).action,"INSERT");
  for(const other of [{...student,name:"다른 학생"},{...student,institution_name:"다른대학교"},{...student,student_number:"900000002"}])
    assert.equal(planRow(ready(),[other],[],config).action,"HOLD");
  assert.equal(planRow(ready(),[student,{...student,id:2}],[],config).action,"HOLD");
});
test("stable event identity prevents repeat imports regardless of source row order",()=>{
  const row=ready(),entry=entryFor(row,1,config);
  const recorded={id:7,student_id:1,idempotency_key:entry.key,status:"APPROVED",points:5,source_type:"ACTIVITY",occurred_on:"2026-06-30",rule_snapshot:JSON.stringify(entry.rule)};
  assert.equal(planRow(row,[student],[recorded],config).action,"SKIP");
  const moved=prepareRows([{...raw,row:18}],config)[0];
  assert.equal(entryFor(moved,1,config).key,entry.key);
  assert.equal(planRow(moved,[student],[recorded],config).action,"SKIP");
  for(const status of ["PENDING","REJECTED","REVERSED"])
    assert.equal(planRow(row,[student],[{...recorded,status}],config).action,"HOLD");
  assert.equal(planRow(row,[student],[recorded,{id:8,student_id:1,status:"APPROVED",source_type:"REVERSAL",points:-5,reverses_entry_id:7}],config).action,"HOLD");
});
test("potential existing activity is held while unrelated course points remain separate",()=>{
  const row=ready();
  assert.equal(planRow(row,[student],[{id:2,student_id:1,source_type:"MANUAL",status:"APPROVED",points:5,occurred_on:"2026-06-30"}],config).action,"HOLD");
  assert.equal(planRow(row,[student],[{id:2,student_id:1,source_type:"ENROLLMENT",status:"APPROVED",points:5,occurred_on:"2026-06-30"}],config).action,"INSERT");
});
test("input duplicates need review and missing dates require an explicit recorded resolution",()=>{
  const duplicates=prepareRows([raw,{...raw,row:31}],config);
  assert.ok(duplicates.every(r=>r.issues.some(s=>s.includes("중복"))));
  const resolved=prepareRows([{...raw,date:null}],{...config,resolutions:{4:{occurredOn:"2026-06-30",reason:"사용자 확인"}}})[0];
  assert.equal(resolved.occurredOn,"2026-06-30");assert.equal(resolved.issues.length,0);
  const ignored=prepareRows([{...raw,date:null}],{...config,resolutions:{4:{exclude:true,reason:"기존 행과 중복임을 사용자 확인"}}})[0];
  assert.equal(planRow(ignored,[],[],config).action,"EXCLUDED");
});
