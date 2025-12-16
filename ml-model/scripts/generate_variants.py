# ml-model/scripts/generate_variants.py
import numpy as np
import pandas as pd
from pathlib import Path
import random
from datetime import datetime, timedelta
import argparse

def random_coords(center_lat, center_lon):
    return center_lat + np.random.normal(scale=0.5), center_lon + np.random.normal(scale=0.5)

def make_row(uid, start_dt, high_risk_bias=0.0, noise_level=0.0, time_shift=0):
    ts = start_dt + timedelta(seconds=int(np.random.exponential(scale=3600))) + timedelta(hours=time_shift)
    device_trust = np.random.choice([0,1], p=[0.25,0.75])
    cities = [(28.6139,77.2090),(19.0760,72.8777),(12.9716,77.5946),(13.0827,80.2707),(22.5726,88.3639),(26.9124,75.7873)]
    lat, lon = random_coords(*random.choice(cities))
    base_ip = np.clip(np.random.beta(1,5) + (device_trust==0)*0.3, 0, 1)
    ip_risk = float(np.clip(base_ip + high_risk_bias, 0, 1))
    country_allowance = np.random.choice([0,1], p=[0.15,0.85])
    time_of_day = ts.hour
    weekday = ts.weekday()
    login_frequency = int(np.random.poisson(lam=2) + (np.random.rand()<0.05)*10)
    past_failed_logins = int(np.random.poisson(lam=0.5) + (ip_risk>0.6)*2)
    app = np.random.choice(["app1","app2","app3"])
    special_privilege = int(np.random.choice([0,1], p=[0.9,0.1]))
    device_type = np.random.choice(["mobile","desktop","tablet"])
    browser = np.random.choice(["chrome","firefox","edge","safari","opera"])
    session_duration = float(max(1.0, np.random.exponential(scale=120)))
    # label logic + noise
    risk_score = 0.0
    risk_score += (1-device_trust)*0.4
    risk_score += ip_risk*0.4
    risk_score += (past_failed_logins/5.0)*0.1
    risk_score += (1-country_allowance)*0.1
    label = int(risk_score + np.random.normal(scale=noise_level) > 0.5)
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

def generate(n_rows, out_path, variant="baseline"):
    np.random.seed(42)
    random.seed(42)
    start_dt = datetime.now() - timedelta(days=30)
    rows = []
    for i in range(n_rows):
        if variant == "baseline":
            rows.append(make_row(i+1, start_dt))
        elif variant == "imbalanced":
            # create class imbalance: most labels 0
            r = make_row(i+1, start_dt)
            if np.random.rand() < 0.95:
                r["label"] = 0
            rows.append(r)
        elif variant == "highrisk":
            rows.append(make_row(i+1, start_dt, high_risk_bias=0.3))
        elif variant == "noisy":
            rows.append(make_row(i+1, start_dt, noise_level=0.4))
        elif variant == "time_shift":
            # shift timestamps by +48 hours to simulate drift
            rows.append(make_row(i+1, start_dt, time_shift=48))
        else:
            rows.append(make_row(i+1, start_dt))
    df = pd.DataFrame(rows)
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out_path, index=False)
    print(f'Wrote {len(df)} rows to {out_path}')

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--n', type=int, default=20000)
    p.add_argument('--out', type=str, default='ml-model/data/raw/ml_model_synth.csv')
    p.add_argument('--variant', type=str, default='baseline', choices=['baseline','imbalanced','highrisk','noisy','time_shift'])
    args = p.parse_args()
    generate(args.n, args.out, args.variant)
