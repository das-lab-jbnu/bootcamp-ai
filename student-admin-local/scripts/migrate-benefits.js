const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");
require("dotenv").config({path:path.join(__dirname,"../.env")});

async function main() {
  if(!process.env.BENEFIT_MIGRATION_PASSWORD)throw new Error("apply-benefits.cmd에서 관리자 비밀번호를 입력해주세요.");
  if((process.env.DB_NAME||"bootcamp_student_management")!=="bootcamp_student_management")throw new Error("대상 DB 이름을 확인해주세요. 다른 DB에는 자동 적용하지 않습니다.");
  const db=await mysql.createConnection({host:process.env.DB_HOST||"localhost",port:Number(process.env.DB_PORT||3306),
    user:process.env.BENEFIT_MIGRATION_USER||"root",password:process.env.BENEFIT_MIGRATION_PASSWORD,
    database:"bootcamp_student_management",charset:"utf8mb4"});
  try {
    const sql=fs.readFileSync(path.join(__dirname,"../migrations/20261204_benefits.sql"),"utf8").replace(/^\s*--.*$/gm,"");
    for(const statement of sql.split(/;\s*(?:\r?\n|$)/).map(x=>x.trim()).filter(Boolean))await db.query(statement);
    const {schemaReady}=require("../src/benefits");
    if(!await schemaReady(db))throw new Error("추가 테이블 확인에 실패했습니다.");
    console.log("장학금·마일리지 DB 설정 완료. 기존 학생·이수·점수·지급 데이터는 변경하지 않았습니다.");
  } finally {await db.end();}
}
main().catch(error=>{console.error(`설정 실패: ${error.message}`);process.exitCode=1;});
