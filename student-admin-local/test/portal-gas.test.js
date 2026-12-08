const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path'),crypto=require('crypto');
const {signedPacket}=require('../src/portal');
const source=['MileagePortal.gs','MileagePortalNotifications.gs'].map(f=>fs.readFileSync(path.join(__dirname,'../../google-apps-script-benefits',f),'utf8')).join('\n');
const key='a'.repeat(64),sha=s=>crypto.createHash('sha256').update(s).digest('hex');
function setup(){
  const sheets=new Map(),props=new Map([['MILEAGE_PORTAL_SECRET',key]]),cache=new Map(),sent=[];
  let failActivation=false;
  class Sheet{
    constructor(){this.rows=[];this.fail=false;this.maxRows=1000;}getLastRow(){return this.rows.length;}
    getMaxRows(){return this.maxRows;}insertRowsAfter(_after,count){this.maxRows+=count;}
    getRange(row,col,n=1,width=1){const s=this;return {
      getValues(){return Array.from({length:n},(_,r)=>Array.from({length:width},(_,c)=>s.rows[row-1+r]?.[col-1+c]??''));},
      setValues(values){if(s.fail)throw Error('simulated write failure');values.forEach((v,r)=>v.forEach((x,c)=>{s.rows[row-1+r]??=[];s.rows[row-1+r][col-1+c]=x;}));},
      setValue(v){s.rows[row-1]??=[];s.rows[row-1][col-1]=v;},getValue(){return s.rows[row-1]?.[col-1]??'';}};}
    deleteRow(n){this.rows.splice(n-1,1);}
  }
  const ss={getId:()=> 'TEST_PRIVATE_SHEET',getSheetByName:n=>sheets.get(n),insertSheet(n){const s=new Sheet();sheets.set(n,s);return s;}};
  const context={console:{log(){},warn(){}},Date,Number,JSON,Math,
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)||null,setProperty:(k,v)=>{if(k==='MILEAGE_PORTAL_ACTIVE'&&failActivation)throw Error('activation failed');props.set(k,v);}})},
    CacheService:{getScriptCache:()=>({get:k=>cache.get(k)?.value||null,put:(k,v,ttl)=>cache.set(k,{value:v,ttl}),remove:k=>cache.delete(k)})},
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
    SpreadsheetApp:{create:()=>ss,openById:()=>ss,flush(){}},
    DriveApp:{Access:{PRIVATE:'PRIVATE'},getFileById:()=>({getSharingAccess:()=> 'PRIVATE'})},
    MailApp:{getRemainingDailyQuota:()=>100,sendEmail:m=>sent.push(m)},
    Utilities:{getUuid:()=>crypto.randomUUID(),Charset:{UTF_8:'utf8'},DigestAlgorithm:{SHA_256:'sha256'},
      computeDigest:(_,s)=>[...crypto.createHash('sha256').update(s).digest()],computeHmacSha256Signature:(s,k)=>[...crypto.createHmac('sha256',k).update(s).digest()]}};
  vm.createContext(context);vm.runInContext(source,context);context.setupMileagePortal();
  const dispatch=p=>JSON.parse(JSON.stringify(context.mpDispatch_(p)));
  const signed=(action,data)=>dispatch(signedPacket(action,data,key));
  return {context,props,cache,sheets,sent,dispatch,signed,setActivationFailure:v=>{failActivation=v;}};
}
function profile(email='a@example.com',name='테스트 학생 A') {return {portalId:crypto.randomUUID(),email,name,completions:[{level:'INTERMEDIATE',date:'2026-08-31'}],
  mileage:{total:150,earned:150,adjustment:0,entries:[{id:'1',date:'2026-08-31',title:'중급 과목 이수',points:100,kind:'EARNED',cancelled:false},
    {id:'2',date:'2026-09-01',title:'현장견학',points:30,kind:'EARNED',cancelled:false},{id:'3',date:'2026-09-02',title:'특강',points:20,kind:'EARNED',cancelled:false}]},
  scholarship:{pointEstimate:1500000,paid:1200000,pending:0,additionalEstimate:300000,paymentHistoryConfirmed:true,unverifiedCount:0,reviewStatus:'UNDER_REVIEW',capReached:false,lifetimeCap:1500000}};}
