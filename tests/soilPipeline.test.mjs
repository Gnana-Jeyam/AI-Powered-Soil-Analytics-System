import assert from "node:assert/strict";
import { execFile as execFileCallback } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import {
  inspectSoilImage,
  preprocessSoilImage,
  SoilImageError,
  soilModelImageMaxDimension,
} from "../src/lib/opencvProcessing.mjs";
import {
  groupImageEntries,
  inspectImageFingerprint,
} from "../scripts/imageGrouping.mjs";
import {
  parseSoilParameters,
  SoilInputError,
  validateFarmField,
} from "../src/lib/soilValidation.mjs";
import { privateJson } from "../src/lib/privateResponse.mjs";
import {
  analyzeSoil,
  screenNutrientDeficiency,
} from "../src/lib/soilAnalysis.js";
import { hashPassword, verifyPassword } from "../src/lib/passwords.mjs";
import { createStructuredSoilReportPdf } from "../src/lib/createReportPdf.mjs";
import { getAdvisory } from "../src/lib/recommendations.js";
import { reportText } from "../src/lib/reportLocalization.mjs";
import { createReportPdf } from "../src/lib/createReportPdf.mjs";
import { getDeficiencyModelStatus } from "../src/lib/deficiencyModel.mjs";
import { assessSoilHealth } from "../src/lib/soilHealth.mjs";

const execFile = promisify(execFileCallback);
const projectRootPath = fileURLToPath(new URL("../", import.meta.url));

const validParameters = {
  nitrogen: "140",
  phosphorus: "20",
  potassium: "110",
  ph: "6.5",
  moisture: "30",
  temperature: "22",
  organicMatter: "2.5",
};

test("marks private JSON responses as private and uncacheable", async () => {
  const response = privateJson(
    { error: "Sign in required." },
    {
      status: 401,
      headers: {
        "Cache-Control": "public, max-age=60",
        "X-Content-Type-Options": "nosniff",
      },
    }
  );

  assert.equal(response.status, 401);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  assert.deepEqual(await response.json(), { error: "Sign in required." });
});

test("enables laboratory deficiency ML only for the exact target and form schema", () => {
  const unavailable = getDeficiencyModelStatus({
    laboratoryDeficiencyClassification: {
      available: false,
      reason: "No trained laboratory deficiency classifier is configured.",
    },
  });
  const imageClassifier = getDeficiencyModelStatus({
    laboratoryDeficiencyClassification: {
      available: true,
      target: "soil_type",
      featureNames: ["nitrogen"],
    },
  });
  const legacyTabularCapability = getDeficiencyModelStatus({
    tabularClassification: {
      available: true,
      target: "Deficiency_Category",
      featureNames: ["nitrogen"],
    },
  });
  const unsupportedFeature = getDeficiencyModelStatus({
    laboratoryDeficiencyClassification: {
      available: true,
      target: "Deficiency_Category",
      featureNames: ["nitrogen", "sample_id"],
    },
  });
  const available = getDeficiencyModelStatus({
    laboratoryDeficiencyClassification: {
      available: true,
      target: "Deficiency_Category",
      featureNames: ["nitrogen", "ph"],
    },
  });

  assert.equal(unavailable.available, false);
  assert.equal(imageClassifier.available, false);
  assert.equal(legacyTabularCapability.available, false);
  assert.equal(unsupportedFeature.available, true);
  assert.equal(unsupportedFeature.supported, false);
  assert.equal(available.available, true);
  assert.equal(available.supported, true);
});

test("stores passwords as salted hashes and verifies them", async () => {
  const hash = await hashPassword("soil-safe-password");

  assert.notEqual(hash, "soil-safe-password");
  assert.match(hash, /^scrypt\$/);
  assert.equal(await verifyPassword("soil-safe-password", hash), true);
  assert.equal(await verifyPassword("different-password", hash), false);
  assert.equal(await verifyPassword("soil-safe-password", "invalid"), false);
});

