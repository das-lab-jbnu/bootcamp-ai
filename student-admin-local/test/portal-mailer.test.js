const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {signedPacket}=require('../src/portal');
const source=fs.readFileSync(path.join(__dirname,'../../google-apps-script-portal-mailer/Code.gs'),'utf8'),secret='c'.repeat(64),sender='defenseai01@jbnu.ac.kr';
function fixture(){
  const props=new Map([['PORTAL_MAIL_SECRET',secret],['PORTAL_MAIL_PUBLIC_URL','https://example.com/support/']]),sent=[];let account=sender,quota=100,fail=false,postSendFail=false;
  const context={console:{log(){}},Date,JSON,Math,Number,
    Session:{getEffectiveUser:()=>({getEmail:()=>account})},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)||null,getProperties:()=>Object.fromEntries(props),setProperty(k,v){if(postSendFail&&JSON.parse(v).status==='SENT')throw Error('write failed');props.set(k,v);}})},
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
    MailApp:{getRemainingDailyQuota:()=>quota,sendEmail(m){sent.push(m);if(fail)throw Error('uncertain transport');}},
    Utilities:{getUuid:()=>crypto.randomUUID(),Charset:{UTF_8:'utf8'},DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(_,s)=>[...crypto.createHash('sha256').update(s).digest()],computeHmacSha256Signature:(s,k)=>[...crypto.createHmac('sha256',k).update(s).digest()]}};
  vm.createContext(context);vm.runInContext(source,context);
  const send=(type='RECEIVED',id=crypto.randomUUID(),email='student@example.com')=>{const data={requestId:id,eventId:id+':'+type,type,email};return {data,packet:signedPacket('sendPortalLinkNotice',data,secret)};};
  return {props,sent,context,send,handle:p=>JSON.parse(JSON.stringify(context.pmHandle_(p))),setAccount:v=>account=v,setQuota:v=>quota=v,setFail:v=>fail=v,setPostSendFail:v=>postSendFail=v};
}
test('only the business account sends the three fixed templates; approval distinguishes mileage publication',()=>{
  const s=fixture();assert.equal(s.handle(signedPacket('portalMailPing',{},secret)).sender,sender);assert.equal(s.sent.length,0);
  for(const kind of ['RECEIVED','APPROVED','REJECTED'])assert.equal(s.handle(s.send(kind).packet).delivery,'SENT');
  assert.equal(s.sent.length,3);assert.ok(s.sent.every(m=>m.replyTo===sender&&m.to==='student@example.com'));
  assert.match(s.sent[1].body,/마일리지 반영은 별개/);assert.match(s.sent[2].body,/다시 신청/);
  assert.ok(!JSON.stringify(Object.fromEntries(s.props)).includes('student@example.com'));
  s.setAccount('other@example.com');assert.throws(()=>s.handle(s.send().packet),/wrong_sender/);
});
test('tampered, expired, unsigned and multiple-recipient mail packets never send',()=>{
  const s=fixture(),{data,packet}=s.send();
  for(const bad of [{...packet,signature:''},{...packet,payload:packet.payload+' '},signedPacket('sendPortalLinkNotice',data,secret,Date.now()-600001),s.send('RECEIVED',crypto.randomUUID(),'one@example.com,two@example.com').packet,s.send('OTHER').packet])assert.throws(()=>s.handle(bad));
  assert.equal(s.sent.length,0);
});
test('new HTTP nonces for the same event do not duplicate mail; changed identity conflicts',()=>{
  const s=fixture(),{data,packet}=s.send();assert.equal(s.handle(packet).delivery,'SENT');
  assert.equal(s.handle(signedPacket('sendPortalLinkNotice',data,secret)).delivery,'ALREADY_SENT');assert.equal(s.sent.length,1);
  assert.throws(()=>s.handle(signedPacket('sendPortalLinkNotice',{...data,email:'other@example.com'},secret)),/event_conflict/);
});
test('quota exhaustion is safely retryable, but uncertain sends and failed sent markers require review',()=>{
  const s=fixture(),{packet}=s.send();s.setQuota(0);assert.equal(s.handle(packet).delivery,'RETRY');assert.equal(s.sent.length,0);
  s.setQuota(100);s.setFail(true);assert.equal(s.handle(packet).delivery,'REVIEW_REQUIRED');assert.equal(s.handle(packet).delivery,'REVIEW_REQUIRED');assert.equal(s.sent.length,1);
  const t=fixture(),next=t.send();t.setPostSendFail(true);assert.equal(t.handle(next.packet).delivery,'REVIEW_REQUIRED');assert.equal(t.handle(next.packet).delivery,'REVIEW_REQUIRED');assert.equal(t.sent.length,1);
});
test('full durable deduplication ledger stops delivery without dropping prior receipts',()=>{
  const s=fixture();for(let i=0;i<2000;i++)s.props.set('mail_event_'+i,'{}');
  const result=s.handle(s.send().packet);assert.equal(result.code,'ledger_full');assert.equal(s.sent.length,0);assert.equal(s.props.size,2002);
});
