/* Student-only mileage view. Session tokens stay in memory. */
window.MileagePortal=(()=>{
  let session='';const $=s=>document.querySelector(s),e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>v===null||v===undefined?'확인 중':`${Number(v).toLocaleString('ko-KR')}원`;
  function message(value,error=false){const p=$('#mileage-message');p.textContent=value;p.classList.toggle('is-error',error);}
  async function post(data){
    const endpoint=window.getBenefitsApiEndpoint?.();if(!endpoint||endpoint.includes('PASTE_'))throw Error('마일리지 조회 서비스를 준비 중입니다.');
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(data),signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw Error('조회 서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.');
    const r=await response.json();if(r.result!=='success'){
      if(r.code==='session_expired')reset();
      throw Error(['invalid_code','session_expired','invalid_request','request_limited'].includes(r.code)?r.message:'마일리지 조회 서비스를 준비 중입니다. 잠시 후 다시 시도해주세요.');
    }return r;
  }
  async function submit(event,fn){event.preventDefault();const button=event.currentTarget.querySelector('[type=submit]');button.disabled=true;
    try{await fn(event.currentTarget);}catch(error){message(error.name==='TimeoutError'?'처리 시간이 초과됐습니다. 다시 시도해주세요.':error.message,true);}finally{button.disabled=false;}}
  function reset(){session='';$('#mileage-dashboard').hidden=true;$('#mileage-auth').hidden=false;$('#mileage-code-form').hidden=true;
    $('#mileage-dashboard-body').innerHTML='';$('#mileage-student-name').textContent='';$('#mileage-updated').textContent='';$('#mileage-email-form').reset();$('#mileage-code-form').reset();message('');}
  function render(r){
    const m=r.mileage,s=r.scholarship,pending=r.mileageStatus==='PENDING';
    if(!pending&&(!m||!s||!Array.isArray(m.entries)))throw Error('조회 자료를 확인하지 못했습니다.');
    $('#mileage-auth').hidden=true;$('#mileage-dashboard').hidden=false;
    $('#mileage-student-name').textContent=`${r.student.name}님의 마일리지`;
    if(pending){
      $('#mileage-updated').textContent='계정 연결 완료';
      $('#mileage-dashboard-body').innerHTML='<div class="mileage-warning" role="status"><h3>마일리지 확인·반영 대기 중</h3><p>계정 연결이 완료되어 정상적으로 접속했습니다. 담당자가 과목 이수·활동 참여 내역을 확인한 뒤 마일리지를 반영할 예정입니다.</p><p>확인이 끝나면 누적 점수와 장학금 내역이 표시됩니다. 나중에 ‘반영 내역 다시 확인’을 눌러 확인해주세요.</p></div>';
      message('계정 연결과 이메일 인증이 완료됐습니다.');return;
    }
    $('#mileage-updated').textContent=`마지막 반영: ${new Date(r.publishedAt).toLocaleString('ko-KR')} · 담당자가 반영한 시점의 자료입니다.`;
    const stat=(title,value)=>`<div class="mileage-stat"><span>${e(title)}</span><strong>${e(value)}</strong></div>`;
    const review={UNDER_REVIEW:'자격 심사 전·확인 중',ELIGIBLE:'현재 자료 기준 자격 확인 완료',NOT_ELIGIBLE:'현재 자료 기준 요건 미충족'}[s.reviewStatus]||'확인 중';
    const paymentStatus=s.paymentRecordStatus;
    const paidLabel=paymentStatus==='UNREGISTERED'?'미등록':money(s.paid);
    const warning=paymentStatus==='UNREGISTERED'?'지급내역이 아직 DB에 등록되지 않았습니다. 기지급액과 추가 예상액은 등록 후 안내됩니다.':paymentStatus==='UNVERIFIED'?'지급 여부 확인이 필요한 기록이 있습니다. 표시된 기지급액은 DB에 지급 완료로 등록된 금액이며 추가 예상액은 확인 후 안내됩니다.':'과거 지급내역을 확인 중입니다. 기지급액과 추가 예상액은 담당자 확인 후 안내됩니다.';
    const levels={BASIC:'초급',INTERMEDIATE:'중급',ADVANCED:'고급'};
    $('#mileage-dashboard-body').innerHTML=`<div class="mileage-stats">${stat('누적 마일리지',`${Number(m.total).toLocaleString('ko-KR')}점`)}
      ${stat('점수 기준 예상 장학금',money(s.pointEstimate))}${stat('기지급 장학금',paidLabel)}${stat('승인 후 지급 대기',money(s.pending))}
      ${stat('추가 예상 장학금',s.capReached?'지급 한도 도달':money(s.additionalEstimate))}${stat('학생당 누적 지급 한도',money(s.lifetimeCap))}</div>
      <p class="mileage-guidance">${e(review)} · 예상액은 지급 확정액이 아닙니다. 장학금 지급 후에도 마일리지는 유지됩니다.</p>
      ${!s.paymentHistoryConfirmed||s.unverifiedCount?`<p class="mileage-warning">${e(warning)}</p>`:''}
      <div class="mileage-completions"><h3>프로그램 이수정보</h3><p>${r.completions.length?r.completions.map(c=>`${e(levels[c.level]||c.level)} 이수${c.date?' · '+e(c.date):''}`).join(' / '):'확정된 프로그램 이수정보가 없습니다.'}</p></div>
      <h3>마일리지 적립·정정 내역</h3><div class="mileage-history"><table><thead><tr><th>활동일</th><th>과목·활동</th><th>점수</th><th>내역</th></tr></thead>
      <tbody>${m.entries.length?m.entries.map(x=>`<tr><td>${e(x.date)}</td><td>${e(x.title)}</td><td class="mileage-points">${x.points>0?'+':''}${e(x.points)}점</td>
        <td>${x.kind==='REVERSAL'?'취소·정정':x.cancelled?'취소된 적립':'적립'}</td></tr>`).join(''):'<tr><td colspan="4">승인된 마일리지 내역이 없습니다.</td></tr>'}</tbody></table></div>`;
    message('본인 인증이 완료됐습니다.');
  }
  function init(){if(!$('#mileage-service-panel'))return;
    $('#mileage-email-form').addEventListener('submit',event=>submit(event,async form=>{
      await post({action:'sendMileageCode',email:form.elements.email.value.trim()});$('#mileage-code-form').hidden=false;
      message('연결된 이메일인 경우 인증번호가 발송됐습니다. 이메일을 확인해주세요.');$('#mileage-code').focus();
    }));
    $('#mileage-code-form').addEventListener('submit',event=>submit(event,async form=>{
      const r=await post({action:'verifyMileageCode',email:$('#mileage-email').value.trim(),code:form.elements.code.value.trim()});session=r.session_token;form.reset();render(r);
    }));
    $('#mileage-request-form').addEventListener('submit',event=>submit(event,async form=>{
      const b=Object.fromEntries(new FormData(form));const r=await post({action:'requestMileageLink',...b});message(r.message);form.reset();
    }));
    $('#mileage-logout').addEventListener('click',reset);
    $('#mileage-refresh').addEventListener('click',async()=>{try{render(await post({action:'getMileage',session_token:session}));}catch(error){message(error.message,true);}});
    $('#mileage-change-email').addEventListener('click',reset);
    if(['127.0.0.1','localhost'].includes(location.hostname)&&new URLSearchParams(location.search).get('preview')==='1'){
      $('#mileage-preview').hidden=false;$('#mileage-preview').addEventListener('click',()=>render({student:{name:'미리보기 학생'},publishedAt:new Date().toISOString(),
        completions:[{level:'INTERMEDIATE',date:'2026-08-31'}],mileage:{total:150,earned:150,adjustment:0,entries:[
          {date:'2026-08-31',title:'중급 과목 이수',points:100,kind:'EARNED'},
          {date:'2026-09-15',title:'기업탐방·현장견학',points:30,kind:'EARNED'},
          {date:'2026-10-20',title:'특강·세미나 참석',points:20,kind:'EARNED'}]},
        scholarship:{pointEstimate:1500000,paid:1200000,pending:0,additionalEstimate:300000,paymentHistoryConfirmed:true,unverifiedCount:0,reviewStatus:'UNDER_REVIEW',capReached:false,lifetimeCap:1500000}}));
    }
  }
  document.addEventListener('DOMContentLoaded',init);return {render,reset};
})();
