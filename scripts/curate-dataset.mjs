import { createHash } from "node:crypto";
import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  inspectSoilImage,
  preprocessSoilImage,
  soilModelImageMaxDimension,
} from "../src/lib/opencvProcessing.mjs";
import {
  groupImageEntries,
  inspectImageFingerprint,
} from "./imageGrouping.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const inputDirectory = path.join(root, "data", "raw");
const sourcesFile = path.join(root, "data", "dataset-sources.json");
const imageExtensions = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const labelPattern = /^[a-z0-9][a-z0-9_-]{0,63}$/;

function parseArguments(args) {
  const options = {
    input: "data/raw",
    output: "data/curated",
  };

  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];
    const value = args[index + 1];

    if (!value || value.startsWith("--")) {
      throw new Error(`A value is required for ${option}.`);
    }

    if (option === "--input") {
      options.input = value;
    } else if (option === "--source") {
      options.source = value;
    } else if (option === "--output") {
      options.output = value;
    } else {
      throw new Error(`Unknown option: ${option}`);
    }

    index += 1;
  }

  return options;
}

function csvCell(value) {
  const safeValue = String(value).replace(/[\r\n]/g, " ");
  return `"${safeValue.replaceAll('"', '""')}"`;
}

function getLabelSplits(imageCount) {
  if (imageCount === 1) return ["train"];
  if (imageCount === 2) return ["train", "validation"];

  const testCount = Math.max(1, Math.floor(imageCount * 0.1));
  const validationCount = Math.max(1, Math.floor(imageCount * 0.1));
  const trainCount = imageCount - testCount - validationCount;

  return [
    ...Array(trainCount).fill("train"),
    ...Array(validationCount).fill("validation"),
    ...Array(testCount).fill("test"),
  ];
}

