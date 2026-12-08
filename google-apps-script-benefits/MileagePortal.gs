/* Student mileage mirror. Keep MILEAGE_PORTAL_SECRET in Script Properties only. */
var MP_SHEETS_={accounts:['portal_id','email_key','account_json','connected_at'],profiles:['revision','portal_id','email_key','part','profile_json'],versions:['revision','generated_at','data_hash','student_count','activated_at'],
  requests:['request_id','status','request_json'],revocations:['portal_id'],receipts:['nonce','request_hash','result_json']};
function setupMileagePortal(){
  var props=PropertiesService.getScriptProperties();
  if(!/^[a-f0-9]{64}$/.test(props.getProperty('MILEAGE_PORTAL_SECRET')||''))throw new Error('MILEAGE_PORTAL_SECRET에 관리앱에서 생성한 연결키를 설정해주세요.');
  var id=props.getProperty('MILEAGE_PORTAL_SHEET_ID'),ss=id?SpreadsheetApp.openById(id):SpreadsheetApp.create('학생 마일리지 조회 자료(비공개)');
  if(!id)props.setProperty('MILEAGE_PORTAL_SHEET_ID',ss.getId());
  Object.keys(MP_SHEETS_).forEach(function(key){var s=ss.getSheetByName('portal_'+key)||ss.insertSheet('portal_'+key);
    s.getRange(1,1,1,MP_SHEETS_[key].length).setValues([MP_SHEETS_[key]]);});
  if(DriveApp.getFileById(ss.getId()).getSharingAccess()!==DriveApp.Access.PRIVATE)throw new Error('조회용 스프레드시트의 링크 공개를 해제해주세요.');
  console.log('마일리지 조회용 비공개 저장소 설정 완료. 기존 업무 시트는 변경하지 않았습니다.');
}
function mpSecret_(){var s=PropertiesService.getScriptProperties().getProperty('MILEAGE_PORTAL_SECRET');
  if(!/^[a-f0-9]{64}$/.test(s||''))throw new Error('portal_unavailable');return s;}
function mpHex_(bytes){return bytes.map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');}
function mpHash_(s){return mpHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8));}
function mpMac_(s){return mpHex_(Utilities.computeHmacSha256Signature(s,mpSecret_(),Utilities.Charset.UTF_8));}
function mpEqual_(a,b){a=String(a||'');b=String(b||'');var different=a.length^b.length;
  for(var i=0;i<64;i++)different|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return different===0;}
function mpStore_(){if(MP_STORE_CACHE_)return MP_STORE_CACHE_;var id=PropertiesService.getScriptProperties().getProperty('MILEAGE_PORTAL_SHEET_ID');
  if(!id)throw new Error('portal_unavailable');var ss=SpreadsheetApp.openById(id);
  if(DriveApp.getFileById(id).getSharingAccess()!==DriveApp.Access.PRIVATE)throw new Error('portal_unavailable');MP_STORE_CACHE_=ss;return ss;}
function mpSheet_(key){if(MP_SHEET_CACHE_[key])return MP_SHEET_CACHE_[key];var s=mpStore_().getSheetByName('portal_'+key);if(!s)throw new Error('portal_unavailable');MP_SHEET_CACHE_[key]=s;return s;}
function mpRows_(key){var s=mpSheet_(key);return s.getLastRow()>1?s.getRange(2,1,s.getLastRow()-1,MP_SHEETS_[key].length).getValues():[];}
function mpAppend_(key,rows){if(!rows.length)return;var s=mpSheet_(key),end=s.getLastRow()+rows.length;
  if(end>s.getMaxRows())s.insertRowsAfter(s.getMaxRows(),end-s.getMaxRows());
  s.getRange(s.getLastRow()+1,1,rows.length,MP_SHEETS_[key].length).setValues(rows);}
function mpEmail_(v){var s=String(v||'').trim().toLowerCase();if(s.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(s))throw new Error('invalid_request');return s;}
function mpId_(v){return /^[a-f0-9-]{36}$/.test(String(v||''));}
function mpRate_(key,limit,seconds){var cache=CacheService.getScriptCache(),value=Number(cache.get(key)||0);
  if(value>=limit)return false;cache.put(key,String(value+1),seconds);return true;}
