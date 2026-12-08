const crypto=require('crypto'),fs=require('fs/promises'),path=require('path');
const {contexts,schemaReady,lockStudent,audit,fail}=require('./benefits');
const {benefitSummary,object}=require('./benefit-policy');
const {loadScholarshipMileagePolicy}=require('./scholarship');
const hash=value=>crypto.createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const normalizeEmail=value=>String(value||'').trim().toLowerCase();
const validEmail=value=>value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const LIVE_JOBS=['QUEUED','RUNNING','WAITING_CONFIG','CONFIRMING'];
function normalizedProfile(p){
  return {name:p.name,email:normalizeEmail(p.email),completions:p.completions.map(canonical).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))),
    mileage:{...p.mileage,entries:p.mileage.entries.map(({id,...r})=>canonical(r)).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))},scholarship:p.scholarship};
}
function profileHash(p){return hash(canonical(normalizedProfile(p)));}
function databaseProfile(c,link,profileOf){
  const p=profileOf(c,{...link,payment_history_confirmed:1}),s=p.scholarship;
  const records=c.payments.filter(r=>['PAID','APPROVED','PLANNED','PROCESSING','UNVERIFIED'].includes(r.status));
  s.paymentRecordStatus=s.unverifiedCount?'UNVERIFIED':records.length?'RECORDED':'UNREGISTERED';
  s.paymentHistoryConfirmed=s.paymentRecordStatus==='RECORDED';
  if(!records.length){s.paid=null;s.pending=null;s.additionalEstimate=null;s.capReached=false;}
  if(s.unverifiedCount)s.additionalEstimate=null;
  return p;
}
function storedProfile(snapshot){
  if(!snapshot)return null;const s=object(snapshot.scholarship_json),identity=s?._portalIdentity;
  if(!identity?.portalId||!identity.email||!identity.name)return null;
  const scholarship=Object.fromEntries(Object.entries(s).filter(([key])=>!key.startsWith('_portal')));
  return {...identity,completions:object(snapshot.completions_json,[]),mileage:{total:Number(snapshot.mileage),
    earned:Number(s._portalEarned??0),adjustment:Number(s._portalAdjustment??0),entries:object(snapshot.entries_json,[])},scholarship};
}
function recordsFor(profiles){return profiles.map(({studentId,profile:p})=>({studentId,mileage:p.mileage.total,entries:p.mileage.entries,completions:p.completions,
  scholarship:{...p.scholarship,_portalIdentity:{portalId:p.portalId,name:p.name,email:p.email},_portalEarned:p.mileage.earned,_portalAdjustment:p.mileage.adjustment,_portalProfileHash:profileHash(p)}}));}
