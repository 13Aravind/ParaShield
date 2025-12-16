# ml-model/scripts/generate_synth_data.py
import numpy as np
import pandas as pd
from pathlib import Path
import random
import argparse
from datetime import datetime, timedelta

def random_coords(center_lat, center_lon, radius_km=50):
    # rough perturbation for synthetic lat/lon
    return center_lat + np.random.normal(scale=0.5), center_lon + np.random.normal(scale=0.5)

def make_row(uid, start_dt):
    # Random realistic-looking features for access logs
    ts = start_dt + timedelta(seconds=int(np.random.exponential(scale=3600)))
    device_trust = np.random.choice([0,1], p=[0.25,0.75])
    # sample Indian cities roughly
    cities = [(28.6139,77.2090),(19.0760,72.8777),(12.9716,77.5946),(13.0827,80.2707),(22.5726,88.3639),(26.9124,75.7873)]
    lat, lon = random_coords(*random.choice(cities))
    ip_risk = float(np.clip(np.random.beta(1,5) + (device_trust==0)*0.3, 0, 1))
    country_allowance = np.random.choice([0,1], p=[0.15,0.85])
    time_of_day = np.random.randint(0,24)
    weekday = np.random.randint(0,7)
    login_frequency = int(np.random.poisson(lam=2) + (np.random.rand()<0.05)*10)
    past_failed_logins = int(np.random.poisson(lam=0.5) + (ip_risk>0.6)*2)
    app = np.random.choice(["app1","app2","app3"])
    special_privilege = int(np.random.choice([0,1], p=[0.9,0.1]))
    device_type = np.random.choice(["mobile","desktop","tablet"])
    browser = np.random.choice(["chrome","firefox","edge","safari","opera"])
    session_duration = float(max(1.0, np.random.exponential(scale=120)))
    # label generation: higher risk when device_trust=0, ip_risk>0.6, past_failed_logins>1, country_allowance=0
    risk_score = 0.0
    risk_score += (1-device_trust)*0.4
    risk_score += ip_risk*0.4
    risk_score += (past_failed_logins/5.0)*0.1
    risk_score += (1-country_allowance)*0.1
    # random noise
    label = int(risk_score + np.random.normal(scale=0.1) > 0.5)
    return {
        "user_id": f"u{uid}",
        "ts": ts.strftime('%Y-%m-%dT%H:%M:%S'),
        "device_trust": int(device_trust),
        "location_lat": round(lat,6),
        "location_lon": round(lon,6),
        "ip_risk": round(float(ip_risk),3),
        "country_allowance": int(country_allowance),
        "time_of_day": int(time_of_day),
        "weekday": int(weekday),
        "login_frequency": int(login_frequency),
        "past_failed_logins": int(past_failed_logins),
        "app": app,
        "special_privilege": int(special_privilege),
        "device_type": device_type,
        "browser": browser,
        "session_duration": round(session_duration,2),
        "label": int(label)
    }

def generate_csv(n_rows=20000, out_path='ml-model/data/raw/ml_model_synth.csv', seed=42):
    np.random.seed(seed)
    random.seed(seed)
    start_dt = datetime.now() - timedelta(days=30)
    rows = []
    for i in range(n_rows):
        rows.append(make_row(i+1, start_dt + timedelta(seconds=int(np.random.rand()*30*24*3600))))
    df = pd.DataFrame(rows)
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out_path, index=False)
    print(f'Wrote {len(df)} rows to {out_path}')

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--n', type=int, default=20000)
    p.add_argument('--out', type=str, default='ml-model/data/raw/ml_model_synth.csv')
    args = p.parse_args()
    generate_csv(args.n, args.out)
