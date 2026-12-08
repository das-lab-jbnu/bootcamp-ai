window.ListControls=(()=>{
  const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function mount(id,{fields=ListTools.fields,search=false}={}){
    const options=Object.entries(fields).map(([k,v])=>`<option value="${k}">${e(v)}</option>`).join('');
    document.getElementById(id).innerHTML=`${search?'<label class="list-search">통합 검색<input name="search" type="search" placeholder="성명·학번·이메일, 마일리지 150점 이상, 기지급 120만원"></label>':''}
      <label>검색 항목<select name="searchField"><option value="all">통합 검색</option><option value="name">성명</option><option value="student_number">학번</option><option value="email">이메일</option>${options}</select></label>
      <label>금액·점수 필터<select name="metric">${options}</select></label><label>최소값<input name="min" inputmode="decimal" placeholder="예: 100점"></label><label>최대값<input name="max" inputmode="decimal" placeholder="예: 150점"></label>
      <label>정렬 기준<select name="sort"><option value="name">성명</option><option value="student_number">학번</option>${options}</select></label><label>정렬 방향<select name="direction"><option value="asc">오름차순</option><option value="desc">내림차순</option></select></label>
      <label>페이지당<select name="limit"><option value="10">10명</option><option value="20" selected>20명</option><option value="50">50명</option><option value="100">100명</option></select></label><div class="button-row"><button type="button" data-list-apply class="button secondary">적용</button><button type="button" data-list-reset class="button secondary">초기화</button></div>`;
  }
  function values(id){return Object.fromEntries([...document.getElementById(id).querySelectorAll('[name]')].map(el=>[el.name,el.value]));}
  function reset(id){document.getElementById(id).querySelectorAll('input,select').forEach(el=>{if(el.tagName==='SELECT')el.selectedIndex=0;else el.value='';});}
  function pagination(data,attr){return `<button type="button" class="button secondary" ${attr}="1" ${data.page<=1?'disabled':''}>처음</button><button type="button" class="button secondary" ${attr}="${data.page-1}" ${data.page<=1?'disabled':''}>이전</button><span aria-live="polite">${data.page} / ${data.pages||Math.max(1,Math.ceil(data.total/data.limit))}페이지 · 총 ${data.total}명</span><button type="button" class="button secondary" ${attr}="${data.page+1}" ${data.page>=Math.max(1,Math.ceil(data.total/data.limit))?'disabled':''}>다음</button><button type="button" class="button secondary" ${attr}="${Math.max(1,Math.ceil(data.total/data.limit))}" ${data.page>=Math.max(1,Math.ceil(data.total/data.limit))?'disabled':''}>마지막</button>`;}
  return {mount,values,reset,pagination};
})();