function publication(students){const data={schemaVersion:1,students};return {...data,revision:crypto.randomUUID(),generatedAt:new Date().toISOString(),dataHash:sha(JSON.stringify(data))};}
function connect(s,a){return s.signed('portalConnectAccount',{portalId:a.portalId,email:a.email,name:a.name});}
function publish(s,p){p.students.forEach(a=>connect(s,a));return s.signed('portalPublish',p);}
function login(s,email){s.dispatch({action:'sendMileageCode',email});const code=s.sent.at(-1).body.match(/\b\d{6}\b/)[0];return s.dispatch({action:'verifyMileageCode',email,code});}
test('signed publish, one-time email verification and sessions expose exactly the authenticated student',()=>{
  const s=setup(),a=profile(),b=profile('b@example.com','테스트 학생 B'),p=publication([a,b]);
  assert.equal(publish(s,p).studentCount,2);
  const unknown=s.dispatch({action:'sendMileageCode',email:'unknown@example.com'});assert.equal(unknown.result,'success');assert.equal(s.sent.length,0);
  const user=login(s,a.email);assert.equal(user.student.name,a.name);assert.equal(user.scholarship.additionalEstimate,300000);
  assert.ok(!JSON.stringify(user).includes(b.name));assert.ok(!JSON.stringify(user).includes(a.email));assert.ok(!JSON.stringify(user).includes(a.portalId));
  const result=s.dispatch({action:'getMileage',session_token:user.session_token,email:b.email,studentNumber:'OTHER'});assert.equal(result.student.name,a.name);
  const code=s.sent[0].body.match(/\b\d{6}\b/)[0];assert.equal(s.dispatch({action:'verifyMileageCode',email:a.email,code}).code,'invalid_code');
});
test('tampered and expired publish requests are rejected; replay is idempotent',()=>{
  const s=setup(),p=publication([profile()]),packet=signedPacket('portalPublish',p,key);
  p.students.forEach(a=>connect(s,a));
  assert.equal(s.dispatch({...packet,payload:packet.payload+' '}).result,'error');
  assert.equal(s.dispatch(signedPacket('portalPublish',p,key,Date.now()-600001)).result,'error');
  assert.equal(s.dispatch(packet).result,'success');const count=s.sheets.get('portal_profiles').getLastRow();
  assert.equal(s.dispatch(packet).result,'success');assert.equal(s.sheets.get('portal_profiles').getLastRow(),count);
  assert.equal(s.dispatch(signedPacket('portalPing',{},key,Date.now(),packet.nonce)).result,'error');
});
test('failed writes and invalid student totals keep the previous active publication available',()=>{
  const s=setup(),first=publication([profile()]);publish(s,first);
  s.sheets.get('portal_profiles').fail=true;assert.equal(publish(s,publication([profile('b@example.com')])).result,'error');
  assert.equal(s.props.get('MILEAGE_PORTAL_ACTIVE'),first.revision);
  s.sheets.get('portal_profiles').fail=false;const bad=profile();bad.mileage.total=100;
  assert.equal(publish(s,publication([bad])).result,'error');assert.equal(s.props.get('MILEAGE_PORTAL_ACTIVE'),first.revision);
});
test('a stored but unactivated version is not reported as published and can be retried safely',()=>{
  const s=setup(),first=publication([profile()]),next=publication([profile('b@example.com')]);publish(s,first);
  s.setActivationFailure(true);assert.equal(publish(s,next).result,'error');
  assert.equal(s.signed('portalPublicationStatus',{revision:next.revision}).found,false);
  assert.equal(s.props.get('MILEAGE_PORTAL_ACTIVE'),first.revision);
  s.setActivationFailure(false);assert.equal(publish(s,next).result,'success');
  assert.equal(s.signed('portalPublicationStatus',{revision:next.revision}).found,true);
  assert.equal(s.props.get('MILEAGE_PORTAL_ACTIVE'),next.revision);
  assert.equal(publish(s,first).result,'success');assert.equal(s.props.get('MILEAGE_PORTAL_ACTIVE'),next.revision);
});
test('revocation invalidates existing sessions and correct OTPs; repeated invalid OTP attempts lock the code',()=>{
  const s=setup(),a=profile();publish(s,publication([a]));const user=login(s,a.email);
  s.signed('portalRevoke',{portalId:a.portalId});assert.equal(s.dispatch({action:'getMileage',session_token:user.session_token}).code,'session_expired');
  assert.equal(s.sheets.get('portal_profiles').getLastRow(),1);
  assert.equal(publish(s,publication([a])).result,'error');
  const t=setup(),b=profile();publish(t,publication([b]));t.dispatch({action:'sendMileageCode',email:b.email});
  const code=t.sent[0].body.match(/\b\d{6}\b/)[0],wrong=code==='000000'?'111111':'000000';
  for(let i=0;i<5;i++)assert.equal(t.dispatch({action:'verifyMileageCode',email:b.email,code:wrong}).code,'invalid_code');
  assert.equal(t.dispatch({action:'verifyMileageCode',email:b.email,code}).code,'invalid_code');
});
test('large per-student histories survive sheet-cell chunking and private fields are stripped',()=>{
  const s=setup(),a=profile();a.mileage.entries=Array.from({length:250},(_,i)=>({id:String(i),date:'2026-09-01',title:'테스트 활동 '.repeat(20),points:5,kind:'EARNED',cancelled:false}));
  a.mileage.total=a.mileage.earned=1250;a.internal_note='INTERNAL_CANARY';a.mileage.entries[0].evidence='INTERNAL_CANARY';
  assert.equal(publish(s,publication([a])).result,'success');
  assert.ok(s.sheets.get('portal_profiles').getLastRow()>2);const user=login(s,a.email);
  assert.equal(user.mileage.entries.length,250);assert.ok(!JSON.stringify(user).includes('INTERNAL_CANARY'));
});
test('self-registration queues a request without creating a student account or exposing a roster',()=>{
  const s=setup(),request={action:'requestMileageLink',institution:'테스트대학교',studentNumber:'900000001',name:'테스트 학생',email:'test@example.com'};
  assert.equal(s.dispatch(request).result,'success');assert.equal(s.dispatch(request).result,'success');
  assert.equal(s.sheets.get('portal_requests').getLastRow(),2);assert.equal(s.signed('portalListRequests',{}).requests.length,1);
  assert.equal(s.dispatch({action:'sendMileageCode',email:request.email}).result,'success');assert.equal(s.sent.length,0);
});
test('resolved connection requests disappear from the pending queue without being copied into replay receipts',()=>{
  const s=setup();s.dispatch({action:'requestMileageLink',institution:'테스트대학교',studentNumber:'900000001',name:'테스트 학생',email:'test@example.com'});
  const packet=signedPacket('portalListRequests',{},key),list=s.dispatch(packet);assert.equal(list.requests.length,1);
  assert.ok(!JSON.stringify(s.sheets.get('portal_receipts').rows).includes('test@example.com'));
  connect(s,{portalId:crypto.randomUUID(),email:'test@example.com',name:'테스트 학생'});
  s.signed('portalResolveRequests',{resolutions:[{requestId:list.requests[0].requestId,status:'APPROVED'}]});
  assert.equal(s.dispatch(packet).requests.length,0);
});
test('a connected account can authenticate before any mileage publication, without being shown zero',()=>{
  const s=setup(),a=profile();assert.equal(connect(s,a).result,'success');
  assert.equal(s.props.get('MILEAGE_PORTAL_ACTIVE'),undefined);
  const user=login(s,a.email);assert.equal(user.accountStatus,'CONNECTED');assert.equal(user.mileageStatus,'PENDING');
  assert.equal(user.mileage,null);assert.equal(user.scholarship,null);assert.equal(user.publishedAt,null);
  assert.ok(!JSON.stringify(user).includes(a.email));assert.ok(!JSON.stringify(user).includes(a.portalId));
  publish(s,publication([a]));const updated=s.dispatch({action:'getMileage',session_token:user.session_token});
  assert.equal(updated.mileageStatus,'PUBLISHED');assert.equal(updated.mileage.total,150);
  publish(s,publication([]));const pending=s.dispatch({action:'getMileage',session_token:user.session_token});
  assert.equal(pending.accountStatus,'CONNECTED');assert.equal(pending.mileageStatus,'PENDING');
});
test('publication cannot create an account, and connected identity cannot be reused by another student',()=>{
  const s=setup(),a=profile();assert.equal(s.signed('portalPublish',publication([a])).result,'error');
  assert.equal(connect(s,a).result,'success');assert.equal(connect(s,{...a,portalId:crypto.randomUUID()}).result,'error');
  assert.equal(connect(s,{...a,email:'other@example.com'}).result,'error');
  const user=login(s,a.email);s.signed('portalRevoke',{portalId:a.portalId});
  assert.equal(s.dispatch({action:'getMileage',session_token:user.session_token}).code,'session_expired');
  assert.equal(s.sheets.get('portal_accounts').getLastRow(),1);assert.equal(connect(s,a).result,'error');
});
test('an explicitly confirmed zero-point profile is distinct from mileage awaiting review',()=>{
  const s=setup(),a=profile();a.mileage={total:0,earned:0,adjustment:0,entries:[]};
  a.scholarship={...a.scholarship,pointEstimate:0,paid:0,additionalEstimate:0};
  assert.equal(publish(s,publication([a])).result,'success');const user=login(s,a.email);
  assert.equal(user.mileageStatus,'PUBLISHED');assert.equal(user.mileage.total,0);
});

