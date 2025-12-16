// server/tools/find_block_cases.js
// WORKS ON NODE 18/20+ (no node-fetch needed)

const LOGIN_API = "http://localhost:3000/api/auth/login";
const ITER = 2000;

function rand(min, max) { return Math.random() * (max - min) + min; }
function randint(min, max) { return Math.floor(rand(min, max + 1)); }

const APPS = ["app1", "app2", "app3"];
const DEV = ["mobile", "desktop", "tablet", "unknown"];
const BROWS = ["chrome", "firefox", "edge", "safari", "opera", "unknown"];

async function testOne(i) {
  const payload = {
    email: "dasaripranaynetha@gmail.com",
    password: "123456",

    device_trust: Math.random() < 0.5 ? 0 : 1,
    ip_risk: Number(rand(0, 1).toFixed(3)),
    country_allowance: Math.random() < 0.5 ? 0 : 1,

    time_of_day: randint(0, 23),
    weekday: randint(0, 6),

    login_frequency: Number(rand(0, 10).toFixed(2)),
    past_failed_logins: randint(0, 8),

    app: APPS[randint(0, APPS.length - 1)],
    special_privilege: Math.random() < 0.15 ? 1 : 0,

    device_type: DEV[randint(0, DEV.length - 1)],
    browser: BROWS[randint(0, BROWS.length - 1)],
    session_duration: Number(rand(0, 600).toFixed(1)),
  };

  try {
    const resp = await fetch(LOGIN_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const data = await resp.json().catch(() => ({ raw: "non-json" }));
    const decision = (data.decision || data.status || "").toUpperCase();

    if (decision.includes("BLOCK")) {
      console.log("\n===== BLOCK FOUND =====");
      console.log("Payload:", payload);
      console.log("Response:", data);
      console.log("=======================\n");
      return true;
    }

    if (i % 200 === 0) {
      console.log(`Tested ${i} cases — last decision: ${decision} score=${data.riskScore}`);
    }

  } catch (err) {
    console.log("Error:", err.message);
  }

  return false;
}

(async () => {
  for (let i = 1; i <= ITER; i++) {
    const found = await testOne(i);
    if (found) {
      console.log("Stopped early: BLOCK found.");
      process.exit(0);
    }
  }
  console.log("Finished all iterations — no BLOCK found.");
  process.exit(0);
})();
