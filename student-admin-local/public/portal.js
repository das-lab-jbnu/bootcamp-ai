/* Homepage publication is derived from the student DB; no duplicate financial approval. */
window.Portal=(()=>{
  const $=s=>document.querySelector(s),e=escapeHtml,selected=new Set();
  const labels={CONNECTABLE:'연결 가능',ACCOUNT_RETRY:'계정 연결 재확인',CHANGED:'반영 필요',SYNCED:'반영 완료',EMAIL_REVIEW:'이메일 확인 필요',BLOCKED:'조회 차단'};
  const money=v=>v===null||v===undefined?'미등록·확인 필요':number(v)+'원';
  let current=null,preview=null,pageNumber=1,historyPage=1,query={},filtered=[],timer=null;
  ListControls.mount('portalListControls',{search:true});
  const controls=$('#portalListControls'),advanced=document.createElement('details'),advancedBody=document.createElement('div');
  advanced.id='portalAdvanced';advanced.innerHTML='<summary>정렬·금액·점수 상세 필터</summary>';advancedBody.className='list-controls';
  for(const name of ['searchField','metric','min','max','sort','direction','limit'])advancedBody.append(controls.querySelector(`[name="${name}"]`).closest('label'));
  advanced.append(advancedBody);controls.insertBefore(advanced,controls.querySelector('.button-row'));
  const post=(url,data={})=>api(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const run=async fn=>{try{await fn();}catch(error){showToast(error.message);}};
  const table=(rows,cols)=>rows.length?detailTable(rows,cols):'<p class="muted">해당하는 내역이 없습니다.</p>';
  const isBusy=()=>current?.job&&['QUEUED','RUNNING','CONFIRMING','WAITING_CONFIG'].includes(current.job.status);
  function updateSelection(){
    $('#portalSelectionCount').textContent=number(selected.size)+'명 선택';
    $('#portalSelectedPreviewButton').disabled=!selected.size||isBusy();
    $('#portalPreviewButton').disabled=!current?.summary.needsSync||isBusy();
    $('#portalSelectAll').disabled=!filtered.some(r=>r.canPublish)||isBusy();
    document.querySelectorAll('[data-portal-select]').forEach(input=>{input.checked=selected.has(Number(input.dataset.portalSelect));input.disabled=isBusy();});
  }
  function renderRows(){
    const stateFilter=$('#portalStateFilter').value;
    filtered=ListTools.filterRows(current.rows,query).filter(r=>stateFilter==='ALL'||stateFilter==='NEEDS_SYNC'&&r.canPublish&&r.state!=='SYNCED'||r.state===stateFilter);
    const page=ListTools.pageRows(filtered,{...query,page:pageNumber});pageNumber=page.page;
    $('#portalLinks').innerHTML=table(page.rows,[
      [r=>r.canPublish?`<input type="checkbox" class="portal-row-select" data-portal-select="${r.id}" aria-label="${e(r.name)} ${e(r.student_number)} 반영 선택">`:'','선택',{html:true}],
      [r=>`<strong>${e(r.name)}</strong><small>${e(r.student_number||'학번 미등록')}</small>`,'학생',{html:true}],['email','조회 이메일'],
      [r=>number(r.mileage)+'점','마일리지'],[r=>`<span>예상 ${money(r.amount)}</span><span>지급 ${r.paymentRecordStatus==='UNREGISTERED'?'미등록':money(r.paid)}</span><span>추가 ${money(r.additionalEstimate)}</span>`,'장학금 내역',{html:true}],
      [r=>`<span class="portal-state portal-state-${e(r.state.toLowerCase())}">${e(labels[r.state])}</span><small>${e(r.reason||r.changes.join(' · '))}</small>`,'반영 상태',{html:true}],
      [r=>r.last_published_at||'반영 전','마지막 반영'],[r=>`<button class="row-action" data-portal-detail="${r.id}">상세</button>${r.state==='EMAIL_REVIEW'?`<button class="row-action" data-portal-edit="${r.id}">이메일 확인</button>`:''}`,'관리',{html:true}]]);
    $('#portalListSummary').textContent=`검색 결과 ${number(page.total)}명 / DB 전체 ${number(current.rows.length)}명 · 점수·지급내역 수정은 학생관리 또는 장학금·마일리지에서 처리합니다.`;
    $('#portalLinksPagination').innerHTML=ListControls.pagination(page,'data-portal-page');updateSelection();
  }
  function renderJob(job){
    $('#portalJob').hidden=!job;
    if(!job)return;
    const states={QUEUED:'접수 완료',RUNNING:'처리 중',CONFIRMING:'저장 완료 확인 중',COMPLETED:'반영 완료',FAILED:'처리 중단',WAITING_CONFIG:'작업 재개 필요'};
    $('#portalJobMessage').textContent=`${states[job.status]||job.status} · ${job.message||''}`;
    $('#portalJobProgress').max=job.selectedCount||1;$('#portalJobProgress').value=job.status==='COMPLETED'?job.selectedCount:job.done||0;
    $('#portalResumeJob').hidden=job.status!=='WAITING_CONFIG';
  }
  function watchJob(job){
    clearTimeout(timer);renderJob(job);
    if(job&&['QUEUED','RUNNING','CONFIRMING'].includes(job.status))timer=setTimeout(()=>run(async()=>{
      const data=await api('/api/portal/sync/jobs');current.job=data.job;
      if(['COMPLETED','FAILED','WAITING_CONFIG'].includes(data.job?.status))await load();else{watchJob(data.job);updateSelection();}
    }),1500);
  }
  async function load(){
    clearTimeout(timer);let data;
    try{data=await api('/api/portal/sync');}catch(error){const stale=/404/.test(error.message);$('#portalStatus').textContent=stale?'새 관리앱 서버 적용 필요':'DB 자료를 불러오지 못했습니다. 안내 메시지를 확인해주세요.';$('#portalFlowNotice').hidden=!stale;$('#portalConnectionSettings').open=true;throw error;}
    if(data.flowVersion!==2)throw Error('관리앱 서버를 새 버전으로 재실행해주세요.');
    current=data;preview=null;$('#portalFlowNotice').hidden=true;
    const allowed=new Set(data.rows.filter(r=>r.canPublish).map(r=>r.id));for(const id of selected)if(!allowed.has(id))selected.delete(id);
    $('#portalStatus').textContent=data.configured?'홈페이지 연결 확인 완료 · DB 기준으로 관리':'연결 설정 필요';$('#portalEndpoint').value=data.endpoint||'https://script.google.com/macros/s/AKfycby-DKWk2UF_FKw10kzC_oUOMmijOQGpLloC_nyYHQRKyg_gos9TVTpz1CKMVfH3ZytQ/exec';
    if(!data.configured)$('#portalConnectionSettings').open=true;
    const s=data.summary;$('#portalSummary').innerHTML=[['DB 전체 학생',s.total],['계정 연결 완료',s.connected],['반영 필요',s.needsSync],['이메일 확인 필요',s.emailReview]].map(([title,value])=>`<div class="portal-summary-card"><span>${e(title)}</span><strong>${number(value)}명</strong></div>`).join('');
    $('#portalRequests').innerHTML=table(data.requests||[],[['name','성명'],['student_number','학번'],['institution','대학'],['email','신청 이메일'],[r=>r.matched_student_id?'DB 학생 대조됨':'기본정보 등록·대조 필요','DB 대조'],[r=>`<button class="row-action" data-portal-request="${e(r.request_id)}">본인 확인·연결</button><button class="row-action" data-portal-reject="${e(r.request_id)}">반려</button>`,'처리',{html:true}]]);
    $('#portalRequestCount').textContent=number((data.requests||[]).length)+'건';renderRows();watchJob(data.job);await loadHistory(historyPage);
  }
  async function loadMail(retry=false){
    const data=retry?await post('/api/portal/notifications/retry'):await api('/api/portal/notifications');
    $('#portalMailStatus').textContent=data.enabled?'사업단 안내메일 사용 중 · 최근 50건 · 발송 지연 시 자동 재시도합니다. 결과 확인 필요 건은 중복 방지를 위해 자동 재발송하지 않습니다.':'사업단 발송 설정 필요 · 아직 안내메일은 발송되지 않습니다.';
    const types={RECEIVED:'접수',APPROVED:'승인·연결 완료',REJECTED:'반려'},states={PENDING:'전송 대기',RETRY:'재시도 대기',SENT:'발송 완료',REVIEW:'결과 확인 필요',CANCELLED:'발송 취소'};
    $('#portalMailHistory').innerHTML=table(data.notifications||[],[['updatedAt','처리 시각'],['email','수신 이메일'],[r=>types[r.type]||r.type,'종류'],[r=>states[r.status]||r.status,'상태'],['attempts','시도 횟수'],['detail','안내']]);
  }
  $('#portalMailReload').addEventListener('click',()=>run(()=>loadMail()));
  $('#portalMailRetry').addEventListener('click',()=>run(()=>loadMail(true)));
  async function loadHistory(page=1){
    const data=await api(`/api/portal/publications?page=${page}&search=${encodeURIComponent($('#portalHistorySearch').value.trim())}`);historyPage=data.page;
    $('#portalHistory').innerHTML=table(data.rows,[['created_at','요청 시각'],['completed_at','완료 확인'],['student_count','전체 조회 인원'],[r=>({SENDING:'확인 중',UNKNOWN:'결과 확인 필요',COMPLETED:'반영 완료',FAILED:'반영 미완료'})[r.status]||r.status,'상태'],['result_message','안내'],[r=>`<button class="row-action" data-portal-history="${r.id}">당시 자료</button>${['SENDING','UNKNOWN'].includes(r.status)?`<button class="row-action" data-portal-check="${r.id}">결과 확인</button>`:''}`,'관리',{html:true}]]);
    $('#portalHistoryPagination').innerHTML=ListControls.pagination(data,'data-portal-history-page');
  }
  async function showPreview(ids){
    preview=await post('/api/portal/sync/preview',ids?{ids}:{});
    $('#portalPreview').innerHTML=`<p><strong>${number(preview.changedCount)}명</strong>의 변경사항을 반영합니다. 기존 반영 자료를 유지한 전체 조회 자료는 ${number(preview.totalCount)}명입니다.</p><p class="fine-print">점수와 지급 원장은 수정하지 않습니다. 변경 학생만 갱신하고 기존 조회 자료를 포함한 새 버전을 저장합니다.</p>`
      +table(preview.students,[['name','성명'],['studentNumber','학번'],['email','조회 이메일'],[r=>r.changes.join(' · ')||'현재 DB 자료 재반영','변경 내용'],[r=>r.previous?`${number(r.previous.mileage)} → ${number(r.current.mileage)}점`:`${number(r.current.mileage)}점`,'마일리지'],[r=>money(r.current.paid),'DB 기지급액'],[r=>money(r.current.additional),'추가 예상액']]);
    $('#portalPublish').disabled=!preview.changedCount||!current.configured;$('#portalPreviewDialog').showModal();
  }
  async function openLink(row,request){
    if($('#portalStudentDialog').open)$('#portalStudentDialog').close();
    const form=$('#portalLinkForm');form.reset();form.elements.requestId.value=request?.request_id||'';
    form.elements.studentId.innerHTML=row?`<option value="${row.id}">${e(row.name)} · ${e(row.student_number)}</option>`:'<option value="">학생을 검색해주세요</option>';
    form.elements.email.value=request?.email||row?.portal_email||row?.email||'';$('#portalLinkDialog').showModal();
  }
  $('#portalListControls').addEventListener('click',event=>run(async()=>{if(!event.target.matches('[data-list-apply],[data-list-reset]'))return;if(event.target.matches('[data-list-reset]'))ListControls.reset('portalListControls');query=ListControls.values('portalListControls');ListTools.query(query);selected.clear();pageNumber=1;renderRows();}));
  $('#portalStateFilter').addEventListener('change',()=>{pageNumber=1;selected.clear();renderRows();});
  $('#portalSelectAll').addEventListener('click',()=>{for(const r of filtered)if(r.canPublish)selected.add(r.id);renderRows();});
  $('#portalClearSelection').addEventListener('click',()=>{selected.clear();renderRows();});
  $('#portalLinks').addEventListener('change',event=>{if(!event.target.matches('[data-portal-select]'))return;const id=Number(event.target.dataset.portalSelect);if(event.target.checked)selected.add(id);else selected.delete(id);updateSelection();});
  $('#portalPreviewButton').addEventListener('click',()=>run(()=>showPreview()));$('#portalSelectedPreviewButton').addEventListener('click',()=>run(()=>showPreview([...selected])));
  $('#portalReload').addEventListener('click',()=>run(load));
  $('#portalPublish').addEventListener('click',()=>run(async()=>{if(!preview)return;$('#portalPublish').disabled=true;try{const job=await post('/api/portal/sync/jobs',{ids:preview.ids,token:preview.token});$('#portalPreviewDialog').close();selected.clear();current.job=job;watchJob(job);updateSelection();showToast('반영 작업을 접수했습니다. 완료 여부는 위 작업 상태에서 확인합니다.');}finally{$('#portalPublish').disabled=false;}}));
  $('#portalResumeJob').addEventListener('click',()=>run(async()=>{const job=await post('/api/portal/sync/jobs/resume');current.job=job;watchJob({...job,status:'RUNNING'});updateSelection();}));
  $('#portalRecover').addEventListener('click',()=>run(async()=>{if(current.job&&['QUEUED','RUNNING','CONFIRMING','WAITING_CONFIG'].includes(current.job.status)){const job=await post('/api/portal/sync/jobs/resume');watchJob({...job,status:'RUNNING'});return;}const history=await api('/api/portal/publications?page=1');const last=history.rows[0];if(!last)return showToast('반영 이력이 없습니다.');if(last.status==='COMPLETED'){showToast(`${number(last.student_count)}명 반영 완료가 확인됐습니다.`);return;}const r=await post(`/api/portal/publications/${last.id}/check`);showToast(r.completed?'기존 반영 완료를 확인했습니다. 새 자료는 전송하지 않았습니다.':'해당 버전의 완료가 확인되지 않았습니다.');await load();}));
  $('#portalManualLink').addEventListener('click',()=>run(()=>openLink()));
  $('#portalStudentSearchButton').addEventListener('click',()=>run(async()=>{const result=await api(`/api/students?search=${encodeURIComponent($('#portalStudentSearch').value.trim())}&limit=20`);$('#portalLinkForm').elements.studentId.innerHTML='<option value="">학생을 선택해주세요</option>'+result.rows.map(r=>`<option value="${r.id}" data-email="${e(r.email||'')}">${e(r.name)} · ${e(r.student_number||'학번 미등록')}</option>`).join('');}));
  $('#portalLinkForm').addEventListener('submit',event=>{event.preventDefault();run(async()=>{const form=event.currentTarget,b=Object.fromEntries(new FormData(form));b.studentId=Number(b.studentId);b.identityConfirmed=b.identityConfirmed==='on';b.paymentHistoryConfirmed=false;b.mileageHistoryConfirmed=false;const r=await post('/api/portal/links',b);$('#portalLinkDialog').close();await load();showToast(r.connected?'이메일 연결 완료. 변경사항 미리보기에서 DB 자료를 반영해주세요.':'연결 승인은 저장됐습니다. 계정 재연결이 필요합니다.');});});
  $('#portalRefreshRequests').addEventListener('click',()=>run(async()=>{await post('/api/portal/requests/refresh');await load();showToast('계정 연결 신청을 불러왔습니다.');}));
  $('#portalConnectionForm').addEventListener('submit',event=>{event.preventDefault();run(async()=>{await post('/api/portal/connection',{endpoint:$('#portalEndpoint').value,secret:$('#portalSecret').value});$('#portalSecret').value='';await load();showToast('홈페이지 연결을 확인했습니다.');});});
  $('#portalGenerate').addEventListener('click',()=>run(async()=>{$('#portalSecret').value=(await post('/api/portal/key')).secret;showToast('연결키를 생성했습니다. Apps Script의 MILEAGE_PORTAL_SECRET에도 같은 키를 설정해주세요.');}));
  $('#portalCopyKey').addEventListener('click',()=>run(async()=>{if(!$('#portalSecret').value)throw Error('복사할 연결키가 없습니다.');await navigator.clipboard.writeText($('#portalSecret').value);showToast('연결키를 복사했습니다.');}));
  $('#portalHistorySearchForm').addEventListener('submit',event=>{event.preventDefault();run(()=>loadHistory(1));});
  document.addEventListener('click',event=>{const b=event.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.portalClose)$(b.dataset.portalClose).close();
    if(b.dataset.portalPage){pageNumber=Number(b.dataset.portalPage);renderRows();}
    if(b.dataset.portalHistoryPage)run(()=>loadHistory(Number(b.dataset.portalHistoryPage)));
    if(b.dataset.portalEdit)run(()=>openLink(current.rows.find(r=>r.id===Number(b.dataset.portalEdit))));
    if(b.dataset.portalRequest)run(()=>{const request=current.requests.find(r=>r.request_id===b.dataset.portalRequest);return openLink(current.rows.find(r=>r.id===Number(request.matched_student_id)),request);});
    if(b.dataset.portalReject)run(async()=>{if(!confirm('이 신청을 반려할까요? 안내메일 사용 중이면 학생에게 반려 안내가 발송됩니다.'))return;const result=await post(`/api/portal/requests/${b.dataset.portalReject}/reject`);await load();showToast(result.resolutionSynced?'반려 결과를 홈페이지에 전달했습니다.':'반려는 저장됐습니다. 홈페이지 신청 불러오기로 결과 전달을 다시 시도해주세요.');});
    if(b.dataset.portalDetail){const row=current.rows.find(r=>r.id===Number(b.dataset.portalDetail));$('#portalStudentDetails').innerHTML=`<h3>${e(row.name)} · ${e(row.student_number)}</h3><p>${e(labels[row.state])} · ${e(row.reason||row.changes.join(' · '))}</p>`+table([{field:'성명',db:row.name,last:row.publishedValues?.name},{field:'DB 이메일 / 조회 이메일',db:row.db_email||'미등록',last:row.portal_email||'미연결'},{field:'마일리지',db:number(row.mileage)+'점',last:row.publishedValues?number(row.publishedValues.mileage)+'점':'반영 전'},{field:'기지급액',db:row.paymentRecordStatus==='UNREGISTERED'?'지급내역 미등록':money(row.paid),last:row.publishedValues?money(row.publishedValues.paid):'반영 전'},{field:'추가 예상액',db:money(row.additionalEstimate),last:row.publishedValues?money(row.publishedValues.additional):'반영 전'}],[['field','항목'],['db','현재 DB'],['last','마지막 반영·연결']])+`<div class="button-row"><button type="button" class="button secondary" data-portal-open-student="${row.id}">DB 학생정보·마일리지 관리</button><button type="button" class="button secondary" data-portal-edit="${row.id}">이메일 확인·연결</button>${row.accountStatus!=='UNLINKED'&&row.state!=='BLOCKED'?`<button class="button danger" data-portal-revoke="${row.id}">조회 차단</button>`:''}</div>`;$('#portalStudentDialog').showModal();}
    if(b.dataset.portalOpenStudent){$('#portalStudentDialog').close();run(()=>openStudent(Number(b.dataset.portalOpenStudent)));}
    if(b.dataset.portalRevoke)run(async()=>{if(!confirm('이 학생의 홈페이지 조회를 차단할까요?'))return;await post(`/api/portal/links/${b.dataset.portalRevoke}/revoke`);$('#portalStudentDialog').close();await load();});
    if(b.dataset.portalCheck)run(async()=>{const r=await post(`/api/portal/publications/${b.dataset.portalCheck}/check`);showToast(r.completed?'반영 완료를 확인했습니다.':'해당 버전의 반영이 확인되지 않았습니다.');await load();});
    if(b.dataset.portalHistory)run(async()=>{const data=await api('/api/portal/publications/'+b.dataset.portalHistory);$('#portalHistoryDetails').innerHTML=`<p>요청 시각 ${e(data.publication.created_at)} · 완료 확인 ${e(data.publication.completed_at||'대기')}</p>`+table(data.students,[['name','성명'],['student_number','학번'],[r=>number(r.mileage)+'점','반영 점수'],[r=>money(r.scholarship.paid),'당시 기지급액'],[r=>money(r.scholarship.additionalEstimate),'당시 추가 예상액'],[r=>`<details><summary>적립·정정 ${r.entries.length}건</summary>${table(r.entries,[['date','일자'],['title','활동'],['points','점수']])}</details>`,'당시 내역',{html:true}]]);$('#portalHistoryDialog').showModal();});
  });
  $('#portalHistoryClose').addEventListener('click',()=>$('#portalHistoryDialog').close());
  return {load};
})();