test('DB-driven payment states preserve known paid amounts and do not turn missing records into zero',()=>{
 const s=setup(),a=profile();a.scholarship.paymentRecordStatus='RECORDED';assert.equal(publish(s,publication([a])).result,'success');
 const b=profile('b@example.com');b.scholarship.paymentRecordStatus='UNVERIFIED';b.scholarship.paymentHistoryConfirmed=false;b.scholarship.unverifiedCount=1;b.scholarship.additionalEstimate=null;
 assert.equal(publish(s,publication([b])).result,'success');const result=login(s,b.email);assert.equal(result.scholarship.paid,1200000);assert.equal(result.scholarship.additionalEstimate,null);
 const c=profile('c@example.com');c.scholarship.paymentRecordStatus='UNREGISTERED';c.scholarship.paymentHistoryConfirmed=false;c.scholarship.paid=null;c.scholarship.pending=null;c.scholarship.additionalEstimate=null;
 assert.equal(publish(s,publication([c])).result,'success');assert.equal(login(s,c.email).scholarship.paid,null);
 const bad=profile('bad@example.com');bad.scholarship.paymentRecordStatus='RECORDED';bad.scholarship.paymentHistoryConfirmed=false;assert.equal(publish(s,publication([bad])).result,'error');
});
test('large publications validate the private store once and preload account records',()=>{
 const s=setup(),students=Array.from({length:101},(_,i)=>profile('bulk'+i+'@example.com','가상 학생 '+i));students.forEach(a=>connect(s,a));
 let privacyChecks=0,accountReads=0;const original=s.context.DriveApp.getFileById;s.context.DriveApp.getFileById=(...args)=>{privacyChecks++;return original(...args);};
 const sheet=s.sheets.get('portal_accounts'),getRange=sheet.getRange.bind(sheet);sheet.getRange=(row,...args)=>{if(row===2)accountReads++;return getRange(row,...args);};
 const result=s.signed('portalPublish',publication(students));assert.equal(result.studentCount,101);assert.equal(privacyChecks,1);assert.equal(accountReads,1);
});

