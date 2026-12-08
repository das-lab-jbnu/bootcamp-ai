/* Student benefits: points remain accumulated; payments never consume points. */
window.Benefits = (() => {
  let current=null,mode=null,editingId=null,overviewPage=1;
  const selectedStudents=new Set();
  ListControls.mount('benefitListControls');
  let lastOverviewQuery='';
  const labels={PENDING:"승인 대기",APPROVED:"승인·지급 대기",PAID:"지급 완료",UNVERIFIED:"지급 여부 미확인",
    CANCELLED:"취소",FAILED:"지급 실패",REJECTED:"반려",REVERSED:"취소됨",UNDER_REVIEW:"확인 필요",
    ELIGIBLE:"자격 확인 완료",NOT_ELIGIBLE:"요건 미충족",CREDIT:"정규교과",NON_CREDIT:"비교과",UNKNOWN:"미확인",
    TUITION:"등록금성",LIVING:"생활비성",LEGACY:"기존 지급기록",LOCAL:"관리자 기록",LEGACY_APPLICATION:"기존 승인 신청"};
  const e=escapeHtml,n=number,label=value=>labels[value]||statusLabel(value);
  const money=value=>value===null||value===undefined?"확인 필요":`${n(value)}원`;
  const today=()=>{
    const p=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    return ["year","month","day"].map(t=>p.find(x=>x.type===t).value).join("-");
  };
  const field=(name,title,value="",type="text",extra="")=>`<label>${e(title)}<input name="${e(name)}" type="${type}" value="${e(value??"")}" ${extra}></label>`;
  const select=(name,title,options,value="")=>`<label>${e(title)}<select name="${e(name)}">${options.map(([v,t])=>`<option value="${e(v)}" ${String(value)===String(v)?"selected":""}>${e(t)}</option>`).join("")}</select></label>`;
  const terms=(name="semester",value="SPRING",unknown=false)=>select(name,"대상 학기",Object.entries(current?.semesters||{SPRING:"1학기",SUMMER:"여름계절",FALL:"2학기",WINTER:"겨울계절",UNKNOWN:"미확인"}).filter(([k])=>unknown||k!=="UNKNOWN"),value);
  const table=(rows,columns)=>rows.length?detailTable(rows,columns):'<p class="muted">등록된 내역이 없습니다.</p>';
  const button=(action,title,id="")=>`<button type="button" class="row-action" data-benefit-action="${action}" data-benefit-id="${id}">${e(title)}</button>`;
  const card=(title,value)=>`<div class="benefit-stat"><span>${e(title)}</span><strong>${e(value)}</strong></div>`;
  function setupMessage(ready) {
    return ready?"":'<div class="notice warning"><strong>DB 설정 필요</strong><span>관리자 계정으로 migrations/20261204_benefits.sql을 실행한 뒤 새로고침하세요. 기존 학생·점수·지급 데이터는 변경하지 않습니다. <a href="/api/benefits/migration">변경 SQL 받기</a></span></div>';
  }
  async function loadOverview(page=overviewPage) {
    overviewPage=page;
    const search=$("#benefitSearch").value.trim();
    const params=new URLSearchParams({...ListControls.values('benefitListControls'),search,page});
    const data=await api(`/api/benefits/students?${params}`);
    try{ListTools.assertResponse(data);}catch(error){$('#benefitSetup').innerHTML=`<div class="notice warning" role="alert"><strong>관리앱 서버 재시작 필요</strong><span>${e(error.message)}</span></div>`;throw error;}
    lastOverviewQuery=params.toString();overviewPage=data.page;
    if(!current)current={...data,student:{},ledger:[],courses:[],assessments:[],payments:[]};
    $("#benefitSetup").innerHTML=setupMessage(data.ready);
    $("#benefitOverview").innerHTML=`<p class="table-summary">${n(data.total)}명 · 예상액과 DB에 등록된 지급액을 구분합니다. 지급내역 미등록은 실제 미지급을 뜻하지 않습니다.</p><div class="button-row"><span id="benefitSelectedCount">${selectedStudents.size}명 선택</span><button type="button" class="button secondary" data-benefit-select-all>검색 결과 전체 선택</button><button type="button" class="button secondary" data-benefit-select-page>현재 페이지 선택</button><button class="button secondary" type="button" data-benefit-action="mileageBatch" ${!data.ready||selectedStudents.size>100?"disabled":""}>선택학생 일괄 적립</button><button class="text-button" type="button" data-benefit-clear>선택 해제</button></div>`+table(data.rows,[
      [(r)=>`<input type="checkbox" data-benefit-select="${r.id}" ${selectedStudents.has(Number(r.id))?"checked":""} aria-label="${e(r.name)} 선택">`,"선택",{html:true}],
      ["name","성명"],["student_number","학번"],[(r)=>`${n(r.mileage)}점`,"승인 누적점수"],[(r)=>money(r.amount),"점수 기준 예상액"],
      [(r)=>money(r.paid),"지급 완료"],[(r)=>money(r.pending),"지급 대기"],
      [(r)=>r.unverifiedCount?`${n(r.unverifiedCount)}건 미확인`:"확인된 기록 기준","지급 확인"],
      [(r)=>r.capReached?"한도 도달":money(r.additionalEstimate),"추가 산정액"],
      [(r)=>label(r.reviewStatus),"자격 심사"],[(r)=>`<button type="button" class="row-action" data-benefit-open="${r.id}">상세 관리</button>`,"관리",{html:true}]
    ]);
    $("#benefitPagination").innerHTML=ListControls.pagination(data,'data-benefit-page');
  }
  function renderStudent(data) {
    current=data;
    const s=data.summary;
    const reversed=new Set(data.ledger.filter(x=>x.status==="APPROVED"&&x.reverses_entry_id).map(x=>Number(x.reverses_entry_id)));
    const commands=data.ready?`<div class="button-row">${button("mileage","마일리지 등록")}${button("courses","이수과목 점수 반영")}${button("assessment","장학금 자격 심사")}${button("payment","지급내역 추가")}</div>`:"";
    const facts=`중·고급 프로그램 확정 ${data.completions.filter(x=>x.status==="COMPLETED"&&["INTERMEDIATE","ADVANCED"].includes(x.level_code)).length}건 / 중·고급 과목 이수 ${data.courses.filter(x=>x.status==="COMPLETED"&&["INTERMEDIATE","ADVANCED"].includes(x.level_code)).length}건. 최종 지급 자격은 증빙을 확인해 심사합니다.`;
    const ledgerRows=data.ledger.map(r=>({...r,entryKind:r.source_type==="REVERSAL"?"취소·전환":r.source_type==="MANUAL"?"수동 정정":"적립"}));
    $("#studentBenefitDetails").innerHTML=`<div class="benefit-heading"><div><h3>장학금·마일리지 관리</h3><p>마일리지 소진 없음 · 학생당 사업 전체 누적 지급한도 150만원 · 양성실적은 별도 산정하지 않습니다.</p></div>${commands}</div>
      ${setupMessage(data.ready)}
      <div class="benefit-stat-grid">${card("승인 누적 마일리지",`${n(s.mileage)}점`)}${card("승인 대기 점수",`${n(s.pendingPoints)}점`)}${card("점수 기준 예상액",money(s.amount))}
      ${card("지급 완료 누적액",money(s.paid))}${card("승인 후 지급 대기",money(s.pending))}${card("추가 산정액",s.capReached?"지급한도 도달":money(s.additionalEstimate))}</div>
      <div class="benefit-explanation"><strong>자격 심사: ${e(label(s.reviewStatus))}</strong><span>${e(facts)}</span><span>예상액은 지급 확정액이 아닙니다. 학기·연도가 바뀌어도 내부 누적 지급한도는 초기화하지 않습니다.</span></div>
      ${s.unverifiedCount?`<div class="notice warning"><strong>지급 여부 미확인 ${n(s.unverifiedCount)}건 · ${money(s.unverifiedAmount)}</strong><span>과거 지급기록을 확인해야 추가 지급액을 확정할 수 있습니다.</span></div>`:""}
      ${!data.payments.length?'<div class="notice warning"><strong>DB 지급내역 미등록</strong><span>0원 표시는 등록된 지급내역의 합계이며 실제 미지급 확인이 아닙니다. 기지급 장학금이 있으면 먼저 지급내역을 등록·확인해주세요.</span></div>':""}
      ${s.overCap?'<div class="notice warning"><strong>기존 지급·승인액이 내부 한도를 초과합니다.</strong><span>원본 지급기록을 대조해주세요. 추가 지급은 차단됩니다.</span></div>':""}
      ${data.coursePlan.legacy.length?'<div class="notice warning"><strong>중급 기본 100점 방식의 기존 내역이 있습니다.</strong><span>과목별 점수와 중복되지 않도록 ‘이수과목 점수 반영’에서 전환 전후 점수를 확인해주세요.</span></div>':""}
      <details class="benefit-block" open><summary>마일리지 적립·취소·정정 내역 (${data.ledger.length}건)</summary>${table(ledgerRows,[
        ["occurred_on","일자"],["entryKind","구분"],["description","내용"],["points","점수"],
        [(r)=>reversed.has(Number(r.id))?"취소 내역 연결됨":r.status==="APPROVED"?"승인":label(r.status),"상태"],
        ["evidence_reference","증빙"],["source_reference","원본 근거"],
        [(r)=>!data.ready?"":r.status==="PENDING"?button("approve","승인",r.id)+button("cancel","반려",r.id)
          :r.status==="APPROVED"&&!reversed.has(Number(r.id))&&r.source_type!=="REVERSAL"?button("cancel","적립 취소",r.id):"", "관리",{html:true}]
      ])}</details>
      <details class="benefit-block" open><summary>장학금 지급내역 (${data.payments.length}건)</summary>${table(data.payments,[
        ["title","지급명"],["reference_year","연도"],[(r)=>data.semesters[r.semester]||r.semester,"학기"],
        [(r)=>label(r.scholarship_type),"유형"],[(r)=>money(r.amount),"금액"],[(r)=>label(r.status),"상태"],
        ["paid_on","실제 지급일"],["payment_reference","지급 확인 근거"],[(r)=>label(r.origin),"원천"],
        [(r)=>r.origin==="LOCAL"&&r.status!=="PAID"&&data.ready?button("payment","확인·수정",r.id):"","관리",{html:true}]
      ])}</details>
      <details class="benefit-block"><summary>장학금 자격 심사 이력 (${data.assessments.length}건)</summary>${table(data.assessments,[
        ["assessed_on","기준일"],["reference_year","연도"],[(r)=>data.semesters[r.semester],"학기"],[(r)=>label(r.status),"심사 결과"],["evidence_reference","심사 근거"],["internal_note","메모"]
      ])}</details>
      <details class="benefit-block"><summary>과목별 운영학기·교과/비교과 구분</summary>${table(data.courses,[
        ["course_name","과목"],[(r)=>statusLabel(r.level_code),"단계"],[(r)=>statusLabel(r.status),"수강 상태"],
        [(r)=>r.reference_year||r.year||"미확인","연도"],[(r)=>data.semesters[r.semester]||"미확인","학기"],
        [(r)=>label(r.education_category||"UNKNOWN"),"구분"],[(r)=>data.ready?button("learning","이수정보",r.id)+button("category","운영정보",r.course_offering_id):"","관리",{html:true}]
      ])}</details>`;
  }
  function showForm(action,title,fields,extra="",id=null) {
    mode=action;editingId=id;$("#benefitForm").reset();$("#benefitDialogTitle").textContent=title;
    $("#benefitFormFields").innerHTML=fields;$("#benefitFormExtra").innerHTML=extra;
    $("#benefitFormMessage").textContent="";$("#benefitSave").disabled=false;
    $("#benefitDialog").showModal();
  }
  function open(action,id) {
    if(!current)return;
    const year=new Date().getFullYear();
    if(action==="mileage"||action==="mileageBatch") {
      if(action==="mileageBatch"&&!selectedStudents.size)return showToast("일괄 적립할 학생을 먼저 선택해주세요.");
      showForm(action,action==="mileageBatch"?`선택학생 ${selectedStudents.size}명 일괄 적립`:"마일리지 적립·정정",select("ruleCode","항목",[...current.rules.filter(r=>r.sourceType!=="ENROLLMENT").map(r=>[r.code,`${r.name} · ${r.points}점`]),["ADJUSTMENT","수동 정정(소진 아님)"]])
        +field("eventCode","활동 고유번호", "","text",'required maxlength="120" placeholder="예: 2026-기업탐방-01"')
        +field("description","활동명·정정 사유","","text",'required maxlength="500"')
        +field("occurredOn","발생일",today(),"date","required")+field("quantity","참여 횟수·건수",1,"number",'min="1" max="100" step="1"')
        +field("points","수동 정정점수(정정 선택 시)","","number",'min="-10000" max="10000" step="0.01"')
        +select("status","반영 상태",[["PENDING","승인 대기"],["APPROVED","증빙 확인 후 승인"]])
        +field("evidenceReference","증빙자료·담당자 확인 근거")+field("sourceReference","원본 파일·행 또는 출처")+field("note","메모"),
        '<p class="fine-print">같은 학생·활동 고유번호·항목은 한 번만 등록됩니다. 다른 날짜의 행사는 고유번호를 구분하세요. 장학금 지급으로 점수를 소진하지 않습니다.</p>');
    } else if(action==="courses") {
      const p=current.coursePlan;
      const needsReview=p.items.some(x=>x.issue)||(p.legacy.length&&!p.canReplace);
      showForm(action,"이수과목 점수 대조·반영",field("occurredOn","기존 기본점수 전환일",today(),"date","required"),
        (needsReview?`<p>현재 ${n(p.current)}점 · 과목 이수정보를 확인한 뒤 전환 예상점수를 계산합니다. 기존 점수는 유지됩니다.</p>`
          :`<p>현재 ${n(p.current)}점 → 과목별 전환 후 ${n(p.proposed)}점 (${p.delta>=0?"+":""}${n(p.delta)}점)</p>`)
        +table(p.items,[["course_name","이수과목"],[(r)=>statusLabel(r.level_code),"단계"],["occurredOn","이수일"],["points","점수"],[(r)=>r.issue||(r.existingId?"이미 반영됨":"신규 반영"),"대조 결과"]])
        +(p.legacy.length?`<div class="notice warning"><strong>기존 기본 100점 ${p.legacy.length}건을 취소 연결하고 과목별로 적립합니다.</strong><span>이수과목이 빠지지 않았는지 확인하세요. 중급 이상 이수과목이 2개 미만이면 전환하지 않습니다.</span></div><label class="benefit-check"><input type="checkbox" name="replaceLegacy" required> 기존 기본점수와 전체 이수과목을 대조했으며 과목별 방식으로 전환합니다.</label>`:""));
      if(p.items.some(x=>x.issue)||(!p.items.some(x=>!x.existingId)&&!p.legacy.length)||(p.legacy.length&&!p.canReplace))$("#benefitSave").disabled=true;
    } else if(action==="assessment") {
      const last=current.assessments[0]||{},checks=last.checks_json?JSON.parse(typeof last.checks_json==="string"?last.checks_json:JSON.stringify(last.checks_json)):{};
      showForm(action,"장학금 지급자격 심사",field("assessedOn","심사 기준일",today(),"date","required")
        +field("referenceYear","대상 연도",last.reference_year||year,"number",'min="2000" max="2100" required')+terms("semester",last.semester||"SPRING")
        +Object.entries(current.reviewChecks).map(([k,t])=>select(`check_${k}`,t,[["","확인 필요"],["YES","충족 확인"],["NO","미충족"]],checks[k]===true?"YES":checks[k]===false?"NO":"")).join("")
        +field("evidenceReference","이수증·활동증빙·학적 등 확인 근거",last.evidence_reference||"","text","required")+field("note","심사 메모"),
        '<p class="fine-print">모든 항목을 확인해야 지급 승인할 수 있습니다. 외부 담당자가 확인한 과거 자료는 해당 기준시점과 근거를 명시하세요. 점수·이수자료 변경 시 재심사가 필요합니다.</p>');
    } else if(action==="payment") {
      const row=current.payments.find(r=>r.origin==="LOCAL"&&Number(r.id)===Number(id))||{};
      const snap=typeof row.calculation_snapshot==="string"?JSON.parse(row.calculation_snapshot):row.calculation_snapshot||{};
      showForm(action,id?"장학금 지급내역 확인·수정":"장학금 지급내역 등록",
        field("recordCode","고유 지급번호",snap.recordCode||"","text",'required placeholder="예: 2026-1차-생활비"')
        +field("title","지급명",row.title||"","text","required")+field("referenceYear","대상 연도",row.reference_year||year,"number",'min="2000" max="2100" required')
        +terms("semester",row.semester||"UNKNOWN",true)+select("scholarshipType","장학금 구분",[["UNKNOWN","미확인"],["TUITION","등록금성"],["LIVING","생활비성"]],row.scholarship_type||"UNKNOWN")
        +field("amount","금액(원)",row.amount??"","number",'min="1" max="1500000" step="1" required')
        +select("status","지급 상태",[["UNVERIFIED","담당자 제공액 · 지급 여부 미확인"],["APPROVED","승인 후 지급 대기"],["PAID","실제 지급 완료 확인"],["FAILED","지급 실패"],["CANCELLED","취소"]],row.status||"UNVERIFIED")
        +field("paidOn","실제 지급일",String(row.paid_on||"").slice(0,10),"date")+field("paymentReference","이체·회계 지급 확인 근거",row.payment_reference||"")
        +field("sourceReference","담당자 원본 파일·행",row.source_reference||"")+field("note","확인·변경 사유",row.internal_note||""),
        '<label class="benefit-check"><input type="checkbox" name="historicalVerification"> 이미 지급한 과거 내역을 회계 증빙으로 확인해 기록합니다.</label><p class="fine-print">과거 지급 확인은 현재 점수 기준 예상액과 구분해 보존합니다. 신규 지급은 해당 학기 자격심사와 추가 산정액을 확인합니다. 지급 완료가 된 기록은 이 화면에서 변경하지 않습니다.</p>',id||null);
    } else if(action==="learning") {
      const row=current.courses.find(r=>Number(r.id)===Number(id));if(!row)return;
      showForm(action,"과목별 수강·이수정보 확인",select("status","수강 상태",[["APPLIED","신청"],["REGISTERED","등록"],["ONGOING","수강 중"],["COMPLETED","과목 이수 완료"],["NOT_COMPLETED","미이수"],["CANCELLED","취소"]],row.status)
        +select("levelCode","해당 과목 교육단계",[["","확인 필요"],["BASIC","초급"],["INTERMEDIATE","중급"],["ADVANCED","고급"]],row.level_code||"")
        +field("completedOn","과목 이수 완료일",String(row.completed_at||"").slice(0,10),"date")
        +field("evidenceReference","성적·수료명단 등 확인 근거",row.completion_reference||"","text","required"),
        `<p>${e(row.course_name)} · 이 학생의 해당 수강내역을 확인합니다. 이미 반영된 과목 점수가 있으면 먼저 적립을 취소한 뒤 수정하세요. 프로그램 이수완료를 자동으로 생성하지 않습니다.</p>`,id);
    } else if(action==="category") {
      const row=current.courses.find(r=>Number(r.course_offering_id)===Number(id));
      if(!row)return;
      showForm(action,"과목 운영학기·교과 구분",field("referenceYear","운영 연도",row.reference_year||row.year||year,"number",'min="2000" max="2100" required')
        +terms("semester",row.semester||"UNKNOWN",true)+select("educationCategory","교육 구분",[["UNKNOWN","미확인"],["CREDIT","정규교과"],["NON_CREDIT","비교과"]],row.education_category||"UNKNOWN")
        +field("evidenceReference","운영계획·확인 근거",row.evidence_reference||""),`<p>${e(row.course_name)}의 같은 운영회차를 수강한 학생에게 공통 적용됩니다.</p>`,id);
    } else if(action==="approve"||action==="cancel") {
      showForm(action,action==="approve"?"마일리지 승인":"마일리지 취소·반려",field("evidenceReference","확인·취소 근거","","text","required")
        +(action==="cancel"?field("reason","취소·반려 사유","","text","required")+field("occurredOn","정정일",today(),"date","required"):""),
        '<p class="fine-print">승인된 점수의 취소는 원본을 지우지 않고 반대 점수 내역을 연결해 남깁니다.</p>',id);
    }
  }
  async function refresh() {
    const data=await api(`/api/students/${current.student.id}`);
    renderStudentRelated(data);
    if(state.currentPage==="benefits")await loadOverview();
    if(state.currentPage==="students")await loadStudents();
  }
  async function save(event) {
    event.preventDefault();const b=Object.fromEntries(new FormData(event.currentTarget).entries());
    const id=current.student.id;let path,method="POST";
    if(mode==="mileage")path=`/api/students/${id}/mileage`;
    if(mode==="mileageBatch"){path="/api/benefits/mileage/batch";b.studentIds=[...selectedStudents];}
    if(mode==="courses"){path=`/api/students/${id}/course-mileage`;b.token=current.coursePlan.token;b.replaceLegacy=b.replaceLegacy==="on";}
    if(mode==="assessment"){
      path=`/api/students/${id}/benefit-assessments`;b.checks=Object.fromEntries(Object.keys(current.reviewChecks).map(k=>[k,b[`check_${k}`]==="YES"?true:b[`check_${k}`]==="NO"?false:null]));
    }
    if(mode==="payment"){
      path=`/api/students/${id}/scholarship-records${editingId?`/${editingId}`:""}`;method=editingId?"PUT":"POST";
      b.historicalVerification=b.historicalVerification==="on";
      if(b.status==="PAID"&&!window.confirm("실제 지급일·금액·회계 증빙을 확인한 지급 완료 내역으로 저장할까요? 마일리지는 차감하지 않습니다."))return;
    }
    if(mode==="category"){path=`/api/students/${id}/course-settings/${editingId}`;method="PUT";}
    if(mode==="learning"){path=`/api/students/${id}/learning-records/${editingId}`;method="PUT";}
    if(mode==="approve"||mode==="cancel")path=`/api/students/${id}/mileage/${editingId}/${mode}`;
    $("#benefitSave").disabled=true;$("#benefitFormMessage").textContent="";
    try {
      await api(path,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(b)});
      $("#benefitDialog").close();if(mode==="mileageBatch"){selectedStudents.clear();await loadOverview();}else await refresh();showToast("장학금·마일리지 내역을 반영했습니다.");
    } catch(error){$("#benefitFormMessage").textContent=error.message;}
    finally{$("#benefitSave").disabled=false;}
  }
  $("#benefitForm").addEventListener("submit",save);
  $("#benefitSearchForm").addEventListener("submit",event=>{event.preventDefault();selectedStudents.clear();loadOverview(1).catch(error=>showToast(error.message));});
  $('#benefitListControls').addEventListener('click',event=>{
    if(event.target.matches('[data-list-reset]'))ListControls.reset('benefitListControls');
    if(event.target.matches('[data-list-reset],[data-list-apply]')){selectedStudents.clear();loadOverview(1).catch(error=>showToast(error.message));}
  });
  document.addEventListener("click",event=>{
    const b=event.target.closest("button");if(!b||b.disabled)return;
    if(b.hasAttribute('data-benefit-select-all')){const params=new URLSearchParams(lastOverviewQuery);params.set('idsOnly','true');api(`/api/benefits/students?${params}`).then(data=>{ListTools.assertResponse(data);selectedStudents.clear();data.ids.forEach(id=>selectedStudents.add(Number(id)));return loadOverview();}).catch(error=>showToast(error.message));}
    if(b.hasAttribute('data-benefit-select-page')){document.querySelectorAll('[data-benefit-select]').forEach(input=>selectedStudents.add(Number(input.dataset.benefitSelect)));loadOverview().catch(error=>showToast(error.message));}
    if(b.hasAttribute("data-benefit-close"))$("#benefitDialog").close();
    if(b.hasAttribute("data-benefit-clear")){selectedStudents.clear();loadOverview().catch(error=>showToast(error.message));}
    if(b.dataset.benefitAction)open(b.dataset.benefitAction,b.dataset.benefitId);
    if(b.dataset.benefitOpen)openStudent(b.dataset.benefitOpen).catch(error=>showToast(error.message));
    if(b.dataset.benefitPage)loadOverview(Number(b.dataset.benefitPage)).catch(error=>showToast(error.message));
  });
  document.addEventListener("change",event=>{
    const id=Number(event.target.dataset.benefitSelect);if(!id)return;
    if(event.target.checked)selectedStudents.add(id);else selectedStudents.delete(id);
    if($("#benefitSelectedCount"))$("#benefitSelectedCount").textContent=`${selectedStudents.size}명 선택${selectedStudents.size>100?' · 일괄 적립은 100명 이하로 선택':''}`;
    const batchButton=document.querySelector('[data-benefit-action="mileageBatch"]');if(batchButton)batchButton.disabled=selectedStudents.size>100;
  });
  return {loadOverview,renderStudent};
})();
