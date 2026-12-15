"""Curate MIT-licensed visible plant leaf deficiency dataset without photo-level leakage."""

from __future__ import annotations

import hashlib
import io
import json
import pathlib
import random
import shutil
import subprocess
import zipfile
from collections import Counter

import pandas as pd
from PIL import Image, ImageOps
from sklearn.model_selection import StratifiedShuffleSplit


ROOT = pathlib.Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw" / "lettuce-npk-deficiency"
RAW_ZIP = RAW_DIR / "lettuce-npk.zip"
TEMP_ZIP = pathlib.Path("C:/Users/jacks/AppData/Local/Temp/lettuce_nutrient.zip")
CURATED_DIR = ROOT / "data" / "curated" / "visible-deficiency-symptoms"

SOURCE_URL = "https://www.kaggle.com/datasets/ayberkgezer/nutrient-deficiency-in-lettuce"
DOWNLOAD_URL = "https://www.kaggle.com/api/v1/datasets/download/ayberkgezer/nutrient-deficiency-in-lettuce"
CLASS_NAMES = [
    "Calcium Deficiency",
    "Healthy",
    "Magnesium Deficiency",
    "Nitrogen Deficiency",
    "Phosphorus Deficiency",
    "Potassium Deficiency",
]
TARGET_MAP = {
    "Potassium Deficiency": "Potassium_Deficiency",
    "Nitrogen Deficiency": "Nitrogen_Deficiency",
    "Phosphorus Deficiency": "Phosphorus_Deficiency",
    "Healthy": "Healthy_Leaf",
}
PRIORITY_ORDER = [
    "Potassium Deficiency",
    "Nitrogen Deficiency",
    "Phosphorus Deficiency",
    "Healthy",
]


def ensure_archive() -> pathlib.Path:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    if RAW_ZIP.is_file() and RAW_ZIP.stat().st_size > 100_000_000:
        return RAW_ZIP
    if TEMP_ZIP.is_file() and TEMP_ZIP.stat().st_size > 100_000_000:
        shutil.copy2(TEMP_ZIP, RAW_ZIP)
        return RAW_ZIP
    subprocess.check_call(
        ["curl.exe", "-sL", "-A", "Mozilla/5.0", "-o", str(RAW_ZIP), DOWNLOAD_URL]
    )
    return RAW_ZIP


def _extract_primary_crops(archive_path: pathlib.Path):
    records = []
    seen_bases: set[str] = set()
    with zipfile.ZipFile(archive_path) as zf:
        images_by_stem = {}
        for name in zf.namelist():
            if "/images/" in name and not name.endswith("/"):
                images_by_stem[pathlib.Path(name).stem] = name

        for name in sorted(zf.namelist()):
            if "/labels/" not in name or not name.endswith(".txt"):
                continue
            stem = pathlib.Path(name).stem
            base_id = stem.split("_jpg.rf.")[0].split("_png.rf.")[0]
            if base_id in seen_bases or stem not in images_by_stem:
                continue
            seen_bases.add(base_id)

            raw_bytes = zf.read(images_by_stem[stem])
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw_bytes))).convert("RGB")
            width, height = im.size
            candidates = {}
            for ln in zf.read(name).decode("utf-8", errors="replace").splitlines():
                parts = ln.strip().split()
                if len(parts) < 5:
                    continue
                cls_raw = CLASS_NAMES[int(parts[0])]
                if cls_raw not in TARGET_MAP:
                    continue
                coords = [float(v) for v in parts[1:]]
                xs = coords[0::2]
                ys = coords[1::2]
                x1 = max(0, int(min(xs) * width) - 6)
                y1 = max(0, int(min(ys) * height) - 6)
                x2 = min(width, int(max(xs) * width) + 6)
                y2 = min(height, int(max(ys) * height) + 6)
                if (x2 - x1) >= 64 and (y2 - y1) >= 64:
                    area = (x2 - x1) * (y2 - y1)
                    if cls_raw not in candidates or area > candidates[cls_raw][0]:
                        candidates[cls_raw] = (area, (x1, y1, x2, y2))

            for preferred in PRIORITY_ORDER:
                if preferred in candidates:
                    _, box = candidates[preferred]
                    crop = im.crop(box).resize((224, 224), Image.Resampling.LANCZOS)
                    records.append(
                        {
                            "base_id": base_id,
                            "label": TARGET_MAP[preferred],
                            "image": crop,
                        }
                    )
                    break
    return records


