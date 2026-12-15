# Soil-type model comparison

- Dataset manifest SHA-256: `692b0e389e41f8f5566bc97de5872e535522935affc4f1bc992bdb6ccac837b9`
- Evaluation device: `cpu`
- Selected by validation only: `image`
- The test split is reserved for final reporting and was not used for model selection.

| Model | Architecture | Validation macro-F1 | Validation balanced accuracy | Test accuracy | Test balanced accuracy | Test macro-F1 | Test ms/image | Size (MB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| image | resnet50 | 0.6387 | 0.6522 | 0.7383 | 0.6711 | 0.6609 | 56.41 | 90.01 |
| image-previous-20261130 | resnet50 | 0.2753 | 0.3297 | 0.4766 | 0.3804 | 0.3115 | 55.06 | 90.01 |
| soil-type-resnet50-grouped-v3-candidate | resnet50 | 0.6268 | 0.6451 | 0.7477 | 0.6791 | 0.6596 | 56.97 | 90.01 |
| soil-type-efficientnet-b0-grouped-v3-candidate | efficientnet_b0 | 0.5957 | 0.6062 | 0.7477 | 0.6848 | 0.6794 | 22.48 | 15.58 |

Per-class test supports below 20 are reported as statistically uncertain in the JSON report.
