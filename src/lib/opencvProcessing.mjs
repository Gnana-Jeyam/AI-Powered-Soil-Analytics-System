import { createRequire } from "node:module";
import path from "node:path";
import sharp from "sharp";

const maxImagePixels = 25_000_000;
export const soilModelImageMaxDimension = 224;
const nativeRequire = createRequire(
  path.join(process.cwd(), "package.json")
);
let openCvPromise;

export class SoilImageError extends Error {}

async function loadOpenCv() {
  if (!openCvPromise) {
    openCvPromise = nativeRequire("@techstark/opencv-js");
  }

  return openCvPromise;
}

export async function inspectSoilImage(input) {
  let metadata;

  try {
    metadata = await sharp(input, {
      failOn: "error",
      limitInputPixels: maxImagePixels,
    }).metadata();
  } catch (error) {
    if (
      /unsupported image format|corrupt|invalid|missing|pixel limit/i.test(
        error.message
      )
    ) {
      throw new SoilImageError(
        "The uploaded file is not a valid image or exceeds the pixel limit."
      );
    }

    throw error;
  }

  if (!["jpeg", "png", "webp"].includes(metadata.format)) {
    throw new SoilImageError(
      "Upload a JPEG, PNG, or WebP soil photo."
    );
  }

  return metadata;
}