function validateSources(sources) {
  if (!Array.isArray(sources)) {
    throw new Error("data/dataset-sources.json must contain a JSON array.");
  }

  const indexedSources = new Map();

  for (const source of sources) {
    if (
      !source ||
      typeof source.id !== "string" ||
      !labelPattern.test(source.id) ||
      typeof source.name !== "string" ||
      !source.name.trim() ||
      typeof source.url !== "string" ||
      !source.url.startsWith("https://") ||
      typeof source.license !== "string" ||
      !source.license.trim() ||
      typeof source.attribution !== "string" ||
      !source.attribution.trim() ||
      (source.downloadedAt !== undefined &&
        (typeof source.downloadedAt !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(source.downloadedAt) ||
          !Number.isFinite(Date.parse(`${source.downloadedAt}T00:00:00Z`)))) ||
      (source.inputDirectory !== undefined &&
        (typeof source.inputDirectory !== "string" ||
          !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(source.inputDirectory))) ||
      source.permitsTraining !== true ||
      typeof source.redistributable !== "boolean"
    ) {
      throw new Error(
        "Each dataset source needs an id, name, HTTPS URL, license, attribution, permitsTraining: true, and a redistributable boolean."
      );
    }

    if (indexedSources.has(source.id)) {
      throw new Error(`Duplicate dataset source id: ${source.id}`);
    }

    indexedSources.set(source.id, source);
  }

  return indexedSources;
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const sources = validateSources(
    JSON.parse(await readFile(sourcesFile, "utf8"))
  );
  const inputDirectory = path.resolve(root, options.input);
  const outputDirectory = path.resolve(root, options.output);
  const manifestRows = [
    [
      "sha256",
      "label",
      "split",
      "relative_path",
      "augmentation",
      "source_group",
      "source_id",
      "source_name",
      "source_url",
      "license",
      "attribution",
      "downloaded_at",
      "permits_training",
      "redistributable",
    ].join(","),
  ];
  const seenImages = new Map();
  const imageEntries = [];
  const rawSourceDirectories = (await readdir(inputDirectory, {
    withFileTypes: true,
  })).sort((left, right) => left.name.localeCompare(right.name));
  const sourceDirectories = rawSourceDirectories
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      id: entry.name,
      path: path.join(inputDirectory, entry.name),
    }));

  for (const source of sources.values()) {
    if (source.inputDirectory) {
      sourceDirectories.push({
        id: source.id,
        path: path.join(root, "data", source.inputDirectory),
      });
    }
  }

  if (options.source) {
    if (!sources.has(options.source)) {
      throw new Error(`Unknown dataset source: ${options.source}`);
    }

    for (let index = sourceDirectories.length - 1; index >= 0; index -= 1) {
      if (sourceDirectories[index].id !== options.source) {
        sourceDirectories.splice(index, 1);
      }
    }
  }

  for (const sourceDirectory of sourceDirectories) {
    const source = sources.get(sourceDirectory.id);

    if (!source) {
      throw new Error(
        `No training-approved source metadata exists for "${sourceDirectory.id}".`
      );
    }

    const labels = await readdir(
      sourceDirectory.path,
      { withFileTypes: true }
    );

    for (const labelDirectory of labels.sort((left, right) =>
      left.name.localeCompare(right.name)
    )) {
      if (!labelDirectory.isDirectory()) continue;

      const label = labelDirectory.name.toLowerCase();

      if (!labelPattern.test(label)) {
        throw new Error(
          `Invalid label "${labelDirectory.name}". Use letters, numbers, underscores, and hyphens.`
        );
      }

      const imageFiles = await readdir(
        path.join(sourceDirectory.path, labelDirectory.name),
        { withFileTypes: true }
      );

      for (const imageFile of imageFiles.sort((left, right) =>
        left.name.localeCompare(right.name)
      )) {
        if (!imageFile.isFile()) continue;

        const extension = path.extname(imageFile.name).toLowerCase();

        if (!imageExtensions.has(extension)) continue;

        const imagePath = path.join(
          sourceDirectory.path,
          labelDirectory.name,
          imageFile.name
        );
        const original = await readFile(imagePath);
        const digest = createHash("sha256").update(original).digest("hex");
        const existingLabel = seenImages.get(digest);

        if (existingLabel !== undefined) {
          if (existingLabel !== label) {
            throw new Error(
              `The same image was assigned conflicting labels: "${existingLabel}" and "${label}".`
            );
          }

          continue;
        }

        const fingerprint = await inspectImageFingerprint(original);
        seenImages.set(digest, label);
        imageEntries.push({
          source,
          label,
          imagePath,
          sourcePath: path
            .relative(sourceDirectory.path, imagePath)
            .split(path.sep)
            .join("/"),
          digest,
          ...fingerprint,
        });
      }
    }
  }

  if (imageEntries.length === 0) {
    throw new Error(
      "No soil images were found for the selected dataset source."
    );
  }

  const grouping = groupImageEntries(imageEntries);
  if (grouping.representatives.length === 0) {
    throw new Error(
      "No non-conflicting source image groups remain after duplicate review."
    );
  }
  const entriesByLabel = new Map();

  for (const imageEntry of grouping.representatives) {
    const labelEntries = entriesByLabel.get(imageEntry.label) || [];
    labelEntries.push(imageEntry);
    entriesByLabel.set(imageEntry.label, labelEntries);
  }

  for (const labelEntries of entriesByLabel.values()) {
    labelEntries.sort((left, right) => left.digest.localeCompare(right.digest));
    const splits = getLabelSplits(labelEntries.length);

    labelEntries.forEach((imageEntry, index) => {
      imageEntry.split = splits[index];
    });
  }

  const splitCounts = {};
  for (const {
    source,
    label,
    imagePath,
    digest,
    sourceGroup,
    split,
  } of grouping.representatives) {
    const original = await readFile(imagePath);
    if (source.inputDirectory) {
      await inspectSoilImage(original);
    }

    const { image, augmentations } = await preprocessSoilImage(original, {
      augment: split === "train",
      maxDimension: soilModelImageMaxDimension,
    });
    const baseName = `${source.id}-${digest.slice(0, 16)}.jpg`;
    const relativePath = path.join(split, label, baseName);
    const destination = path.join(outputDirectory, relativePath);

    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, image);
    splitCounts[split] = (splitCounts[split] || 0) + 1;

    const entries = [
      {
        relativePath,
        augmentation: "none",
        sourceGroup,
      },
      ...(augmentations || []).map((buffer, index) => ({
        buffer,
        relativePath: path.join(
          split,
          label,
          `${source.id}-${digest.slice(0, 16)}-${index === 0 ? "flip" : "rotate-90"}.jpg`
        ),
        augmentation: index === 0 ? "horizontal-flip" : "rotate-90",
        sourceGroup,
      })),
    ];

    for (const entry of entries) {
      const entryPath = path.join(outputDirectory, entry.relativePath);

      if (entry.buffer) {
        await mkdir(path.dirname(entryPath), { recursive: true });
        await writeFile(entryPath, entry.buffer);
      }

      manifestRows.push(
        [
          digest,
          label,
          split,
          entry.relativePath.split(path.sep).join("/"),
          entry.augmentation,
          entry.sourceGroup,
          source.id,
          source.name,
          source.url,
          source.license,
          source.attribution,
          source.downloadedAt || "",
          source.permitsTraining,
          source.redistributable,
        ]
          .map(csvCell)
          .join(",")
      );
    }
  }

  await mkdir(outputDirectory, { recursive: true });
  await writeFile(
    path.join(outputDirectory, "manifest.csv"),
    `${manifestRows.join("\n")}\n`
  );
  await writeFile(
    path.join(outputDirectory, "curation-audit.json"),
    `${JSON.stringify(
      {
        source_images_seen: imageEntries.length,
        retained_source_images: grouping.representatives.length,
        same_label_near_duplicates_omitted: grouping.duplicateImagesOmitted,
        same_label_near_duplicate_groups: grouping.duplicateGroups,
        cross_label_conflicting_images_excluded:
          grouping.conflictingImagesExcluded,
        source_groups_by_label: Object.fromEntries(
          [...entriesByLabel].map(([label, entries]) => [label, entries.length])
        ),
        retained_source_groups_by_split: splitCounts,
        perceptual_grouping: {
          algorithm:
            "64-bit DCT perceptual hash and 64-bit difference hash on EXIF-oriented grayscale images",
          maximum_hamming_distance: {
            perceptual_hash: 4,
            difference_hash: 8,
          },
          cross_label_matches_excluded: grouping.conflicts,
        },
      },
      null,
      2
    )}\n`,
    "utf8"
  );

  console.log(
    `Curated ${grouping.representatives.length} independent image group(s) from ` +
      `${imageEntries.length} exact-unique source image(s); omitted ` +
      `${grouping.duplicateImagesOmitted} near-duplicate(s) and excluded ` +
      `${grouping.conflictingImagesExcluded} image(s) in cross-label groups. See ${path
      .relative(root, path.join(outputDirectory, "manifest.csv"))
      .split(path.sep)
      .join("/")}.`
  );
}

main().catch((error) => {
  console.error("Dataset curation failed:", error.message);
  process.exitCode = 1;
});
