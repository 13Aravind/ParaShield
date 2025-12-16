ParaShield ML module
- data/raw : place raw CSVs (we auto-generate synth data)
- data/processed : output of preprocessing
- models : saved models & registry.json
- scripts : preprocess, train, generate synthetic data
- api : FastAPI scoring server

Quick run:
1) (optional) python -m venv .venv
2) .\.venv\Scripts\activate
3) pip install -r ml-model/requirements.txt
4) python ml-model/scripts/generate_synth_data.py --n 20000
5) python ml-model/scripts/preprocess.py --in ml-model/data/raw/ml_model_synth.csv --out ml-model/data/processed/ml_model_processed.csv
6) python ml-model/scripts/train_lgb.py --in ml-model/data/processed/ml_model_processed.csv --out ml-model/models/model_lgb_v1.joblib --n 300
7) ='ml-model/models/model_lgb_v1.joblib'
   uvicorn ml-model.api.server:app --reload --port 8000
