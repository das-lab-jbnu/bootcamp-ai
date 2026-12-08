/* Durable outbox in the existing private portal store. Only requests after activation are eligible. */
var MP_NOTICE_HEADERS_=['event_id','request_id','type','email','status','attempts','updated_at','detail'];
var MP_NOTICE_IDS_=null;
function mpNoticeEnabled_(){return PropertiesService.getScriptProperties().getProperty('PORTAL_MAIL_ENABLED')==='true';}
function mpNoticeSheet_(){var ss=mpStore_(),s=ss.getSheetByName('portal_notifications');if(!s)throw Error('notice_setup_required');return s;}
function mpNoticeRows_(){var s=mpNoticeSheet_();return s.getLastRow()<2?[]:s.getRange(2,1,s.getLastRow()-1,8).getValues();}
function mpNoticeEligible_(request){var start=PropertiesService.getScriptProperties().getProperty('PORTAL_MAIL_START_AT');return mpNoticeEnabled_()&&start&&Date.parse(request.requestedAt)>=Date.parse(start);}
function mpNoticeQueue_(request,type){
  if(!mpNoticeEligible_(request))return;
  var id=request.requestId+':'+type,s=mpNoticeSheet_();
  if(!MP_NOTICE_IDS_){MP_NOTICE_IDS_={};mpNoticeRows_().forEach(function(r){MP_NOTICE_IDS_[r[0]]=true;});}
  if(MP_NOTICE_IDS_[id])return;
  if(s.getLastRow()+1>s.getMaxRows())s.insertRowsAfter(s.getMaxRows(),100);
  s.getRange(s.getLastRow()+1,1,1,8).setValues([[id,request.requestId,type,request.email,'PENDING',0,new Date().toISOString(),'전송 대기']]);
  MP_NOTICE_IDS_[id]=true;
}
function mpNoticeTryQueue_(request,type){try{mpNoticeQueue_(request,type);}catch(error){console.warn('portal_notice_queue_failed');}}
function mpNoticeBackfill_(){
  if(!mpNoticeEnabled_())return;
  mpRows_('requests').forEach(function(r){var request=JSON.parse(r[2]);if(!mpNoticeEligible_(request))return;
    mpNoticeQueue_(request,'RECEIVED');
    if(r[1]==='REJECTED')mpNoticeQueue_(request,'REJECTED');
    if(r[1]==='APPROVED'&&mpAccount_(request.email))mpNoticeQueue_(request,'APPROVED');
  });
}
function mpNoticeRemote_(action,data){
  var props=PropertiesService.getScriptProperties(),endpoint=props.getProperty('PORTAL_MAIL_ENDPOINT'),secret=props.getProperty('PORTAL_MAIL_SECRET');
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint||'')||!/^[a-f0-9]{64}$/.test(secret||''))throw Error('notice_not_configured');
  var timestamp=String(Date.now()),nonce=Utilities.getUuid(),payload=JSON.stringify(data);
  var signature=mpHex_(Utilities.computeHmacSha256Signature(action+'\n'+timestamp+'\n'+nonce+'\n'+payload,secret,Utilities.Charset.UTF_8));
  var response=UrlFetchApp.fetch(endpoint,{method:'post',contentType:'text/plain;charset=utf-8',payload:JSON.stringify({action:action,timestamp:timestamp,nonce:nonce,payload:payload,signature:signature}),muteHttpExceptions:true,followRedirects:true});
  if(response.getResponseCode()!==200)throw Error('notice_transport_failed');
  var result=JSON.parse(response.getContentText());if(result.result!=='success'||result.sender!=='defenseai01@jbnu.ac.kr')throw Error('notice_rejected');return result;
}
function setupMileageNotifications(){
  MP_STORE_CACHE_=null;MP_SHEET_CACHE_={};MP_NOTICE_IDS_=null;
  var result=mpNoticeRemote_('portalMailPing',{}),props=PropertiesService.getScriptProperties(),lock=LockService.getScriptLock();lock.waitLock(15000);
  try{
    var ss=mpStore_(),s=ss.getSheetByName('portal_notifications');
    if(!s){s=ss.insertSheet('portal_notifications');s.getRange(1,1,1,8).setValues([MP_NOTICE_HEADERS_]);}
    else if(s.getRange(1,1,1,8).getValues()[0].join('|')!==MP_NOTICE_HEADERS_.join('|'))throw Error('notice_headers_mismatch');
    if(!props.getProperty('PORTAL_MAIL_START_AT'))props.setProperty('PORTAL_MAIL_START_AT',new Date().toISOString());
    if(!ScriptApp.getProjectTriggers().some(function(t){return t.getHandlerFunction()==='processMileageNotifications';}))
      ScriptApp.newTrigger('processMileageNotifications').timeBased().everyMinutes(5).create();
    props.setProperty('PORTAL_MAIL_ENABLED','true');
    console.log('계정 연결 안내메일 설정 완료: '+result.sender+' / 기존 신청에는 소급 발송하지 않습니다.');
    return {sender:result.sender,enabled:true};
  }finally{lock.releaseLock();}
}
function processMileageNotifications(){
  MP_STORE_CACHE_=null;MP_SHEET_CACHE_={};MP_NOTICE_IDS_=null;if(!mpNoticeEnabled_())return;
  var lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
  try{return mpNoticeProcess_(10);}finally{lock.releaseLock();}
}
function mpNoticeProcess_(limit){
  if(!mpNoticeEnabled_())return mpNoticeStatus_();
  mpNoticeBackfill_();var s=mpNoticeSheet_(),rows=mpNoticeRows_(),processed=0;
  rows.forEach(function(r,i){
    var attempts=Number(r[5])||0;
    if(processed>=limit||['PENDING','RETRY'].indexOf(r[4])<0||attempts>=8)return;
    if(r[4]==='RETRY'&&Date.now()-Date.parse(r[6])<Math.min(3600000,60000*Math.pow(2,attempts)))return;
    // Approval notices require a live account, independently of mileage publication.
    if(r[2]==='APPROVED'&&!mpAccount_(r[3])){r[4]='CANCELLED';r[7]='계정 연결 상태 변경으로 발송 취소';}
    else{
      processed++;r[5]=attempts+1;
      try{
        var result=mpNoticeRemote_('sendPortalLinkNotice',{eventId:r[0],requestId:r[1],type:r[2],email:r[3]});
        if(['SENT','ALREADY_SENT'].indexOf(result.delivery)>=0){r[4]='SENT';r[7]='사업단 계정 발송 완료';}
        else if(result.delivery==='REVIEW_REQUIRED'){r[4]='REVIEW';r[7]='발송 결과 확인 필요 · 자동 재발송 중단';}
        else{r[4]='RETRY';r[7]=result.code==='ledger_full'?'발송 기록 보관 용량 점검 필요':'발송 한도·설정 확인 후 재시도';}
      }catch(error){r[4]='RETRY';r[7]='메일 서비스 응답 확인 필요';}
    }
    if(r[4]==='RETRY'&&Number(r[5])>=8)r[7]='자동 재시도 8회 중단 · 설정 점검 후 수동 재시도';
    r[6]=new Date().toISOString();s.getRange(i+2,1,1,8).setValues([r]);
  });return mpNoticeStatus_();
}
function mpNoticeStatus_(){
  var enabled=mpNoticeEnabled_(),props=PropertiesService.getScriptProperties(),rows=enabled?mpNoticeRows_():[],counts={};
  rows.forEach(function(r){counts[r[4]]=(counts[r[4]]||0)+1;});
  return {result:'success',enabled:enabled,sender:'defenseai01@jbnu.ac.kr',startedAt:props.getProperty('PORTAL_MAIL_START_AT'),counts:counts,
    notifications:rows.slice(-50).reverse().map(function(r){return {eventId:r[0],requestId:r[1],type:r[2],email:r[3],status:r[4],attempts:Number(r[5]),updatedAt:r[6],detail:r[7]};})};
}
function mpNoticeRetry_(){
  if(!mpNoticeEnabled_())return mpNoticeStatus_();
  var s=mpNoticeSheet_();mpNoticeRows_().forEach(function(r,i){if(r[4]==='RETRY'){r[4]='PENDING';r[5]=0;s.getRange(i+2,1,1,8).setValues([r]);}});
  return mpNoticeProcess_(5);
}
