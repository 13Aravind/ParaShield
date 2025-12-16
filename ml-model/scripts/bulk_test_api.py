# ml-model/scripts/bulk_test_api.py
import pandas as pd
import requests
import argparse
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, roc_auc_score
import time
import json

def call_api(row, api_url, timeout=5, retries=2):
    payload = {
        "device_trust": int(row.get("device_trust",0)),
        "ip_risk": float(row.get("ip_risk",0.0)),
        "country_allowance": int(row.get("country_allowance",1)),
        "time_of_day": int(row.get("time_of_day",12)),
        "weekday": int(row.get("weekday",3)),
        "login_frequency": float(row.get("login_frequency",0.0)),
        "past_failed_logins": int(row.get("past_failed_logins",0)),
        "app": row.get("app","app1"),
        "special_privilege": int(row.get("special_privilege",0)),
        "device_type": row.get("device_type","mobile"),
        "browser": row.get("browser","chrome"),
        "session_duration": float(row.get("session_duration",0.0))
    }
    for attempt in range(retries+1):
        try:
            r = requests.post(api_url, json=payload, timeout=timeout)
            if r.status_code == 200:
                return r.json()
            else:
                # return status code as failure info
                return {"error": f"status_{r.status_code}", "raw": r.text}
        except Exception as e:
            last_exc = str(e)
            time.sleep(0.1 * (attempt+1))
    return {"error": f"exception_after_retries: {last_exc}"}

def bulk_test(in_csv, api_url, out_csv, workers=8):
    Path(out_csv).parent.mkdir(parents=True, exist_ok=True)
    df = pd.read_csv(in_csv)
    results = []
    total = len(df)
    print(f'Loaded {total} rows from {in_csv} — calling {api_url} with {workers} workers')

    start = time.time()
    with ThreadPoolExecutor(max_workers=workers) as ex:
        futures = {ex.submit(call_api, row, api_url): idx for idx, row in df.iterrows()}
        for fut in as_completed(futures):
            idx = futures[fut]
            try:
                resp = fut.result()
            except Exception as e:
                resp = {"error": str(e)}
            row = df.iloc[idx].to_dict()
            row_result = {**row}
            row_result.update({"api_response": json.dumps(resp)})
            # safe parse
            if isinstance(resp, dict):
                if 'risk_score' in resp:
                    row_result['risk_score'] = resp.get('risk_score')
                    row_result['decision'] = resp.get('decision')
                else:
                    row_result['risk_score'] = None
                    row_result['decision'] = json.dumps(resp)
            results.append(row_result)
    duration = time.time() - start
    print(f'Calls completed in {duration:.1f}s — saving to {out_csv}')
    outdf = pd.DataFrame(results)
    outdf.to_csv(out_csv, index=False)

    # compute metrics if label exists and decisions are ALLOW/STEP_UP/BLOCK
    if 'label' in outdf.columns and outdf['risk_score'].notnull().any():
        # convert decisions to binary predict (1 for BLOCK, 0 for ALLOW+STEP_UP)
        # you can change mapping as needed
        outdf['pred_binary'] = outdf['decision'].apply(lambda x: 1 if str(x).upper().find('BLOCK')>=0 else 0)
        y_true = outdf['label'].astype(int)
        y_pred = outdf['pred_binary'].astype(int)
        # if risk_score available, compute roc_auc
        try:
            auc = roc_auc_score(y_true, outdf['risk_score'].astype(float))
        except Exception:
            auc = None
        metrics = {
            "n": int(len(outdf)),
            "accuracy": float(accuracy_score(y_true, y_pred)),
            "precision": float(precision_score(y_true, y_pred, zero_division=0)),
            "recall": float(recall_score(y_true, y_pred, zero_division=0)),
            "f1": float(f1_score(y_true, y_pred, zero_division=0)),
            "auc": float(auc) if auc is not None else None
        }
        print('Evaluation metrics:', metrics)
        # write metrics next to result CSV
        metrics_path = str(Path(out_csv).with_suffix('.metrics.json'))
        with open(metrics_path, 'w') as f:
            json.dump(metrics, f, indent=2)
        print('Saved metrics to', metrics_path)
    else:
        print('No label column or no risk_score in responses — metrics skipped.')

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--in', dest='in_csv', required=True)
    p.add_argument('--api', dest='api_url', default='http://127.0.0.1:8000/predict')
    p.add_argument('--out', dest='out_csv', required=True)
    p.add_argument('--workers', dest='workers', type=int, default=8)
    args = p.parse_args()
    bulk_test(args.in_csv, args.api_url, args.out_csv, workers=args.workers)