function buildPlan(sources,profileOf){
  const {contexts:all,emails=[],links=[],snapshots=[]}=sources,owners=new Map(),byEmail=new Map(),byLink=new Map(),bySnapshot=new Map();
  const add=(email,id)=>{if(!email)return;if(!owners.has(email))owners.set(email,new Set());owners.get(email).add(Number(id));};
  for(const r of emails){if(r.valid_to)continue;const id=Number(r.student_id),email=normalizeEmail(r.email);add(email,id);if(!byEmail.has(id))byEmail.set(id,[]);byEmail.get(id).push({...r,email});}
  for(const l of links){byLink.set(Number(l.student_id),l);add(normalizeEmail(l.email),l.student_id);}
  for(const s of snapshots)if(!bySnapshot.has(Number(s.student_id)))bySnapshot.set(Number(s.student_id),s);
  return all.map(c=>{
    const id=Number(c.student.id),link=byLink.get(id),snapshot=bySnapshot.get(id),addresses=byEmail.get(id)||[];
    const primary=[...new Set(addresses.filter(e=>Number(e.is_primary)===1).map(e=>e.email).filter(Boolean))];
    const distinct=[...new Set(addresses.map(e=>e.email).filter(Boolean))];
    let email=primary.length===1?primary[0]:distinct.length===1?distinct[0]:'';
    if(!distinct.length&&link?.status==='ACTIVE')email=normalizeEmail(link.email);
    let reason='',state='CHANGED';
    if(link?.status==='REVOKED'){reason='담당자가 조회를 차단한 계정입니다.';state='BLOCKED';}
    else if(primary.length>1||distinct.length>1&&!email){reason='대표 이메일을 DB에서 확인해주세요.';state='EMAIL_REVIEW';}
    else if(!email){reason='DB 이메일이 없습니다. 계정 연결 신청 또는 담당자 확인이 필요합니다.';state='EMAIL_REVIEW';}
    else if(!validEmail(email)){reason='DB 이메일 형식을 수정해주세요.';state='EMAIL_REVIEW';}
    else if(owners.get(email)?.size!==1){reason='다른 학생의 이메일 또는 기존 연결과 중복됩니다.';state='EMAIL_REVIEW';}
    else if(link&&normalizeEmail(link.email)!==email){reason='기존 조회 이메일과 DB 이메일이 다릅니다. 본인 확인 후 연결을 변경해주세요.';state='EMAIL_REVIEW';}
    const profile=email&&validEmail(email)?databaseProfile(c,{portal_id:link?.portal_id||'PREVIEW',email},profileOf):null;
    const previous=storedProfile(snapshot),changes=[];
    if(!reason){
      if(!snapshot)changes.push('신규 반영');
      else if(!previous)changes.push('기존 자료를 DB 기준으로 갱신');
      else {
        if(profile.name!==previous.name||profile.email!==previous.email)changes.push('학생정보');
        if(!same(normalizedProfile(profile).completions,normalizedProfile(previous).completions))changes.push('이수정보');
        if(!same(normalizedProfile(profile).mileage,normalizedProfile(previous).mileage))changes.push('마일리지');
        if(!same(profile.scholarship,previous.scholarship))changes.push('장학금 내역');
      }
      state=!link?'CONNECTABLE':link.account_sync_status!=='CONNECTED'?'ACCOUNT_RETRY':changes.length?'CHANGED':'SYNCED';
    }
    const summary=c.summary;
    return {id,student_id:id,name:c.student.name,student_number:c.student.student_number,email:email||'',db_email:distinct.join(', '),
      mileage:summary.mileage,amount:summary.amount,paid:profile?.scholarship.paid??null,pending:profile?.scholarship.pending??null,additionalEstimate:profile?.scholarship.additionalEstimate??null,
      paymentRecordStatus:profile?.scholarship.paymentRecordStatus||'UNREGISTERED',state,reason,changes,canPublish:!reason,
      accountStatus:link?.status==='ACTIVE'?link.account_sync_status:link?.status||'UNLINKED',last_published_at:snapshot?.completed_at||null,
      portal_email:link?.email||'',publishedValues:previous?{name:previous.name,email:previous.email,mileage:previous.mileage.total,amount:previous.scholarship.pointEstimate,paid:previous.scholarship.paid,additional:previous.scholarship.additionalEstimate}:null,
      link:link||null,snapshot:snapshot||null,profile,previous};
  }).sort((a,b)=>a.id-b.id);
}
function previewFor(rows,requestedIds){
  const ids=requestedIds===undefined?rows.filter(r=>r.canPublish&&r.state!=='SYNCED').map(r=>r.id):[...new Set(requestedIds.map(Number))].sort((a,b)=>a-b);
  if(ids.length>2000||ids.some(id=>!Number.isSafeInteger(id)||id<=0))throw fail('반영할 학생을 2,000명 이하로 선택해주세요.');
  const selected=new Set(ids),targets=rows.filter(r=>selected.has(r.id));
  if(targets.length!==ids.length||targets.some(r=>!r.canPublish))throw fail('선택 학생 중 이메일 확인 또는 조회 차단 상태인 학생이 있습니다.',409);
  if(rows.some(r=>r.link?.status==='ACTIVE'&&r.snapshot&&!r.previous&&!selected.has(r.id)))throw fail('이전 버전의 반영 자료를 처음 갱신할 때는 변경사항 전체 미리보기를 사용해주세요.',409);
  const basis=rows.map(r=>[r.id,r.email,r.canPublish,r.link?.status==='REVOKED',r.profile?profileHash(r.profile):null,r.snapshot?.revision||null]);
  const token=hash({ids:[...ids].sort((a,b)=>a-b),basis});
  const totalCount=rows.filter(r=>selected.has(r.id)||r.link?.status==='ACTIVE'&&(r.previous||r.snapshot)).length;
  return {ids,token,changedCount:targets.length,totalCount,students:targets.map(r=>({id:r.id,name:r.name,studentNumber:r.student_number,email:r.email,changes:r.changes,
    current:{mileage:r.mileage,amount:r.amount,paid:r.paid,additional:r.additionalEstimate},previous:r.previous?{mileage:r.previous.mileage.total,amount:r.previous.scholarship.pointEstimate,paid:r.previous.scholarship.paid,additional:r.previous.scholarship.additionalEstimate}:null})),
    held:rows.filter(r=>!r.canPublish).map(r=>({id:r.id,name:r.name,studentNumber:r.student_number,reason:r.reason}))};
}
function wireRows(rows){return rows.map(({link,snapshot,profile,previous,...r})=>r);}
function publicationProfiles(rows,ids){
  const selected=new Set(ids),profiles=[];
  for(const row of rows){if(row.link?.status!=='ACTIVE')continue;
    if(selected.has(row.id)){if(!row.canPublish||row.link.account_sync_status!=='CONNECTED')throw fail('연결 상태가 변경됐습니다. 다시 확인해주세요.',409);profiles.push({studentId:row.id,profile:row.profile});}
    else if(row.previous&&row.previous.portalId===row.link.portal_id)profiles.push({studentId:row.id,profile:row.previous});
  }
  return profiles.sort((a,b)=>a.studentId-b.studentId);
}
function registerPortalSyncRoutes(app,deps){
  const {getPool,withTransaction,requireAuth,sendRemote,profileOf,assertReady,savePublication,connectAccount,isConfigured,withPublicationLock}=deps;
  const directory=deps.jobDirectory||path.join(__dirname,'../local-config/portal-sync'),file=path.join(directory,'jobs.json');
  let jobs=[],running=false;
  const initialized=(async()=>{try{jobs=JSON.parse(await fs.readFile(file,'utf8'));if(!Array.isArray(jobs))jobs=[];for(const j of jobs)if(LIVE_JOBS.includes(j.status))j.status='WAITING_CONFIG';}catch(e){if(e.code!=='ENOENT')throw e;}})();
  const persist=async(replacement)=>{await fs.mkdir(directory,{recursive:true});const saved=jobs.slice(-50).map(j=>replacement?.id===j.id?replacement:j);await fs.writeFile(file+'.tmp',JSON.stringify(saved,null,2));await fs.rename(file+'.tmp',file);};
  const update=async(j,values)=>{const next={...j,...values,updatedAt:new Date().toISOString()};await persist(next);Object.assign(j,next);};
  const latestJob=()=>jobs.at(-1)||null;
  async function plan(){if(deps.loadPlan)return deps.loadPlan();const db=getPool();await assertReady(db);if(!await schemaReady(db))throw fail('장학금·마일리지 DB 설정이 필요합니다.',503);
    const policy=await loadScholarshipMileagePolicy(db),all=await contexts(db,null,{ready:true});for(const c of all)c.summary=benefitSummary(c,policy);
    const [[emails],[links],[snapshots]]=await Promise.all([
      db.execute('SELECT e.* FROM student_emails e JOIN students s ON s.id=e.student_id WHERE s.deleted_at IS NULL'),
      db.execute('SELECT * FROM student_portal_links'),
      db.execute("SELECT ps.*,p.revision,p.completed_at FROM student_portal_publication_students ps JOIN student_portal_publications p ON p.id=ps.publication_id WHERE p.status='COMPLETED' ORDER BY p.id DESC")]);
    return buildPlan({contexts:all,emails,links,snapshots},profileOf);
  }
  async function ensureLink(row){
    await withTransaction(async db=>{await lockStudent(db,row.id);const [[existing]]=await db.execute('SELECT * FROM student_portal_links WHERE student_id=? FOR UPDATE',[row.id]);
      if(existing){if(existing.status!=='ACTIVE'||normalizeEmail(existing.email)!==row.email)throw fail('조회 계정이 변경됐습니다. 다시 미리보기해주세요.',409);return;}
      const [owners]=await db.execute('SELECT student_id FROM student_portal_links WHERE email=? FOR UPDATE',[row.email]);if(owners.length)throw fail('다른 계정에 연결된 이메일입니다.',409);
      const portalId=crypto.randomUUID();await db.execute("INSERT INTO student_portal_links(student_id,portal_id,email,status,identity_evidence,payment_history_confirmed,mileage_history_confirmed) VALUES(?,?,?,'ACTIVE',?,0,0)",[row.id,portalId,row.email,'담당자 승인: 기존 DB의 중복 없는 등록 이메일로 일괄 연결']);
      await audit(db,'PORTAL_LINK_FROM_DB','student_portal_links',row.id,null,{portalId,email:row.email});
    });
    if(row.link?.account_sync_status!=='CONNECTED'||row.previous&&row.previous.name!==row.name){if(!await connectAccount(row.id))throw fail('계정 연결 결과를 확인하지 못했습니다. 작업을 재개하면 기존 계정부터 확인합니다.',502);}
  }
  async function confirm(j){
    for(let i=0;i<8;i++){
      await update(j,{status:'CONFIRMING',phase:'confirm',attempt:i+1,message:'Google 저장 완료를 확인하고 있습니다. 새 자료를 다시 전송하지 않습니다.'});
      try{const result=await sendRemote('portalPublicationStatus',{revision:j.revision});
        if(result.found&&result.dataHash===j.dataHash&&Number(result.studentCount)===j.totalCount){
          await getPool().execute("UPDATE student_portal_publications SET status='COMPLETED',completed_at=COALESCE(completed_at,NOW(3)),result_message='홈페이지 반영 완료 확인' WHERE id=?",[j.publicationId]);
          await update(j,{status:'COMPLETED',phase:'complete',message:`${j.selectedCount}명 변경 반영 · 홈페이지 전체 ${j.totalCount}명`,completedAt:new Date().toISOString()});return;
        }
        if(result.found===false)throw Object.assign(Error('해당 버전의 저장 완료가 확인되지 않았습니다. 다시 미리보기해주세요.'),{definitive:true});
      }catch(e){if(e.definitive){await getPool().execute("UPDATE student_portal_publications SET status='FAILED',result_message=? WHERE id=?",[e.message,j.publicationId]);throw e;}if(i===7)break;}
      await new Promise(resolve=>setTimeout(resolve,15000));
    }
    await update(j,{status:'WAITING_CONFIG',phase:'confirm',message:'결과 확인 대기입니다. 기존 반영 결과 확인 또는 작업 재개를 사용해주세요.'});
  }
  async function run(j){
    if(running)return;running=true;
    try{await withPublicationLock(async()=>{
      if(j.revision&&!j.publicationId){const [[p]]=await getPool().execute('SELECT id FROM student_portal_publications WHERE revision=?',[j.revision]);if(p)j.publicationId=p.id;}
      if(j.publicationId){await confirm(j);return;}
      let rows=await plan(),preview=previewFor(rows,j.ids);if(preview.token!==j.token)throw fail('미리보기 이후 DB 자료가 변경됐습니다. 변경사항을 다시 미리보기해주세요.',409);
      await update(j,{status:'RUNNING',phase:'connect',message:'기존 DB 이메일로 계정을 연결합니다.'});
      for(let i=0;i<j.ids.length;i++){
        const row=rows.find(r=>r.id===j.ids[i]);await ensureLink(row);await update(j,{done:i+1,message:`계정 연결 ${i+1}/${j.ids.length}명`});
      }
      rows=await plan();preview=previewFor(rows,j.ids);if(preview.token!==j.token)throw fail('연결 처리 중 DB 자료가 변경됐습니다. 변경사항을 다시 미리보기해주세요.',409);
      const profiles=publicationProfiles(rows,j.ids),data={schemaVersion:1,students:profiles.map(r=>r.profile)},token=hash(data);
      if(Buffer.byteLength(JSON.stringify(data))>1500000)throw fail('조회 자료가 1.5MB를 넘습니다. 담당자에게 확인해주세요.');
      const revision=j.revision||crypto.randomUUID();await update(j,{revision,dataHash:token,totalCount:profiles.length,phase:'publish',message:'조회용 자료를 저장합니다.'});
      const publicationId=await withTransaction(db=>savePublication(db,{token,data,records:recordsFor(profiles)},revision));await update(j,{publicationId});
      try{const result=await sendRemote('portalPublish',{...data,revision,generatedAt:new Date().toISOString(),dataHash:token});
        if(result.revision!==revision||result.dataHash!==token||Number(result.studentCount)!==profiles.length)throw fail('저장 완료 응답이 요청 자료와 다릅니다.',502);
        await getPool().execute("UPDATE student_portal_publications SET status='COMPLETED',completed_at=NOW(3),result_message='DB 변경사항 홈페이지 반영 완료' WHERE id=?",[publicationId]);
        await audit(getPool(),'PORTAL_SYNC_DB','student_portal_publications',publicationId,null,{revision,changedCount:j.ids.length,totalCount:profiles.length});
        await update(j,{status:'COMPLETED',phase:'complete',message:`${j.ids.length}명 변경 반영 · 홈페이지 전체 ${profiles.length}명`,completedAt:new Date().toISOString()});
      }catch(e){await getPool().execute("UPDATE student_portal_publications SET status='UNKNOWN',result_message=? WHERE id=?",[String(e.message).slice(0,1000),publicationId]);await confirm(j);}
    });}catch(e){await update(j,{status:j.publicationId&&!e.definitive?'WAITING_CONFIG':'FAILED',message:String(e.message).slice(0,1000)});}finally{running=false;}
  }
  const schedule=j=>{setImmediate(()=>{run(j).catch(()=>{});});};
  const wrap=fn=>async(req,res,next)=>{try{await initialized;await fn(req,res);}catch(e){next(e);}};
  app.get('/api/portal/sync',requireAuth,wrap(async(_req,res)=>{const rows=await plan();const [requests]=await getPool().execute(`SELECT r.*,s.id AS matched_student_id FROM student_portal_requests r LEFT JOIN students s ON s.student_number=r.student_number AND s.name=r.name AND s.deleted_at IS NULL AND s.institution_id=(SELECT id FROM institutions WHERE name=r.institution LIMIT 1) WHERE r.status='PENDING' ORDER BY r.requested_at`);res.json({flowVersion:2,configured:isConfigured(),endpoint:deps.getEndpoint(),requests,rows:wireRows(rows),job:latestJob(),summary:{total:rows.length,connected:rows.filter(r=>r.accountStatus==='CONNECTED').length,needsSync:rows.filter(r=>r.canPublish&&r.state!=='SYNCED').length,emailReview:rows.filter(r=>r.state==='EMAIL_REVIEW').length,blocked:rows.filter(r=>r.state==='BLOCKED').length}});}));
  app.post('/api/portal/sync/preview',requireAuth,wrap(async(req,res)=>{if(req.body.ids!==undefined&&!Array.isArray(req.body.ids))throw fail('학생 선택을 확인해주세요.');res.json(previewFor(await plan(),req.body.ids));}));
  app.post('/api/portal/sync/jobs',requireAuth,wrap(async(req,res)=>{
    if(!isConfigured())throw fail('홈페이지 연결 설정을 먼저 완료해주세요.',409);
    if(running||LIVE_JOBS.includes(latestJob()?.status))throw fail('진행 중인 반영 작업이 있습니다. 기존 작업을 확인하거나 재개해주세요.',409);
    if(!Array.isArray(req.body.ids))throw fail('변경사항 미리보기를 먼저 실행해주세요.');
    const p=previewFor(await plan(),req.body.ids);if(p.token!==req.body.token||!p.ids.length)throw fail('자료가 변경됐거나 반영 대상이 없습니다. 다시 미리보기해주세요.',409);
    const [[pending]]=await getPool().execute("SELECT id,status FROM student_portal_publications ORDER BY id DESC LIMIT 1");if(pending&&['SENDING','UNKNOWN'].includes(pending.status))throw fail('이전 반영 결과 확인이 먼저 필요합니다.',409);
    const j={id:crypto.randomUUID(),ids:p.ids,token:p.token,status:'QUEUED',phase:'connect',done:0,selectedCount:p.ids.length,totalCount:p.totalCount,createdAt:new Date().toISOString(),message:'반영 작업을 접수했습니다.'};jobs.push(j);await persist();res.status(202).json(j);schedule(j);
  }));
  app.get('/api/portal/sync/jobs',requireAuth,wrap(async(_req,res)=>res.json({job:latestJob(),jobs:jobs.slice(-10)})));
  app.post('/api/portal/sync/jobs/resume',requireAuth,wrap(async(_req,res)=>{if(!isConfigured())throw fail('홈페이지 연결 설정을 먼저 완료해주세요.',409);const j=latestJob();if(!j||!LIVE_JOBS.includes(j.status))throw fail('재개할 작업이 없습니다.');res.json(j);if(!running)schedule(j);}));
  return {resumePending:async()=>{await initialized;const j=latestJob();if(j&&LIVE_JOBS.includes(j.status)&&!running)schedule(j);},plan};
}
module.exports={databaseProfile,normalizedProfile,profileHash,storedProfile,recordsFor,buildPlan,previewFor,wireRows,publicationProfiles,registerPortalSyncRoutes};