var MP_STORE_CACHE_=null,MP_SHEET_CACHE_={};
function mpDispatch_(p){
  MP_STORE_CACHE_=null;MP_SHEET_CACHE_={};MP_NOTICE_IDS_=null;
  var action=String(p.action||'');
  try{
    if(action.indexOf('portal')===0)return mpSigned_(p);
    if(action==='sendMileageCode')return mpSendCode_(p.email);
    if(action==='verifyMileageCode')return mpVerifyCode_(p.email,p.code);
    if(action==='getMileage')return mpBySession_(p.session_token);
    if(action==='requestMileageLink')return mpRequestLink_(p);
    throw new Error('invalid_request');
  }catch(error){
    var code=String(error.message||'');
    if(['invalid_code','session_expired','invalid_request','request_limited','portal_unavailable'].indexOf(code)<0)code='portal_unavailable';
    var messages={invalid_code:'인증번호가 올바르지 않거나 만료되었습니다.',session_expired:'인증 시간이 만료됐습니다. 다시 인증해주세요.',
      invalid_request:'입력 내용을 확인해주세요.',request_limited:'요청이 많습니다. 잠시 후 다시 시도해주세요.',portal_unavailable:'마일리지 조회 서비스를 준비 중입니다. 잠시 후 다시 시도해주세요.'};
    return {result:'error',code:code,message:messages[code]};
  }
}
function mpSigned_(p){
  var timestamp=String(p.timestamp||''),nonce=String(p.nonce||''),action=String(p.action||''),payload=String(p.payload||'');
  if(!/^\d{13}$/.test(timestamp)||Math.abs(Date.now()-Number(timestamp))>300000||!mpId_(nonce)||payload.length>1600000
    ||!mpEqual_(p.signature,mpMac_(action+'\n'+timestamp+'\n'+nonce+'\n'+payload)))throw new Error('invalid_request');
  var lock=LockService.getScriptLock();lock.waitLock(15000);
  try{
    var requestHash=mpHash_(action+'\n'+payload),receipts=mpRows_('receipts');
    var old=receipts.filter(function(r){return r[0]===nonce;})[0];
    if(old){if(old[1]!==requestHash)throw new Error('invalid_request');if(action==='portalListRequests')return mpPendingRequests_();return JSON.parse(old[2]);}
    var data=JSON.parse(payload),result;
    if(action==='portalPing')result={result:'success',schemaVersion:1};
    else if(action==='portalConnectAccount')result=mpConnectAccount_(data);
    else if(action==='portalPublish')result=mpPublish_(data);
    else if(action==='portalListRequests')result=mpPendingRequests_();
    else if(action==='portalNotificationStatus')result=mpNoticeStatus_();
    else if(action==='portalRetryNotifications')result=mpNoticeRetry_();
    else if(action==='portalPublicationStatus'){
      if(!mpId_(data.revision))throw new Error('invalid_request');
      var version=mpRows_('versions').filter(function(r){return r[0]===data.revision;})[0];
      var activated=version&&(version[4]||PropertiesService.getScriptProperties().getProperty('MILEAGE_PORTAL_ACTIVE')===version[0]);
      result=activated?{result:'success',found:true,revision:version[0],dataHash:version[2],studentCount:Number(version[3])}:{result:'success',found:false};
      result.accountHealth=mpAccountHealth_();
    }
    else if(action==='portalRevoke'){
      if(!mpId_(data.portalId))throw new Error('invalid_request');
      if(!mpRows_('revocations').some(function(r){return r[0]===data.portalId;}))mpAppend_('revocations',[[data.portalId]]);
      var profileSheet=mpSheet_('profiles');
      for(var row=profileSheet.getLastRow();row>=2;row--)if(profileSheet.getRange(row,2).getValue()===data.portalId)profileSheet.deleteRow(row);
      var accountSheet=mpSheet_('accounts');
      for(var accountRow=accountSheet.getLastRow();accountRow>=2;accountRow--)if(accountSheet.getRange(accountRow,1).getValue()===data.portalId)accountSheet.deleteRow(accountRow);
      result={result:'success'};
    }else if(action==='portalResolveRequests'){
      if(!Array.isArray(data.resolutions)||data.resolutions.length>1000)throw new Error('invalid_request');
      var rows=mpRows_('requests'),sheet=mpSheet_('requests');
      data.resolutions.forEach(function(x){
        if(!mpId_(x.requestId)||['APPROVED','REJECTED'].indexOf(x.status)<0)throw new Error('invalid_request');
        var row=rows.filter(function(r){return r[0]===x.requestId;})[0];
        if(!row||row[1]!=='PENDING'&&row[1]!==x.status)throw new Error('invalid_request');
        var request=JSON.parse(row[2]);
        if(x.status==='APPROVED'){var account=mpAccount_(request.email);if(!account||account.account.name!==request.name)throw new Error('invalid_request');}
      });
      data.resolutions.forEach(function(x){rows.forEach(function(r,i){if(r[0]===x.requestId){sheet.getRange(i+2,2).setValue(x.status);mpNoticeTryQueue_(JSON.parse(r[2]),x.status);}});});
      result={result:'success'};
    }else throw new Error('invalid_request');
    mpAppend_('receipts',[[nonce,requestHash,JSON.stringify(action==='portalListRequests'?{result:'success'}:result)]]);return result;
  }finally{lock.releaseLock();}
}
function mpPendingRequests_(){return {result:'success',requests:mpRows_('requests').filter(function(r){return r[1]==='PENDING';}).map(function(r){return JSON.parse(r[2]);})};}
function mpAccountData_(row){var a=JSON.parse(row[2]);if(!a||a.portalId!==row[0]||!mpId_(a.portalId)||mpEmail_(a.email)!==a.email)throw new Error('portal_unavailable');return a;}
function mpConnectAccount_(data){
  if(!mpId_(data.portalId)||!data.name||String(data.name).length>150)throw new Error('invalid_request');
  var email=mpEmail_(data.email),key=mpMac_('email:'+email),rows=mpRows_('accounts'),index=-1;
  if(mpRows_('revocations').some(function(r){return r[0]===data.portalId;}))throw new Error('invalid_request');
  rows.forEach(function(r,i){
    var a=mpAccountData_(r);
    if(a.email===email&&a.portalId!==data.portalId||a.portalId===data.portalId&&a.email!==email)throw new Error('invalid_request');
    if(r[1]===key&&r[0]!==data.portalId)throw new Error('invalid_request');
    if(r[0]===data.portalId){if(index>=0)throw new Error('portal_unavailable');index=i;}
  });
  var connectedAt=index>=0?rows[index][3]:new Date().toISOString();
  var values=[data.portalId,key,JSON.stringify({portalId:data.portalId,email:email,name:String(data.name)}),connectedAt];
  if(index>=0)mpSheet_('accounts').getRange(index+2,1,1,4).setValues([values]);else mpAppend_('accounts',[values]);
  return {result:'success',portalId:data.portalId};
}
function mpAccount_(email,portalId){
  var key=mpMac_('email:'+email),rows=mpRows_('accounts').filter(function(r){var a=mpAccountData_(r);return r[1]===key||a.email===email;});
  if(!rows.length)return null;if(rows.length!==1)throw new Error('portal_unavailable');
  var a=JSON.parse(rows[0][2]);
  if(a.email!==email||portalId&&a.portalId!==portalId||mpRows_('revocations').some(function(r){return r[0]===a.portalId;}))return null;
  return {account:a,connectedAt:rows[0][3]};
}
function mpAccountResponse_(found){
  var a=found.account,published=mpProfile_(a.email,a.portalId);
  if(published){var response=mpResponse_(published);response.accountStatus='CONNECTED';response.mileageStatus='PUBLISHED';return response;}
  return {result:'success',accountStatus:'CONNECTED',mileageStatus:'PENDING',student:{name:a.name},
    mileage:null,scholarship:null,completions:null,publishedAt:null,
    message:'계정 연결이 완료됐습니다. 마일리지 내역은 담당자 확인·반영 대기 중입니다.'};
}
function mpValidateProfile_(p){
  if(!p||!mpId_(p.portalId)||!p.name||String(p.name).length>150||!Array.isArray(p.completions)||!p.mileage||!p.scholarship
    ||!Array.isArray(p.mileage.entries)||p.mileage.entries.length>10000)throw new Error('invalid_request');
  var email=mpEmail_(p.email),sum=0,ids={};
  var entries=p.mileage.entries.map(function(r){
    if(!r.id||ids[r.id]||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!r.title||String(r.title).length>250
      ||!Number.isFinite(r.points)||['EARNED','REVERSAL'].indexOf(r.kind)<0)throw new Error('invalid_request');
    ids[r.id]=true;sum+=r.points;return {id:String(r.id),date:r.date,title:String(r.title),points:r.points,kind:r.kind,cancelled:r.cancelled===true};
  });
  if(Math.abs(sum-p.mileage.total)>0.001||!Number.isFinite(p.mileage.earned)||!Number.isFinite(p.mileage.adjustment))throw new Error('invalid_request');
  var s=p.scholarship;
  if(s.lifetimeCap!==1500000||!Number.isFinite(s.pointEstimate)||s.pointEstimate<0||s.pointEstimate>1500000
    ||['UNDER_REVIEW','ELIGIBLE','NOT_ELIGIBLE'].indexOf(s.reviewStatus)<0)throw new Error('invalid_request');
  ['paid','pending','additionalEstimate'].forEach(function(k){if(s[k]!==null&&(!Number.isFinite(s[k])||s[k]<0))throw new Error('invalid_request');});
  var paymentStatus=s.paymentRecordStatus;
  if(paymentStatus!==undefined&&['RECORDED','UNVERIFIED','UNREGISTERED'].indexOf(paymentStatus)<0)throw new Error('invalid_request');
  if(paymentStatus==='RECORDED'&&(s.paymentHistoryConfirmed!==true||Number(s.unverifiedCount)!==0))throw new Error('invalid_request');
  if(paymentStatus==='UNVERIFIED'&&(Number(s.unverifiedCount)<1||s.additionalEstimate!==null))throw new Error('invalid_request');
  if(paymentStatus==='UNREGISTERED'&&(s.paid!==null||s.pending!==null||s.additionalEstimate!==null))throw new Error('invalid_request');
  if(!paymentStatus&&s.paymentHistoryConfirmed!==true&&(s.paid!==null||s.pending!==null||s.additionalEstimate!==null))throw new Error('invalid_request');
  if(s.additionalEstimate!==null&&(s.paid===null||s.pending===null||s.additionalEstimate!==Math.max(0,s.pointEstimate-s.paid-s.pending)))throw new Error('invalid_request');
  return {portalId:p.portalId,email:email,name:String(p.name),
    completions:p.completions.map(function(c){if(['BASIC','INTERMEDIATE','ADVANCED'].indexOf(c.level)<0||c.date!==null&&!/^\d{4}-\d{2}-\d{2}$/.test(c.date))throw new Error('invalid_request');return {level:c.level,date:c.date};}),
    mileage:{total:p.mileage.total,earned:p.mileage.earned,adjustment:p.mileage.adjustment,entries:entries},
    scholarship:{pointEstimate:s.pointEstimate,paid:s.paid,pending:s.pending,additionalEstimate:s.additionalEstimate,
      paymentRecordStatus:paymentStatus,paymentHistoryConfirmed:s.paymentHistoryConfirmed===true,unverifiedCount:Number(s.unverifiedCount)||0,
      reviewStatus:s.reviewStatus,capReached:s.capReached===true,lifetimeCap:1500000}};
}
function mpPublish_(data){
  if(data.schemaVersion!==1||!mpId_(data.revision)||!/^\d{4}-\d{2}-\d{2}T/.test(data.generatedAt)||!Array.isArray(data.students)||data.students.length>2000
    ||data.dataHash!==mpHash_(JSON.stringify({schemaVersion:1,students:data.students})))throw new Error('invalid_request');
  var versions=mpRows_('versions'),priorIndex=versions.findIndex(function(r){return r[0]===data.revision;}),prior=versions[priorIndex];
  if(prior){if(prior[2]!==data.dataHash)throw new Error('invalid_request');
    if(prior[4]||PropertiesService.getScriptProperties().getProperty('MILEAGE_PORTAL_ACTIVE')===data.revision)
      return {result:'success',revision:prior[0],dataHash:prior[2],studentCount:Number(prior[3])};}
  var seenIds={},seenEmails={},rows=[],revoked=mpRows_('revocations').map(function(r){return r[0];}),accounts={},accountEmails={},accountRows=mpRows_('accounts');
  accountRows.forEach(function(r){var a=mpAccountData_(r);if(accounts[a.portalId]||accountEmails[a.email])throw new Error('portal_unavailable');accounts[a.portalId]=a;accountEmails[a.email]=true;});
  data.students.forEach(function(raw){var p=mpValidateProfile_(raw),emailKey=mpMac_('email:'+p.email);
    var account=accounts[p.portalId];
    if(!account||account.portalId!==p.portalId||account.email!==p.email)throw new Error('invalid_request');
    if(seenIds[p.portalId]||seenEmails[emailKey]||revoked.indexOf(p.portalId)>=0)throw new Error('invalid_request');seenIds[p.portalId]=true;seenEmails[emailKey]=true;
    // 모든 조각은 일반 문자열로 저장합니다. 조각 경계가 수식 문자나 유니코드 쌍을 나누지 않게 합니다.
    var value=JSON.stringify(p),part=0;for(var i=0;i<value.length;){var end=Math.min(i+40000,value.length);
      if(end<value.length&&value.charCodeAt(end-1)>=0xd800&&value.charCodeAt(end-1)<=0xdbff)end--;
      rows.push([data.revision,p.portalId,emailKey,part++,'JSON:'+value.slice(i,end)]);i=end;}
  });
  // Refresh only derived indexes; approved identities and connection times are preserved.
  var lookupChanged=false;accountRows.forEach(function(r){var expected=mpMac_('email:'+mpAccountData_(r).email);if(r[1]!==expected){r[1]=expected;lookupChanged=true;}});
  if(lookupChanged&&accountRows.length)mpSheet_('accounts').getRange(2,1,accountRows.length,MP_SHEETS_.accounts.length).setValues(accountRows);
  var profiles=mpSheet_('profiles'),oldRows=mpRows_('profiles').filter(function(r){return r[0]===data.revision;});
  // 실패한 이전 시도의 같은 revision 행은 활성화되지 않은 상태에서 제거합니다.
  if(oldRows.length){for(var r=profiles.getLastRow();r>=2;r--)if(profiles.getRange(r,1).getValue()===data.revision)profiles.deleteRow(r);}
  mpAppend_('profiles',rows);SpreadsheetApp.flush();
  var stored=mpRows_('profiles').filter(function(r){return r[0]===data.revision;});
  if(stored.length!==rows.length)throw new Error('portal_unavailable');
  // 검증을 마친 새 자료에 대해서만 활성 버전을 한 번에 전환합니다.
  if(!prior)mpAppend_('versions',[[data.revision,data.generatedAt,data.dataHash,data.students.length,'']]);SpreadsheetApp.flush();
  PropertiesService.getScriptProperties().setProperty('MILEAGE_PORTAL_ACTIVE',data.revision);
  mpSheet_('versions').getRange(prior?priorIndex+2:mpSheet_('versions').getLastRow(),5).setValue(new Date().toISOString());
  return {result:'success',revision:data.revision,dataHash:data.dataHash,studentCount:data.students.length};
}
function mpProfile_(email,portalId){
  var revision=PropertiesService.getScriptProperties().getProperty('MILEAGE_PORTAL_ACTIVE');if(!revision)return null;
  var key=mpMac_('email:'+email),parts=mpRows_('profiles').filter(function(r){return r[0]===revision&&(r[2]===key||portalId&&r[1]===portalId);});
  if(!parts.length)return null;parts.sort(function(a,b){return Number(a[3])-Number(b[3]);});
  if(parts.some(function(r,i){return Number(r[3])!==i||r[1]!==parts[0][1];}))throw new Error('portal_unavailable');
  var p=JSON.parse(parts.map(function(r){if(String(r[4]).indexOf('JSON:')!==0)throw new Error('portal_unavailable');return r[4].slice(5);}).join(''));
  if(p.email!==email||portalId&&p.portalId!==portalId||mpRows_('revocations').some(function(r){return r[0]===p.portalId;}))return null;
  var version=mpRows_('versions').filter(function(r){return r[0]===revision;})[0];
  return {profile:p,publishedAt:version[1]};
}
function mpSendCode_(emailValue){
  var email=mpEmail_(emailValue),cache=CacheService.getScriptCache(),key=mpMac_('email:'+email);
  var standard={result:'success',message:'연결된 이메일인 경우 인증번호가 발송되었습니다.'};
  var lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    if(!mpRate_('mp_resend_'+key,1,60)||!mpRate_('mp_mail_global_'+Math.floor(Date.now()/60000),30,120))return standard;
    var found=mpAccount_(email);if(!found||MailApp.getRemainingDailyQuota()<1)return standard;
    var entropy=mpMac_('otp:'+Utilities.getUuid()+':'+Date.now()+':'+key),code=String(parseInt(entropy.slice(0,12),16)%1000000).padStart(6,'0');
    cache.put('mp_otp_'+key,JSON.stringify({hash:mpMac_('code:'+key+':'+code),portalId:found.account.portalId,attempts:0,expiresAt:Date.now()+600000}),600);
    MailApp.sendEmail({to:email,subject:'[전북대 방산 AI 부트캠프] 마일리지 조회 인증번호',
      body:'마일리지 조회 인증번호는 '+code+'입니다.\n10분 이내에 입력해주세요.\n본인이 요청하지 않았다면 이 메일을 무시해주세요.',name:'전북대 방산 AI 부트캠프'});
    return standard;
  }finally{lock.releaseLock();}
}
function mpVerifyCode_(emailValue,codeValue){
  var email=mpEmail_(emailValue),code=String(codeValue||''),cache=CacheService.getScriptCache(),key=mpMac_('email:'+email);
  var lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    var raw=cache.get('mp_otp_'+key),otp=raw?JSON.parse(raw):null;
    if(!/^\d{6}$/.test(code)||!otp||otp.expiresAt<Date.now()||otp.attempts>=5)throw new Error('invalid_code');
    if(!mpEqual_(otp.hash,mpMac_('code:'+key+':'+code))){otp.attempts++;if(otp.attempts>=5)cache.remove('mp_otp_'+key);
      else cache.put('mp_otp_'+key,JSON.stringify(otp),Math.max(1,Math.ceil((otp.expiresAt-Date.now())/1000)));throw new Error('invalid_code');}
    cache.remove('mp_otp_'+key);var found=mpAccount_(email,otp.portalId);if(!found)throw new Error('invalid_code');
    var token=mpMac_('session:'+Utilities.getUuid()+':'+Date.now()+':'+key);
    cache.put('mp_session_'+token,JSON.stringify({email:email,portalId:otp.portalId}),1800);
    var response=mpAccountResponse_(found);response.session_token=token;return response;
  }finally{lock.releaseLock();}
}
function mpResponse_(found){var p=found.profile;return {result:'success',student:{name:p.name},completions:p.completions,mileage:p.mileage,scholarship:p.scholarship,publishedAt:found.publishedAt};}
function mpBySession_(token){
  if(!/^[a-f0-9]{64}$/.test(String(token||'')))throw new Error('session_expired');
  var raw=CacheService.getScriptCache().get('mp_session_'+token);if(!raw)throw new Error('session_expired');
  var session=JSON.parse(raw),found=mpAccount_(session.email,session.portalId);if(!found)throw new Error('session_expired');return mpAccountResponse_(found);
}
function mpRequestLink_(p){
  var email=mpEmail_(p.email),institution=String(p.institution||'').trim(),number=String(p.studentNumber||'').trim(),name=String(p.name||'').trim();
  if(!institution||institution.length>200||!name||name.length>150||!number||number.length>50||/[\r\n\u0000-\u001f]/.test(institution+number+name))throw new Error('invalid_request');
  var lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    if(!mpRate_('mp_request_'+mpMac_(email+':'+number),1,600)||!mpRate_('mp_request_global_'+Math.floor(Date.now()/60000),30,120))
      return {result:'success',message:'신청이 접수됐습니다. 담당자의 본인 확인·승인 후 이메일 인증을 이용해주세요.'};
    var requests=mpRows_('requests');
    if(requests.filter(function(r){return r[1]==='PENDING';}).length>=1000)throw new Error('request_limited');
    var duplicate=requests.some(function(r){var x=JSON.parse(r[2]);return r[1]==='PENDING'&&x.email===email&&x.institution===institution&&x.studentNumber===number&&x.name===name;});
    if(!duplicate){var record={requestId:Utilities.getUuid(),institution:institution,studentNumber:number,name:name,email:email,requestedAt:new Date().toISOString()};
      mpAppend_('requests',[[record.requestId,'PENDING',JSON.stringify(record)]]);mpNoticeTryQueue_(record,'RECEIVED');}
    return {result:'success',message:'신청이 접수됐습니다. 담당자의 본인 확인·승인 후 이메일 인증을 이용해주세요.'};
  }finally{lock.releaseLock();}
}

// Signed status responses only: counts, no names, emails or connection secrets.
function mpAccountHealth_(){var rows=mpRows_('accounts'),mismatches=0,invalid=0;rows.forEach(function(r){try{var a=JSON.parse(r[2]);if(!a.email||a.portalId!==r[0]){invalid++;return;}if(mpMac_('email:'+mpEmail_(a.email))!==r[1])mismatches++;}catch(e){invalid++;}});return {accountCount:rows.length,lookupMismatches:mismatches,invalidRows:invalid};}