function clampByte(value) {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function medianOfSorted(values) {
  if (!values.length) return 0;
  const copy = [...values].sort((a, b) => a - b);
  return copy[Math.floor(copy.length / 2)];
}

function rgbPixelDistanceLab(labData, offsetA, offsetB) {
  const dl = labData[offsetA] - labData[offsetB];
  const da = labData[offsetA + 1] - labData[offsetB + 1];
  const db = labData[offsetA + 2] - labData[offsetB + 2];
  return Math.hypot(dl * 0.7, da, db);
}

function applyDampenedWhiteBalance(rgbData, width, height) {
  const balanced = Uint8Array.from(rgbData);
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let count = 0;
  let minR = 255;
  let minG = 255;
  let minB = 255;
  let maxR = 0;
  let maxG = 0;
  let maxB = 0;

  for (let i = 0; i < width * height; i += 1) {
    const off = i * 3;
    const r = rgbData[off];
    const g = rgbData[off + 1];
    const b = rgbData[off + 2];

    if (r < minR) minR = r;
    if (g < minG) minG = g;
    if (b < minB) minB = b;
    if (r > maxR) maxR = r;
    if (g > maxG) maxG = g;
    if (b > maxB) maxB = b;

    const exg = 2 * g - r - b;
    const isClipped = r < 12 && g < 12 && b < 12;
    const isBlown = r > 246 && g > 246 && b > 246;
    const isSky = b > r + 18 && b > g + 8;
    const isGrass = exg > 24 && g > r + 12 && g > b + 10;

    if (!isClipped && !isBlown && !isSky && !isGrass) {
      sumR += r;
      sumG += g;
      sumB += b;
      count += 1;
    }
  }

  const hasImageContrast =
    maxR - minR > 8 || maxG - minG > 8 || maxB - minB > 8;

  if (!hasImageContrast || count < 8) {
    return { balanced, hasImageContrast };
  }

  const meanR = sumR / count;
  const meanG = sumG / count;
  const meanB = sumB / count;
  const gray = (meanR + meanG + meanB) / 3;

  // Dampen (35%) and tightly bound channel gains so red/yellow/black soils stay true to natural hue.
  const blend = 0.35;
  const gainR = clamp(1 + blend * (gray / Math.max(meanR, 1) - 1), 0.86, 1.16);
  const gainG = clamp(1 + blend * (gray / Math.max(meanG, 1) - 1), 0.88, 1.14);
  const gainB = clamp(1 + blend * (gray / Math.max(meanB, 1) - 1), 0.86, 1.16);

  for (let i = 0; i < width * height; i += 1) {
    const off = i * 3;
    const r = rgbData[off];
    const g = rgbData[off + 1];
    const b = rgbData[off + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    // Protect very dark soil from white-balance color shifts
    const shadowWeight = luma < 28 ? luma / 28 : 1;
    const effR = 1 + (gainR - 1) * shadowWeight;
    const effG = 1 + (gainG - 1) * shadowWeight;
    const effB = 1 + (gainB - 1) * shadowWeight;
    balanced[off] = clampByte(r * effR);
    balanced[off + 1] = clampByte(g * effG);
    balanced[off + 2] = clampByte(b * effB);
  }

  return { balanced, hasImageContrast };
}

function buildIlluminationCorrectedMat(cv, balancedData, width, height, track) {
  const sourceMat = track(
    cv.matFromArray(height, width, cv.CV_8UC3, balancedData)
  );
  const labMat = track(new cv.Mat());
  cv.cvtColor(sourceMat, labMat, cv.COLOR_RGB2Lab);

  const labChannels = track(new cv.MatVector());
  cv.split(labMat, labChannels);
  const origL = track(labChannels.get(0));
  const claheL = track(new cv.Mat());

  const clahe = new cv.CLAHE(1.6, new cv.Size(8, 8));
  try {
    clahe.apply(origL, claheL);
  } finally {
    clahe.delete();
  }

  // Blend CLAHE conservatively to normalize glare/shadows without washing dark Black soil to gray.
  const origLData = origL.data;
  const claheLData = claheL.data;
  let meanL = 0;
  for (let i = 0; i < origLData.length; i += 1) {
    meanL += origLData[i];
  }
  meanL /= Math.max(1, origLData.length);
  const claheWeight = meanL < 70 ? 0.22 : 0.36;

  const blendedL = track(new cv.Mat(height, width, cv.CV_8UC1));
  const blendedLData = blendedL.data;
  for (let i = 0; i < origLData.length; i += 1) {
    blendedLData[i] = clampByte(
      origLData[i] * (1 - claheWeight) + claheLData[i] * claheWeight
    );
  }

  labChannels.set(0, blendedL);
  const normalizedLab = track(new cv.Mat());
  cv.merge(labChannels, normalizedLab);

  const labRgb = track(new cv.Mat());
  cv.cvtColor(normalizedLab, labRgb, cv.COLOR_Lab2RGB);

  // Light bilateral filter reduces sensor noise while preserving grain & clod micro-texture.
  const denoised = track(new cv.Mat());
  cv.bilateralFilter(labRgb, denoised, 5, 16, 16, cv.BORDER_DEFAULT);

  const denoisedLab = track(new cv.Mat());
  cv.cvtColor(denoised, denoisedLab, cv.COLOR_RGB2Lab);

  return {
    correctedMat: denoised,
    labData: Uint8Array.from(denoisedLab.data),
  };
}

function computeLocalTextureMap(rgbData, width, height) {
  const tex = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const yPrev = Math.max(0, y - 1);
    const yNext = Math.min(height - 1, y + 1);
    for (let x = 0; x < width; x += 1) {
      const xPrev = Math.max(0, x - 1);
      const xNext = Math.min(width - 1, x + 1);
      const offL = (y * width + xPrev) * 3;
      const offR = (y * width + xNext) * 3;
      const offU = (yPrev * width + x) * 3;
      const offD = (yNext * width + x) * 3;

      const gx =
        Math.abs(rgbData[offR] - rgbData[offL]) +
        Math.abs(rgbData[offR + 1] - rgbData[offL + 1]) +
        Math.abs(rgbData[offR + 2] - rgbData[offL + 2]);
      const gy =
        Math.abs(rgbData[offD] - rgbData[offU]) +
        Math.abs(rgbData[offD + 1] - rgbData[offU + 1]) +
        Math.abs(rgbData[offD + 2] - rgbData[offU + 2]);
      tex[y * width + x] = (gx + gy) / 6;
    }
  }
  return tex;
}

function analyzeSceneCues(rawRgb, labData, texMap, width, height) {
  const totalPixels = width * height;
  const ringThickness = Math.max(2, Math.floor(Math.min(width, height) * 0.06));
  const topSkyLimit = Math.max(2, Math.floor(height * 0.55));
  const centerX0 = Math.floor(width * 0.25);
  const centerX1 = Math.ceil(width * 0.75);
  const centerY0 = Math.floor(height * 0.25);
  const centerY1 = Math.ceil(height * 0.75);

  const borderL = [];
  const borderA = [];
  const borderB = [];
  const borderTex = [];
  const centerL = [];
  const centerA = [];
  const centerB = [];
  const centerTex = [];

  let topSkyCount = 0;
  let topScannedCount = 0;
  let borderGreenCount = 0;
  let borderCount = 0;
  let centerGreenCount = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      const off = idx * 3;
      const r = rawRgb[off];
      const g = rawRgb[off + 1];
      const b = rawRgb[off + 2];
      const exg = 2 * g - r - b;
      const isSkyBlue = b > r + 18 && b > g + 8;
      const isGreen = exg >= 24 && g > r + 12 && g > b + 10;

      if (y < topSkyLimit) {
        topScannedCount += 1;
        if (isSkyBlue) topSkyCount += 1;
      }

      const inBorder =
        x < ringThickness ||
        x >= width - ringThickness ||
        y < ringThickness ||
        y >= height - ringThickness;
      if (inBorder) {
        borderCount += 1;
        if (isGreen) borderGreenCount += 1;
        if (idx % 2 === 0 || borderL.length < 400) {
          borderL.push(labData[off]);
          borderA.push(labData[off + 1]);
          borderB.push(labData[off + 2]);
          borderTex.push(texMap[idx]);
        }
      }

      if (x >= centerX0 && x < centerX1 && y >= centerY0 && y < centerY1) {
        if (isGreen) centerGreenCount += 1;
        if (idx % 2 === 0 || centerL.length < 400) {
          centerL.push(labData[off]);
          centerA.push(labData[off + 1]);
          centerB.push(labData[off + 2]);
          centerTex.push(texMap[idx]);
        }
      }
    }
  }

  const borderMed = {
    L: medianOfSorted(borderL),
    a: medianOfSorted(borderA),
    b: medianOfSorted(borderB),
    tex: medianOfSorted(borderTex),
  };
  const centerMed = {
    L: medianOfSorted(centerL),
    a: medianOfSorted(centerA),
    b: medianOfSorted(centerB),
    tex: medianOfSorted(centerTex),
  };

  const borderInteriorDeltaE = Math.hypot(
    (borderMed.L - centerMed.L) * 0.75,
    borderMed.a - centerMed.a,
    borderMed.b - centerMed.b
  );

  // Measure border chroma uniformity and smoothness (paper/concrete/studio background is smooth & consistent)
  let smoothBorderMatchCount = 0;
  let borderSamplesChecked = 0;
  for (let i = 0; i < borderL.length; i += 1) {
    borderSamplesChecked += 1;
    const dE = Math.hypot(
      (borderL[i] - borderMed.L) * 0.75,
      borderA[i] - borderMed.a,
      borderB[i] - borderMed.b
    );
    if (dE < 14 && borderTex[i] < Math.max(9, centerMed.tex * 0.6)) {
      smoothBorderMatchCount += 1;
    }
  }

  const skyRatio = topSkyCount / Math.max(1, topScannedCount);
  const borderGreenRatio = borderGreenCount / Math.max(1, borderCount);
  const centerCount = Math.max(1, (centerX1 - centerX0) * (centerY1 - centerY0));
  const centerGreenRatio = centerGreenCount / centerCount;
  const smoothBorderRatio =
    smoothBorderMatchCount / Math.max(1, borderSamplesChecked);

  // Also check bottom border soil continuity (for landscape photos where soil fills the bottom frame)
  let bottomEarthCount = 0;
  let bottomScanned = 0;
  const bottomStart = Math.floor(height * 0.8);
  for (let y = bottomStart; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      const off = idx * 3;
      const r = rawRgb[off];
      const g = rawRgb[off + 1];
      const b = rawRgb[off + 2];
      const exg = 2 * g - r - b;
      const isSky = b > r + 18 && b > g + 8;
      const isGrass = exg >= 24 && g > r + 12 && g > b + 10;
      bottomScanned += 1;
      if (!isSky && !isGrass) {
        bottomEarthCount += 1;
      }
    }
  }

  const hasSkyBackground = skyRatio > 0.08;
  const hasSignificantGreen = borderGreenRatio > 0.1 || centerGreenRatio > 0.14;
  const hasUniformBorderBackground =
    smoothBorderRatio > 0.45 && borderInteriorDeltaE > 15;
  const isCloseUpFullSoil =
    !hasSkyBackground &&
    !hasSignificantGreen &&
    !hasUniformBorderBackground &&
    borderInteriorDeltaE < 16 &&
    totalPixels >= 16;

  return {
    hasSkyBackground,
    hasSignificantGreen,
    hasUniformBorderBackground,
    isCloseUpFullSoil,
    skyRatio,
    borderGreenRatio,
    borderInteriorDeltaE,
    smoothBorderRatio,
    bottomEarthRatio: bottomEarthCount / Math.max(1, bottomScanned),
    borderMed,
    centerMed,
  };
}

