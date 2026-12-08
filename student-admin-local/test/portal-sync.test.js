const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('crypto'),fs=require('fs/promises'),os=require('os'),path=require('path');
const {databaseProfile,buildPlan,profileHash,recordsFor,storedProfile,previewFor,publicationProfiles,registerPortalSyncRoutes}=require('../src/portal-sync');
const {publicProfile}=require('../src/portal');
const id1='00000000-0000-4000-8000-000000000001',id2='00000000-0000-4000-8000-000000000002';
const context=(id=1)=>({student:{id,name:'가상 학생 '+id,student_number:'TEST'+id},courses:[],completions:[],payments:[{status:'PAID',amount:1200000}],assessments:[],ledger:[{id:id*10,status:'APPROVED',source_type:'COMPLETION',occurred_on:'2026-08-31',points:150}],summary:{mileage:150,earned:150,adjustment:0,amount:1500000,paid:1200000,pending:0,additionalEstimate:300000,unverifiedCount:0,reviewStatus:'UNDER_REVIEW',capReached:false}});
const link=(id=1)=>({student_id:id,portal_id:id===1?id1:id2,email:'student'+id+'@example.com',status:'ACTIVE',account_sync_status:'CONNECTED',payment_history_confirmed:0,mileage_history_confirmed:0});
const source=(cs=[context()],ls=[link()],snapshots=[])=>({contexts:cs,links:ls,snapshots,emails:cs.map(c=>({student_id:c.student.id,email:'student'+c.student.id+'@example.com',is_primary:1}))});
const snapshot=(c=context(),l=link())=>({...recordsFor([{studentId:c.student.id,profile:databaseProfile(c,l,publicProfile)}])[0],student_id:c.student.id,revision:'PREVIOUS',mileage:150,entries_json:JSON.stringify(databaseProfile(c,l,publicProfile).mileage.entries),completions_json:'[]',scholarship_json:JSON.stringify(recordsFor([{studentId:c.student.id,profile:databaseProfile(c,l,publicProfile)}])[0].scholarship)});
test('DB paid records determine public money without repeating portal payment confirmation',()=>{
 const p=databaseProfile(context(),link(),publicProfile);assert.equal(p.scholarship.paid,1200000);assert.equal(p.scholarship.additionalEstimate,300000);assert.equal(p.scholarship.paymentHistoryConfirmed,true);assert.equal(p.scholarship.paymentRecordStatus,'RECORDED');
});
test('unregistered payments remain unknown; unverified records expose only known paid sums',()=>{
 const c=context();c.payments=[];const p=databaseProfile(c,link(),publicProfile);assert.equal(p.scholarship.paid,null);assert.equal(p.scholarship.additionalEstimate,null);assert.equal(p.scholarship.paymentRecordStatus,'UNREGISTERED');
 c.payments=[{status:'PAID',amount:1200000},{status:'UNVERIFIED',amount:100}];c.summary.unverifiedCount=1;c.summary.additionalEstimate=null;
 const u=databaseProfile(c,link(),publicProfile);assert.equal(u.scholarship.paid,1200000);assert.equal(u.scholarship.additionalEstimate,null);assert.equal(u.scholarship.paymentRecordStatus,'UNVERIFIED');
});
test('fingerprints detect visible DB changes and exclude volatile portal ledger identifiers',()=>{
 const c=context(),p=databaseProfile(c,link(),publicProfile),copy=structuredClone(p);copy.portalId='OTHER';copy.mileage.entries[0].id='OTHER';assert.equal(profileHash(p),profileHash(copy));
 copy.name='변경된 가상 이름';assert.notEqual(profileHash(p),profileHash(copy));
 const rows=buildPlan(source([c],[link()],[snapshot(c)]),publicProfile);assert.equal(rows[0].state,'SYNCED');
 c.summary.paid=1500000;c.summary.additionalEstimate=0;const updated=buildPlan(source([c],[link()],[snapshot()]),publicProfile)[0];assert.equal(updated.state,'CHANGED');assert.deepEqual(updated.changes,['장학금 내역']);
});
test('duplicate, changed and revoked emails are held while approved manual email without a DB email remains usable',()=>{
 const s=source([context(1),context(2)],[link(1),link(2)]);s.emails.push({student_id:2,email:'STUDENT1@example.com',is_primary:0});assert.equal(buildPlan(s,publicProfile)[0].state,'EMAIL_REVIEW');
 const manual=source();manual.emails=[];assert.equal(buildPlan(manual,publicProfile)[0].canPublish,true);
 const changed=source();changed.emails[0].email='changed@example.com';assert.equal(buildPlan(changed,publicProfile)[0].state,'EMAIL_REVIEW');
 const blocked=source();blocked.links[0].status='REVOKED';assert.equal(buildPlan(blocked,publicProfile)[0].state,'BLOCKED');
});
test('new students are auto-connectable, and snapshots remain complete enough for exact comparisons',()=>{
 const rows=buildPlan(source([context()],[]),publicProfile);assert.equal(rows[0].state,'CONNECTABLE');
 const c=context(),p=databaseProfile(c,link(),publicProfile),restored=storedProfile(snapshot(c));assert.equal(profileHash(p),profileHash(restored));assert.equal(restored.portalId,id1);assert.ok(!JSON.stringify(restored).includes('_portal'));
});
test('MySQL JSON property reordering does not falsely mark synchronized records as changed',()=>{
 const s=snapshot(),sort=v=>Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v;
 for(const key of ['scholarship_json','entries_json','completions_json'])s[key]=JSON.stringify(sort(JSON.parse(s[key])));
 assert.equal(buildPlan(source([context()],[link()],[s]),publicProfile)[0].state,'SYNCED');
});
test('selected publication preserves unselected student snapshots and excludes revoked profiles',()=>{
 const a=context(1),b=context(2),rows=buildPlan(source([a,b],[link(1),link(2)],[snapshot(a,link(1)),snapshot(b,link(2))]),publicProfile);
 rows[0].profile.mileage.total=160;rows[1].profile.mileage.total=999;
 const p=publicationProfiles(rows,[1]);assert.equal(p[0].profile.mileage.total,160);assert.equal(p[1].profile.mileage.total,150);
 rows[1].link.status='REVOKED';assert.equal(publicationProfiles(rows,[1]).length,1);
});
test('first migration of old snapshots requires the full changed roster, not an unsafe partial snapshot',()=>{
 const legacy=[{student_id:1,revision:'OLD',mileage:100,entries_json:'[]',completions_json:'[]',scholarship_json:'{}'},{student_id:2,revision:'OLD',mileage:100,entries_json:'[]',completions_json:'[]',scholarship_json:'{}'}];
 const rows=buildPlan(source([context(1),context(2)],[link(1),link(2)],legacy),publicProfile);
 assert.throws(()=>previewFor(rows,[1]),/전체 미리보기/);assert.equal(previewFor(rows).ids.length,2);
});
test('preview tokens ignore successful account connection progress but reject DB point changes',()=>{
 const c=context(),rows=buildPlan(source([c],[]),publicProfile),before=previewFor(rows).token;
 const connected=buildPlan(source([c],[link()]),publicProfile);assert.equal(previewFor(connected).token,before);
 c.summary.mileage=160;c.ledger[0].points=160;assert.notEqual(previewFor(buildPlan(source([c],[link()]),publicProfile)).token,before);
});
async function fixture(t,rows){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'portal-sync-test-'));t.after(async()=>{if(!path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep))throw Error('Unsafe cleanup');await fs.rm(dir,{recursive:true,force:true});});
 const routes=new Map(),writes=[],sends=[];let history=null,release,slow=false,loseReply=false;
 const db={execute:async(sql,params=[])=>{writes.push({sql,params});if(sql.startsWith('SELECT id,status FROM student_portal_publications'))return [[history].filter(Boolean)];if(sql.startsWith('SELECT * FROM student_portal_links'))return [[link()]];if(sql.startsWith('SELECT id FROM students'))return [[{id:1}]];if(sql.startsWith('INSERT INTO audit_logs'))return [{insertId:1}];return [{affectedRows:1}];}};
 const deps={getPool:()=>db,withTransaction:fn=>fn(db),requireAuth:()=>{},assertReady:async()=>{},isConfigured:()=>true,getEndpoint:()=>'',profileOf:publicProfile,jobDirectory:dir,loadPlan:async()=>rows,connectAccount:async()=>true,withPublicationLock:fn=>fn(),
  savePublication:async(_db,p,revision)=>{history={id:7,status:'SENDING',revision,content_hash:p.token,student_count:p.data.students.length};return 7;},sendRemote:async(action,data)=>{sends.push(action);if(action==='portalPublish'){if(slow)await new Promise(resolve=>{release=resolve;});if(loseReply)throw Error('reply lost');return {revision:data.revision,dataHash:data.dataHash,studentCount:data.students.length};}if(action==='portalPublicationStatus')return {found:true,revision:history.revision,dataHash:history.content_hash,studentCount:history.student_count};throw Error(action);}};
 const controller=registerPortalSyncRoutes({get(url,...h){routes.set('GET '+url,h.at(-1));},post(url,...h){routes.set('POST '+url,h.at(-1));}},deps);
 const call=async(method,url,body={})=>{let result,error;await routes.get(method+' '+url)({body},{status(){return this;},json(value){result=structuredClone(value);}},e=>{error=e;});if(error)throw error;return result;};
 const finished=async()=>{for(let i=0;i<100;i++){const r=await call('GET','/api/portal/sync/jobs');if(r.job&&['COMPLETED','FAILED','WAITING_CONFIG'].includes(r.job.status))return r.job;await new Promise(resolve=>setTimeout(resolve,10));}throw Error('Job did not finish');};
 return {dir,routes,writes,sends,call,finished,controller,deps,setSlow:()=>{slow=true;},setLoseReply:()=>{loseReply=true;},release:()=>release?.()};
}
test('job creation returns immediately, runs in background and does not mutate point or payment ledgers',async t=>{
 const rows=buildPlan(source(),publicProfile),f=await fixture(t,rows);f.setSlow();const p=previewFor(rows);const j=await f.call('POST','/api/portal/sync/jobs',{ids:p.ids,token:p.token});assert.equal(j.status,'QUEUED');
 for(let i=0;i<100&&!f.sends.includes('portalPublish');i++)await new Promise(resolve=>setTimeout(resolve,5));assert.ok(f.sends.includes('portalPublish'));
 assert.notEqual((await f.call('GET','/api/portal/sync/jobs')).job.status,'COMPLETED');f.release();assert.equal((await f.finished()).status,'COMPLETED');
 assert.ok(!f.writes.some(w=>/^(INSERT|UPDATE|DELETE).*\b(mileage_ledger|student_scholarship_records|scholarship_payments)\b/i.test(w.sql)));
});
test('DB changes after preview are rejected before a job is queued',async t=>{
 const rows=buildPlan(source(),publicProfile),p=previewFor(rows),f=await fixture(t,rows);rows[0].profile.name='Changed';await assert.rejects(f.call('POST','/api/portal/sync/jobs',{ids:p.ids,token:p.token}),/변경/);assert.equal(f.sends.length,0);
});
test('lost publication reply confirms the same revision rather than publishing a second version',async t=>{
 const rows=buildPlan(source(),publicProfile),f=await fixture(t,rows),p=previewFor(rows);f.setLoseReply();await f.call('POST','/api/portal/sync/jobs',{ids:p.ids,token:p.token});assert.equal((await f.finished()).status,'COMPLETED');assert.deepEqual(f.sends,['portalPublish','portalPublicationStatus']);
});
test('a DB change during account connection stops before any homepage snapshot is sent',async t=>{
 const rows=buildPlan(source(),publicProfile),f=await fixture(t,rows),p=previewFor(rows);let loads=0;f.deps.loadPlan=async()=>{if(++loads===3)rows[0].profile.name='Updated during connect';return rows;};
 await f.call('POST','/api/portal/sync/jobs',{ids:p.ids,token:p.token});assert.equal((await f.finished()).status,'FAILED');assert.equal(f.sends.length,0);
});
test('server restart resumes a saved publication by checking its revision only',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'portal-sync-resume-'));t.after(async()=>{if(!path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep))throw Error('Unsafe cleanup');await fs.rm(dir,{recursive:true,force:true});});
 await fs.writeFile(path.join(dir,'jobs.json'),JSON.stringify([{id:'J',ids:[1],token:'T',status:'RUNNING',phase:'publish',publicationId:9,revision:'R',dataHash:'H',totalCount:101,selectedCount:1}]));
 const routes=new Map(),sends=[];const controller=registerPortalSyncRoutes({get(url,...h){routes.set(url,h.at(-1));},post(){}},{getPool:()=>({execute:async()=>[{affectedRows:1}]}),withTransaction:async()=>{},requireAuth:()=>{},jobDirectory:dir,withPublicationLock:fn=>fn(),sendRemote:async(action,data)=>{sends.push(action);assert.equal(data.revision,'R');return {found:true,dataHash:'H',studentCount:101};}});
 await controller.resumePending();let job;for(let i=0;i<100;i++){await routes.get('/api/portal/sync/jobs')({}, {json:r=>{job=r.job;}},e=>{throw e;});if(job.status==='COMPLETED')break;await new Promise(resolve=>setTimeout(resolve,10));}
 assert.equal(job.status,'COMPLETED');assert.deepEqual(sends,['portalPublicationStatus']);
});
