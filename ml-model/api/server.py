from fastapi import FastAPI
from pydantic import BaseModel
import pandas as pd
import joblib
import os

MODEL_PATH = os.getenv("MODEL_PATH", "models/model_lgb.joblib")

class Req(BaseModel):
    device_trust: int
    ip_risk: float
    login_frequency: float
    past_failed_logins: int
    time_of_day: int
    special_privilege: int

app = FastAPI()
model = joblib.load(MODEL_PATH)

@app.post("/predict")
def predict(data: Req):
    df = pd.DataFrame([data.model_dump()])
    score = float(model.predict(df)[0])
    if score < 0.3:
        decision = "ALLOW"
    elif score < 0.7:
        decision = "STEP_UP"
    else:
        decision = "BLOCK"
    return {"risk_score": score, "decision": decision}