function buildFinalMaskAndConfidence(cv, rawRgb, correctedMat, labData, texMap, width, height, hasImageContrast, track) {
  const totalPixels = width * height;
  const fullMask = () => new Uint8Array(totalPixels).fill(255);

  if (!hasImageContrast) {
    return {
      maskArray: fullMask(),
      backgroundRemoved: false,
      lowConfidenceFallback: true,
      segmentationConfidence: 0.0,
      segmentationMethod: "uniform_fallback",
      fallbackReason: "Image has insufficient contrast for background separation; color-corrected full image retained.",
      metrics: {
        foregroundRatio: 1.0,
        borderSeparationDeltaE: 0,
        removedSkyRatio: 0,
        removedGreenRatio: 0,
      },
    };
  }

  const cues = analyzeSceneCues(rawRgb, labData, texMap, width, height);

  if (cues.isCloseUpFullSoil) {
    return {
      maskArray: fullMask(),
      backgroundRemoved: false,
      lowConfidenceFallback: false,
      segmentationConfidence: 0.9,
      segmentationMethod: "closeup_soil_preserved",
      fallbackReason: "Full-frame close-up soil sample detected; soil pixels preserved intact without border cropping.",
      metrics: {
        foregroundRatio: 1.0,
        borderSeparationDeltaE: Number(cues.borderInteriorDeltaE.toFixed(2)),
        removedSkyRatio: 0,
        removedGreenRatio: 0,
      },
    };
  }

  const maskMat = track(
    new cv.Mat(height, width, cv.CV_8UC1, new cv.Scalar(cv.GC_PR_FGD))
  );
  const maskData = maskMat.data;
  const bgModel = track(new cv.Mat());
  const fgModel = track(new cv.Mat());
  const margin = Math.max(1, Math.floor(Math.min(width, height) * 0.02));
  const skyHorizonCeiling = Math.floor(height * 0.72);

  // Estimate landscape horizon if sky is present: find top row with dominant non-sky/non-grass earth pixels
  let landscapeEarthStartY = Math.floor(height * 0.65);
  if (cues.hasSkyBackground) {
    for (let y = Math.floor(height * 0.25); y < height - 2; y += 1) {
      let earthInRow = 0;
      for (let x = 0; x < width; x += 1) {
        const off = (y * width + x) * 3;
        const r = rawRgb[off];
        const g = rawRgb[off + 1];
        const b = rawRgb[off + 2];
        const exg = 2 * g - r - b;
        const isSky = b > r + 18 && b > g + 8;
        const isCloud =
          labData[off] > 195 &&
          Math.hypot(labData[off + 1] - 128, labData[off + 2] - 128) < 16;
        const isGrass = exg >= 24 && g > r + 12 && g > b + 10;
        if (!isSky && !isCloud && !isGrass) {
          earthInRow += 1;
        }
      }
      if (earthInRow / width >= 0.45) {
        landscapeEarthStartY = y;
        break;
      }
    }
  }

  let fgSeedCount = 0;
  let bgSeedCount = 0;
  const borderMed = cues.borderMed;
  const centerMed = cues.centerMed;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      const off = idx * 3;
      const r = rawRgb[off];
      const g = rawRgb[off + 1];
      const b = rawRgb[off + 2];
      const lVal = labData[off];
      const aVal = labData[off + 1];
      const bVal = labData[off + 2];
      const exg = 2 * g - r - b;
      const tex = texMap[idx];

      const isOuterMargin =
        x < margin ||
        x >= width - margin ||
        y < margin ||
        y >= height - margin;
      const isSky = b > r + 18 && b > g + 8;
      const isCloud =
        cues.hasSkyBackground &&
        y < landscapeEarthStartY &&
        lVal > 192 &&
        Math.hypot(aVal - 128, bVal - 128) < 18;
      const isGrass = exg >= 24 && g > r + 12 && g > b + 10;
      const distToBorder = Math.hypot(
        (lVal - borderMed.L) * 0.75,
        aVal - borderMed.a,
        bVal - borderMed.b
      );
      const distToCenter = Math.hypot(
        (lVal - centerMed.L) * 0.75,
        aVal - centerMed.a,
        bVal - centerMed.b
      );
      const isSmoothBorderLike =
        cues.hasUniformBorderBackground &&
        distToBorder < 15 &&
        distToBorder + 6 < distToCenter &&
        tex < Math.max(10, centerMed.tex * 0.55);

      // Protect dark textured soils (e.g. Black soil) from being treated as paper/shadow border
      const isDarkTexturedSoil =
        lVal < 90 && !isGrass && !isSky && tex >= Math.max(4, centerMed.tex * 0.35);

      if (cues.hasSkyBackground && (isSky || isCloud || (isGrass && y <= Math.max(landscapeEarthStartY + 2, skyHorizonCeiling)))) {
        maskData[idx] = cv.GC_BGD;
        bgSeedCount += 1;
      } else if (cues.hasSkyBackground && y < landscapeEarthStartY) {
        maskData[idx] = cv.GC_BGD;
        bgSeedCount += 1;
      } else if (isGrass) {
        maskData[idx] = isOuterMargin || exg > 32 ? cv.GC_BGD : cv.GC_PR_BGD;
        bgSeedCount += 1;
      } else if (!isDarkTexturedSoil && isSmoothBorderLike) {
        maskData[idx] = isOuterMargin ? cv.GC_BGD : cv.GC_PR_BGD;
        bgSeedCount += 1;
      } else if (!isOuterMargin && (distToCenter < 22 || isDarkTexturedSoil)) {
        const centralWeight =
          x >= Math.floor(width * 0.28) &&
          x < Math.ceil(width * 0.72) &&
          y >= (cues.hasSkyBackground ? landscapeEarthStartY + 1 : Math.floor(height * 0.28)) &&
          y < Math.ceil(height * 0.85);
        maskData[idx] = centralWeight ? cv.GC_FGD : cv.GC_PR_FGD;
        if (centralWeight) fgSeedCount += 1;
      } else if (isOuterMargin && cues.hasUniformBorderBackground && !isDarkTexturedSoil) {
        maskData[idx] = cv.GC_PR_BGD;
        bgSeedCount += 1;
      } else {
        maskData[idx] = cv.GC_PR_FGD;
      }
    }
  }

  if (cues.hasSkyBackground && landscapeEarthStartY < height - 1) {
    for (let y = Math.min(height - 1, landscapeEarthStartY + 2); y < height; y += 1) {
      for (let x = Math.floor(width * 0.25); x < Math.ceil(width * 0.75); x += 1) {
        const idx = y * width + x;
        const off = idx * 3;
        const r = rawRgb[off];
        const g = rawRgb[off + 1];
        const b = rawRgb[off + 2];
        if (2 * g - r - b < 20 && !(b > r + 18 && b > g + 8)) {
          maskData[idx] = cv.GC_FGD;
          fgSeedCount += 1;
        }
      }
    }
  }

  // Only invoke GrabCut if both foreground and background cues exist reliably
  if (bgSeedCount < 8 || fgSeedCount < 8) {
    return {
      maskArray: fullMask(),
      backgroundRemoved: false,
      lowConfidenceFallback: true,
      segmentationConfidence: 0.42,
      segmentationMethod: "insufficient_separation_retained",
      fallbackReason: "Could not isolate a distinct non-soil background; color-corrected full image retained.",
      metrics: {
        foregroundRatio: 1.0,
        borderSeparationDeltaE: Number(cues.borderInteriorDeltaE.toFixed(2)),
        removedSkyRatio: 0,
        removedGreenRatio: 0,
      },
    };
  }

  const rectInset = Math.min(margin, Math.max(0, Math.floor(Math.min(width, height) * 0.01)));
  cv.grabCut(
    correctedMat,
    maskMat,
    new cv.Rect(
      rectInset,
      rectInset,
      Math.max(1, width - rectInset * 2),
      Math.max(1, height - rectInset * 2)
    ),
    bgModel,
    fgModel,
    5,
    cv.GC_INIT_WITH_MASK
  );

  // Binary conversion + morphological closing (fill interior pores) & opening (remove isolated specks)
  const binMat = track(new cv.Mat(height, width, cv.CV_8UC1));
  const binData = binMat.data;
  for (let i = 0; i < totalPixels; i += 1) {
    const isFg = maskData[i] === cv.GC_FGD || maskData[i] === cv.GC_PR_FGD;
    binData[i] = isFg ? 255 : 0;
  }

  const kernel = track(
    cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3))
  );
  const cleaned = track(new cv.Mat());
  cv.morphologyEx(binMat, cleaned, cv.MORPH_CLOSE, kernel);
  cv.morphologyEx(cleaned, cleaned, cv.MORPH_OPEN, kernel);

  const finalMask = Uint8Array.from(cleaned.data);

  // Restore clear soil pixels along dark-soil regions unless flagged green/sky, or keep non-soil removals crisp
  let fgCount = 0;
  let fgL = [];
  let fgA = [];
  let fgB = [];
  let bgL = [];
  let bgA = [];
  let bgB = [];
  let bgSkyCount = 0;
  let bgGreenCount = 0;
  let fgTexSum = 0;
  let bgTexSum = 0;

  for (let i = 0; i < totalPixels; i += 1) {
    const off = i * 3;
    const y = Math.floor(i / width);
    const r = rawRgb[off];
    const g = rawRgb[off + 1];
    const b = rawRgb[off + 2];
    const exg = 2 * g - r - b;
    const isSky = b > r + 18 && b > g + 8;
    const isGreen = exg >= 24 && g > r + 12 && g > b + 10;

    // Dark soil safeguard against over-aggressive GrabCut pruning on non-border dark clods
    if (
      finalMask[i] === 0 &&
      !isGreen &&
      !isSky &&
      !(cues.hasSkyBackground && y < landscapeEarthStartY) &&
      !cues.hasUniformBorderBackground &&
      labData[off] < 85 &&
      texMap[i] >= Math.max(4, centerMed.tex * 0.4)
    ) {
      finalMask[i] = 255;
    }

    if (finalMask[i] > 127) {
      finalMask[i] = 255;
      fgCount += 1;
      fgTexSum += texMap[i];
      if (fgCount % 2 === 0 || fgL.length < 400) {
        fgL.push(labData[off]);
        fgA.push(labData[off + 1]);
        fgB.push(labData[off + 2]);
      }
    } else {
      finalMask[i] = 0;
      bgTexSum += texMap[i];
      if (isSky) bgSkyCount += 1;
      if (isGreen) bgGreenCount += 1;
      if ((i - fgCount) % 2 === 0 || bgL.length < 400) {
        bgL.push(labData[off]);
        bgA.push(labData[off + 1]);
        bgB.push(labData[off + 2]);
      }
    }
  }

  const fgRatio = fgCount / totalPixels;
  const bgCount = Math.max(1, totalPixels - fgCount);
  const fgMedL = medianOfSorted(fgL);
  const fgMedA = medianOfSorted(fgA);
  const fgMedB = medianOfSorted(fgB);
  const bgMedL = medianOfSorted(bgL);
  const bgMedA = medianOfSorted(bgA);
  const bgMedB = medianOfSorted(bgB);
  const sepDeltaE =
    bgL.length > 0 && fgL.length > 0
      ? Math.hypot((fgMedL - bgMedL) * 0.75, fgMedA - bgMedA, fgMedB - bgMedB)
      : 0;
  const removedSkyRatio = bgSkyCount / bgCount;
  const removedGreenRatio = bgGreenCount / bgCount;
  const texSeparation =
    fgTexSum / Math.max(1, fgCount) > bgTexSum / bgCount ? 0.15 : 0.0;

  let confidence = clamp(
    0.28 +
      0.38 * Math.min(1, sepDeltaE / 42) +
      0.2 * Math.min(1, removedSkyRatio + removedGreenRatio) +
      texSeparation,
    0.0,
    0.99
  );
  confidence = Number(confidence.toFixed(3));

  const insufficientForeground = fgRatio < 0.04;
  const negligibleBackground = fgRatio > 0.96;
  const lowConfidence =
    confidence < 0.45 && removedSkyRatio < 0.12 && removedGreenRatio < 0.12;

  if (insufficientForeground || negligibleBackground || lowConfidence) {
    return {
      maskArray: fullMask(),
      backgroundRemoved: false,
      lowConfidenceFallback: true,
      segmentationConfidence: confidence,
      segmentationMethod: "low_confidence_original_retained",
      fallbackReason: insufficientForeground
        ? "Detected soil region was too small to trust safely; color-corrected full image retained."
        : negligibleBackground
        ? "Soil occupies almost the entire frame; full color-corrected soil retained."
        : "Low segmentation confidence; color-corrected image retained to avoid erasing soil pixels.",
      metrics: {
        foregroundRatio: Number(fgRatio.toFixed(4)),
        borderSeparationDeltaE: Number(sepDeltaE.toFixed(2)),
        removedSkyRatio: Number(removedSkyRatio.toFixed(4)),
        removedGreenRatio: Number(removedGreenRatio.toFixed(4)),
      },
    };
  }

  return {
    maskArray: finalMask,
    backgroundRemoved: true,
    lowConfidenceFallback: false,
    segmentationConfidence: confidence,
    segmentationMethod: cues.hasSkyBackground
      ? "adaptive_horizon_exg_grabcut"
      : cues.hasSignificantGreen
      ? "adaptive_vegetation_exg_grabcut"
      : "adaptive_lab_border_grabcut",
    fallbackReason: null,
    metrics: {
      foregroundRatio: Number(fgRatio.toFixed(4)),
      borderSeparationDeltaE: Number(sepDeltaE.toFixed(2)),
      removedSkyRatio: Number(removedSkyRatio.toFixed(4)),
      removedGreenRatio: Number(removedGreenRatio.toFixed(4)),
    },
  };
}