async function createSoilSample() {
  const width = 80;
  const height = 60;
  const pixels = Buffer.alloc(width * height * 3);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const soil = x >= 15 && x < 65 && y >= 10 && y < 50;
      const offset = (y * width + x) * 3;
      pixels[offset] = soil ? 112 + ((x + y) % 25) : 230;
      pixels[offset + 1] = soil ? 74 + ((x * 3 + y) % 20) : 235;
      pixels[offset + 2] = soil ? 43 + ((x + y * 2) % 15) : 240;
    }
  }

  return sharp(pixels, {
    raw: { width, height, channels: 3 },
  })
    .png()
    .toBuffer();
}

async function createLandscapeSoilSample(width = 96, height = 80) {
  const pixels = Buffer.alloc(width * height * 3);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 3;
      const horizontalPosition = x / width;
      const verticalPosition = y / height;
      const isCloud =
        horizontalPosition >= 38 / 96 &&
        horizontalPosition < 58 / 96 &&
        verticalPosition >= 35 / 80 &&
        verticalPosition < 46 / 80;
      const isSky = verticalPosition < 55 / 80;
      const isGrass = verticalPosition < 60 / 80;

      if (isCloud) {
        pixels[offset] = 235;
        pixels[offset + 1] = 240;
        pixels[offset + 2] = 245;
      } else if (isSky) {
        pixels[offset] = 75;
        pixels[offset + 1] = 155;
        pixels[offset + 2] = 220;
      } else if (isGrass) {
        pixels[offset] = 45;
        pixels[offset + 1] = 165;
        pixels[offset + 2] = 45;
      } else {
        pixels[offset] = 105 + ((x + y) % 25);
        pixels[offset + 1] = 65 + ((x * 3 + y) % 18);
        pixels[offset + 2] = 38 + ((x + y * 2) % 14);
      }
    }
  }

  return sharp(pixels, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

test("validates and normalizes laboratory soil measurements", () => {
  const parsed = parseSoilParameters(validParameters);

  assert.equal(parsed.nitrogen, 140);
  assert.equal(parsed.ph, 6.5);
  assert.equal(validateFarmField("  North Farm ", "Farm name"), "North Farm");
});

test("rejects out-of-range values and missing farm fields", () => {
  assert.throws(
    () => parseSoilParameters({ ...validParameters, ph: "15" }),
    SoilInputError
  );
  assert.throws(() => parseSoilParameters({ ...validParameters, nitrogen: "" }));
  assert.throws(() => validateFarmField(" ", "Farm name"), SoilInputError);
});

for (const [parameter, value, nutrient] of [
  ["nitrogen", "139.9", "Nitrogen"],
  ["phosphorus", "9.9", "Phosphorus"],
  ["potassium", "109.9", "Potassium"],
]) {
  test(`screens low ${nutrient} as its nutrient deficiency`, () => {
    const result = screenNutrientDeficiency({
      ...validParameters,
      [parameter]: value,
    });

    assert.equal(result.category, `${nutrient} Deficiency`);
    assert.deepEqual(result.deficientNutrients, [nutrient]);
    assert.equal(
      result.nutrients.find((item) => item.name === nutrient).status,
      "Low"
    );
    assert.equal(result.method, "preliminary-rule-screen-v1");
  });
}

test("screens multiple low NPK values as multiple deficiencies", () => {
  const result = screenNutrientDeficiency({
    ...validParameters,
    nitrogen: "100",
    phosphorus: "5",
    potassium: "100",
  });

  assert.equal(result.category, "Multiple Nutrient Deficiencies");
  assert.deepEqual(result.deficientNutrients, [
    "Nitrogen",
    "Phosphorus",
    "Potassium",
  ]);
});

test("includes the screening category in saved soil analysis output", () => {
  const analysis = analyzeSoil({ ...validParameters, potassium: "100" });

  assert.equal(analysis.deficiencyScreening.category, "Potassium Deficiency");
  assert.ok(analysis.recommendations.some((item) => item.includes("Potassium")));
});

test("pH, moisture, and organic matter provide context but do not create NPK deficiency", () => {
  const result = screenNutrientDeficiency({
    ...validParameters,
    nitrogen: "140",
    phosphorus: "10",
    potassium: "110",
    ph: "4",
    moisture: "10",
    organicMatter: "0.5",
  });

  assert.equal(result.category, "No NPK Deficiency Detected");
  assert.deepEqual(result.deficientNutrients, []);
  assert.equal(result.contextFlags.length, 3);
});

test("rejects incomplete or non-numeric screening measurements", () => {
  assert.throws(
    () => screenNutrientDeficiency({ ...validParameters, nitrogen: "" }),
    /finite nitrogen measurement/
  );
  assert.throws(
    () => screenNutrientDeficiency({ ...validParameters, phosphorus: "abc" }),
    /finite phosphorus measurement/
  );
});

test("generates rule-based crop, fertilizer and soil-health advisory", () => {
  const advisory = getAdvisory(validParameters);

  assert.equal(advisory.crops.length > 0, true);
  assert.equal(advisory.fertilizers.length > 0, true);
  assert.equal(advisory.healthScore >= 0 && advisory.healthScore <= 100, true);
  assert.match(advisory.scoreMethod, /rule-based v1/i);
  assert.ok(advisory.crops[0].matchedChecks.length > 0);
  assert.equal(
    advisory.crops[0].matchedChecks.length +
      advisory.crops[0].unmatchedChecks.length,
    advisory.crops[0].totalCriteria
  );
});

test("localizes dynamic Tamil crop checks and fertilizer guidance", () => {
  const examples = [
    getAdvisory({
      nitrogen: 10,
      phosphorus: 1,
      potassium: 5,
      ph: 4.5,
      moisture: 5,
      temperature: 8,
      organicMatter: 0.2,
    }),
    getAdvisory({
      nitrogen: 200,
      phosphorus: 15,
      potassium: 120,
      ph: 6.5,
      moisture: 25,
      temperature: 25,
      organicMatter: 2,
    }),
  ];
  const displayedStrings = examples.flatMap((advisory) => [
    advisory.health,
    advisory.scoreMethod,
    advisory.cropScoreMethod,
    ...advisory.crops.flatMap((crop) => [
      crop.name,
      ...crop.matchedChecks,
      ...crop.unmatchedChecks,
    ]),
    ...advisory.fertilizers.flatMap((item) => [
      item.nutrient,
      ...item.options,
      item.guidance,
    ]),
  ]);

  for (const value of displayedStrings) {
    assert.notEqual(reportText(value, "ta"), value, `Missing Tamil translation: ${value}`);
  }
});

test("generates a valid downloadable PDF with Unicode font support", async () => {
  const pdf = await createReportPdf([
    "SOIL HEALTH REPORT",
    "வயல்: வடக்கு",
    "Nitrogen: 140 mg/kg",
  ]);
  const content = pdf.toString("latin1");
  assert.match(content, /^%PDF-/);
  assert.ok(content.includes("NotoSansTamil"));
  assert.match(content, /startxref\n\d+\n%%EOF/);
});

test("validates image bytes and applies OpenCV correction and segmentation", async () => {
  const input = await createSoilSample();
  const metadata = await inspectSoilImage(input);

  assert.equal(metadata.format, "png");

  const { image: output, backgroundRemoved } =
    await preprocessSoilImage(input);
  const outputMetadata = await sharp(output).metadata();

  assert.equal(outputMetadata.format, "jpeg");
  assert.equal(outputMetadata.width, 80);
  assert.equal(outputMetadata.height, 60);
  assert.equal(backgroundRemoved, true);
});

test("removes sky and clouds while preserving soil in landscape images", async () => {
  const { image, backgroundRemoved } = await preprocessSoilImage(
    await createLandscapeSoilSample()
  );
  const { data, info } = await sharp(image)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixelAt = (x, y) => data[(y * info.width + x) * info.channels];

  assert.equal(backgroundRemoved, true);
  assert.ok(pixelAt(48, 20) < 30, `sky should be removed (${pixelAt(48, 20)})`);
  assert.ok(
    pixelAt(48, 40) < 30,
    `clouds should be removed (${pixelAt(48, 40)})`
  );
  assert.ok(pixelAt(48, 57) < 30, "green horizon should be removed");
  assert.ok(pixelAt(48, 70) > 30, "soil should remain");
});

test("removes landscape background at the model inference resolution", async () => {
  const { image, backgroundRemoved } = await preprocessSoilImage(
    await createLandscapeSoilSample(640, 480),
    { maxDimension: soilModelImageMaxDimension }
  );
  const { data, info } = await sharp(image)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixelAt = (x, y) => data[(y * info.width + x) * info.channels];

  assert.equal(info.width, soilModelImageMaxDimension);
  assert.equal(info.height, 168);
  assert.equal(backgroundRemoved, true);
  assert.ok(pixelAt(112, 42) < 30, "sky should be removed");
  assert.ok(pixelAt(112, 84) < 30, "clouds should be removed");
  assert.ok(pixelAt(112, 119) < 30, "green horizon should be removed");
  assert.ok(pixelAt(112, 147) > 30, "soil should remain");
});

test("creates geometric training augmentations without resizing the sample", async () => {
  const result = await preprocessSoilImage(await createSoilSample(), {
    augment: true,
  });
  const flipMetadata = await sharp(result.augmentations[0]).metadata();
  const rotationMetadata = await sharp(result.augmentations[1]).metadata();

  assert.equal(result.augmentations.length, 2);
  assert.equal(flipMetadata.width, 80);
  assert.equal(flipMetadata.height, 60);
  assert.equal(rotationMetadata.width, 60);
  assert.equal(rotationMetadata.height, 80);
});

test("groups perceptual duplicates and excludes cross-label conflicts", async () => {
  const image = await sharp(await createSoilSample()).jpeg().toBuffer();
  const nearDuplicate = await sharp(image).png().toBuffer();
  const originalFingerprint = await inspectImageFingerprint(image);
  const duplicateFingerprint = await inspectImageFingerprint(nearDuplicate);
  const sameLabelEntries = [
    {
      label: "soil",
      digest: "a".repeat(64),
      sourcePath: "soil/original.jpg",
      ...originalFingerprint,
    },
    {
      label: "soil",
      digest: "b".repeat(64),
      sourcePath: "soil/copy.jpg",
      ...duplicateFingerprint,
    },
  ];
  const grouped = groupImageEntries(sameLabelEntries);

  assert.equal(grouped.representatives.length, 1);
  assert.equal(grouped.duplicateImagesOmitted, 1);
  assert.equal(grouped.representatives[0].sourceGroup.length, 64);

  const conflicting = groupImageEntries([
    sameLabelEntries[0],
    {
      ...sameLabelEntries[1],
      label: "different-soil",
    },
  ]);
  assert.equal(conflicting.representatives.length, 0);
  assert.equal(conflicting.conflictingImagesExcluded, 2);
  assert.equal(conflicting.conflicts.length, 1);
});

test("curates JPEGs through OpenCV and writes augmentations only for training", async () => {
  const temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), "soil-curation-")
  );
  const inputDirectory = path.join(temporaryDirectory, "input");
  const outputDirectory = path.join(temporaryDirectory, "output");
  const imageDirectory = path.join(inputDirectory, "insa-soil", "black");
  const original = await sharp(await createSoilSample())
    .jpeg({ quality: 90 })
    .toBuffer();
  const secondOriginal = await sharp(original).flop().toBuffer();
  const nearDuplicate = await sharp(original).png().toBuffer();

  try {
    await mkdir(imageDirectory, { recursive: true });
    await writeFile(path.join(imageDirectory, "sample.jpg"), original);
    await writeFile(path.join(imageDirectory, "sample-copy.png"), nearDuplicate);
    await writeFile(
      path.join(imageDirectory, "sample-flipped.jpg"),
      secondOriginal
    );
    await execFile(
      process.execPath,
      [
        "scripts/curate-dataset.mjs",
        "--source",
        "insa-soil",
        "--input",
        inputDirectory,
        "--output",
        outputDirectory,
      ],
      { cwd: projectRootPath }
    );

    const manifest = await readFile(
      path.join(outputDirectory, "manifest.csv"),
      "utf8"
    );
    const audit = JSON.parse(
      await readFile(path.join(outputDirectory, "curation-audit.json"), "utf8")
    );
    const rows = manifest.trim().split(/\r?\n/);
    const entries = rows
      .slice(1)
      .map((row) => row.slice(1, -1).split('","'));

    assert.equal(rows.length, 5);
    assert.equal(audit.same_label_near_duplicates_omitted, 1);
    assert.match(manifest, /"none"/);
    assert.match(manifest, /"horizontal-flip"/);
    assert.match(manifest, /"rotate-90"/);

    const trainEntries = entries.filter((entry) => entry[2] === "train");
    const validationEntries = entries.filter(
      (entry) => entry[2] === "validation"
    );
    const trainImage = trainEntries.find((entry) => entry[4] === "none");

    assert.equal(trainEntries.length, 3);
    assert.equal(validationEntries.length, 1);
    assert.equal(validationEntries[0][4], "none");

    const curatedImagePath = path.join(outputDirectory, trainImage[3]);
    const curatedImage = await readFile(curatedImagePath);

    assert.notDeepEqual(curatedImage, original);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test("supports a bounded output size for efficient dataset curation", async () => {
  const result = await preprocessSoilImage(await createSoilSample(), {
    maxDimension: 32,
  });
  const metadata = await sharp(result.image).metadata();

  assert.equal(metadata.width, 32);
  assert.equal(metadata.height, 24);
  await assert.rejects(
    preprocessSoilImage(await createSoilSample(), { maxDimension: 3 }),
    RangeError
  );
});

test("keeps a color-corrected image when GrabCut cannot separate its background", async () => {
  const width = 32;
  const height = 32;
  const input = await sharp(
    Buffer.alloc(width * height * 3, 120),
    { raw: { width, height, channels: 3 } }
  )
    .png()
    .toBuffer();

  const result = await preprocessSoilImage(input);
  const metadata = await sharp(result.image).metadata();

  assert.equal(result.backgroundRemoved, false);
  assert.equal(metadata.format, "jpeg");
  assert.equal(metadata.width, width);
  assert.equal(metadata.height, height);
});

test("rejects unsupported image bytes", async () => {
  await assert.rejects(
    inspectSoilImage(Buffer.from("not an image")),
    SoilImageError
  );
});

test("supports optional electrical conductivity in soil parameter parsing", () => {
  const withoutEc = parseSoilParameters(validParameters);
  assert.equal(withoutEc.ec, undefined);

  const withEc = parseSoilParameters({ ...validParameters, ec: "1.4" });
  assert.equal(withEc.ec, 1.4);

  assert.throws(
    () => parseSoilParameters({ ...validParameters, ec: "55" }),
    SoilInputError
  );
});

test("computes transparent soil health score and provisional degradation risk without treating missing values as normal", () => {
  const full = assessSoilHealth({
    nitrogen: 90,
    phosphorus: 15,
    potassium: 140,
    ph: 6.4,
    moisture: 28,
    temperature: 24,
    organicMatter: 1.8,
  });
  assert.ok(full.soilHealthScore >= 0 && full.soilHealthScore <= 100);
  assert.ok(full.degradationRiskIndex >= 0 && full.degradationRiskIndex <= 100);
  assert.equal(full.degradationRiskModelType, "provisional-rule-based");
  assert.equal(full.nutrientDeficiencyDiagnosis.ruleBasedCategory, "Nitrogen Deficiency");

  const partial = assessSoilHealth({ nitrogen: 200, ph: 6.5 });
  assert.ok(partial.missingIndicators.includes("Phosphorus (P)"));
  assert.ok(partial.completenessRatio < 1);
  assert.ok(partial.factorBreakdown.some((item) => item.sourceType === "missing"));
});

test("supports optional soilType and ec in validation and deficiency capability matching", () => {
  const withSoilType = parseSoilParameters({
    ...validParameters,
    ec: "0.9",
    soilType: "Black Soil",
  });
  assert.equal(withSoilType.ec, 0.9);
  assert.equal(withSoilType.soilType, "Black Soil");

  const statusWithEcAndSoil = getDeficiencyModelStatus({
    laboratoryDeficiencyClassification: {
      available: true,
      target: "Deficiency_Category",
      featureNames: ["nitrogen", "phosphorus", "potassium", "ph", "ec", "soilType"],
    },
  });
  assert.equal(statusWithEcAndSoil.available, true);
  assert.equal(statusWithEcAndSoil.supported, true);
});

test("preserves full close-up dark soil and builds 4-stage visual comparison artifacts", async () => {
  const width = 96;
  const height = 72;
  const darkSoilPixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const off = (y * width + x) * 3;
      const grain = (x * 7 + y * 13) % 24;
      darkSoilPixels[off] = 36 + grain;
      darkSoilPixels[off + 1] = 32 + grain;
      darkSoilPixels[off + 2] = 28 + Math.floor(grain * 0.8);
    }
  }
  const input = await sharp(darkSoilPixels, {
    raw: { width, height, channels: 3 },
  })
    .png()
    .toBuffer();

  const res = await preprocessSoilImage(input, { includeArtifacts: true });
  assert.equal(res.segmentationMethod, "closeup_soil_preserved");
  assert.equal(res.lowConfidenceFallback, false);
  assert.ok(res.segmentationConfidence >= 0.7);
  assert.ok(Buffer.isBuffer(res.originalImage));
  assert.ok(Buffer.isBuffer(res.maskImage));
  assert.ok(Buffer.isBuffer(res.backgroundRemovedImage));
  const maskMeta = await sharp(res.maskImage).metadata();
  assert.equal(maskMeta.format, "png");
});

