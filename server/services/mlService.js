// server/services/mlService.js
// Uses native Node fetch (no axios needed)

const ML_URL = process.env.ML_URL || "http://127.0.0.1:8000/predict";

export async function scoreLogin(payload, opts = {}) {
    const timeout = opts.timeout ?? 3000;
    const retries = opts.retries ?? 2;

    let lastErr = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            const controller = new AbortController();
            const id = setTimeout(() => controller.abort(), timeout);

            const resp = await fetch(ML_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
                signal: controller.signal
            });

            clearTimeout(id);

            if (!resp.ok) {
                lastErr = new Error("ML server returned non-200");
                continue;
            }

            const data = await resp.json();
            return { ok: true, data };

        } catch (err) {
            lastErr = err;
            // wait a bit before retry
            await new Promise(r => setTimeout(r, 150));
        }
    }

    return { ok: false, error: lastErr?.message || "ML error" };
}