function assessPreprocessImageQuality(rawRgb, width, height, foregroundRatio, hasImageContrast) {
  const totalPixels = Math.max(1, width * height);
  const luma = new Float32Array(totalPixels);
  let underexposedCount = 0;
  let overexposedCount = 0;

  for (let i = 0; i < totalPixels; i += 1) {
    const off = i * 3;
    const y =
      0.299 * rawRgb[off] +
      0.587 * rawRgb[off + 1] +
      0.114 * rawRgb[off + 2];
    luma[i] = y;
    if (y < 14) underexposedCount += 1;
    else if (y > 245) overexposedCount += 1;
  }

  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = y * width + x;
      const lap =
        -4 * luma[idx] +
        luma[idx - 1] +
        luma[idx + 1] +
        luma[idx - width] +
        luma[idx + width];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount += 1;
    }
  }

  const lapMean = lapCount > 0 ? lapSum / lapCount : 0;
  const blurScore =
    lapCount > 0 ? Math.max(0, lapSqSum / lapCount - lapMean * lapMean) : 0;
  const underexposedRatio = underexposedCount / totalPixels;
  const overexposedRatio = overexposedCount / totalPixels;
  const minDimension = Math.min(width, height);
  const isBlurry = blurScore < 18;
  const exposureStatus =
    overexposedRatio > 0.28
      ? "overexposed"
      : underexposedRatio > 0.45
      ? "underexposed"
      : "normal";
  const lowResolution = minDimension < 96;
  const insufficientSoilVisibility = !hasImageContrast || foregroundRatio < 0.15;

  const warnings = [];
  if (isBlurry) {
    warnings.push(
      `Image sharpness is low (Laplacian variance ${blurScore.toFixed(1)}); capture a clearer in-focus soil photo if available.`
    );
  }
  if (exposureStatus !== "normal") {
    warnings.push(
      `Image appears ${exposureStatus}; diffuse harsh glare or improve ambient lighting.`
    );
  }
  if (lowResolution) {
    warnings.push(
      `Input dimensions (${width}x${height}) are below 96px on the shortest side.`
    );
  }
  if (insufficientSoilVisibility) {
    warnings.push(
      "Visible soil coverage or contrast is low; retake closer to the exposed soil surface."
    );
  }

  return {
    blurScore: Number(blurScore.toFixed(2)),
    isBlurry,
    exposureStatus,
    underexposedRatio: Number(underexposedRatio.toFixed(4)),
    overexposedRatio: Number(overexposedRatio.toFixed(4)),
    lowResolution,
    insufficientSoilVisibility,
    resolution: `${width}x${height}`,
    warnings,
  };
}

