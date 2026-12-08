(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ListTools=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const fields={mileage:'마일리지',amount:'예상 장학금',paid:'기지급 장학금',pending:'지급 대기액',additionalEstimate:'추가 예상액'};
  const aliases={'마일리지':'mileage','점수':'mileage','예상장학금':'amount','장학금':'amount','기지급':'paid','기지급장학금':'paid','지급완료':'paid','지급대기':'pending','추가예상':'additionalEstimate','추가예상액':'additionalEstimate'};
  const error=message=>Object.assign(new Error(message),{statusCode:400});
  function assertResponse(data){
    if(data?.listQueryVersion!==1)throw error('실행 중인 관리앱 서버가 이전 버전입니다. 관리앱 실행 창에서 Ctrl+C로 종료한 뒤 start-admin.cmd를 다시 실행하고, 브라우저를 새로고침해주세요. 현재 필터·정렬은 적용되지 않았습니다.');
    return data;
  }
  function numeric(v){
    const text=String(v??'').replace(/[,\s]/g,'');
    const match=text.match(/^(-?\d+(?:\.\d+)?)(백만원|만원|천원|원|점)?$/);
    if(!match)throw error('숫자와 단위를 확인해주세요. 예: 150점, 120만원, 1,200,000원');
    const value=Number(match[1])*({'백만원':1000000,'만원':10000,'천원':1000}[match[2]]||1);
    if(!Number.isFinite(value)||Math.abs(value)>100000000000)throw error('검색 숫자의 범위를 확인해주세요.');return value;
  }
  function searchRule(search,field='all'){
    const text=String(search||'').trim();if(!text)return null;
    let value=text,key=fields[field]?field:null;
    const prefix=text.replace(/\s/g,'').match(/^(기지급장학금|예상장학금|마일리지|지급완료|기지급|지급대기|추가예상액|추가예상|장학금|점수)[:：]?(.+)$/);
    if(field==='all'&&!key&&prefix&&/^(?:>=|<=|>|<|=)?-?\d/.test(prefix[2])){key=aliases[prefix[1]];value=prefix[2];}
    if(field==='all'&&!key&&/^[-\d,.\s]+점(?:이상|이하|초과|미만)?$/.test(text)){key='mileage';value=text;}
    if(field==='all'&&!key&&/^[-\d,.\s]+(?:만원|원)(?:이상|이하|초과|미만)?$/.test(text)){key='money';value=text;}
    if(!key)return {text,field};
    const match=value.trim().match(/^(>=|<=|>|<|=)?\s*(.+?)\s*(이상|이하|초과|미만)?$/);
    const op=match[1]||({'이상':'>=','이하':'<=','초과':'>','미만':'<'}[match[3]])||'=';
    return {field:key,op,value:numeric(match[2])};
  }
  function compare(v,op,n){if(v===null||v===undefined||v==='')return false;const value=Number(v);return op==='>='?value>=n:op==='<='?value<=n:op==='>'?value>n:op==='<'?value<n:value===n;}
  function query(raw={}){
    const metric=fields[raw.metric]?raw.metric:'mileage',sort=[...Object.keys(fields),'name','student_number'].includes(raw.sort)?raw.sort:'name';
    const min=String(raw.min??'').trim()?numeric(raw.min):null,max=String(raw.max??'').trim()?numeric(raw.max):null;
    if(min!==null&&max!==null&&min>max)throw error('최소값은 최대값보다 클 수 없습니다.');
    return {...raw,metric,sort,min,max,direction:raw.direction==='desc'?'desc':'asc',rule:searchRule(raw.search,raw.searchField||'all')};
  }
  function filterRows(rows,raw={}){
    const q=query(raw),moneyFields=Object.keys(fields).filter(k=>k!=='mileage');
    return rows.filter(row=>{
      if(q.min!==null&&!compare(row[q.metric],'>=',q.min)||q.max!==null&&!compare(row[q.metric],'<=',q.max))return false;
      const r=q.rule;if(!r)return true;
      if(r.value!==undefined)return (r.field==='money'?moneyFields:[r.field]).some(k=>compare(row[k],r.op,r.value));
      const keys=r.field&&r.field!=='all'?[r.field]:['name','student_number','email','institution_name','department_name','reviewLabel','accountLabel'];
      const texts=keys.map(k=>row[k]??'');
      if(r.field==='all')for(const key of Object.keys(fields))if(row[key]!==null&&row[key]!==undefined)texts.push(String(row[key]),Number(row[key]).toLocaleString('ko-KR'),fields[key]+row[key]);
      return texts.join(' ').toLowerCase().includes(r.text.toLowerCase());
    }).sort((a,b)=>{
      const av=a[q.sort],bv=b[q.sort],an=av===null||av===undefined,bn=bv===null||bv===undefined;
      if(an!==bn)return an?1:-1;
      const cmp=fields[q.sort]?Number(av)-Number(bv):String(av??'').localeCompare(String(bv??''),'ko',{numeric:true});
      return (cmp*(q.direction==='desc'?-1:1))||Number(a.id??a.student_id)-Number(b.id??b.student_id);
    });
  }
  function pageRows(rows,raw={}){const limit=[10,20,30,50,100].includes(Number(raw.limit))?Number(raw.limit):20,pages=Math.max(1,Math.ceil(rows.length/limit));
    const page=Math.min(pages,Math.max(1,parseInt(raw.page,10)||1));return {rows:rows.slice((page-1)*limit,page*limit),total:rows.length,page,limit,pages};}
  return {fields,numeric,searchRule,compare,query,filterRows,pageRows,assertResponse};
});
