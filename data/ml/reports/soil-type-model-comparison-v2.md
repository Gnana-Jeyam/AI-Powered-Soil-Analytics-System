# Soil-type model comparison

- Dataset manifest SHA-256: `692b0e389e41f8f5566bc97de5872e535522935affc4f1bc992bdb6ccac837b9`
- Evaluation device: `cpu`
- Selected by validation only: `image`
- The test split is reserved for final reporting and was not used for model selection.

| Model | Architecture | Validation macro-F1 | Validation balanced accuracy | Test accuracy | Test balanced accuracy | Test macro-F1 | Test ms/image | Size (MB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| image | resnet50 | 0.6387 | 0.6522 | 0.7383 | 0.6711 | 0.6609 | 53.06 | 90.01 |
| soil-type-resnet50-grouped-v3-candidate | resnet50 | 0.6268 | 0.6451 | 0.7477 | 0.6791 | 0.6596 | 50.34 | 90.01 |
| soil-type-efficientnet-b0-grouped-v3-candidate | efficientnet_b0 | 0.5957 | 0.6062 | 0.7477 | 0.6848 | 0.6794 | 17.32 | 15.58 |
| soil-type-efficientnet-b0-v2-candidate | efficientnet_b0 | 0.6322 | 0.6857 | 0.7570 | 0.6903 | 0.6764 | 17.40 | 15.58 |

Per-class test supports below 20 are reported as statistically uncertain in the JSON report.
