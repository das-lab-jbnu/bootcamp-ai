const { DEFAULT_POLICY } = require("./benefit-policy");
const DEFAULT_SCHOLARSHIP_MILEAGE_POLICY = DEFAULT_POLICY;

function policyObject(value) {
  if (!value) return null;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function normalizeScholarshipMileagePolicy(value) {
  const parsed = policyObject(value) || DEFAULT_SCHOLARSHIP_MILEAGE_POLICY;
  const tiers = Array.isArray(parsed.tiers)
    ? parsed.tiers.map((tier) => ({
      minimumMileage: Number(tier?.minimumMileage),
      amount: Number(tier?.amount)
    })).filter((tier) => (
      Number.isFinite(tier.minimumMileage)
      && tier.minimumMileage >= 0
      && Number.isFinite(tier.amount)
      && tier.amount >= 0
    )).sort((left, right) => right.minimumMileage - left.minimumMileage)
    : [];
  return {
    version: Number(parsed.version) || 2,
    lifetimeCap: 1500000,
    consumeMileage: false,
    tiers: tiers.length ? tiers : DEFAULT_SCHOLARSHIP_MILEAGE_POLICY.tiers.map((tier) => ({ ...tier }))
  };
}

async function loadScholarshipMileagePolicy(pool) {
  const [rows] = await pool.execute(
    "SELECT setting_value FROM system_settings WHERE setting_key = 'BENEFIT_POLICY_V2' LIMIT 1"
  );
  return normalizeScholarshipMileagePolicy(rows[0]?.setting_value);
}

function scholarshipEstimate(mileage, policy) {
  const approvedMileage = Number(mileage) || 0;
  const matchedTier = policy.tiers.find((tier) => approvedMileage >= tier.minimumMileage) || null;
  return {
    mileage: approvedMileage,
    eligible: Boolean(matchedTier),
    amount: Math.min(matchedTier?.amount || 0, policy.lifetimeCap || 1500000),
    minimumMileage: matchedTier?.minimumMileage || null
  };
}

module.exports = {
  DEFAULT_SCHOLARSHIP_MILEAGE_POLICY,
  loadScholarshipMileagePolicy,
  normalizeScholarshipMileagePolicy,
  scholarshipEstimate
};
