/* Existing authenticated admin APIs only. No credentials or personal data are persisted here. */
(function(root,factory){
  const value=factory();
  if(typeof module==='object'&&module.exports)module.exports=value;
  else {root.PortalBatch=value;document.addEventListener('DOMContentLoaded',()=>value.mount());}
})(typeof window==='undefined'?globalThis:window,()=>{
  const email=v=>String(v||'').trim().toLowerCase();
  const valid=v=>v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  function emailsOf(detail){
    if(Array.isArray(detail.studentEmails)&&detail.studentEmails.length)
      return detail.studentEmails.filter(r=>!r.valid_to).map(r=>({...r,email:email(r.email)}));
    return detail.student?.email?[{email:email(detail.student.email),is_primary:1}]:[];
  }
  function buildPlan(details,links=[]){
    const owners=new Map(),byStudent=new Map(links.map(l=>[Number(l.student_id),l]));
    const add=(address,id)=>{if(!address)return;if(!owners.has(address))owners.set(address,new Set());owners.get(address).add(Number(id));};
    for(const d of details)for(const r of emailsOf(d))add(r.email,d.student.id);
    for(const l of links)add(email(l.email),l.student_id);
    const eligible=[],held=[];
    for(const d of details){
      const s=d.student,id=Number(s.id),all=emailsOf(d),addresses=[...new Set(all.map(r=>r.email).filter(Boolean))];
      const primary=[...new Set(all.filter(r=>Number(r.is_primary)===1).map(r=>r.email).filter(Boolean))];
      const chosen=primary.length===1?primary[0]:addresses.length===1?addresses[0]:'';
      const link=byStudent.get(id);let reason='';
      if(s.deleted_at)reason='비활성 학생';
      else if(!addresses.length)reason='현재 등록 이메일 없음';
      else if(primary.length>1||!chosen)reason='대표 이메일 확인 필요';
      else if(!valid(chosen))reason='이메일 형식 확인 필요';
      else if(owners.get(chosen)?.size!==1)reason='다른 학생의 이메일 또는 기존 연결과 중복';
      else if(link&&link.status!=='ACTIVE')reason='기존 조회 연결 해제 상태';
      else if(link&&email(link.email)!==chosen)reason='기존 조회 이메일과 DB 이메일 불일치';
      else if(!d.benefits?.ready)reason='마일리지 DB 설정 확인 필요';
      const row={id,name:s.name,studentNumber:s.student_number||'',email:chosen,link:link||null};
      if(reason)held.push({...row,reason});else eligible.push(row);
    }
    const fingerprint=JSON.stringify(eligible.map(r=>[r.id,r.email,r.link?.portal_id||null,r.link?.status||null]));
    return {eligible,held,total:details.length,fingerprint};
  }
  async function collect(api,progress=()=>{}){
    const status=await api('/api/portal/status');
    if(!status.ready)throw Error('홈페이지 연동 DB 설정을 먼저 완료해주세요.');
    if(!status.configured)throw Error('홈페이지 연결 확인·적용을 먼저 완료해주세요.');
    const list=await api('/api/students?idsOnly=true');
    if(!Array.isArray(list.ids))throw Error('학생 목록을 확인하지 못했습니다.');
    const details=new Array(list.ids.length);let next=0,done=0;
    await Promise.all(Array.from({length:Math.min(4,list.ids.length)},async()=>{
      while(next<list.ids.length){const index=next++;details[index]=await api('/api/students/'+list.ids[index]);progress(++done,list.ids.length);}
    }));
    return {...buildPlan(details,status.links||[]),history:status.history||[]};
  }
  async function confirmPublication(record,api,progress=()=>{},wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
    for(let attempt=0;attempt<6;attempt++){
      progress({phase:'confirm',done:attempt,total:6});
      try{
        const result=await api('/api/portal/publications/'+record.id+'/check',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
        if(result.completed===true)return {studentCount:Number(record.student_count),revision:record.revision};
        const error=Error('해당 버전의 반영 완료가 확인되지 않았습니다. 반영 이력을 확인한 후 다시 미리보기해주세요.');error.definitive=true;throw error;
      }catch(error){if(error.definitive)throw error;if(attempt===5)throw Error('홈페이지 반영 완료 여부를 아직 확인하지 못했습니다. 전체 반영을 다시 누르지 말고 ‘기존 반영 결과 확인’을 사용해주세요.');}
      await wait(15000);
    }
  }
  async function recoverLatest(api,progress=()=>{},wait){
    const status=await api('/api/portal/status'),record=status.history?.[0];
    if(!record)throw Error('기존 홈페이지 반영 이력이 없습니다.');
    if(record.status==='COMPLETED')return {studentCount:Number(record.student_count),revision:record.revision};
    if(!['UNKNOWN','SENDING'].includes(record.status))throw Error('최근 반영은 미완료 상태입니다. 반영 이력에서 상세 결과를 확인해주세요.');
    return confirmPublication(record,api,progress,wait);
  }
  async function execute(plan,api,progress=()=>{},wait){
    if(!plan.eligible.length)throw Error('일괄 연결 가능한 학생이 없습니다.');
    const fresh=await collect(api,(n,total)=>progress({phase:'recheck',done:n,total}));
    if(fresh.fingerprint!==plan.fingerprint)throw Error('이메일 또는 연결 상태가 변경됐습니다. 대상 확인을 다시 실행해주세요.');
    if(['UNKNOWN','SENDING'].includes(fresh.history?.[0]?.status))throw Error('이전 반영 결과가 아직 확인 대기입니다. 전체 반영을 다시 하지 말고 ‘기존 반영 결과 확인’을 먼저 눌러주세요.');
    const post=(path,data)=>api(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    const results=[];
    const evidence='담당자 일괄 연동 지시: 기존 DB의 중복 없는 등록 이메일 사용, 현재 DB 승인 마일리지 그대로 반영';
    for(const row of fresh.eligible){
      const before=await api('/api/students/'+row.id);
      const current=buildPlan([before],row.link?[row.link]:[]).eligible[0];
      if(!current||current.email!==row.email)throw Error('학생 이메일이 변경됐습니다. 대상 확인을 다시 실행해주세요.');
      let connected=row.link?.account_sync_status==='CONNECTED';
      if(row.link&&!connected){connected=(await post('/api/portal/links/'+row.id+'/connect',{})).connected===true;}
      else if(!row.link){
        connected=(await post('/api/portal/links',{studentId:row.id,email:row.email,identityEvidence:evidence,
          identityConfirmed:true,mileageHistoryConfirmed:false,paymentHistoryConfirmed:false})).connected===true;
      }
      results.push({id:row.id,name:row.name,connected});progress({phase:'connect',done:results.length,total:fresh.eligible.length,results});
      if(!connected)throw Error('계정 연결 응답을 확인하지 못했습니다. 이미 처리된 연결은 유지되며, 대상 확인 후 다시 실행하면 이어서 처리합니다.');
    }
    const ids=results.map(r=>r.id);
    for(let i=0;i<ids.length;i+=500){
      await post('/api/portal/mileage-review/batch',{studentIds:ids.slice(i,i+500),reviewConfirmed:true,evidence});
      progress({phase:'review',done:Math.min(i+500,ids.length),total:ids.length});
    }
    const preview=await post('/api/portal/preview',{});
    if(!preview.token||!Array.isArray(preview.students)||!preview.count)throw Error('반영 미리보기 자료를 확인하지 못했습니다. 홈페이지 반영 이력을 확인해주세요.');
    const readyIds=new Set(preview.students.filter(s=>s.publishReady).map(s=>Number(s.studentId)));
    if(ids.some(id=>!readyIds.has(id)))throw Error('일부 학생이 마일리지 반영 대상에서 빠졌습니다. 미리보기에서 확인해주세요.');
    progress({phase:'publish',done:0,total:preview.count,preview});
    const prior=await api('/api/portal/status'),priorIds=new Set((prior.history||[]).map(h=>String(h.id)));
    let published;
    try{published=await post('/api/portal/publish',{token:preview.token});}
    catch(error){
      const latest=await api('/api/portal/status');
      const record=(latest.history||[]).find(h=>!priorIds.has(String(h.id))&&h.content_hash===preview.token&&Number(h.student_count)===preview.count&&['UNKNOWN','SENDING','COMPLETED'].includes(h.status));
      if(!record)throw error;
      published=record.status==='COMPLETED'?{studentCount:Number(record.student_count),revision:record.revision}:await confirmPublication(record,api,progress,wait);
    }
    if(published.studentCount!==preview.count)throw Error('반영 인원이 미리보기와 다릅니다. 반영 이력을 확인해주세요.');
    const after=await api('/api/portal/status');
    const history=(after.history||[]).find(h=>h.revision===published.revision&&h.status==='COMPLETED');
    if(!history)throw Error('완료 이력을 확인하지 못했습니다. 홈페이지 반영 이력에서 결과를 확인해주세요.');
    return {connected:ids.length,published:published.studentCount,revision:published.revision,historyId:history.id,held:fresh.held};
  }
  function mount(){
    const panel=document.querySelector('#portalDbBatch');if(!panel)return;
    const scan=document.querySelector('#portalDbBatchScan'),run=document.querySelector('#portalDbBatchRun'),recover=document.querySelector('#portalDbBatchRecover');
    const message=document.querySelector('#portalDbBatchMessage'),summary=document.querySelector('#portalDbBatchSummary');
    let plan=null,busy=false;
    const table=(title,rows,reason=false)=>{
      const box=document.createElement('details'),caption=document.createElement('summary');caption.textContent=title+' ('+rows.length+'명)';box.append(caption);
      const t=document.createElement('table');t.className='data-table';const head=t.createTHead().insertRow();
      for(const label of ['성명','학번','조회용 이메일',reason?'보류 사유':'연결 상태']){const th=document.createElement('th');th.textContent=label;head.append(th);}
      const body=t.createTBody();for(const r of rows){const tr=body.insertRow();for(const value of [r.name,r.studentNumber,r.email,reason?r.reason:r.link?(r.link.account_sync_status==='CONNECTED'?'계정 연결 완료 · 기존 계정 유지':'기존 계정 · 연결 재확인 필요'):'신규 연결'])tr.insertCell().textContent=value||'';}
      box.append(t);return box;
    };
    const lock=value=>{busy=value;scan.disabled=value;run.disabled=value||!plan?.eligible.length;if(recover)recover.disabled=value;};
    if(recover)recover.addEventListener('click',async()=>{
      if(busy)return;lock(true);message.textContent='기존 반영의 실제 저장 결과를 확인합니다. 새 자료는 전송하지 않습니다.';
      try{const r=await recoverLatest(api,p=>{message.textContent=`기존 반영 완료 확인 ${p.done+1}/${p.total}회 · Google 처리 완료를 기다리고 있습니다.`;});
        message.textContent=`기존 반영 완료 확인: ${r.studentCount}명 · 버전 ${r.revision} · 새로 반영하지 않았습니다.`;
        if(window.Portal)try{await window.Portal.load();}catch{message.textContent+=' · 목록을 새로고침해주세요.';}
      }catch(e){message.textContent=e.message;}finally{lock(false);}
    });
    scan.addEventListener('click',async()=>{
      if(busy)return;plan=null;lock(true);summary.replaceChildren();message.textContent='기존 DB 학생을 확인합니다…';
      try{plan=await collect(api,(n,total)=>{message.textContent=`DB 학생 확인 ${n}/${total}명`;});
        summary.append(table('연결·반영 대상',plan.eligible),table('확인 보류',plan.held,true));
        message.textContent=`전체 ${plan.total}명 · 연결·반영 대상 ${plan.eligible.length}명 · 보류 ${plan.held.length}명`;
      }catch(e){message.textContent=e.message;}finally{lock(false);}
    });
    run.addEventListener('click',async()=>{
      if(busy||!plan)return;lock(true);
      const prevent=event=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',prevent);
      try{const r=await execute(plan,api,p=>{
        const labels={recheck:'대상 재확인',connect:'이메일 계정 연결',review:'기존 승인 마일리지 반영 준비',publish:'홈페이지 반영',confirm:'홈페이지 저장 완료 확인'};
        message.textContent=p.phase==='confirm'?`${labels[p.phase]} ${p.done+1}/${p.total}회 · Google 처리 완료를 기다리고 있습니다. 전체 반영을 다시 누르지 마세요.`:`${labels[p.phase]} ${p.done}/${p.total}명 · 완료될 때까지 이 화면을 유지해주세요.`;
      });message.textContent=`완료: 대상 ${r.connected}명 연결 · 홈페이지 전체 ${r.published}명 반영 · 보류 ${r.held.length}명 · 반영 이력 #${r.historyId} · 버전 ${r.revision}`;
        plan=null;if(window.Portal)try{await window.Portal.load();}catch{message.textContent+=' · 아래 목록은 새로고침 후 확인해주세요.';}
      }catch(e){message.textContent=e.message+' · 점수 원장과 장학금 지급내역은 변경하지 않았습니다.';plan=null;}
      finally{window.removeEventListener('beforeunload',prevent);lock(false);}
    });
  }
  return {buildPlan,collect,execute,confirmPublication,recoverLatest,mount};
});