export async function preprocessSoilImage(
  input,
  { augment = false, maxDimension = 1200, includeArtifacts = false } = {}
) {
  if (!Number.isInteger(maxDimension) || maxDimension < 4) {
    throw new RangeError("Image preprocessing dimension must be at least 4.");
  }

  const startedAt = Date.now();
  const cv = await loadOpenCv();
  const normalized = await sharp(input, {
    failOn: "error",
    limitInputPixels: maxImagePixels,
  })
    .rotate()
    .resize({
      width: maxDimension,
      height: maxDimension,
      fit: "inside",
      withoutEnlargement: true,
    })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = normalized.info;

  if (channels !== 3 || width < 4 || height < 4) {
    throw new SoilImageError("The image is too small to preprocess.");
  }

  const matrices = [];

  function track(matrix) {
    matrices.push(matrix);
    return matrix;
  }

  try {
    const rawRgb = new Uint8Array(normalized.data);
    const { balanced, hasImageContrast } = applyDampenedWhiteBalance(
      rawRgb,
      width,
      height
    );
    const { correctedMat, labData } = buildIlluminationCorrectedMat(
      cv,
      balanced,
      width,
      height,
      track
    );
    const texMap = computeLocalTextureMap(rawRgb, width, height);

    const seg = buildFinalMaskAndConfidence(
      cv,
      rawRgb,
      correctedMat,
      labData,
      texMap,
      width,
      height,
      hasImageContrast,
      track
    );

    const finalMaskMat = track(
      cv.matFromArray(height, width, cv.CV_8UC1, seg.maskArray)
    );
    const foreground = track(
      new cv.Mat(height, width, cv.CV_8UC3, new cv.Scalar(0, 0, 0))
    );
    correctedMat.copyTo(foreground, finalMaskMat);

    const processed = await sharp(Buffer.from(foreground.data), {
      raw: { width, height, channels: 3 },
    })
      .jpeg({ quality: 88 })
      .toBuffer();

    const quality = assessPreprocessImageQuality(
      rawRgb,
      width,
      height,
      seg.metrics?.foregroundRatio ?? 1,
      hasImageContrast
    );

    const basePayload = {
      image: processed,
      backgroundRemoved: seg.backgroundRemoved,
      lowConfidenceFallback: seg.lowConfidenceFallback,
      segmentationConfidence: seg.segmentationConfidence,
      segmentationMethod: seg.segmentationMethod,
      fallbackReason: seg.fallbackReason,
      quality,
      metrics: {
        ...seg.metrics,
        processingMs: Date.now() - startedAt,
        width,
        height,
      },
    };

    if (includeArtifacts) {
      const originalPreview = await sharp(Buffer.from(rawRgb), {
        raw: { width, height, channels: 3 },
      })
        .jpeg({ quality: 88 })
        .toBuffer();

      const maskPng = await sharp(Buffer.from(seg.maskArray), {
        raw: { width, height, channels: 1 },
      })
        .png()
        .toBuffer();

      // Background-removed comparison view using original unadjusted soil colors inside mask
      const rawMat = track(
        cv.matFromArray(height, width, cv.CV_8UC3, rawRgb)
      );
      const rawBgRemoved = track(
        new cv.Mat(height, width, cv.CV_8UC3, new cv.Scalar(0, 0, 0))
      );
      rawMat.copyTo(rawBgRemoved, finalMaskMat);
      const bgRemovedJpeg = await sharp(Buffer.from(rawBgRemoved.data), {
        raw: { width, height, channels: 3 },
      })
        .jpeg({ quality: 88 })
        .toBuffer();

      basePayload.originalImage = originalPreview;
      basePayload.maskImage = maskPng;
      basePayload.backgroundRemovedImage = bgRemovedJpeg;
    }

    if (!augment) {
      return basePayload;
    }

    return {
      ...basePayload,
      augmentations: await createFeaturePreservingAugmentations(
        cv,
        foreground,
        track
      ),
    };
  } finally {
    for (const matrix of matrices.reverse()) {
      matrix.delete();
    }
  }
}

async function createFeaturePreservingAugmentations(cv, image, track) {
  const flipped = track(new cv.Mat());
  const rotated = track(new cv.Mat());

  cv.flip(image, flipped, 1);
  cv.rotate(image, rotated, cv.ROTATE_90_CLOCKWISE);

  const encode = (matrix) =>
    sharp(Buffer.from(matrix.data), {
      raw: {
        width: matrix.cols,
        height: matrix.rows,
        channels: 3,
      },
    })
      .jpeg({ quality: 88 })
      .toBuffer();

  return Promise.all([encode(flipped), encode(rotated)]);
}
