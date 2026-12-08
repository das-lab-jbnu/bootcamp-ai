const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../public/list-tools'),{financeQuery,financeExpressions}=require('../src/finance-query');
const rows=[{id:1,name:'가학생',mileage:150,amount:1500000,paid:1200000,additionalEstimate:300000},
  {id:2,name:'나학생',mileage:100,amount:1200000,paid:0,additionalEstimate:1200000},
  {id:3,name:'다학생',mileage:200,amount:1500000,paid:null,additionalEstimate:null}];
test('an old running server cannot silently return an unfiltered list to the new controls',()=>{
  assert.throws(()=>L.assertResponse({rows,limit:20}),/이전 버전/);
  const data={listQueryVersion:1,rows,limit:100};assert.equal(L.assertResponse(data),data);
});
test('point and Korean-money searches compare numeric totals, with explicit fields and units',()=>{
  assert.deepEqual(L.filterRows(rows,{search:'마일리지 150점 이상'}).map(r=>r.id),[1,3]);
  assert.deepEqual(L.filterRows(rows,{search:'기지급 120만원'}).map(r=>r.id),[1]);
  assert.deepEqual(L.filterRows(rows,{search:'1,200,000원',searchField:'paid'}).map(r=>r.id),[1]);
  assert.deepEqual(L.filterRows(rows,{search:'0원',searchField:'paid'}).map(r=>r.id),[2]);
  assert.equal(L.searchRule('장학금 신청').text,'장학금 신청');
  assert.equal(L.searchRule('120만원','name').text,'120만원');
});
test('ranges and ascending or descending sorts apply before pagination, with unknown amounts last',()=>{
  const filtered=L.filterRows(rows,{metric:'mileage',min:'100점',max:'200점',sort:'mileage',direction:'desc'});
  assert.deepEqual(filtered.map(r=>r.id),[3,1,2]);
  for(const direction of ['asc','desc'])assert.equal(L.filterRows(rows,{sort:'paid',direction}).at(-1).id,3);
  const many=Array.from({length:45},(_,id)=>({id,mileage:id}));
  const first=L.pageRows(L.filterRows(many,{sort:'mileage',direction:'desc'}),{limit:20});assert.equal(first.rows[0].id,44);assert.equal(first.pages,3);
  assert.equal(L.pageRows(many,{page:100,limit:20}).page,3);assert.equal(L.pageRows([],{page:99}).page,1);
  assert.throws(()=>L.query({min:200,max:100}),/최소값/);
});
test('SQL financial searches use parameter values and allowlisted sort expressions',()=>{
  const expressions=financeExpressions('PAID_SUM',{tiers:[{minimumMileage:100,amount:1200000},{minimumMileage:150,amount:1500000}],lifetimeCap:1500000});
  const result=financeQuery({search:'마일리지 >=150점',metric:'paid',min:'120만원',sort:'paid',direction:'desc'},expressions);
  assert.deepEqual(result.params,[1200000,150]);assert.equal(result.textSearch,'');assert.ok(result.orderBy.startsWith('(PAID_SUM) DESC'));
  const injection=financeQuery({sort:'paid; DROP TABLE students',direction:'desc;DROP'},expressions);assert.ok(!injection.orderBy.includes('DROP'));
  assert.ok(expressions.amount.indexOf('>= 150')<expressions.amount.indexOf('>= 100'));
});
