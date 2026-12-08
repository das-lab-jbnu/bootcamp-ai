const test=require('node:test'),assert=require('node:assert/strict');
const {buildPlan,execute,confirmPublication,recoverLatest}=require('../public/portal-batch');
const detail=(id,email,extra={})=>({student:{id,name:'가상 학생 '+id,student_number:'TEST'+id},studentEmails:email?[{email,is_primary:1}]:[],benefits:{ready:true},...extra});
test('unique existing email qualifies, without persisting identity confirmation or point changes',()=>{
 const p=buildPlan([detail(1,' A@EXAMPLE.COM '),detail(2,null)]);
 assert.equal(p.eligible[0].email,'a@example.com');assert.equal(p.held.length,1);
});
test('email used in another student secondary address is held',()=>{
 const b=detail(2,'b@example.com');b.studentEmails.push({email:'A@example.com',is_primary:0});
 const p=buildPlan([detail(1,'a@example.com'),b]);assert.equal(p.held[0].id,1);assert.equal(p.eligible[0].id,2);
});
test('revoked and changed existing links are never silently reactivated or overwritten',()=>{
 const p=buildPlan([detail(1,'a@example.com'),detail(2,'b@example.com')],[{student_id:1,email:'a@example.com',status:'REVOKED'},{student_id:2,email:'old@example.com',status:'ACTIVE'}]);
 assert.equal(p.eligible.length,0);assert.equal(p.held.length,2);
});
test('invalid and ambiguous primary emails are held; historical addresses are not chosen',()=>{
 const a=detail(1,'bad');const b=detail(2,'a@example.com');b.studentEmails.push({email:'b@example.com',is_primary:1});
 const c=detail(3,'old@example.com');c.studentEmails[0].valid_to='2025-01-01';c.student.email='old@example.com';
 const p=buildPlan([a,b,c]);assert.equal(p.held.length,3);
});
test('emails already owned by another portal account cannot qualify',()=>{
 assert.equal(buildPlan([detail(1,'a@example.com')],[{student_id:99,email:'a@example.com',status:'ACTIVE'}]).eligible.length,0);
});
test('batch uses existing account, review and publication APIs, without changing payment confirmation',async()=>{
 const d=detail(1,'a@example.com'),calls=[];let finished=false;
 const api=async(path,options)=>{const b=options?JSON.parse(options.body):null;calls.push({path,b});
  if(path==='/api/portal/status')return {ready:true,configured:true,links:[],history:finished?[{id:7,revision:'R',status:'COMPLETED'}]:[]};
  if(path==='/api/students?idsOnly=true')return {ids:[1]};if(path==='/api/students/1')return d;
  if(path==='/api/portal/links')return {connected:true};if(path==='/api/portal/mileage-review/batch')return {ok:true};
  if(path==='/api/portal/preview')return {token:'TOKEN',count:1,students:[{studentId:1,publishReady:true}]};
  if(path==='/api/portal/publish'){finished=true;return {studentCount:1,revision:'R'};}throw Error(path);
 };
 const r=await execute(buildPlan([d]),api);assert.equal(r.published,1);
 const approval=calls.find(c=>c.path==='/api/portal/links').b;assert.equal(approval.paymentHistoryConfirmed,false);assert.equal(approval.mileageHistoryConfirmed,false);
 assert.ok(!calls.some(c=>/mileage\/(batch|\d+)|scholarship-records/.test(c.path)));
});
test('lost connection acknowledgement stops publication and permits later retry',async()=>{
 const d=detail(1,'a@example.com'),calls=[];
 const api=async path=>{calls.push(path);if(path==='/api/portal/status')return {ready:true,configured:true,links:[]};if(path.includes('idsOnly'))return {ids:[1]};if(path==='/api/students/1')return d;if(path==='/api/portal/links')return {connected:false};throw Error(path);};
 await assert.rejects(execute(buildPlan([d]),api),/응답/);assert.ok(!calls.includes('/api/portal/publish'));
});
test('email change after preview prevents all mutations',async()=>{
 const api=async(path,options)=>{assert.equal(options,undefined);if(path==='/api/portal/status')return {ready:true,configured:true,links:[]};if(path.includes('idsOnly'))return {ids:[1]};return detail(1,'changed@example.com');};
 await assert.rejects(execute(buildPlan([detail(1,'a@example.com')]),api),/변경/);
});
test('a slow successful publication is reconciled by its exact hash and revision without resending data',async()=>{
 const d=detail(1,'a@example.com');let submitted=false,finished=false,publishes=0,checks=0,waits=0;
 const record=()=>({id:12,revision:'SLOW',content_hash:'TOKEN',student_count:1,status:finished?'COMPLETED':'UNKNOWN'});
 const api=async(path,options)=>{
  if(path==='/api/portal/status')return {ready:true,configured:true,links:[],history:submitted?[record()]:[]};
  if(path.includes('idsOnly'))return {ids:[1]};if(path==='/api/students/1')return d;
  if(path==='/api/portal/links')return {connected:true};if(path==='/api/portal/mileage-review/batch')return {ok:true};
  if(path==='/api/portal/preview')return {token:'TOKEN',count:1,students:[{studentId:1,publishReady:true}]};
  if(path==='/api/portal/publish'){publishes++;submitted=true;throw Error('response timeout');}
  if(path==='/api/portal/publications/12/check'){checks++;if(checks===1)throw Error('Google still processing');finished=true;return {completed:true};}throw Error(path);
 };
 const r=await execute(buildPlan([d]),api,()=>{},async()=>{waits++;});
 assert.equal(r.revision,'SLOW');assert.equal(publishes,1);assert.equal(checks,2);assert.equal(waits,1);
});
test('an unresolved earlier publication blocks a second bulk publication before mutations',async()=>{
 const api=async(path,options)=>{assert.equal(options,undefined);if(path==='/api/portal/status')return {ready:true,configured:true,links:[],history:[{status:'UNKNOWN'}]};if(path.includes('idsOnly'))return {ids:[1]};return detail(1,'a@example.com');};
 await assert.rejects(execute(buildPlan([detail(1,'a@example.com')]),api),/기존 반영 결과 확인/);
});
test('manual recovery checks only the existing revision and leaves confirmed failure unretried',async()=>{
 let checked=0;const api=async(path)=>{if(path==='/api/portal/status')return {history:[{id:2,status:'UNKNOWN',revision:'R',student_count:101}]};assert.equal(path,'/api/portal/publications/2/check');checked++;return {completed:false};};
 await assert.rejects(recoverLatest(api,()=>{},async()=>{throw Error('must not wait');}),/완료가 확인되지/);assert.equal(checked,1);
});
test('temporary confirmation errors remain unknown after bounded checks, without publishing anything',async()=>{
 let calls=0;await assert.rejects(confirmPublication({id:2},async path=>{assert.equal(path,'/api/portal/publications/2/check');calls++;throw Error('network');},()=>{},async()=>{}),/기존 반영 결과 확인/);assert.equal(calls,6);
});
