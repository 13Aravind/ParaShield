# ml-model/scripts/utils.py
from sklearn.metrics import roc_auc_score, accuracy_score, precision_score, recall_score, f1_score
import joblib
import json
from pathlib import Path
import numpy as np

def evaluate_binary(y_true, y_prob, threshold=0.5):
    y_pred = (np.array(y_prob) >= threshold).astype(int)
    return {
        'auc': float(roc_auc_score(y_true, y_prob)),
        'acc': float(accuracy_score(y_true, y_pred)),
        'precision': float(precision_score(y_true, y_pred, zero_division=0)),
        'recall': float(recall_score(y_true, y_pred, zero_division=0)),
        'f1': float(f1_score(y_true, y_pred, zero_division=0)),
    }

def save_model(model, path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, path)

def register_model(registry_path, model_meta):
    Path(registry_path).parent.mkdir(parents=True, exist_ok=True)
    try:
        reg = json.load(open(registry_path))
    except:
        reg = []
    reg.append(model_meta)
    json.dump(reg, open(registry_path, 'w'), indent=2)
