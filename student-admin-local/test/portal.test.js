const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('crypto');
const {publicProfile,signedPacket,validateConnection,assertPortalInactive,registerPortalRoutes,publication,savePublication}=require('../src/portal');
function context(){return {student:{name:'테스트 학생',student_number:'900000001',birth_date:'INTERNAL_CANARY'},
  courses:[],completions:[{level_code:'INTERMEDIATE',status:'COMPLETED',completion_date:'2026-08-31',internal_note:'INTERNAL_CANARY'}],
  ledger:[{id:1,points:150,status:'APPROVED',source_type:'AWARD',occurred_on:'2026-08-31',description:'INTERNAL_CANARY',
    rule_snapshot:{code:'CONTEST_1',import:{sourceFile:'INTERNAL_CANARY'}},internal_note:'INTERNAL_CANARY'},
    {id:2,points:30,status:'PENDING',occurred_on:'2026-08-31'}],
  summary:{mileage:150,earned:150,adjustment:0,amount:1500000,paid:1200000,pending:0,additionalEstimate:300000,unverifiedCount:0,reviewStatus:'UNDER_REVIEW',capReached:false}};}
test('published student data is an explicit allowlist, without internal notes, source paths or pending entries',()=>{
  const p=publicProfile(context(),{portal_id:crypto.randomUUID(),email:'test@example.com',payment_history_confirmed:1});
  assert.equal(p.mileage.entries.length,1);assert.equal(p.scholarship.additionalEstimate,300000);
  assert.ok(!JSON.stringify(p).includes('INTERNAL_CANARY'));assert.ok(!JSON.stringify(p).includes('900000001'));
});
test('missing historical verification never turns an absent payment record into a confirmed zero',()=>{
  const p=publicProfile(context(),{portal_id:crypto.randomUUID(),email:'test@example.com',payment_history_confirmed:0});
  assert.equal(p.scholarship.paid,null);assert.equal(p.scholarship.pending,null);assert.equal(p.scholarship.additionalEstimate,null);
  assert.equal(p.scholarship.pointEstimate,1500000);
});
test('HMAC covers the action, timestamp, nonce and complete payload',()=>{
  const key='a'.repeat(64),p=signedPacket('portalPublish',{value:1},key,1780000000000,'00000000-0000-4000-8000-000000000001');
  assert.equal(p.signature,crypto.createHmac('sha256',key).update(`${p.action}\n${p.timestamp}\n${p.nonce}\n${p.payload}`).digest('hex'));
  assert.notEqual(p.signature,signedPacket('portalPublish',{value:2},key,1780000000000,p.nonce).signature);
});
test('publication connection accepts only a real Apps Script exec URL and generated connection key',()=>{
  assert.doesNotThrow(()=>validateConnection('https://script.google.com/macros/s/TEST_DEPLOYMENT_ID/exec','a'.repeat(64)));
  for(const url of ['http://127.0.0.1/exec','https://example.com/exec','https://script.google.com/macros/s/test/dev','https://script.google.com/macros/s/test/exec?secret=bad'])
    assert.throws(()=>validateConnection(url,'a'.repeat(64)));
  assert.throws(()=>validateConnection('https://script.google.com/macros/s/test/exec','short'));
});
test('student deletion is blocked until an active website account is revoked',async()=>{
  const db={execute:async sql=>sql.includes('information_schema')?[[{},{},{},{}]]:[[{student_id:1}]]};
  await assert.rejects(assertPortalInactive(db,[1]),/409|조회를 먼저 차단/);
  await assert.doesNotReject(assertPortalInactive(db,[]));
  const unconfigured={execute:async()=>[[]]};await assert.doesNotReject(assertPortalInactive(unconfigured,[1]));
});
test('approving an email owned by another student cannot overwrite the existing account',async()=>{
  const mutations=[],routes=new Map(),db={execute:async(sql)=>{
    if(sql.includes('information_schema.COLUMNS'))return [[{},{}]];
    if(sql.includes('information_schema'))return [[{},{},{},{}]];
    if(sql.startsWith('SELECT id FROM students'))return [[{id:1}]];
    if(sql.startsWith('SELECT * FROM student_portal_links'))return [[]];
    if(sql.startsWith('SELECT student_id FROM student_portal_links'))return [[{student_id:2}]];
    mutations.push(sql);return [{affectedRows:1}];
  }};
  const app={get(){},post(url,...handlers){routes.set(url,handlers.at(-1));}};
  registerPortalRoutes(app,{getPool:()=>db,withTransaction:fn=>fn(db),requireAuth:()=>{}});
  let failure;
  await routes.get('/api/portal/links')({body:{studentId:1,email:'other@example.com',identityEvidence:'test confirmation',identityConfirmed:true}},
    {json(){throw Error('must not succeed');}},e=>{failure=e;});
  assert.match(failure.message,/다른 학생/);assert.equal(failure.statusCode,409);assert.equal(mutations.length,0);
});
test('unreviewed mileage is excluded from a publication instead of being sent as zero',async()=>{
  const db={execute:async(sql)=>{
    if(sql.includes('information_schema.COLUMNS'))return [[{},{}]];
    if(sql.includes('information_schema.tables'))return [[{},{},{},{}]];
    if(sql.startsWith('SELECT l.*'))return [[{student_id:1,name:'테스트 학생',student_number:'900000001',email:'test@example.com',account_sync_status:'CONNECTED',mileage_history_confirmed:0}]];
    throw Error('Must not read or modify unreviewed benefit data');
  }};
  const result=await publication(db);assert.equal(result.data.students.length,0);
  assert.equal(result.preview[0].mileage,null);assert.equal(result.preview[0].publishReady,false);
});
test('account approval connects only identity data and does not publish mileage',async()=>{
  const routes=new Map(),mutations=[],calls=[];let row;
  const db={execute:async(sql,params=[])=>{
    if(sql.includes('information_schema.COLUMNS'))return [[{},{}]];
    if(sql.includes('information_schema.tables'))return [[{},{},{},{}]];
    if(sql.startsWith('SELECT id FROM students'))return [[{id:1}]];
    if(sql.startsWith('SELECT * FROM student_portal_links')||sql.startsWith('SELECT student_id FROM student_portal_links'))return [[]];
    if(sql.startsWith('SELECT l.*'))return [[row]];
    if(sql.startsWith('INSERT INTO student_portal_links'))row={student_id:1,portal_id:params[1],email:params[2],name:'테스트 학생',status:'ACTIVE'};
    mutations.push(sql);return [{affectedRows:1}];
  }};
  const app={get(){},post(url,...handlers){routes.set(url,handlers.at(-1));}};
  registerPortalRoutes(app,{getPool:()=>db,withTransaction:fn=>fn(db),requireAuth:()=>{},sendRemote:async(action,data)=>{calls.push({action,data});return {portalId:data.portalId};}});
  let result;
  await routes.get('/api/portal/links')({body:{studentId:1,email:'test@example.com',identityEvidence:'test confirmation',identityConfirmed:true}},
    {json(v){result=v;}},e=>{throw e;});
  assert.equal(result.connected,true);assert.deepEqual(calls.map(r=>r.action),['portalConnectAccount']);
  assert.deepEqual(Object.keys(calls[0].data).sort(),['email','name','portalId']);
  assert.ok(!mutations.some(sql=>/student_mileage|student_scholarship|student_portal_publications/.test(sql)));
});
test('a lost account connection response remains retryable instead of being marked connected',async()=>{
  const routes=new Map(),mutations=[],db={execute:async(sql,params)=>{
    if(sql.includes('information_schema.COLUMNS'))return [[{},{}]];
    if(sql.includes('information_schema.tables'))return [[{},{},{},{}]];
    if(sql.startsWith('SELECT id FROM students'))return [[{id:1}]];
    if(sql.startsWith('SELECT l.*'))return [[{student_id:1,portal_id:crypto.randomUUID(),email:'test@example.com',name:'테스트 학생',status:'ACTIVE'}]];
    mutations.push(sql);return [{affectedRows:1}];
  }};
  const app={get(){},post(url,...handlers){routes.set(url,handlers.at(-1));}};
  registerPortalRoutes(app,{getPool:()=>db,withTransaction:fn=>fn(db),requireAuth:()=>{},sendRemote:async()=>{throw Error('simulated connection loss');}});
  let result;await routes.get('/api/portal/links/:id/connect')({params:{id:'1'}},{json(v){result=v;}},e=>{throw e;});
  assert.equal(result.connected,false);assert.ok(mutations.some(sql=>sql.includes("account_sync_status='UNKNOWN'")));
  assert.ok(!mutations.some(sql=>sql.includes("account_sync_status='CONNECTED'")));
});
function batchReviewFixture(rows){
  const routes=new Map(),mutations=[],locked=[];
  const db={execute:async(sql,params=[])=>{
    if(sql.includes('information_schema.COLUMNS'))return [[{},{}]];
    if(sql.includes('information_schema.tables'))return [[{},{},{},{}]];
    if(sql.startsWith('SELECT id FROM students')){locked.push(params[0]);return [[{id:params[0]}]];}
    if(sql.startsWith('SELECT student_id,status'))return [rows.filter(r=>params.includes(r.student_id))];
    mutations.push({sql,params});return [{affectedRows:1}];
  }};
  registerPortalRoutes({get(){},post(url,...handlers){routes.set(url,handlers.at(-1));}},
    {getPool:()=>db,withTransaction:fn=>fn(db),requireAuth:()=>{},sendRemote:async()=>{throw Error('Batch review must not send any data');}});
  return {mutations,locked,async invoke(body){let result,error;
    await routes.get('/api/portal/mileage-review/batch')({body},{json(v){result=v;}},e=>{error=e;});return {result,error};}};
}
test('batch review confirms only selected mileage flags and leaves paid history and account identity unchanged',async()=>{
  const fixture=batchReviewFixture([{student_id:1,status:'ACTIVE',account_sync_status:'CONNECTED',mileage_history_confirmed:0},
    {student_id:2,status:'ACTIVE',account_sync_status:'CONNECTED',mileage_history_confirmed:1}]);
  const {result,error}=await fixture.invoke({studentIds:[2,1,2],evidence:'reviewed source workbook',reviewConfirmed:true});
  assert.equal(error,undefined);assert.deepEqual(result,{ok:true,selectedCount:2,updatedCount:1});assert.deepEqual(fixture.locked,[1,2]);
  const updates=fixture.mutations.filter(m=>m.sql.startsWith('UPDATE'));
  assert.equal(updates.length,1);assert.deepEqual(updates[0].params,[1]);
  assert.ok(updates[0].sql.includes('mileage_history_confirmed=TRUE'));
  assert.ok(!fixture.mutations.some(m=>/SET .*payment_history|SET .*email|student_mileage|student_scholarship|student_portal_publications/.test(m.sql)));
  assert.ok(fixture.mutations.some(m=>m.params.includes('PORTAL_MILEAGE_REVIEW')));
});
test('batch review changes no student when any selected account is unconnected or missing',async()=>{
  const rows=[{student_id:1,status:'ACTIVE',account_sync_status:'CONNECTED',mileage_history_confirmed:0},
    {student_id:2,status:'ACTIVE',account_sync_status:'UNKNOWN',mileage_history_confirmed:0}];
  for(const ids of [[1,2],[1,3]]){
    const fixture=batchReviewFixture(rows),{error}=await fixture.invoke({studentIds:ids,evidence:'reviewed source workbook',reviewConfirmed:true});
    assert.equal(error.statusCode,409);assert.equal(fixture.mutations.length,0);
  }
});
test('batch review requires selected students, a review confirmation and evidence',async()=>{
  for(const body of [{studentIds:[]},{studentIds:[1],reviewConfirmed:false,evidence:'source'},
    {studentIds:[1],reviewConfirmed:true,evidence:''},{studentIds:Array(501).fill(1),reviewConfirmed:true,evidence:'source'},
    {studentIds:['1); DROP TABLE students'],reviewConfirmed:true,evidence:'source'}]){
    const fixture=batchReviewFixture([]),{error}=await fixture.invoke(body);assert.equal(error.statusCode,400);assert.equal(fixture.mutations.length,0);
  }
});
test('publication history saves exact per-student entries and monetary unknowns before transmission',async()=>{
  const writes=[],db={execute:async(sql,params)=>{writes.push({sql,params});return [{insertId:9}];}};
  const record={studentId:1,mileage:150,entries:[{id:'opaque',date:'2026-12-07',title:'현장견학',points:30}],completions:[],scholarship:{paid:null,additionalEstimate:null,pointEstimate:1500000}};
  const id=await savePublication(db,{token:'hash',data:{students:[{}]},records:[record]},'revision');
  assert.equal(id,9);assert.equal(writes.length,2);assert.equal(writes[1].params[0],9);assert.equal(writes[1].params[1],1);
  assert.deepEqual(JSON.parse(writes[1].params[3]),record.entries);assert.equal(JSON.parse(writes[1].params[5]).paid,null);
  assert.ok(!writes[1].sql.includes('email'));assert.ok(!writes[1].sql.includes('student_number'));
});

