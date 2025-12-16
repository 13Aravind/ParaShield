# ml-model/scripts/preprocess.py
import pandas as pd
import numpy as np
from pathlib import Path
import argparse

def preprocess(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df['ts'] = pd.to_datetime(df['ts'])
    df['hour'] = df['ts'].dt.hour
    df['weekday'] = df['ts'].dt.weekday
    df['is_weekend'] = (df['weekday'] >= 5).astype(int)
    df['login_frequency'] = df['login_frequency'].fillna(0).clip(0,100)
    df['past_failed_logins'] = df['past_failed_logins'].fillna(0).clip(0,50)
    # encode simple categoricals with pandas (label encoding)
    for col in ['app','device_type','browser']:
        if col in df.columns:
            df[col] = df[col].astype('category').cat.codes
    # drop ids and raw coords (optional)
    drop_cols = ['user_id','ts','location_lat','location_lon']
    df = df.drop(columns=[c for c in drop_cols if c in df.columns])
    # ensure column order: label last
    if 'label' in df.columns:
        cols = [c for c in df.columns if c != 'label'] + ['label']
        df = df[cols]
    return df

def main(input_csv, out_csv):
    df = pd.read_csv(input_csv)
    proc = preprocess(df)
    Path(out_csv).parent.mkdir(parents=True, exist_ok=True)
    proc.to_csv(out_csv, index=False)
    print(f\"Saved processed data to {out_csv} (shape={proc.shape})\")

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--input', required=True, help='input raw csv path')
    p.add_argument('--out', required=True, help='output processed csv path')
    args = p.parse_args()
    main(args.input, args.out)
