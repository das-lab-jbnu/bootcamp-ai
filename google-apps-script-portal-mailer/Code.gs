/* Deploy this standalone project as defenseai01@jbnu.ac.kr. No student DB or Drive access. */
var PM_SENDER_='defenseai01@jbnu.ac.kr';
function doPost(e){
  var result;
  try{result=pmHandle_(JSON.parse(e&&e.postData&&e.postData.contents||'{}'));}
  catch(error){result={result:'error',code:'rejected'};}
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}
function doGet(){return ContentService.createTextOutput('메일 발송 전용 서비스').setMimeType(ContentService.MimeType.TEXT);}
function pmHex_(bytes){return bytes.map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');}
function pmHash_(s){return pmHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8));}
function pmMac_(s,key){return pmHex_(Utilities.computeHmacSha256Signature(s,key,Utilities.Charset.UTF_8));}
function pmEqual_(a,b){a=String(a||'');b=String(b||'');var n=a.length^b.length;for(var i=0;i<64;i++)n|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return n===0;}
function pmIdentity_(){if(Session.getEffectiveUser().getEmail().toLowerCase()!==PM_SENDER_)throw Error('wrong_sender');}
function pmConfig_(){
  var p=PropertiesService.getScriptProperties(),key=p.getProperty('PORTAL_MAIL_SECRET'),url=p.getProperty('PORTAL_MAIL_PUBLIC_URL');
  if(!/^[a-f0-9]{64}$/.test(key||'')||!/^https:\/\/[^\s?#]+\/$/.test(url||''))throw Error('not_configured');
  pmIdentity_();return {props:p,key:key,url:url};
}
function createPortalMailSecret(){pmIdentity_();var p=PropertiesService.getScriptProperties();if(!p.getProperty('PORTAL_MAIL_SECRET'))p.setProperty('PORTAL_MAIL_SECRET',pmHash_(Utilities.getUuid()+Utilities.getUuid()+Utilities.getUuid()));console.log('발송용 연결키를 스크립트 속성에 준비했습니다. 기존 마일리지 연결키와 별개입니다.');}
function setupPortalMailer(){var c=pmConfig_();MailApp.getRemainingDailyQuota();console.log('발신 설정 확인 완료: '+PM_SENDER_+' / 메일은 발송하지 않았습니다.');return {sender:PM_SENDER_,ready:true};}
function pmHandle_(p){
  var c=pmConfig_(),action=String(p.action||''),timestamp=String(p.timestamp||''),nonce=String(p.nonce||''),payload=String(p.payload||'');
  if(['portalMailPing','sendPortalLinkNotice'].indexOf(action)<0||!/^\d{13}$/.test(timestamp)||Math.abs(Date.now()-Number(timestamp))>300000
    ||!/^[a-f0-9-]{36}$/.test(nonce)||payload.length>2000||!pmEqual_(p.signature,pmMac_(action+'\n'+timestamp+'\n'+nonce+'\n'+payload,c.key)))throw Error('rejected');
  if(action==='portalMailPing')return {result:'success',sender:PM_SENDER_};
  var d=JSON.parse(payload),email=String(d.email||'').trim().toLowerCase(),kind=String(d.type||''),requestId=String(d.requestId||'');
  if(!/^[a-f0-9-]{36}$/.test(requestId)||['RECEIVED','APPROVED','REJECTED'].indexOf(kind)<0||d.eventId!==requestId+':'+kind
    ||email.length>254||!/^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(email))throw Error('rejected');
  var lock=LockService.getScriptLock();lock.waitLock(15000);
  try{
    var property='mail_event_'+d.eventId,hash=pmHash_(JSON.stringify({requestId:requestId,type:kind,email:email})),prior=c.props.getProperty(property);
    if(prior){var old=JSON.parse(prior);if(old.hash!==hash)throw Error('event_conflict');return {result:'success',delivery:old.status==='SENT'?'ALREADY_SENT':'REVIEW_REQUIRED',sender:PM_SENDER_};}
    // Never delete deduplication records automatically: a full ledger pauses delivery for archiving.
    if(Object.keys(c.props.getProperties()).filter(function(k){return k.indexOf('mail_event_')===0;}).length>=2000)
      return {result:'success',delivery:'RETRY',code:'ledger_full',sender:PM_SENDER_};
    if(MailApp.getRemainingDailyQuota()<1)return {result:'success',delivery:'RETRY',code:'quota',sender:PM_SENDER_};
    var record={hash:hash,status:'SENDING',at:new Date().toISOString()};
    c.props.setProperty(property,JSON.stringify(record)); // Persist before the irreversible send.
    var content=pmContent_(kind,c.url,requestId);
    try{
      MailApp.sendEmail({to:email,name:'전북대 방산 AI 부트캠프',replyTo:PM_SENDER_,subject:content.subject,body:content.body});
      record.status='SENT';c.props.setProperty(property,JSON.stringify(record));
      return {result:'success',delivery:'SENT',sender:PM_SENDER_};
    }catch(error){
      // A send error can occur after Google accepted the message. Do not resend blindly.
      record.status='UNKNOWN';try{c.props.setProperty(property,JSON.stringify(record));}catch(ignored){}
      return {result:'success',delivery:'REVIEW_REQUIRED',sender:PM_SENDER_};
    }
  }finally{lock.releaseLock();}
}
function pmContent_(kind,url,id){
  var titles={RECEIVED:'계정 연결 신청 접수',APPROVED:'계정 연결 완료',REJECTED:'계정 연결 신청 반려'};
  var messages={
    RECEIVED:'계정 연결 신청이 접수되었습니다.\n담당자가 신청 정보와 본인 여부를 확인한 뒤 승인 또는 반려 결과를 이메일로 안내합니다.\n승인 전에는 마일리지 조회가 제한될 수 있습니다.',
    APPROVED:'계정 연결이 완료되었습니다.\n홈페이지의 내 마일리지에서 신청한 이메일로 인증하여 조회해주세요.\n계정 연결과 마일리지 반영은 별개입니다. 내역이 아직 보이지 않으면 담당자의 확인·반영을 기다려주세요.',
    REJECTED:'제출한 정보로 본인 확인 또는 계정 연결을 완료하기 어려워 신청이 반려되었습니다.\n대학·학번·성명·이메일을 확인하여 다시 신청하거나 사업단으로 문의해주세요.'
  };
  return {subject:'[전북대 방산 AI 부트캠프] '+titles[kind],body:messages[kind]+'\n\n홈페이지: '+url+'\n문의: '+PM_SENDER_+'\n접수번호: '+id+'\n\n본인이 신청하지 않았다면 사업단으로 알려주세요.'};
}
