const crypto=require('crypto');
const {loadStudentBenefits,lockStudent,audit,positiveId,text,fail,object}=(()=>{
  const b=require('./benefits');return {...b,object:require('./benefit-policy').object};
})();
const {RULES}=require('./benefit-policy');
const {listBenefitStudents}=require('./benefits');
const TABLES=['student_portal_links','student_portal_publications','student_portal_requests','student_portal_publication_students'];
let connection={endpoint:process.env.PORTAL_ENDPOINT||'',secret:process.env.PORTAL_SYNC_SECRET||''},publishing=false;
const digest=v=>crypto.createHash('sha256').update(v).digest('hex');
const emailOf=v=>{
  const s=String(v||'').trim().toLowerCase();
  if(s.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(s))throw fail('이메일 형식을 확인해주세요.');
  return s;
};
function validateConnection(endpoint,secret) {
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint))throw fail('Apps Script의 HTTPS /exec 배포 주소를 입력해주세요.');
  if(!/^[a-f0-9]{64}$/.test(secret))throw fail('관리앱에서 생성한 64자리 연결키를 입력해주세요.');
  return {endpoint,secret};
}
function signedPacket(action,data,secret,now=Date.now(),nonce=crypto.randomUUID()) {
  const payload=JSON.stringify(data),timestamp=String(now);
  return {action,timestamp,nonce,payload,signature:crypto.createHmac('sha256',secret).update(`${action}\n${timestamp}\n${nonce}\n${payload}`).digest('hex')};
}
async function remote(action,data,fetcher=fetch) {
  const c=validateConnection(connection.endpoint,connection.secret);
  let response;
  try{response=await fetcher(c.endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},
    body:JSON.stringify(signedPacket(action,data,c.secret)),signal:AbortSignal.timeout(35000),redirect:'follow'});}
  catch{throw fail('홈페이지 응답을 확인하지 못했습니다. 반영 이력에서 결과를 다시 확인해주세요.',502);}
  if(!response.ok)throw fail('홈페이지 서버가 요청을 처리하지 못했습니다.',502);
  let result;try{result=await response.json();}catch{throw fail('홈페이지 서버 응답을 확인할 수 없습니다. 새 Apps Script 배포를 확인해주세요.',502);}
  if(result.result!=='success')throw fail('홈페이지에서 요청을 거절했습니다. 연결키·배포 버전·비공개 저장소 설정을 확인해주세요.',502);
  return result;
}
async function ready(db) {
  const [rows]=await db.execute(`SELECT TABLE_NAME FROM information_schema.tables WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (${TABLES.map(()=>'?').join(',')})`,TABLES);
  if(rows.length!==TABLES.length)return false;
  const [columns]=await db.execute("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='student_portal_links' AND COLUMN_NAME IN ('account_sync_status','mileage_history_confirmed')");
  return columns.length===2;
}
async function assertReady(db){if(!await ready(db))throw fail('홈페이지 연동 DB 설정이 필요합니다. apply-portal.cmd를 실행해주세요.',503);}
async function assertPortalInactive(db,ids){
  if(!ids.length)return;
  const [tables]=await db.execute("SELECT TABLE_NAME FROM information_schema.tables WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='student_portal_links'");
  if(!tables.length)return;
  const [rows]=await db.execute(`SELECT student_id FROM student_portal_links WHERE student_id IN (${ids.map(()=>'?').join(',')}) AND status='ACTIVE'`,ids);
  if(rows.length)throw fail('홈페이지 조회 계정이 연결돼 있습니다. 홈페이지 연동에서 조회를 먼저 차단해주세요.',409);
}
async function scrubPortalIdentity(db,student){
  await assertPortalInactive(db,[student.id]);
  const [tables]=await db.execute("SELECT TABLE_NAME FROM information_schema.tables WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='student_portal_links'");
  if(!tables.length)return;
  await db.execute(`DELETE r FROM student_portal_requests r LEFT JOIN institutions i ON i.name=r.institution
    LEFT JOIN student_portal_links l ON l.student_id=? WHERE r.email=l.email OR (i.id=? AND r.student_number=?)`,[student.id,student.institution_id,student.student_number]);
  await db.execute('DELETE FROM student_portal_links WHERE student_id=?',[student.id]);
}
function publicProfile(c,link) {
  const reversed=new Set(c.ledger.filter(r=>r.status==='APPROVED'&&r.reverses_entry_id).map(r=>Number(r.reverses_entry_id)));
  const entries=c.ledger.filter(r=>r.status==='APPROVED').map(r=>{
    const code=object(r.rule_snapshot)?.code||r.rule_code,rule=RULES.find(x=>x.code===code);
    const course=r.source_type==='ENROLLMENT'?c.courses.find(x=>Number(x.id)===Number(r.source_id)):null;
    return {id:digest(link.portal_id+':ledger:'+r.id).slice(0,24),date:String(r.occurred_on).slice(0,10),title:course?.course_name||rule?.name||(r.source_type==='COMPLETION'?'프로그램 이수':Number(r.points)<0?'마일리지 정정':'관리자 확인 적립'),
      points:Number(r.points),kind:r.source_type==='REVERSAL'?'REVERSAL':'EARNED',cancelled:reversed.has(Number(r.id))};
  });
  const confirmed=Boolean(Number(link.payment_history_confirmed)),s=c.summary;
  return {portalId:link.portal_id,email:emailOf(link.email),name:c.student.name,
    completions:c.completions.filter(r=>r.status==='COMPLETED').map(r=>({level:r.level_code,date:r.completion_date?String(r.completion_date).slice(0,10):null})),
    mileage:{total:s.mileage,earned:s.earned,adjustment:s.adjustment,entries},
    scholarship:{pointEstimate:s.amount,paid:confirmed?s.paid:null,pending:confirmed?s.pending:null,
      additionalEstimate:confirmed?s.additionalEstimate:null,paymentHistoryConfirmed:confirmed,unverifiedCount:s.unverifiedCount,
      reviewStatus:s.reviewStatus,capReached:confirmed&&s.capReached,lifetimeCap:1500000}};
}
async function publication(db) {
  await assertReady(db);
  const [links]=await db.execute(`SELECT l.*,s.name,s.student_number FROM student_portal_links l JOIN students s ON s.id=l.student_id
    WHERE l.status='ACTIVE' AND s.deleted_at IS NULL ORDER BY l.student_id`);
  const students=[],preview=[],records=[];
  for(const link of links) {
    if(link.account_sync_status!=='CONNECTED'||!Number(link.mileage_history_confirmed)){
      preview.push({studentId:link.student_id,name:link.name,studentNumber:link.student_number,email:link.email,mileage:null,paid:null,additional:null,
        publishReady:false,reason:link.account_sync_status!=='CONNECTED'?'홈페이지 계정 연결 대기':'마일리지 확인·반영 대기'});
      continue;
    }
    const c=await loadStudentBenefits(db,link.student_id);
    if(!c.ready)throw fail('장학금·마일리지 DB 설정을 먼저 완료해주세요.',503);
    const p=publicProfile(c,link);students.push(p);
    records.push({studentId:link.student_id,mileage:p.mileage.total,entries:p.mileage.entries,completions:p.completions,scholarship:p.scholarship});
    preview.push({studentId:link.student_id,name:link.name,studentNumber:link.student_number,email:link.email,
      mileage:p.mileage.total,entries:p.mileage.entries.length,paid:p.scholarship.paid,additional:p.scholarship.additionalEstimate,
      paymentConfirmed:p.scholarship.paymentHistoryConfirmed,publishReady:true,reason:'마일리지 반영 대상'});
  }
  const data={schemaVersion:1,students},encoded=JSON.stringify(data);
  if(Buffer.byteLength(encoded)>1500000)throw fail('게시 자료가 1.5MB를 넘습니다. 게시 범위와 이력을 점검해주세요.');
  return {data,token:digest(encoded),preview,records};
}
async function savePublication(db,p,revision){
  const [created]=await db.execute("INSERT INTO student_portal_publications(revision,content_hash,student_count,status) VALUES(?,?,?,'SENDING')",[revision,p.token,p.data.students.length]);
  for(const r of p.records)await db.execute(`INSERT INTO student_portal_publication_students
    (publication_id,student_id,mileage,entries_json,completions_json,scholarship_json) VALUES(?,?,?,?,?,?)`,
    [created.insertId,r.studentId,r.mileage,JSON.stringify(r.entries),JSON.stringify(r.completions),JSON.stringify(r.scholarship)]);
  return created.insertId;
}
function registerPortalRoutes(app,{getPool,withTransaction,requireAuth,sendRemote=remote}) {
  const wrap=fn=>async(req,res,next)=>{try{await fn(req,res);}catch(e){next(e);}};
  async function syncResolutions(requestIds,studentId){
    // Persisted DB decisions are retried on account reconnect and request refresh.
    const [rows]=await getPool().execute(`SELECT r.request_id,r.status FROM student_portal_requests r
      LEFT JOIN institutions i ON i.name=r.institution LEFT JOIN students s ON s.institution_id=i.id
        AND s.student_number=r.student_number AND s.name=r.name AND s.deleted_at IS NULL
      LEFT JOIN student_portal_links l ON l.student_id=s.id AND l.email=r.email
      WHERE (r.status='REJECTED' OR (r.status='APPROVED' AND l.status='ACTIVE' AND l.account_sync_status='CONNECTED'))
      AND (? IS NULL OR s.id=?)`,[studentId||null,studentId||null]);
    const resolutions=rows.filter(r=>!requestIds||requestIds.includes(r.request_id)).map(r=>({requestId:r.request_id,status:r.status}));
    for(let offset=0;offset<resolutions.length;offset+=500)await sendRemote('portalResolveRequests',{resolutions:resolutions.slice(offset,offset+500)});
  }
  async function trySyncResolutions(requestIds,studentId){try{await syncResolutions(requestIds,studentId);return true;}catch{ return false; }}
  async function syncAccount(id){
    let portalId;
    try{
      await withTransaction(async db=>{
        await assertReady(db);await lockStudent(db,id);
        const [[link]]=await db.execute(`SELECT l.*,s.name FROM student_portal_links l JOIN students s ON s.id=l.student_id WHERE l.student_id=? FOR UPDATE`,[id]);
        if(!link||link.status!=='ACTIVE')throw fail('연결 승인된 계정이 없습니다.',409);
        portalId=link.portal_id;
        const result=await sendRemote('portalConnectAccount',{portalId,email:link.email,name:link.name});
        if(result.portalId!==portalId)throw fail('홈페이지 계정 연결 응답을 확인할 수 없습니다.',502);
        await db.execute("UPDATE student_portal_links SET account_sync_status='CONNECTED' WHERE student_id=? AND portal_id=?",[id,portalId]);
        await audit(db,'PORTAL_ACCOUNT_CONNECT','student_portal_links',id,null,{portalId});
      });
    }catch(error){
      if(!portalId)throw error;
      await getPool().execute("UPDATE student_portal_links SET account_sync_status='UNKNOWN' WHERE student_id=? AND portal_id=? AND status='ACTIVE'",[id,portalId]);
      return false;
    }
    await trySyncResolutions(null,id);
    return true;
  }
  const syncFlow=require('./portal-sync').registerPortalSyncRoutes(app,{getPool,withTransaction,requireAuth,sendRemote,profileOf:publicProfile,assertReady,savePublication,connectAccount:syncAccount,
    isConfigured:()=>Boolean(connection.endpoint&&connection.secret),getEndpoint:()=>connection.endpoint,
    withPublicationLock:async work=>{if(publishing)throw fail('다른 홈페이지 반영 작업이 진행 중입니다.',409);publishing=true;try{return await work();}finally{publishing=false;}}});
  app.get('/api/portal/status',requireAuth,wrap(async(req,res)=>{
    const db=getPool(),isReady=await ready(db);let links=[],requests=[],history=[];
    if(isReady) {
      [links]=await db.execute(`SELECT l.student_id,l.portal_id,l.email,l.status,l.payment_history_confirmed,l.mileage_history_confirmed,l.account_sync_status,l.confirmed_at,s.name,s.student_number,
        (SELECT MAX(p.completed_at) FROM student_portal_publication_students ps JOIN student_portal_publications p ON p.id=ps.publication_id WHERE ps.student_id=l.student_id AND p.status='COMPLETED') AS last_published_at
        FROM student_portal_links l JOIN students s ON s.id=l.student_id WHERE s.deleted_at IS NULL ORDER BY s.name,s.student_number`);
      if(links.length){const summaries=new Map((await listBenefitStudents(db)).rows.map(r=>[Number(r.id),r]));
        links=links.map(l=>{const s=summaries.get(Number(l.student_id))||{},confirmed=Boolean(Number(l.payment_history_confirmed));
          return {...l,mileage:s.mileage??null,amount:s.amount??null,paid:confirmed?s.paid??null:null,pending:confirmed?s.pending??null:null,additionalEstimate:confirmed?s.additionalEstimate??null:null};});}
      [requests]=await db.execute(`SELECT r.*,s.id AS matched_student_id FROM student_portal_requests r LEFT JOIN students s
        ON s.student_number=r.student_number AND s.name=r.name AND s.deleted_at IS NULL
        AND s.institution_id=(SELECT id FROM institutions WHERE name=r.institution LIMIT 1) WHERE r.status='PENDING' ORDER BY r.requested_at`);
      [history]=await db.execute('SELECT * FROM student_portal_publications ORDER BY id DESC LIMIT 15');
    }
    res.json({ready:isReady,configured:Boolean(connection.endpoint&&connection.secret),endpoint:connection.endpoint,links,requests,history});
  }));
  app.get('/api/portal/publications',requireAuth,wrap(async(req,res)=>{
    await assertReady(getPool());const page=Math.max(1,parseInt(req.query.page,10)||1),limit=20,term='%'+String(req.query.search||'').trim().slice(0,150)+'%';
    const where=`(p.revision LIKE ? OR EXISTS (SELECT 1 FROM student_portal_publication_students ps JOIN students s ON s.id=ps.student_id WHERE ps.publication_id=p.id AND (s.name LIKE ? OR s.student_number LIKE ?)))`;
    const [[count]]=await getPool().execute(`SELECT COUNT(*) AS total FROM student_portal_publications p WHERE ${where}`,[term,term,term]);
    const pages=Math.max(1,Math.ceil(Number(count.total)/limit)),actual=Math.min(page,pages);
    const [rows]=await getPool().execute(`SELECT p.* FROM student_portal_publications p WHERE ${where} ORDER BY p.id DESC LIMIT ? OFFSET ?`,[term,term,term,limit,(actual-1)*limit]);
    res.json({rows,total:Number(count.total),page:actual,pages,limit});
  }));
  app.get('/api/portal/publications/:id',requireAuth,wrap(async(req,res)=>{
    await assertReady(getPool());const id=positiveId(req.params.id);
    const [[publication]]=await getPool().execute('SELECT * FROM student_portal_publications WHERE id=?',[id]);
    if(!publication)throw fail('반영 이력이 없습니다.',404);
    const [rows]=await getPool().execute(`SELECT ps.*,s.name,s.student_number FROM student_portal_publication_students ps
      JOIN students s ON s.id=ps.student_id WHERE ps.publication_id=? ORDER BY s.name,s.student_number`,[id]);
    res.json({publication,students:rows.map(r=>({...r,entries:object(r.entries_json,[]),completions:object(r.completions_json,[]),scholarship:object(r.scholarship_json,{})}))});
  }));
  app.post('/api/portal/connection',requireAuth,wrap(async(req,res)=>{
    const next=validateConnection(String(req.body.endpoint||'').trim(),String(req.body.secret||'').trim());
    const previous=connection;connection=next;
    try{await remote('portalPing',{});}catch(error){connection=previous;throw error;}
    res.json({ok:true,endpoint:connection.endpoint});
    syncFlow.resumePending().catch(()=>{});
  }));
  app.post('/api/portal/key',requireAuth,(_req,res)=>res.json({secret:crypto.randomBytes(32).toString('hex')}));
  app.post('/api/portal/requests/refresh',requireAuth,wrap(async(req,res)=>{
    await assertReady(getPool());const result=await sendRemote('portalListRequests',{});
    if(!Array.isArray(result.requests)||result.requests.length>1000)throw fail('계정 연결 신청 응답이 올바르지 않습니다.',502);
    const requests=result.requests.map(r=>{
      if(!/^[a-f0-9-]{36}$/.test(r.requestId)||!r.institution||!r.name||!r.studentNumber||!r.requestedAt)throw fail('계정 연결 신청 형식을 확인해주세요.',502);
      return {...r,email:emailOf(r.email)};
    });
    await withTransaction(async db=>{
      for(const r of requests)await db.execute(`INSERT INTO student_portal_requests(request_id,institution,student_number,name,email,requested_at)
        VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE request_id=VALUES(request_id)`,[r.requestId,text(r.institution,200),text(r.studentNumber,50),text(r.name,150),r.email,text(r.requestedAt,40)]);
    });
    await syncResolutions(requests.map(r=>r.requestId));
    res.json({count:requests.length});
  }));
  app.post('/api/portal/links',requireAuth,wrap(async(req,res)=>{
    const b=req.body,id=positiveId(b.studentId),email=emailOf(b.email),evidence=text(b.identityEvidence,1000);
    if(!evidence||b.identityConfirmed!==true)throw fail('기존 연락처 또는 대면 확인으로 본인을 확인하고 근거를 입력해주세요.');
    await withTransaction(async db=>{
      await assertReady(db);await lockStudent(db,id);
      const [before]=await db.execute('SELECT * FROM student_portal_links WHERE student_id=? FOR UPDATE',[id]);
      if(before[0]?.status==='ACTIVE'&&before[0].email!==email)throw fail('기존 계정을 먼저 비활성화한 뒤 새 이메일을 연결해주세요.',409);
      const [owners]=await db.execute('SELECT student_id FROM student_portal_links WHERE email=? FOR UPDATE',[email]);
      if(owners.some(row=>Number(row.student_id)!==id))throw fail('다른 학생에게 연결된 이메일입니다. 기존 연결과 본인 정보를 먼저 확인해주세요.',409);
      if(b.requestId) {
        const [matched]=await db.execute(`SELECT r.request_id FROM student_portal_requests r JOIN students s ON s.id=? JOIN institutions i ON i.id=s.institution_id
          WHERE r.request_id=? AND r.status='PENDING' AND r.student_number=s.student_number AND r.name=s.name AND r.institution=i.name AND r.email=? FOR UPDATE`,[id,b.requestId,email]);
        if(matched.length!==1)throw fail('신청서의 대학·학번·성명·이메일과 DB 학생을 다시 대조해주세요.',409);
      }
      const portalId=before[0]?.status==='ACTIVE'?before[0].portal_id:crypto.randomUUID();
      if(before[0])await db.execute(`UPDATE student_portal_links SET portal_id=?,email=?,status='ACTIVE',identity_evidence=?,
        payment_history_confirmed=?,mileage_history_confirmed=?,account_sync_status='PENDING',confirmed_at=NOW(3) WHERE student_id=?`,
        [portalId,email,evidence,b.paymentHistoryConfirmed===true?1:0,b.mileageHistoryConfirmed===true?1:0,id]);
      else await db.execute(`INSERT INTO student_portal_links(student_id,portal_id,email,status,identity_evidence,payment_history_confirmed,mileage_history_confirmed)
        VALUES(?,?,?,'ACTIVE',?,?,?)`,[id,portalId,email,evidence,b.paymentHistoryConfirmed===true?1:0,b.mileageHistoryConfirmed===true?1:0]);
      if(b.requestId)await db.execute("UPDATE student_portal_requests SET status='APPROVED',processed_at=NOW(3) WHERE request_id=?",[b.requestId]);
      await audit(db,'PORTAL_LINK_APPROVE','student_portal_links',id,before[0],{portalId,email,paymentHistoryConfirmed:b.paymentHistoryConfirmed===true,mileageHistoryConfirmed:b.mileageHistoryConfirmed===true,evidence});
    });const connected=await syncAccount(id);res.json({ok:true,connected});
  }));
  app.post('/api/portal/links/:id/connect',requireAuth,wrap(async(req,res)=>{
    const connected=await syncAccount(positiveId(req.params.id));res.json({ok:true,connected});
  }));
  app.post('/api/portal/mileage-review/batch',requireAuth,wrap(async(req,res)=>{
    const b=req.body,evidence=text(b.evidence,1000);
    if(!Array.isArray(b.studentIds)||!b.studentIds.length||b.studentIds.length>500)throw fail('확인할 학생을 1명 이상 500명 이하로 선택해주세요.');
    if(b.reviewConfirmed!==true||!evidence)throw fail('선택 학생의 점수·활동 내역을 대조하고 확인 근거를 입력해주세요.');
    const ids=[...new Set(b.studentIds.map(positiveId))].sort((a,b)=>a-b);
    let updatedCount=0;
    await withTransaction(async db=>{
      await assertReady(db);
      for(const id of ids)await lockStudent(db,id);
      const [rows]=await db.execute(`SELECT student_id,status,account_sync_status,mileage_history_confirmed FROM student_portal_links
        WHERE student_id IN (${ids.map(()=>'?').join(',')}) ORDER BY student_id FOR UPDATE`,ids);
      if(rows.length!==ids.length||rows.some(r=>r.status!=='ACTIVE'||r.account_sync_status!=='CONNECTED'))
        throw fail('계정 연결이 완료된 활성 학생만 일괄 확인할 수 있습니다. 목록을 새로 확인해주세요.',409);
      for(const row of rows){
        if(Number(row.mileage_history_confirmed))continue;
        await db.execute('UPDATE student_portal_links SET mileage_history_confirmed=TRUE WHERE student_id=?',[row.student_id]);
        await audit(db,'PORTAL_MILEAGE_REVIEW','student_portal_links',row.student_id,{mileageHistoryConfirmed:false},
          {mileageHistoryConfirmed:true,evidence,batchStudentCount:ids.length});
        updatedCount++;
      }
    });res.json({ok:true,selectedCount:ids.length,updatedCount});
  }));
  app.post('/api/portal/links/:id/revoke',requireAuth,wrap(async(req,res)=>{
    const id=positiveId(req.params.id);await assertReady(getPool());
    const [[link]]=await getPool().execute('SELECT * FROM student_portal_links WHERE student_id=?',[id]);
    if(!link)throw fail('연결된 계정이 없습니다.',404);
    // 원격 차단을 먼저 확인합니다. DB 오류가 생겨도 원격 차단은 유지됩니다.
    await remote('portalRevoke',{portalId:link.portal_id});
    await withTransaction(async db=>{
      await lockStudent(db,id);await db.execute("UPDATE student_portal_links SET status='REVOKED',account_sync_status='PENDING' WHERE student_id=? AND portal_id=?",[id,link.portal_id]);
      await audit(db,'PORTAL_LINK_REVOKE','student_portal_links',id,link,{status:'REVOKED'});
    });res.json({ok:true});
  }));
  app.post('/api/portal/requests/:id/reject',requireAuth,wrap(async(req,res)=>{
    await withTransaction(async db=>{
      await assertReady(db);
      const [[before]]=await db.execute('SELECT * FROM student_portal_requests WHERE request_id=? FOR UPDATE',[req.params.id]);
      if(!before||before.status!=='PENDING')throw fail('처리 대기 중인 신청이 없습니다.',409);
      await db.execute("UPDATE student_portal_requests SET status='REJECTED',processed_at=NOW(3) WHERE request_id=?",[req.params.id]);
      await audit(db,'PORTAL_REQUEST_REJECT','student_portal_requests',req.params.id,before,{status:'REJECTED'});
    });
    const resolutionSynced=await trySyncResolutions([req.params.id]);
    res.json({ok:true,resolutionSynced});
  }));
  app.get('/api/portal/notifications',requireAuth,wrap(async(_req,res)=>{res.json(await sendRemote('portalNotificationStatus',{}));}));
  app.post('/api/portal/notifications/retry',requireAuth,wrap(async(_req,res)=>{await syncResolutions();res.json(await sendRemote('portalRetryNotifications',{}));}));
  app.post('/api/portal/preview',requireAuth,wrap(async(req,res)=>{
    const p=await withTransaction(db=>publication(db));res.json({token:p.token,students:p.preview,count:p.data.students.length,linkedCount:p.preview.length});
  }));
  app.post('/api/portal/publications/:id/check',requireAuth,wrap(async(req,res)=>{
    await assertReady(getPool());const id=positiveId(req.params.id);
    const [[row]]=await getPool().execute('SELECT * FROM student_portal_publications WHERE id=?',[id]);
    if(!row)throw fail('반영 이력이 없습니다.',404);
    const result=await remote('portalPublicationStatus',{revision:row.revision});
    const completed=result.found===true&&result.dataHash===row.content_hash&&result.studentCount===Number(row.student_count);
    await getPool().execute('UPDATE student_portal_publications SET status=?,result_message=?,completed_at=IF(?=1,NOW(3),completed_at) WHERE id=?',
      [completed?'COMPLETED':'FAILED',completed?'홈페이지 반영 완료 확인':'해당 버전의 반영이 확인되지 않았습니다. 다시 미리보기해주세요.',completed?1:0,id]);
    res.json({completed});
  }));
  app.post('/api/portal/publish',requireAuth,wrap(async(req,res)=>{
    if(publishing)throw fail('다른 홈페이지 반영 작업이 진행 중입니다.',409);publishing=true;
    let publicationId=null;
    try {
      const p=await withTransaction(db=>publication(db));
      if(p.token!==req.body.token)throw fail('미리보기 이후 자료가 변경됐습니다. 다시 미리보기해주세요.',409);
      const revision=crypto.randomUUID(),generatedAt=new Date().toISOString();
      const payload={...p.data,revision,generatedAt,dataHash:p.token};
      const count=p.data.students.length;
      publicationId=await withTransaction(db=>savePublication(db,p,revision));
      const result=await remote('portalPublish',payload);
      if(result.revision!==revision||result.dataHash!==p.token||result.studentCount!==count)throw fail('게시 완료 응답이 미리보기와 일치하지 않습니다. 반영 이력을 확인해주세요.',502);
      await getPool().execute("UPDATE student_portal_publications SET status='COMPLETED',completed_at=NOW(3),result_message='홈페이지 반영 완료' WHERE id=?",[publicationId]);
      await audit(getPool(),'PORTAL_PUBLISH','student_portal_publications',publicationId,null,{revision,studentCount:count,contentHash:p.token});
      res.json({ok:true,revision,studentCount:count,generatedAt});
    }catch(error){if(publicationId)await getPool().execute("UPDATE student_portal_publications SET status='UNKNOWN',result_message=? WHERE id=?",[text(error.message),publicationId]);throw error;}
    finally{publishing=false;}
  }));
}
module.exports={registerPortalRoutes,publicProfile,signedPacket,validateConnection,publication,savePublication,emailOf,assertPortalInactive,scrubPortalIdentity};
