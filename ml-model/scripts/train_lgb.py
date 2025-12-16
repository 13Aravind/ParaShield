# ml-model/scripts/train_lgb.py
import argparse
import pandas as pd
import lightgbm as lgb
import time
import sys
from pathlib import Path
import numpy as np

# ensure scripts/ folder is in sys.path so we can import utils when running this file directly
SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from utils import evaluate_binary, save_model, register_model

from sklearn.model_selection import train_test_split

def main(input_csv, model_out, registry_path, n_estimators=300, early_stopping_rounds=50):
    df = pd.read_csv(input_csv)
    if 'label' not in df.columns:
        raise ValueError('Processed CSV must contain label column')
    X = df.drop(columns=['label'])
    y = df['label'].astype(int)

    X_train, X_val, y_train, y_val = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=42
    )

    train_data = lgb.Dataset(X_train, label=y_train)
    val_data = lgb.Dataset(X_val, label=y_val, reference=train_data)

    params = {
        'objective': 'binary',
        'metric': 'auc',
        'boosting': 'gbdt',
        'learning_rate': 0.05,
        'num_leaves': 31,
        'feature_fraction': 0.8,
        'bagging_fraction': 0.8,
        'bagging_freq': 5,
        'seed': 42,
        'verbosity': -1
    }

    start = time.time()
    model = lgb.train(
        params,
        train_data,
        num_boost_round=n_estimators,
        valid_sets=[val_data],
        early_stopping_rounds=early_stopping_rounds,
        verbose_eval=50
    )
    duration = time.time() - start
    print(f"Training finished in {duration:.1f}s. Best iter={model.best_iteration}")

    y_prob = model.predict(X_val, num_iteration=model.best_iteration)
    metrics = evaluate_binary(y_val, y_prob, threshold=0.5)
    print('Validation metrics:', metrics)

    save_model(model, model_out)
    meta = {'path': str(model_out), 'created_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'metrics': metrics, 'best_iteration': int(model.best_iteration)}
    register_model(registry_path, meta)
    print('Model saved + registered.')
    # save shap values (optional)
    try:
        import shap
        explainer = shap.TreeExplainer(model)
        shap_values = explainer.shap_values(X_val)
        np.save(Path(model_out).with_suffix('.shap.npy'), shap_values)
        print('Saved SHAP values.')
    except Exception as e:
        print('SHAP save skipped:', e)

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--input', required=True, help='processed csv input path')
    p.add_argument('--out', required=True, help='path to save model (joblib)')
    p.add_argument('--registry', default=str(Path(__file__).resolve().parents[1] / "models" / "registry.json"), help='model registry path')
    p.add_argument('--n', type=int, default=300, help='n_estimators')
    args = p.parse_args()
    main(args.input, args.out, args.registry, n_estimators=args.n)
