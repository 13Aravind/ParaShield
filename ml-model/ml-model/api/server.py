# ml-model/api/server.py
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from pathlib import Path
import os
import joblib
import pandas as pd
import numpy as np
from typing import Optional

# -------- Configuration & model loading --------
# Prefer explicit env var, otherwise resolve relative to this file's project root
env_path = os.getenv("MODEL_PATH")
if env_path:
    MODEL_PATH = Path(env_path)
else:
    # server.py is in ml-model/api/, project root is one parent up
    MODEL_PATH = Path(__file__).resolve().parents[1] / "models" / "model_lgb_v1.joblib"

MODEL_PATH = MODEL_PATH.resolve()
print("Using MODEL_PATH ->", MODEL_PATH)

# processed CSV path used at training (relative to project root)
PROCESSED_CSV = Path(__file__).resolve().parents[1] / "data" / "processed" / "ml_model_processed.csv"

# load model and feature order at startup
app = FastAPI(title="ParaShield ML Scoring")

model = None
feature_order = None

@app.on_event("startup")
def load_model():
    global model, feature_order
    if not MODEL_PATH.exists():
        raise RuntimeError(f"MODEL_PATH {MODEL_PATH} not found")
    model = joblib.load(str(MODEL_PATH))
    print("Model loaded:", MODEL_PATH)

    # load processed CSV to infer feature order (must match training)
    if PROCESSED_CSV.exists():
        df_sample = pd.read_csv(PROCESSED_CSV)
        # feature_order = all columns except label
        feature_order = [c for c in df_sample.columns if c != "label"]
        print("Inferred feature_order from processed CSV (len={}): {}".format(len(feature_order), feature_order))
    else:
        # fallback: model was trained without access to CSV — set feature_order=None and warn
        feature_order = None
        print("Warning: processed CSV not found at", PROCESSED_CSV, "- feature order not available. Predictions will enforce defaults.")

# -------- Pydantic request schema --------
class PredictRequest(BaseModel):
    device_trust: int
    ip_risk: float
    country_allowance: Optional[int] = 1
    time_of_day: Optional[int] = 12
    weekday: Optional[int] = 3
    login_frequency: Optional[float] = 0.0
    past_failed_logins: Optional[int] = 0
    app: Optional[str] = "app1"
    special_privilege: Optional[int] = 0
    device_type: Optional[str] = "mobile"
    browser: Optional[str] = "chrome"
    session_duration: Optional[float] = 0.0

# -------- Helpers: categorical encoding & row building --------
CAT_MAPPINGS = {
    "app": {"app1": 0, "app2": 1, "app3": 2},
    "device_type": {"mobile": 0, "desktop": 1, "tablet": 2},
    "browser": {"chrome": 0, "firefox": 1, "edge": 2, "safari": 3, "opera": 4},
}

def build_row_dict(req: PredictRequest) -> dict:
    # base dict from request (as-is)
    d = req.model_dump()

    # ensure numeric defaults exist
    numeric_defaults = {
        "device_trust": 0,
        "ip_risk": 0.0,
        "country_allowance": 1,
        "time_of_day": 12,
        "weekday": 3,
        "login_frequency": 0.0,
        "past_failed_logins": 0,
        "special_privilege": 0,
        "session_duration": 0.0,
    }
    for k, v in numeric_defaults.items():
        if k not in d or d[k] is None:
            d[k] = v

    # map categorical text -> numeric code consistent with training preprocess
    d["app"] = CAT_MAPPINGS["app"].get(d.get("app", "app1"), 0)
    d["device_type"] = CAT_MAPPINGS["device_type"].get(d.get("device_type", "mobile"), 0)
    d["browser"] = CAT_MAPPINGS["browser"].get(d.get("browser", "chrome"), 0)

    # recreate features that preprocessing made from timestamp: 'hour' and 'is_weekend'
    # Use provided time_of_day and weekday if available.
    d["hour"] = int(d.get("time_of_day", 12))
    d["is_weekend"] = int(1 if int(d.get("weekday", 3)) >= 5 else 0)

    return d

def row_to_dataframe(d: dict) -> pd.DataFrame:
    # Build DataFrame with exactly the feature_order used in training.
    df = pd.DataFrame([d])

    if feature_order:
        # add any missing features with safe default 0
        for col in feature_order:
            if col not in df.columns:
                df[col] = 0
        # reorder to match training order
        df = df[feature_order]
    else:
        # feature_order unknown: keep all columns present but sort for determinism
        df = df.reindex(sorted(df.columns), axis=1).astype(float)

    # ensure numeric dtype for LightGBM
    df = df.astype(float)
    return df

# -------- Prediction endpoint --------
@app.post("/predict")
def predict(req: PredictRequest):
    global model
    if model is None:
        raise HTTPException(status_code=500, detail="Model not loaded")

    # Build row and dataframe
    try:
        row = build_row_dict(req)
        X = row_to_dataframe(row)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to build input dataframe: {e}")

    # sanity check: feature counts
    try:
        prob = float(model.predict(X)[0])
    except Exception as e:
        # include shapes for debugging
        raise HTTPException(status_code=500, detail=f"Model prediction failed: {e}. Input shape: {X.shape}")

    risk_score = prob
    if risk_score < 0.3:
        decision = "ALLOW"
    elif risk_score < 0.7:
        decision = "STEP_UP"
    else:
        decision = "BLOCK"

    return {"risk_score": risk_score, "probability": risk_score, "decision": decision}
