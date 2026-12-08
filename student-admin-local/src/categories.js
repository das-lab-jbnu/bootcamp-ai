const CATEGORY_DEFINITIONS = [
  ["BASIC", "학생 기본정보"],
  ["APPLICATION", "신청·접수"],
  ["LEARNING", "교육·수강"],
  ["COMPLETION", "이수·이수증"],
  ["ACTIVITY", "활동·행사"],
  ["BENEFIT", "장학금·마일리지"],
  ["AI_SERVICE", "AI 서비스"],
  ["DOCUMENT", "동의·제출서류"],
  ["OUTCOME", "진로·성과"],
  ["OTHER", "기타"]
];

const CATEGORY_CODES = new Set(CATEGORY_DEFINITIONS.map(([code]) => code));
const CATEGORY_LABELS = Object.fromEntries(CATEGORY_DEFINITIONS);
const CATEGORY_SHORT_CODES = {
  BASIC: "B", APPLICATION: "A", LEARNING: "L", COMPLETION: "C", ACTIVITY: "T",
  BENEFIT: "F", AI_SERVICE: "I", DOCUMENT: "D", OUTCOME: "O", OTHER: "X"
};
const CATEGORY_FROM_SHORT_CODE = Object.fromEntries(
  Object.entries(CATEGORY_SHORT_CODES).map(([code, shortCode]) => [shortCode, code])
);

const EXACT_ALIASES = new Map([
  ["studentbasic", "BASIC"], ["basic", "BASIC"], ["학생기본정보", "BASIC"], ["기본정보", "BASIC"],
  ["programapplication", "APPLICATION"], ["contestteam", "APPLICATION"],
  ["contestmember", "APPLICATION"], ["contestindividual", "APPLICATION"],
  ["application", "APPLICATION"], ["신청접수", "APPLICATION"], ["프로그램신청", "APPLICATION"],
  ["enrollment", "LEARNING"], ["learning", "LEARNING"], ["교육수강", "LEARNING"], ["수강과목", "LEARNING"],
  ["completion", "COMPLETION"], ["certificate", "COMPLETION"], ["이수이수증", "COMPLETION"],
  ["activity", "ACTIVITY"], ["활동행사", "ACTIVITY"],
  ["mileage", "BENEFIT"], ["scholarship", "BENEFIT"], ["benefit", "BENEFIT"],
  ["장학금마일리지", "BENEFIT"],
  ["aiservice", "AI_SERVICE"], ["ai서비스", "AI_SERVICE"],
  ["document", "DOCUMENT"], ["동의제출서류", "DOCUMENT"],
  ["outcome", "OUTCOME"], ["careeroutcomes", "OUTCOME"], ["진로성과", "OUTCOME"],
  ["operations", "OTHER"], ["other", "OTHER"], ["기타", "OTHER"]
]);

function normalizedCategoryText(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_·ㆍ,./\\()\[\]{}-]+/g, "");
}

function normalizeCategory(value) {
  const raw = String(value || "").trim();
  if (CATEGORY_CODES.has(raw)) return raw;
  const normalized = normalizedCategoryText(raw);
  if (EXACT_ALIASES.has(normalized)) return EXACT_ALIASES.get(normalized);
  if (/llm|chatgpt|claude|ai서비스|구독ai/.test(normalized)) return "AI_SERVICE";
  if (/동의|서류|제출|보안서약|개인정보/.test(normalized)) return "DOCUMENT";
  if (/장학|마일리지|지원금/.test(normalized)) return "BENEFIT";
  if (/이수|수료|증명서|certificate/.test(normalized)) return "COMPLETION";
  if (/견학|특강|세미나|행사|활동/.test(normalized)) return "ACTIVITY";
  if (/진로|취업|창업|성과/.test(normalized)) return "OUTCOME";
  if (/수강|과목|교육/.test(normalized)) return "LEARNING";
  if (/경진|대회|신청|접수/.test(normalized)) return "APPLICATION";
  if (/학생|학적|연락처|이메일|전화번호/.test(normalized)) return "BASIC";
  return "OTHER";
}

function categoryLabel(value) {
  return CATEGORY_LABELS[normalizeCategory(value)];
}

function decodeCategoryList(value) {
  const values = Array.isArray(value) ? value : [value];
  const result = [];
  for (const item of values) {
    const raw = String(item || "").trim();
    if (!raw) continue;
    if (raw.startsWith("MULTI:")) {
      for (const shortCode of raw.slice(6).split(",")) {
        if (CATEGORY_FROM_SHORT_CODE[shortCode]) result.push(CATEGORY_FROM_SHORT_CODE[shortCode]);
      }
    } else {
      result.push(normalizeCategory(raw));
    }
  }
  return [...new Set(result)];
}

function encodeCategoryList(values) {
  const categories = decodeCategoryList(values);
  if (!categories.length) return "OTHER";
  if (categories.length === 1) return categories[0];
  return `MULTI:${categories.map((code) => CATEGORY_SHORT_CODES[code]).join(",")}`;
}

function categoryListLabel(value) {
  return decodeCategoryList(value).map((code) => CATEGORY_LABELS[code]).join(", ") || CATEGORY_LABELS.OTHER;
}

module.exports = {
  CATEGORY_DEFINITIONS,
  CATEGORY_CODES,
  CATEGORY_LABELS,
  normalizeCategory,
  categoryLabel,
  decodeCategoryList,
  encodeCategoryList,
  categoryListLabel
};