test("removes green grass border while preserving soil core", async () => {
  const width = 96;
  const height = 72;
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const off = (y * width + x) * 3;
      const isSoil = x >= 22 && x < 74 && y >= 16 && y < 56;
      if (isSoil) {
        const g = (x * 5 + y * 3) % 22;
        pixels[off] = 115 + g;
        pixels[off + 1] = 75 + g;
        pixels[off + 2] = 45 + Math.floor(g * 0.6);
      } else {
        pixels[off] = 40;
        pixels[off + 1] = 165;
        pixels[off + 2] = 38;
      }
    }
  }
  const input = await sharp(pixels, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
  const res = await preprocessSoilImage(input, { includeArtifacts: true });
  assert.equal(res.backgroundRemoved, true);
  assert.ok(res.segmentationConfidence > 0.5);
  const { data, info } = await sharp(res.image)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const centerR = data[(36 * info.width + 48) * 3];
  const cornerG = data[(5 * info.width + 5) * 3 + 1];
  assert.ok(centerR > 50, "soil core should be preserved");
  assert.ok(cornerG < 30, "grass corner should be removed");
});

test("reports blur, exposure, resolution, and visibility diagnostics cleanly", async () => {
  const blurryOverexposed = await sharp(
    Buffer.alloc(48 * 48 * 3, 250),
    { raw: { width: 48, height: 48, channels: 3 } }
  )
    .png()
    .toBuffer();

  const res = await preprocessSoilImage(blurryOverexposed, { includeArtifacts: true });
  assert.equal(res.quality.isBlurry, true);
  assert.equal(res.quality.exposureStatus, "overexposed");
  assert.equal(res.quality.lowResolution, true);
  assert.equal(res.quality.resolution, "48x48");
  assert.ok(res.quality.warnings.length >= 3);
});