test('connection key rotation preserves approved identities, old profile lookup and future publication',()=>{
 const s=setup(),a=profile(),first=publication([a]);assert.equal(publish(s,first).result,'success');
 const nextKey='b'.repeat(64);s.props.set('MILEAGE_PORTAL_SECRET',nextKey);
 const signed=(action,data)=>s.dispatch(signedPacket(action,data,nextKey));
 assert.equal(signed('portalPing',{}).result,'success');
 const originalAccount=s.sheets.get('portal_accounts').rows[1].slice();
 assert.equal(signed('portalPublicationStatus',{revision:first.revision}).accountHealth.lookupMismatches,1);
 const beforeRefresh=login(s,a.email);assert.equal(beforeRefresh.student.name,a.name);
 assert.equal(signed('portalPublish',publication([a])).result,'success');
 assert.equal(signed('portalPublicationStatus',{revision:first.revision}).accountHealth.lookupMismatches,0);
 const refreshedAccount=s.sheets.get('portal_accounts').rows[1];assert.equal(refreshedAccount[0],originalAccount[0]);assert.equal(refreshedAccount[2],originalAccount[2]);assert.equal(refreshedAccount[3],originalAccount[3]);assert.notEqual(refreshedAccount[1],originalAccount[1]);
 assert.equal(s.dispatch({action:'getMileage',session_token:beforeRefresh.session_token}).student.name,a.name);
 assert.equal(signed('portalConnectAccount',{portalId:a.portalId,name:a.name,email:a.email}).result,'success');
 assert.equal(signed('portalConnectAccount',{portalId:a.portalId,name:a.name,email:'different@example.com'}).result,'error');
});