def main():
    archive = ensure_archive()
    records = _extract_primary_crops(archive)
    if len(records) < 100:
        raise RuntimeError(f"Unexpectedly few curated visible-deficiency crops: {len(records)}")

    labels = [r["label"] for r in records]
    splitter1 = StratifiedShuffleSplit(n_splits=1, test_size=0.30, random_state=42)
    train_idx, temp_idx = next(splitter1.split(records, labels))
    temp_records = [records[i] for i in temp_idx]
    temp_labels = [labels[i] for i in temp_idx]
    splitter2 = StratifiedShuffleSplit(n_splits=1, test_size=0.50, random_state=42)
    val_rel, test_rel = next(splitter2.split(temp_records, temp_labels))

    split_map = {}
    for i in train_idx:
        split_map[i] = "train"
    for r in val_rel:
        split_map[temp_idx[r]] = "validation"
    for r in test_rel:
        split_map[temp_idx[r]] = "test"

    if CURATED_DIR.exists():
        shutil.rmtree(CURATED_DIR)
    CURATED_DIR.mkdir(parents=True, exist_ok=True)

    manifest_rows = []
    seen_sha: set[str] = set()
    random.seed(42)

    for idx, rec in enumerate(records):
        split = split_map[idx]
        label = rec["label"]
        source_group = hashlib.sha256(rec["base_id"].encode("utf-8")).hexdigest()
        out_dir = CURATED_DIR / split / label
        out_dir.mkdir(parents=True, exist_ok=True)

        buf = io.BytesIO()
        rec["image"].save(buf, format="JPEG", quality=92)
        jpg_bytes = buf.getvalue()
        digest = hashlib.sha256(jpg_bytes).hexdigest()
        if digest in seen_sha:
            continue
        seen_sha.add(digest)

        rel_path = pathlib.Path(split) / label / f"{idx:04d}_{digest[:10]}.jpg"
        (CURATED_DIR / rel_path).write_bytes(jpg_bytes)
        base_meta = {
            "source_group": source_group,
            "label": label,
            "split": split,
            "source_id": "lettuce-npk-deficiency",
            "source_name": "Nutrient Deficiency in Lettuce (Ayberk Gezer, MIT)",
            "source_url": SOURCE_URL,
            "license": "MIT",
            "attribution": "Ayberk Gezer, Nutrient Deficiency in Lettuce, Kaggle (MIT License).",
            "permits_training": "true",
        }
        manifest_rows.append(
            {
                "sha256": digest,
                "relative_path": rel_path.as_posix(),
                "augmentation": "none",
                **base_meta,
            }
        )

        if split == "train":
            for aug_name, aug_img in (
                ("horizontal-flip", ImageOps.mirror(rec["image"])),
                ("rotate-90", rec["image"].rotate(90, expand=False)),
            ):
                abuf = io.BytesIO()
                aug_img.save(abuf, format="JPEG", quality=92)
                abytes = abuf.getvalue()
                adigest = hashlib.sha256(abytes).hexdigest()
                if adigest in seen_sha:
                    continue
                seen_sha.add(adigest)
                arel = pathlib.Path(split) / label / f"{idx:04d}_{aug_name}_{adigest[:8]}.jpg"
                (CURATED_DIR / arel).write_bytes(abytes)
                manifest_rows.append(
                    {
                        "sha256": adigest,
                        "relative_path": arel.as_posix(),
                        "augmentation": aug_name,
                        **base_meta,
                    }
                )

    manifest_df = pd.DataFrame(manifest_rows)
    manifest_df.to_csv(CURATED_DIR / "manifest.csv", index=False)

    summary = {
        "originals": int((manifest_df["augmentation"] == "none").sum()),
        "totalRows": int(len(manifest_df)),
        "bySplit": manifest_df.groupby(["split", "label"]).size().unstack(fill_value=0).to_dict(),
    }
    (CURATED_DIR / "curation-summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
