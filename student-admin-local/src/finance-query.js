const ListTools=require('../public/list-tools');
function financeQuery(raw,expressions){
  const q=ListTools.query(raw),clauses=[],params=[];
  const numeric=(fields,op,value)=>{const known=fields.filter(k=>expressions[k]);if(!known.length)throw Object.assign(new Error('이 화면에서 지원하지 않는 금액 검색 항목입니다.'),{statusCode:400});
    clauses.push('('+known.map(k=>{params.push(value);return '('+expressions[k]+') '+op+' ?';}).join(' OR ')+')');};
  if(q.min!==null)numeric([q.metric],'>=',q.min);if(q.max!==null)numeric([q.metric],'<=',q.max);
  let textSearch=raw.search||'';
  if(q.rule?.value!==undefined){numeric(q.rule.field==='money'?['amount','paid','pending','additionalEstimate']:[q.rule.field],q.rule.op,q.rule.value);textSearch='';}
  else if(q.rule&&q.rule.field!=='all'){
    const value='%'+q.rule.text+'%';
    if(q.rule.field==='email')clauses.push('EXISTS (SELECT 1 FROM student_emails fe WHERE fe.student_id=s.id AND fe.email LIKE ?)');
    else if(['name','student_number'].includes(q.rule.field))clauses.push('s.'+q.rule.field+' LIKE ?');
    else throw Object.assign(new Error('검색 항목을 확인해주세요.'),{statusCode:400});params.push(value);textSearch='';
  }
  const sort=expressions[q.sort]?'('+expressions[q.sort]+')':q.sort==='student_number'?'s.student_number':'s.name';
  return {clauses,params,textSearch,orderBy:sort+' '+(q.direction==='desc'?'DESC':'ASC')+',s.name,s.student_number,s.id'};
}
function financeExpressions(paidSql,policy){
  const mileage="(SELECT COALESCE(SUM(fm.points),0) FROM mileage_ledger fm WHERE fm.student_id=s.id AND fm.status='APPROVED')";
  const tiers=[...policy.tiers].sort((a,b)=>b.minimumMileage-a.minimumMileage);
  const amount='CASE '+tiers.map(t=>`WHEN ${mileage} >= ${Number(t.minimumMileage)} THEN ${Math.min(Number(t.amount),Number(policy.lifetimeCap))}`).join(' ')+' ELSE 0 END';
  return {mileage,amount,paid:paidSql};
}
module.exports={financeQuery,financeExpressions};
