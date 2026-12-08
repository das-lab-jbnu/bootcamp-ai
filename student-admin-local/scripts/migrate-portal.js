const fs=require('fs'),path=require('path'),mysql=require('mysql2/promise');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
async function main(){
  if(!process.env.BENEFIT_MIGRATION_PASSWORD)throw Error('apply-portal.cmd를 실행해주세요.');
  if((process.env.DB_NAME||'bootcamp_student_management')!=='bootcamp_student_management')throw Error('대상 DB 이름이 다릅니다.');
  const db=await mysql.createConnection({host:process.env.DB_HOST||'127.0.0.1',port:Number(process.env.DB_PORT||3306),database:'bootcamp_student_management',
    user:process.env.BENEFIT_MIGRATION_USER||'root',password:process.env.BENEFIT_MIGRATION_PASSWORD,charset:'utf8mb4'});
  try{for(const s of fs.readFileSync(path.join(__dirname,'../migrations/20261204_portal.sql'),'utf8').split(/;\s*(?:\n|$)/).map(s=>s.trim()).filter(Boolean))await db.query(s);
    const [columns]=await db.execute("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='student_portal_links'");
    const names=new Set(columns.map(row=>row.COLUMN_NAME));
    if(!names.has('mileage_history_confirmed'))await db.query('ALTER TABLE student_portal_links ADD COLUMN mileage_history_confirmed BOOLEAN NOT NULL DEFAULT FALSE');
    if(!names.has('account_sync_status'))await db.query("ALTER TABLE student_portal_links ADD COLUMN account_sync_status VARCHAR(12) NOT NULL DEFAULT 'PENDING'");
    // 초기 설치본의 반영 결과 확인 대기 상태도 지원합니다.
    const [[check]]=await db.execute("SELECT CHECK_CLAUSE FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_NAME='chk_portal_publication_status'");
    if(check&&!check.CHECK_CLAUSE.includes('UNKNOWN'))await db.query("ALTER TABLE student_portal_publications DROP CHECK chk_portal_publication_status, ADD CONSTRAINT chk_portal_publication_status CHECK(status IN ('SENDING','COMPLETED','FAILED','UNKNOWN'))");
    console.log('홈페이지 연동 DB 설정 완료. 기존 학생·점수·장학금 데이터는 변경하지 않았습니다.');}
  finally{await db.end();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