function notices(s){
  s.props.set('PORTAL_MAIL_ENABLED','true');s.props.set('PORTAL_MAIL_START_AT',new Date(Date.now()-1000).toISOString());
  s.props.set('PORTAL_MAIL_SECRET','c'.repeat(64));s.props.set('PORTAL_MAIL_ENDPOINT','https://script.google.com/macros/s/MAIL_TEST/exec');
  const sheet=s.context.mpStore_().insertSheet('portal_notifications');sheet.getRange(1,1,1,8).setValues([s.context.MP_NOTICE_HEADERS_]);
  const deliveries=[];let mode='SENT',transportFailure=false;
  s.context.UrlFetchApp={fetch(_url,options){const packet=JSON.parse(options.payload),data=JSON.parse(packet.payload);deliveries.push(data);if(transportFailure)throw Error('transport');return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({result:'success',sender:'defenseai01@jbnu.ac.kr',delivery:mode})};}};
  return {sheet,deliveries,setMode:v=>mode=v,setTransportFailure:v=>transportFailure=v};
}
function newRequest(s,email='request@example.com'){s.dispatch({action:'requestMileageLink',institution:'가상대학교',studentNumber:'900000001',name:'가상 학생',email});return s.signed('portalListRequests',{}).requests.find(r=>r.email===email);}
test('notification outbox queues new requests once, never publishes points, and preserves existing identities',()=>{
  const s=setup(),n=notices(s),r=newRequest(s);assert.equal(n.sheet.getLastRow(),2);assert.equal(s.sent.length,0);
  s.context.mpNoticeBackfill_();assert.equal(n.sheet.getLastRow(),2);assert.equal(n.deliveries.length,0);
  const account={portalId:crypto.randomUUID(),email:r.email,name:r.name};connect(s,account);
  const before=s.sheets.get('portal_accounts').rows[1].slice();
  assert.equal(s.signed('portalResolveRequests',{resolutions:[{requestId:r.requestId,status:'APPROVED'}]}).result,'success');
  assert.equal(n.sheet.getLastRow(),3);assert.equal(s.context.mpNoticeProcess_(10).counts.SENT,2);
  s.context.mpNoticeProcess_(10);assert.equal(n.deliveries.length,2);assert.deepEqual(s.sheets.get('portal_accounts').rows[1],before);
  assert.equal(s.props.get('MILEAGE_PORTAL_ACTIVE'),undefined);assert.equal(s.sheets.get('portal_profiles').getLastRow(),1);
});
test('approval notification requires a connected matching identity; rejection cannot reverse a completed approval',()=>{
  const s=setup(),n=notices(s),r=newRequest(s);
  assert.equal(s.signed('portalResolveRequests',{resolutions:[{requestId:r.requestId,status:'APPROVED'}]}).result,'error');
  assert.equal(n.sheet.getLastRow(),2);assert.equal(s.signed('portalListRequests',{}).requests.length,1);
  connect(s,{portalId:crypto.randomUUID(),email:r.email,name:r.name});
  assert.equal(s.signed('portalResolveRequests',{resolutions:[{requestId:r.requestId,status:'APPROVED'}]}).result,'success');
  assert.equal(s.signed('portalResolveRequests',{resolutions:[{requestId:r.requestId,status:'REJECTED'}]}).result,'error');
});
test('pre-activation requests and existing bulk-connected students receive no backfilled notices',()=>{
  const s=setup(),old=newRequest(s,'old@example.com'),n=notices(s);
  s.props.set('PORTAL_MAIL_START_AT',new Date(Date.now()+1000).toISOString());
  connect(s,{portalId:crypto.randomUUID(),email:old.email,name:old.name});
  s.signed('portalResolveRequests',{resolutions:[{requestId:old.requestId,status:'APPROVED'}]});
  s.context.mpNoticeBackfill_();assert.equal(n.sheet.getLastRow(),1);assert.equal(n.deliveries.length,0);
});
test('transport retries use the same event ID, while uncertain delivery is excluded from manual and automatic retries',()=>{
  const s=setup(),n=notices(s);newRequest(s);n.setTransportFailure(true);
  assert.equal(s.context.mpNoticeProcess_(10).counts.RETRY,1);const id=n.deliveries[0].eventId;
  n.setTransportFailure(false);n.setMode('REVIEW_REQUIRED');
  assert.equal(s.signed('portalRetryNotifications',{}).counts.REVIEW,1);assert.equal(n.deliveries[1].eventId,id);
  s.signed('portalRetryNotifications',{});s.context.mpNoticeProcess_(10);assert.equal(n.deliveries.length,2);
  assert.ok(!JSON.stringify(s.signed('portalNotificationStatus',{})).includes('c'.repeat(64)));
});
test('saved requests are recovered if their immediate enqueue failed, and new rejections queue one notice',()=>{
  const s=setup(),n=notices(s),r=newRequest(s);n.sheet.rows.splice(1);
  s.context.MP_NOTICE_IDS_=null;s.context.mpNoticeBackfill_();assert.equal(n.sheet.getLastRow(),2);
  assert.equal(s.signed('portalResolveRequests',{resolutions:[{requestId:r.requestId,status:'REJECTED'}]}).result,'success');
  s.context.mpNoticeBackfill_();assert.equal(n.sheet.getLastRow(),3);assert.equal(s.context.mpNoticeProcess_(10).counts.SENT,2);
});
