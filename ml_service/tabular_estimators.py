import numpy as np
from sklearn.base import BaseEstimator, ClassifierMixin
from sklearn.preprocessing import LabelEncoder
from sklearn.utils.class_weight import compute_sample_weight


class EncodedXGBClassifier(BaseEstimator, ClassifierMixin):
    """Sklearn-compatible XGBClassifier wrapper that accepts string class labels and balances samples."""

    def __init__(
        self,
        n_estimators=250,
        max_depth=4,
        learning_rate=0.06,
        subsample=0.85,
        colsample_bytree=0.85,
        random_state=42,
    ):
        self.n_estimators = n_estimators
        self.max_depth = max_depth
        self.learning_rate = learning_rate
        self.subsample = subsample
        self.colsample_bytree = colsample_bytree
        self.random_state = random_state

    def fit(self, X, y):
        from xgboost import XGBClassifier

        self._label_encoder = LabelEncoder()
        y_encoded = self._label_encoder.fit_transform(y)
        self.classes_ = self._label_encoder.classes_
        sample_weight = compute_sample_weight("balanced", y_encoded)
        self.model_ = XGBClassifier(
            n_estimators=self.n_estimators,
            max_depth=self.max_depth,
            learning_rate=self.learning_rate,
            subsample=self.subsample,
            colsample_bytree=self.colsample_bytree,
            random_state=self.random_state,
            n_jobs=1,
            eval_metric="mlogloss" if len(self.classes_) > 2 else "logloss",
        )
        self.model_.fit(X, y_encoded, sample_weight=sample_weight)
        return self

    def predict(self, X):
        indices = self.model_.predict(X)
        return self._label_encoder.inverse_transform(np.asarray(indices, dtype=int))

    def predict_proba(self, X):
        return self.model_.predict_proba(X)