function notificationRouteFixture(){
  const routes=new Map(),calls=[],mutations=[],id=crypto.randomUUID(),link={student_id:1,portal_id:crypto.randomUUID(),email:'test@example.com',name:'테스트 학생',status:'ACTIVE',account_sync_status:'PENDING'},request={request_id:id,status:'PENDING'};
  let lostConnection=true,lostResolution=false;
  const db={execute:async(sql,params=[])=>{
    if(sql.includes('information_schema.COLUMNS'))return [[{},{}]];
    if(sql.includes('information_schema.tables'))return [[{},{},{},{}]];
    if(sql.startsWith('SELECT id FROM students'))return [[{id:1}]];
    if(sql.startsWith('SELECT * FROM student_portal_links')||sql.startsWith('SELECT l.*'))return [[link]];
    if(sql.startsWith('SELECT student_id FROM student_portal_links'))return [[{student_id:1}]];
    if(sql.startsWith('SELECT r.request_id FROM'))return [[{request_id:id}]];
    if(sql.startsWith('SELECT * FROM student_portal_requests'))return [[request]];
    if(sql.startsWith('SELECT r.request_id,r.status'))return [[request].filter(r=>r.status==='REJECTED'||r.status==='APPROVED'&&link.account_sync_status==='CONNECTED')];
    if(sql.startsWith('UPDATE student_portal_requests'))request.status=sql.includes("'REJECTED'")?'REJECTED':'APPROVED';
    if(sql.startsWith('UPDATE student_portal_links SET account_sync_status'))link.account_sync_status=sql.includes("'UNKNOWN'")?'UNKNOWN':'CONNECTED';
    mutations.push(sql);return [{affectedRows:1}];
  }};
  registerPortalRoutes({get(url,...handlers){routes.set(url,handlers.at(-1));},post(url,...handlers){routes.set(url,handlers.at(-1));}},
    {getPool:()=>db,withTransaction:fn=>fn(db),requireAuth:()=>{},sendRemote:async(action,data)=>{calls.push({action,data});
      if(action==='portalConnectAccount'){if(lostConnection)throw Error('lost connection');return {portalId:link.portal_id};}
      if(action==='portalResolveRequests'&&lostResolution)throw Error('lost resolution');return {result:'success',enabled:true};}});
  return {calls,link,request,mutations,id,setLostConnection:v=>lostConnection=v,setLostResolution:v=>lostResolution=v,
    async invoke(route,req={}){let result,error;await routes.get(route)(req,{json:v=>{result=v;}},e=>{error=e;});return {result,error};}};
}
test('persisted approval is notified only after a lost connection succeeds on retry',async()=>{
  const f=notificationRouteFixture();
  const first=await f.invoke('/api/portal/links',{body:{studentId:1,requestId:f.id,email:'test@example.com',identityEvidence:'confirmed in person',identityConfirmed:true}});
  assert.equal(first.error,undefined);assert.equal(first.result.connected,false);assert.equal(f.request.status,'APPROVED');assert.equal(f.link.account_sync_status,'UNKNOWN');
  assert.equal(f.calls.filter(c=>c.action==='portalResolveRequests').length,0);
  f.setLostConnection(false);const retry=await f.invoke('/api/portal/links/:id/connect',{params:{id:'1'}});
  assert.equal(retry.result.connected,true);assert.equal(f.link.account_sync_status,'CONNECTED');
  assert.deepEqual(f.calls.find(c=>c.action==='portalResolveRequests').data.resolutions,[{requestId:f.id,status:'APPROVED'}]);
});
test('failed notification propagation does not undo a saved rejection and is retried by the mail action',async()=>{
  const f=notificationRouteFixture();f.setLostResolution(true);
  const first=await f.invoke('/api/portal/requests/:id/reject',{params:{id:f.id}});
  assert.equal(first.error,undefined);assert.equal(first.result.resolutionSynced,false);assert.equal(f.request.status,'REJECTED');
  f.setLostResolution(false);const retry=await f.invoke('/api/portal/notifications/retry');assert.equal(retry.error,undefined);
  assert.deepEqual(f.calls.slice(-2).map(c=>c.action),['portalResolveRequests','portalRetryNotifications']);
  assert.ok(!f.mutations.some(sql=>/student_mileage|student_scholarship|student_portal_publications/.test(sql)));
});
