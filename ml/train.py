"""Train the two classifiers and export the validation winner for the browser.
Run from the root with python ml/train.py. Use --data-dir for cached archives.
"""
import argparse
import hashlib
import json
import re
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public"
SEED = 42
DATA = {
    "airline.zip": "https://www.kaggle.com/api/v1/datasets/download/crowdflower/twitter-airline-sentiment",
    "uci.zip": "https://archive.ics.uci.edu/static/public/331/sentiment+labelled+sentences.zip"
}


def load_data(folder):
    folder.mkdir(parents=True, exist_ok=True)
    hashes = {}
    for name, url in DATA.items():
        path = folder / name
        if not path.exists():
            print("Downloading", name)
            urllib.request.urlretrieve(url, path)
        if not zipfile.is_zipfile(path):
            raise ValueError(f"Expected a ZIP. Download {url} manually to {path}.")
        hashes[name] = hashlib.sha256(path.read_bytes()).hexdigest()

    # Read only the text and the human-assigned class. Ignore account metadata.
    with zipfile.ZipFile(folder / "airline.zip") as archive:
        posts = pd.read_csv(archive.open("Tweets.csv"), usecols=["text", "airline_sentiment"])
        posts = posts.rename(columns={"airline_sentiment": "label"})
        posts["source"] = "Airline"
    rows = []
    with zipfile.ZipFile(folder / "uci.zip") as archive:
        for source, filename in [("Amazon", "amazon_cells"), ("IMDb", "imdb"), ("Yelp", "yelp")]:
            data = archive.read(f"sentiment labelled sentences/{filename}_labelled.txt")
            for line in data.decode("utf-8").split("\n"):
                if line.strip():
                    # Some sentences have literal quotation marks. Split only on the final tab.
                    text, score = line.rsplit("\t", 1)
                    rows.append((text, {"1": "positive", "0": "negative"}[score.strip()], source))
    reviews = pd.DataFrame(rows, columns=["text", "label", "source"])
    return pd.concat([posts, reviews], ignore_index=True), hashes


def clean(text):
    """Keep English words and question cues. Match the steps in public/engine.mjs."""
    text = text.lower().replace("’", "'").replace("‘", "'")
    text = re.sub(r"https?://\S+|www\.\S+|@[a-z0-9_]+|&(?:amp|lt|gt|quot|apos)\x3b", " ", text)
    text = text.replace("won't", "will not").replace("can't", "can not").replace("n't", " not")
    text = re.sub(r"\b(?:cannot|cant|dont|didnt|isnt|wouldnt|couldnt|doesnt|wasnt)\b", "not", text, flags=re.ASCII)
    text = re.sub(r"\?+", " questionmark ", text)
    text = re.sub(r"[^a-z]+", " ", text)
    # Keep negated words together so "not good" cannot vote as plain "good".
    text = re.sub(r"\b(not|never) (?:(?:very|really|so|that|at all) )?([a-z]+)", r"\1 neg_\2", text)
    return " ".join(text.split())


def make_features():
    return TfidfVectorizer(lowercase=False, token_pattern=r"(?u)\b\w+\b", ngram_range=(1, 2),
                           sublinear_tf=True, min_df=2, norm="l2")


def candidates():
    # Both estimators counter the excess of complaints in the airline data.
    return {
        "Logistic Regression": LogisticRegression(C=5, class_weight="balanced", max_iter=500, tol=1e-5),
        "Multinomial Naive Bayes": MultinomialNB(alpha=0.3, fit_prior=False),
    }


def scores(truth, pred):
    return {"accuracy": accuracy_score(truth, pred), "macroF1": f1_score(truth, pred, average="macro")}


def export_model(model, features, name):
    # The front end uses dot products and a softmax. Both models have this form.
    if isinstance(model, LogisticRegression):
        weights, bias = model.coef_, model.intercept_
    else:
        weights, bias = model.feature_log_prob_, model.class_log_prior_
    terms = features.get_feature_names_out()
    values = np.column_stack((features.idf_, weights.T)).round(8).tolist()
    payload = {"name": name, "labels": model.classes_.tolist(), "bias": bias.tolist(),
               "terms": dict(zip(terms, values))}
    (OUT / "model.json").write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    # Compare the JS probabilities with independent scikit-learn outputs on original demo text.
    phrases = pd.read_csv(OUT / "sample-feedback.csv").feedback.tolist()
    phrases += ["I can't recommend it.", "I’m not very happy with this!", "@team Is it ready???",
                "Fast fast fast. https://example.org/test", "No, it wasn't good.", "bad &amp; slow"]
    proba = model.predict_proba(features.transform([clean(t) for t in phrases]))
    checks = [{"text": t, "clean": clean(t), "probabilities": p} for t, p in zip(phrases, proba.tolist())]
    (ROOT / "tests" / "reference.json").write_text(json.dumps(checks, indent=2), encoding="utf-8")


def train(folder):
    raw, hashes = load_data(folder)
    df = raw.dropna(subset=["text", "label"]).copy()
    df["clean"] = df.text.map(clean)
    df = df[df.clean.str.contains(r"\b(?!questionmark\b)[a-z]+\b")]
    # Drop ambiguous texts (the same cleaned text with conflicting labels), then duplicates.
    df = df[df.groupby("clean").label.transform("nunique") == 1].drop_duplicates("clean")
    development, test = train_test_split(df, test_size=0.15, stratify=df.label, random_state=SEED)
    train_set, validation = train_test_split(development, test_size=15/85,
                                              stratify=development.label, random_state=SEED)
    assert len(set(train_set.clean) | set(validation.clean) | set(test.clean)) == len(df)

    features = make_features()
    X_train = features.fit_transform(train_set.clean)
    X_val = features.transform(validation.clean)
    comparison = {}
    for name, candidate in candidates().items():
        candidate.fit(X_train, train_set.label)
        comparison[name] = scores(validation.label, candidate.predict(X_val))
    winner = max(comparison, key=lambda name: comparison[name]["macroF1"])
    print("Validation:", comparison, "\nWinner:", winner, flush=True)

    # Refit only the selected family on training + validation. Test data stays unseen.
    final_features = make_features()
    X_dev = final_features.fit_transform(development.clean)
    model = candidates()[winner].fit(X_dev, development.label)
    X_test = final_features.transform(test.clean)
    prediction = model.predict(X_test)
    evaluation = scores(test.label, prediction)
    labels = ["positive", "neutral", "negative"]
    evaluation.update({
        "correct": int((prediction == test.label).sum()),
        "report": classification_report(test.label, prediction, labels=labels, output_dict=True),
        "labels": labels,
        "matrix": confusion_matrix(test.label, prediction, labels=labels).tolist(),
        "noFeatures": int((X_test.getnnz(axis=1) == 0).sum()),
        "bySource": {source: {"n": int(sum(test.source == source)),
                              "accuracy": accuracy_score(test.label[test.source == source],
                                                         prediction[test.source == source])}
                     for source in sorted(test.source.unique())},
    })
    report = {
        "sha256": hashes, "raw": len(raw), "clean": len(df), "train": len(train_set),
        "validation": len(validation), "test": len(test), "seed": SEED,
        "classCounts": df.label.value_counts().to_dict(), "sourceCounts": df.source.value_counts().to_dict(),
        "vocabulary": len(final_features.vocabulary_), "models": comparison, "winner": winner,
        "baseline": float((test.label == development.label.mode()[0]).mean()), "evaluation": evaluation,
    }
    export_model(model, final_features, winner)
    (OUT / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, default=ROOT / "raw")
    train(parser.parse_args().data_dir)
