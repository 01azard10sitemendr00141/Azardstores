// Startup checks for a production deployment. `errors` stop the server from
// starting; `warnings` are logged loudly because the store still runs, but a
// feature (payments, email) will not work.
function collectProductionIssues(env = process.env) {
  const errors = [];
  const warnings = [];
  const has = (name) => Boolean(String(env[name] || "").trim());

  if (!has("MONGO_URI")) errors.push("MONGO_URI is not set");

  if (!has("PAYSTACK_SECRET_KEY")) {
    warnings.push("PAYSTACK_SECRET_KEY is not set: customers cannot pay online and payment webhooks will be rejected");
  } else if (!/^sk_live_/.test(String(env.PAYSTACK_SECRET_KEY).trim())) {
    warnings.push("PAYSTACK_SECRET_KEY is not a live key (sk_live_...): real payments will not be accepted");
  }
  if (!has("BREVO_API_KEY") && (!has("EMAIL_HOST") || !has("EMAIL_USER") || !has("EMAIL_PASS"))) {
    warnings.push("EMAIL_HOST, EMAIL_USER or EMAIL_PASS is not set: order, verification and password reset emails will not be sent");
  }
  if (!has("TRUST_PROXY_HOPS")) {
    warnings.push("TRUST_PROXY_HOPS is not set: behind a proxy every visitor may share one IP address and hit the rate limits together");
  }
  return { errors, warnings };
}

module.exports = { collectProductionIssues };