test("generates dynamically paginated structured PDFs across short, full, and long multi-page scenarios", async () => {
  const sampleImage = await createSoilSample();

  // 1. Minimal report without Grad-CAM, SHAP, or image
  const minimalPdf = await createStructuredSoilReportPdf({
    language: "en",
    t: (v) => v,
    reportId: "00000000-0000-4000-8000-000000000002",
    sampleId: "SMP-MIN-01",
    userName: "Analyst",
    userEmail: "analyst@example.com",
    farmName: "South Block",
    fieldName: "Plot 2",
    analysisDateFormatted: "2026-12-15",
    generatedAtFormatted: "2026-12-15",
    soilTypeDisplay: "Red Soil",
    soilTypeConfidencePct: "N/A",
    soilTypeUncertain: true,
    soilTextureDisplay: "Unavailable",
    modelVersionSummary: "Rule-based screening",
    deficiencyHeadline: "Nitrogen Deficiency",
    deficiencySourceLabel: "Preliminary Rule-Based Screening",
    deficiencyConfidencePct: "N/A",
    soilHealthScore: 62,
    soilQualityCategory: "Needs attention",
    degradationRiskIndex: 42,
    degradationRiskCategory: "Moderate",
    parameters: { nitrogen: 90, phosphorus: 15, potassium: 130, ph: 6.5, moisture: 28, temperature: 25, organicMatter: 1.2 },
    labTable: [
      { parameter: "Nitrogen (N)", measured: "90 mg/kg", reference: ">= 140 mg/kg", status: "Low", interpretation: "Supplement nitrogen." },
    ],
    executiveSummary: "Minimal report without explainability binaries.",
    shapContributions: [],
    priorityActions: ["Retest soil after compost amendment."],
  });
  const minimalPages = (minimalPdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length;
  assert.ok(Buffer.isBuffer(minimalPdf) && minimalPdf.length > 5000);
  assert.ok(minimalPages >= 2 && minimalPages <= 4, `Expected compact pagination (got ${minimalPages})`);

  // 2. Full report with images, Grad-CAM, SHAP, and extended recommendations/tables
  const fullPdf = await createStructuredSoilReportPdf({
    language: "en",
    t: (v) => v,
    reportId: "00000000-0000-4000-8000-000000000001",
    sampleId: "SMP-FULL-01",
    userName: "Srinivasan Sundaramoorthy Agricultural Research Consortium Member",
    userEmail: "srinivasan.long.address@soil-analytics.example.org",
    farmName: "Cauvery Delta Organic Cooperative Agricultural Station",
    fieldName: "North Black Cotton Experimental Block - Sector 4B",
    imageFilename: "black_cotton_field_plot_4b.jpg",
    analysisDateFormatted: "2026-12-15 11:45:00",
    generatedAtFormatted: "2026-12-15 12:15:00",
    originalImageBuffer: sampleImage,
    processedImageBuffer: sampleImage,
    soilTypeDisplay: "Black Soil",
    soilTypeConfidencePct: "94.2%",
    soilTypeUncertain: false,
    soilTopClasses: [
      { label: "black_soil", score: 0.942 },
      { label: "alluvial_soil", score: 0.038 },
      { label: "red_soil", score: 0.012 },
    ],
    soilTextureDisplay: "Unavailable (Manual observation required)",
    modelVersionSummary: "CNN: efficientnet_b0-v3 | Deficiency: xgboost-v1",
    segmentationMethod: "closeup_soil_preserved",
    visibleSymptomSummary: "Healthy Leaf (97.5%)",
    deficiencyHeadline: "Nitrogen Deficiency",
    deficiencySourceLabel: "XGBClassifier (Trained ML)",
    deficiencyConfidencePct: "96.0%",
    individualNutrientsList: [
      { label: "Nitrogen (N)", valueDisplay: "92 mg/kg", status: "Low", deficient: true },
      { label: "Phosphorus (P)", valueDisplay: "22 mg/kg", status: "Normal", deficient: false },
      { label: "Potassium (K)", valueDisplay: "165 mg/kg", status: "Normal", deficient: false },
    ],
    soilHealthScore: 76,
    soilQualityCategory: "Good",
    degradationRiskIndex: 28,
    degradationRiskCategory: "Low",
    parameters: { nitrogen: 92, phosphorus: 22, potassium: 165, ph: 6.7, moisture: 32, temperature: 25, organicMatter: 1.8 },
    labTable: Array.from({ length: 14 }, (_, idx) => ({
      parameter: idx < 4 ? ["Nitrogen (N)", "Phosphorus (P)", "Potassium (K)", "Soil pH"][idx] : `Extended Soil Parameter #${idx + 1}`,
      measured: `${80 + idx * 5} unit`,
      reference: "Documented range",
      status: idx % 3 === 0 ? "Low" : "Good",
      interpretation: "Detailed multi-line interpretation confirming wrapped text height calculations and clean header repetition across page transitions.",
    })),
    executiveSummary: "Test dossier executive summary with full dynamic flow.",
    imageAndHybridSummary: "Adaptive OpenCV segmentation completed.",
    gradcamTargetLayer: "features.8",
    gradcamOverlayBuffer: sampleImage,
    gradcamHeatmapBuffer: sampleImage,
    shapContributions: Array.from({ length: 12 }, (_, idx) => ({
      feature: idx % 2 === 0 ? `nitrogen_factor_${idx}` : `phosphorus_factor_${idx}`,
      value: 50 + idx * 3,
      contribution: idx % 2 === 0 ? 1.42 / (idx + 1) : -0.65 / (idx + 1),
    })),
    fertilizerLines: Array.from({ length: 8 }, (_, idx) => `Fertilizer recommendation step ${idx + 1}: Apply balanced organic and mineral amendments based on calibrated soil testing and crop stage timing.`),
    irrigationSummary: "Moisture is optimal at 32%; schedule regular crop-coefficient irrigation intervals.",
    cropLines: ["Maize (82% rule match)", "Cotton (78% rule match)", "Groundnut (74% rule match)"],
    keyFindings: ["Nitrogen deficiency detected via XGBoost.", "Soil texture requires manual ribbon confirmation."],
    priorityActions: Array.from({ length: 8 }, (_, idx) => `Priority Action ${idx + 1}: Execute field verification, compost incorporation, and split macronutrient application before sowing.`),
  });

  const fullPages = (fullPdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length;
  assert.ok(Buffer.isBuffer(fullPdf) && fullPdf.length > 8000);
  assert.ok(fullPages >= minimalPages, `Extended report (${fullPages}) should paginate naturally (>= ${minimalPages})`);

  // 3. Language consistency and zero unwanted branding across en, ta, hi, kn
  for (const lang of ["en", "ta", "hi", "kn"]) {
    const langPdf = await createStructuredSoilReportPdf({
      language: lang,
      reportId: "00000000-0000-4000-8000-000000000009",
      sampleId: `SMP-LANG-${lang.toUpperCase()}`,
      userName: "Analyst",
      userEmail: "analyst@soil-analytics.example.org",
      farmName: "Cauvery Plot",
      fieldName: "Sector 1",
      analysisDateFormatted: "2026-12-15 10:00",
      generatedAtFormatted: "2026-12-15 12:00",
      originalImageBuffer: sampleImage,
      processedImageBuffer: sampleImage,
      soilTypeDisplay: "Black Soil",
      soilTypeConfidencePct: "94.2%",
      soilTypeUncertain: false,
      deficiencyHeadline: "Nitrogen Deficiency",
      deficiencyIsMl: true,
      deficiencyConfidencePct: "96.0%",
      soilHealthScore: 78,
      soilQualityCategory: "Good",
      degradationRiskIndex: 24,
      degradationRiskCategory: "Low Risk",
      parameters: { nitrogen: 95, phosphorus: 22, potassium: 165, ph: 6.7, moisture: 32, temperature: 25, organicMatter: 1.8 },
      labTable: [
        { parameter: "Nitrogen (N)", measured: "95 mg/kg", reference: ">= 140 mg/kg", status: "Low", interpretation: "Below preliminary cutoff; monitor foliage and plan nitrogen replenishment." },
      ],
      gradcamTargetLayer: "features.8",
      gradcamOverlayBuffer: sampleImage,
      gradcamHeatmapBuffer: sampleImage,
      shapContributions: [{ feature: "nitrogen", value: 95, contribution: 1.5 }],
      priorityActions: ["Nitrogen is below the preliminary screening cutoff. Confirm with a calibrated soil test."],
    });
    assert.ok(Buffer.isBuffer(langPdf) && langPdf.length > 8000, `Expected non-empty PDF for ${lang}`);
    const pageCount = (langPdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length;
    assert.ok(pageCount >= 2, `Expected multi-page PDF for ${lang}`);
    const asciiRaw = langPdf.toString("latin1");
    assert.equal(/neer[\s-]*setu|neeru[\s-]*settu/i.test(asciiRaw), false, `Unwanted branding detected in ${lang} PDF`);
  }
});
