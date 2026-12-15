import PDFDocument from "pdfkit";
import path from "node:path";
import {
  formatDegradationRiskExplanation,
  formatExecutiveSummary,
  formatFooterText,
  formatGradcamSubtitle,
  formatImageAndHybridSummary,
  formatImageCaptions,
  formatPageNumber,
  formatSectionBadge,
  formatShapImpact,
  formatSoilHealthExplanation,
  getReportLanguageDisplayName,
  normalizeReportLanguage,
  reportDeficiencyLabel,
  reportFeatureLabel,
  reportSoilClass,
  reportText,
} from "./reportLocalization.mjs";

const FONT_PATHS = {
  enRegular: path.join(process.cwd(), "public", "fonts", "NotoSans-Regular.ttf"),
  enBold: path.join(process.cwd(), "public", "fonts", "NotoSans-Bold.ttf"),
  ta: path.join(process.cwd(), "public", "fonts", "NotoSansTamil-VF.ttf"),
  hi: path.join(process.cwd(), "public", "fonts", "NotoSansDevanagari-VF.ttf"),
  kn: path.join(process.cwd(), "public", "fonts", "NotoSansKannada-VF.ttf"),
};

const PALETTE = {
  navy: "#062a48",
  sectionBg: "#074463",
  cobalt: "#0284c7",
  cyan: "#06b6d4",
  teal: "#0d9488",
  emerald: "#059669",
  mintBg: "#ecfdf5",
  mintBorder: "#a7f3d0",
  aquaBg: "#f0f9ff",
  aquaBorder: "#bae6fd",
  slateBg: "#f8fafc",
  cardBorder: "#cbd5e1",
  tableStripe: "#f4fafc",
  tableBorder: "#dbeafe",
  text: "#0f172a",
  muted: "#475569",
  amber: "#b45309",
  amberBg: "#fffbeb",
  amberBorder: "#fcd34d",
  red: "#dc2626",
  redBg: "#fee2e2",
};

function safeStr(val, fallback = "N/A") {
  if (val === null || val === undefined || val === "") return fallback;
  return String(val);
}

function statusColors(rawStatus) {
  const s = String(rawStatus || "").toLowerCase();
  if (
    [
      "good",
      "optimal",
      "near neutral",
      "non-saline",
      "low risk",
      "adequate",
      "normal",
      "no detected deficiency",
      "no deficiency",
      "healthy",
      "நல்லது",
      "சிறந்தது",
      "போதுமானது",
      "अच्छा",
      "उत्तम",
      "पर्याप्त",
      "ಉತ್ತಮ",
      "ಸಾಕಷ್ಟು",
    ].some((k) => s.includes(k))
  ) {
    return { fg: "#065f46", bg: "#d1fae5" };
  }
  if (
    ["medium", "moderate", "slightly", "needs attention", "provisional", "uncertain"].some(
      (k) => s.includes(k)
    )
  ) {
    return { fg: "#92400e", bg: "#fef3c7" };
  }
  if (["not measured", "unavailable", "manual", "not scanned"].some((k) => s.includes(k))) {
    return { fg: "#334155", bg: "#e2e8f0" };
  }
  return { fg: "#991b1b", bg: "#fee2e2" };
}

function drawPinnedText(doc, str, x, y, options = {}) {
  const prevTop = doc.page.margins.top;
  const prevBottom = doc.page.margins.bottom;
  doc.page.margins.top = 0;
  doc.page.margins.bottom = 0;
  doc.text(str, x, y, options);
  doc.page.margins.top = prevTop;
  doc.page.margins.bottom = prevBottom;
}

function drawCardBox(doc, x, y, w, h, borderColor = PALETTE.cardBorder, fillColor = "#ffffff") {
  doc.save();
  doc.roundedRect(x, y, w, h, 5).lineWidth(0.75).fillAndStroke(fillColor, borderColor);
  doc.restore();
}

function openImageSafe(doc, buffer) {
  if (!buffer || buffer.length < 16) return null;
  try {
    const img = doc.openImage(buffer);
    if (!img || !img.width || !img.height) return null;
    return img;
  } catch {
    return null;
  }
}

function resolvePdfFonts(doc, language) {
  doc.registerFont("NotoSans", FONT_PATHS.enRegular);
  doc.registerFont("NotoSansBold", FONT_PATHS.enBold);
  doc.registerFont("NotoSansTamil", FONT_PATHS.ta);
  doc.registerFont("NotoSansDevanagari", FONT_PATHS.hi);
  doc.registerFont("NotoSansKannada", FONT_PATHS.kn);

  if (language === "ta") {
    return { fontRegular: "NotoSansTamil", fontBold: "NotoSansTamil" };
  }
  if (language === "hi") {
    return { fontRegular: "NotoSansDevanagari", fontBold: "NotoSansDevanagari" };
  }
  if (language === "kn") {
    return { fontRegular: "NotoSansKannada", fontBold: "NotoSansKannada" };
  }
  return { fontRegular: "NotoSans", fontBold: "NotoSansBold" };
}

function createFlowManager(doc, { marginX, topY, bottomLimit, fontBold, fontRegular, language, tr }) {
  const pageW = doc.page.width;
  const contentW = pageW - marginX * 2;
  let y = 0;

  function addPage() {
    doc.addPage();
    y = topY;
  }

  function ensureSpace(neededH, onPageBreak = null) {
    if (y + neededH > bottomLimit) {
      addPage();
      if (typeof onPageBreak === "function") {
        onPageBreak();
      }
      return true;
    }
    return false;
  }

  function measureText(str, width, fontSize, fontName = fontRegular, lineGap = 2.5) {
    doc.font(fontName).fontSize(fontSize);
    return doc.heightOfString(safeStr(str, ""), { width, lineGap });
  }

  function drawSectionHeader(numStr, title, minFollowH = 44) {
    const headerH = 26;
    ensureSpace(headerH + 8 + minFollowH);
    const badgeW = 74;
    const badgeLabel = formatSectionBadge(numStr, language);
    doc.save();
    doc.roundedRect(marginX, y, badgeW, 18, 3).fill(PALETTE.sectionBg);
    doc
      .font(fontBold)
      .fontSize(7.2)
      .fillColor("#e0f2fe")
      .text(badgeLabel, marginX + 2, y + 4.5, {
        width: badgeW - 4,
        align: "center",
        lineBreak: false,
      });
    doc
      .font(fontBold)
      .fontSize(11.5)
      .fillColor(PALETTE.navy)
      .text(title, marginX + badgeW + 10, y + 1.5, {
        width: contentW - badgeW - 10,
      });
    const titleBottom =
      y + Math.max(22, doc.heightOfString(title, { width: contentW - badgeW - 10 }) + 4);
    doc
      .moveTo(marginX, titleBottom)
      .lineTo(marginX + contentW, titleBottom)
      .lineWidth(1.1)
      .stroke(PALETTE.cobalt);
    doc.restore();
    y = titleBottom + 10;
  }

  function drawUnavailableNotice(message) {
    const msgH = measureText(message, contentW - 24, 8.5, fontRegular, 2.5);
    const boxH = Math.max(36, msgH + 18);
    ensureSpace(boxH + 10);
    drawCardBox(doc, marginX, y, contentW, boxH, "#cbd5e1", PALETTE.slateBg);
    doc
      .font(fontRegular)
      .fontSize(8.5)
      .fillColor(PALETTE.muted)
      .text(message, marginX + 12, y + 9, { width: contentW - 24, lineGap: 2.5 });
    y += boxH + 12;
  }

  function drawFramedImage(imgInfo, x, boxY, boxW, frameH, caption) {
    drawCardBox(doc, x, boxY, boxW, frameH, PALETTE.cardBorder, "#f8fafc");
    const pad = 8;
    const innerW = boxW - pad * 2;
    const innerH = frameH - pad * 2;
    if (imgInfo) {
      const scale = Math.min(innerW / imgInfo.width, innerH / imgInfo.height);
      const drawW = imgInfo.width * scale;
      const drawH = imgInfo.height * scale;
      const drawX = x + pad + (innerW - drawW) / 2;
      const drawY = boxY + pad + (innerH - drawH) / 2;
      doc.image(imgInfo, drawX, drawY, { width: drawW, height: drawH });
      doc.save();
      doc.rect(drawX, drawY, drawW, drawH).lineWidth(0.5).stroke("#94a3b8");
      doc.restore();
    } else {
      doc
        .font(fontRegular)
        .fontSize(8.5)
        .fillColor(PALETTE.muted)
        .text(tr("Image unavailable"), x + 12, boxY + frameH / 2 - 6, {
          width: boxW - 24,
          align: "center",
        });
    }
    const capY = boxY + frameH + 6;
    doc
      .font(fontBold)
      .fontSize(7.8)
      .fillColor(PALETTE.muted)
      .text(caption, x, capY, { width: boxW, align: "center", lineGap: 2 });
    return capY + measureText(caption, boxW, 7.8, fontBold, 2) + 4;
  }

  return {
    get y() {
      return y;
    },
    set y(val) {
      y = val;
    },
    contentW,
    pageW,
    bottomLimit,
    addPage,
    ensureSpace,
    measureText,
    drawSectionHeader,
    drawUnavailableNotice,
    drawFramedImage,
  };
}

export function createStructuredSoilReportPdf(data) {
  return new Promise((resolve, reject) => {
    const language = normalizeReportLanguage(data.language);
    const tr = (text) => {
      if (typeof data.t === "function") {
        const custom = data.t(text);
        if (custom && custom !== text) return custom;
      }
      return reportText(text, language);
    };

    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 42, bottom: 42, left: 42, right: 42 },
      bufferPages: true,
      info: {
        Title: `${tr("Soil Laboratory & AI Diagnostic Report")} - ${safeStr(data.sampleId || data.reportId)}`,
        Author: tr("AI-Powered Soil Analytics System"),
        Subject: tr("Soil Laboratory & AI Diagnostic Report"),
      },
    });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));

    const { fontRegular, fontBold } = resolvePdfFonts(doc, language);

    const marginX = 42;
    const flow = createFlowManager(doc, {
      marginX,
      topY: 52,
      bottomLimit: doc.page.height - 48,
      fontBold,
      fontRegular,
      language,
      tr,
    });
    const { contentW, pageW } = flow;

    // =========================================================================
    // 1. REPORT TITLE & PROJECT INFORMATION
    // =========================================================================
    const systemTitle = tr("AI-POWERED SOIL ANALYTICS SYSTEM");
    const reportMainTitle = tr("Soil Laboratory & AI Diagnostic Report");
    const mainTitleH = flow.measureText(reportMainTitle, contentW, 18.5, fontBold, 2);
    const metaHeaderStr =
      `${tr("Report ID")}: ${safeStr(data.reportId)}   |   ${tr("Sample ID")}: ${safeStr(data.sampleId)}\n` +
      `${tr("Generated")}: ${safeStr(data.generatedAtFormatted)}   |   ${tr("Language")}: ${getReportLanguageDisplayName(language)}`;
    const metaHeaderH = flow.measureText(metaHeaderStr, contentW, 8.3, fontRegular, 3);
    const headerH = Math.max(114, 42 + mainTitleH + 6 + metaHeaderH + 18);

    doc.save();
    doc.rect(0, 0, pageW, headerH).fill(PALETTE.navy);
    doc.rect(0, headerH - 5, pageW * 0.6, 5).fill(PALETTE.cyan);
    doc.rect(pageW * 0.6, headerH - 5, pageW * 0.4, 5).fill(PALETTE.emerald);
    doc
      .font(fontBold)
      .fontSize(8.5)
      .fillColor("#67e8f9")
      .text(systemTitle, marginX, 20, { width: contentW });
    doc
      .font(fontBold)
      .fontSize(18.5)
      .fillColor("#ffffff")
      .text(reportMainTitle, marginX, 38, { width: contentW, lineGap: 2 });
    doc
      .font(fontRegular)
      .fontSize(8.3)
      .fillColor("#cbd5e1")
      .text(metaHeaderStr, marginX, 44 + mainTitleH + 4, {
        width: contentW,
        lineGap: 3,
      });
    doc.restore();
    flow.y = headerH + 14;

    const soilTypeLocalized = reportSoilClass(
      safeStr(data.soilTypeDisplay, tr("Not Classified")),
      language
    );
    const deficiencyLocalized = reportDeficiencyLabel(data.deficiencyHeadline, language);
    const qualityCatKey = data.soilQualityCategoryRaw || data.soilQualityCategory || "Needs attention";
    const riskCatKey = data.degradationRiskCategoryRaw || data.degradationRiskCategory || "Provisional";
    const qualityCatLocalized = tr(safeStr(data.soilQualityCategory, qualityCatKey));
    const riskCatLocalized = tr(safeStr(data.degradationRiskCategory, riskCatKey));

    const defaultExec =
      data.soilHealthScore !== undefined && data.soilHealthScore !== null
        ? formatExecutiveSummary(language, {
            fieldName: safeStr(data.fieldName),
            farmName: safeStr(data.farmName),
            healthScore: data.soilHealthScore,
            qualityCategory: qualityCatKey,
            deficiencyHeadline: data.deficiencyHeadline,
            soilTypeDisplay: data.soilTypeDisplay,
          })
        : tr("Analysis Completed");

    const execText = data.executiveSummaryLocalized
      ? data.executiveSummaryLocalized
      : data.executiveSummary && language === "en"
        ? data.executiveSummary
        : defaultExec;

    const execH = flow.measureText(execText, contentW - 24, 8.8, fontRegular, 3);
    const provenanceNote = tr(
      "Provenance Notice: Measured laboratory parameters, trained ML predictions, Grad-CAM/SHAP explanations, and preliminary rule-based indicators are explicitly separated throughout this report."
    );
    const provH = flow.measureText(provenanceNote, contentW - 24, 7.8, fontRegular, 2.2);
    const summaryBoxH = 26 + execH + 8 + provH + 12;

    drawCardBox(doc, marginX, flow.y, contentW, summaryBoxH, PALETTE.aquaBorder, PALETTE.aquaBg);
    doc
      .font(fontBold)
      .fontSize(8.5)
      .fillColor("#0369a1")
      .text(tr("01 · EXECUTIVE DIAGNOSTIC SUMMARY"), marginX + 12, flow.y + 10, {
        width: contentW - 24,
      });
    doc
      .font(fontRegular)
      .fontSize(8.8)
      .fillColor(PALETTE.text)
      .text(execText, marginX + 12, flow.y + 25, {
        width: contentW - 24,
        lineGap: 3,
      });
    doc
      .font(fontRegular)
      .fontSize(7.8)
      .fillColor(PALETTE.muted)
      .text(provenanceNote, marginX + 12, flow.y + 25 + execH + 7, {
        width: contentW - 24,
        lineGap: 2.2,
      });
    flow.y += summaryBoxH + 14;

    // =========================================================================
    // 2. FARMER & FARM DETAILS  +  3. SOIL SAMPLE INFORMATION
    // =========================================================================
    const gap = 12;
    const halfW = (contentW - gap) / 2;
    const labelW = 94;
    const valW = halfW - 24 - labelW;

    const segDisplay = tr(safeStr(data.segmentationMethod, "adaptive_opencv"));
    const farmerRows = [
      [tr("Farmer / Analyst"), safeStr(data.userName)],
      [tr("Contact Email"), safeStr(data.userEmail)],
      [tr("Farm Name"), safeStr(data.farmName)],
      [tr("Field / Plot"), safeStr(data.fieldName)],
    ];
    const sampleRows = [
      [tr("Sample ID"), safeStr(data.sampleId)],
      [tr("Analysis Date"), safeStr(data.analysisDateFormatted)],
      [tr("Soil Photo File"), safeStr(data.imageFilename, tr("Uploaded soil image"))],
      [tr("Segmentation"), segDisplay],
    ];

    function measureKvCard(rows) {
      let total = 30;
      const measured = rows.map(([k, v]) => {
        const kh = flow.measureText(`${k}:`, labelW - 4, 7.8, fontBold, 2);
        const vh = flow.measureText(v, valW, 8.3, fontRegular, 2);
        const rh = Math.max(kh, vh) + 6;
        total += rh;
        return { k, v, rh };
      });
      return { total: total + 6, measured };
    }

    const leftMeta = measureKvCard(farmerRows);
    const rightMeta = measureKvCard(sampleRows);
    const sharedMetaH = Math.max(leftMeta.total, rightMeta.total);

    flow.ensureSpace(sharedMetaH + 14);
    drawCardBox(doc, marginX, flow.y, halfW, sharedMetaH, PALETTE.aquaBorder, "#ffffff");
    drawCardBox(doc, marginX + halfW + gap, flow.y, halfW, sharedMetaH, PALETTE.mintBorder, "#ffffff");

    function drawKvCard(title, titleColor, cardX, startY, measured) {
      doc.font(fontBold).fontSize(8.3).fillColor(titleColor).text(title, cardX + 12, startY + 10, {
        width: halfW - 24,
      });
      let cy = startY + 28;
      for (const row of measured) {
        doc.font(fontBold).fontSize(7.8).fillColor(PALETTE.muted).text(`${row.k}:`, cardX + 12, cy, {
          width: labelW - 4,
          lineGap: 2,
        });
        doc.font(fontRegular).fontSize(8.3).fillColor(PALETTE.text).text(row.v, cardX + 12 + labelW, cy, {
          width: valW,
          lineGap: 2,
        });
        cy += row.rh;
      }
    }

    drawKvCard(tr("02 · FARMER & FARM DETAILS"), "#0369a1", marginX, flow.y, leftMeta.measured);
    drawKvCard(tr("03 · SOIL SAMPLE INFORMATION"), PALETTE.emerald, marginX + halfW + gap, flow.y, rightMeta.measured);
    flow.y += sharedMetaH + 14;

    // =========================================================================
    // 4. ORIGINAL SOIL IMAGE (AND PREPROCESSED COMPARISON IF AVAILABLE)
    // =========================================================================
    const origImg = openImageSafe(doc, data.originalImageBuffer);
    const procImg = openImageSafe(doc, data.processedImageBuffer);
    const captions = formatImageCaptions(language, origImg, data.segmentationMethod);

    if (origImg || procImg) {
      const frameH = 148;
      const segLine =
        language === "en" && data.imageAndHybridSummary
          ? data.imageAndHybridSummary
          : formatImageAndHybridSummary(language, {
              segMethod: data.segmentationMethod || "adaptive_opencv",
              segConfidence: data.segmentationConfidence,
              hybridPrediction: data.hybridPrediction,
              soilTypeDisplay: soilTypeLocalized,
            });
      const segLineH = segLine ? flow.measureText(segLine, contentW, 8.1, fontRegular, 2.5) + 8 : 0;
      const capMaxH = 26;
      const neededImgBlock = frameH + capMaxH + segLineH + 12;
      flow.drawSectionHeader("04", tr("Soil Specimen Imaging"), neededImgBlock);

      const boxY = flow.y;
      if (origImg && procImg) {
        const cap1End = flow.drawFramedImage(
          origImg,
          marginX,
          boxY,
          halfW,
          frameH,
          captions.original
        );
        const cap2End = flow.drawFramedImage(
          procImg,
          marginX + halfW + gap,
          boxY,
          halfW,
          frameH,
          captions.processed
        );
        flow.y = Math.max(cap1End, cap2End) + 4;
      } else {
        const singleImg = origImg || procImg;
        const singleW = Math.min(320, contentW);
        const singleX = marginX + (contentW - singleW) / 2;
        const capEnd = flow.drawFramedImage(
          singleImg,
          singleX,
          boxY,
          singleW,
          156,
          origImg ? captions.original : captions.singleProcessed
        );
        flow.y = capEnd + 4;
      }

      if (segLine) {
        doc
          .font(fontRegular)
          .fontSize(8.1)
          .fillColor(PALETTE.muted)
          .text(segLine, marginX, flow.y, { width: contentW, lineGap: 2.5 });
        flow.y += flow.measureText(segLine, contentW, 8.1, fontRegular, 2.5) + 12;
      } else {
        flow.y += 8;
      }
    } else {
      flow.drawSectionHeader("04", tr("Soil Specimen Imaging"), 48);
      flow.drawUnavailableNotice(
        tr("Original soil specimen image binary is unavailable for this archived record.")
      );
    }

    // =========================================================================
    // 5. LABORATORY SOIL TEST PARAMETERS (AUTO-PAGINATED WITH HEADER REPEAT)
    // =========================================================================
    const labCols = [
      { label: tr("Parameter"), w: 96 },
      { label: tr("Measured"), w: 86 },
      { label: tr("Reference Range"), w: 78 },
      { label: tr("Status"), w: 92 },
      { label: tr("Agronomic Interpretation"), w: contentW - (96 + 86 + 78 + 92) },
    ];
    const tableHeaderH = 26;

    function drawLabTableHeader() {
      doc.save();
      doc.rect(marginX, flow.y, contentW, tableHeaderH).fill(PALETTE.sectionBg);
      let cx = marginX;
      for (const c of labCols) {
        const th = flow.measureText(c.label, c.w - 10, 7.6, fontBold, 1.5);
        const ty = flow.y + Math.max(4, (tableHeaderH - th) / 2);
        doc
          .font(fontBold)
          .fontSize(7.6)
          .fillColor("#ffffff")
          .text(c.label, cx + 5, ty, { width: c.w - 10, lineGap: 1.5 });
        cx += c.w;
      }
      doc.restore();
      flow.y += tableHeaderH;
    }

    const labRows = Array.isArray(data.labTable) ? data.labTable : [];
    const localizedRows = labRows.map((row) => ({
      parameter: tr(safeStr(row.parameter)),
      measured: safeStr(row.measured),
      reference: safeStr(row.reference),
      rawStatus: row.rawStatus || row.status,
      status: tr(safeStr(row.status)),
      interpretation: tr(safeStr(row.interpretation)),
    }));

    const firstRowH =
      localizedRows.length > 0
        ? Math.max(
            28,
            Math.max(
              flow.measureText(localizedRows[0].parameter, labCols[0].w - 12, 8.2, fontBold, 2),
              flow.measureText(localizedRows[0].measured, labCols[1].w - 12, 8.3, fontBold, 2),
              flow.measureText(localizedRows[0].reference, labCols[2].w - 12, 7.9, fontRegular, 2),
              flow.measureText(localizedRows[0].interpretation, labCols[4].w - 12, 7.9, fontRegular, 2.2)
            ) + 14
          )
        : 48;
    flow.drawSectionHeader("05", tr("Laboratory Soil Test Parameters"), tableHeaderH + firstRowH + 8);

    if (localizedRows.length > 0) {
      drawLabTableHeader();

      localizedRows.forEach((row, idx) => {
        const paramH = flow.measureText(row.parameter, labCols[0].w - 12, 8.2, fontBold, 2);
        const measH = flow.measureText(row.measured, labCols[1].w - 12, 8.3, fontBold, 2);
        const refH = flow.measureText(row.reference, labCols[2].w - 12, 7.9, fontRegular, 2);
        const pillTextH = flow.measureText(row.status, labCols[3].w - 16, 7.2, fontBold, 1.5);
        const pillH = Math.max(16, pillTextH + 7);
        const interpH = flow.measureText(row.interpretation, labCols[4].w - 12, 7.9, fontRegular, 2.2);
        const rowH = Math.max(28, Math.max(paramH, measH, refH, pillH, interpH) + 14);

        flow.ensureSpace(rowH, drawLabTableHeader);

        const bg = idx % 2 === 0 ? "#ffffff" : PALETTE.tableStripe;
        doc.save();
        doc.rect(marginX, flow.y, contentW, rowH).lineWidth(0.5).fillAndStroke(bg, PALETTE.tableBorder);

        let rx = marginX;
        doc
          .font(fontBold)
          .fontSize(8.2)
          .fillColor(PALETTE.text)
          .text(row.parameter, rx + 6, flow.y + 7, { width: labCols[0].w - 12, lineGap: 2 });
        rx += labCols[0].w;

        doc
          .font(fontBold)
          .fontSize(8.3)
          .fillColor("#0b4f8c")
          .text(row.measured, rx + 6, flow.y + 7, { width: labCols[1].w - 12, lineGap: 2 });
        rx += labCols[1].w;

        doc
          .font(fontRegular)
          .fontSize(7.9)
          .fillColor(PALETTE.muted)
          .text(row.reference, rx + 6, flow.y + 7, { width: labCols[2].w - 12, lineGap: 2 });
        rx += labCols[2].w;

        const pill = statusColors(row.rawStatus);
        const pillY = flow.y + 6;
        doc.roundedRect(rx + 6, pillY, labCols[3].w - 12, pillH, 4).fill(pill.bg);
        doc
          .font(fontBold)
          .fontSize(7.2)
          .fillColor(pill.fg)
          .text(row.status, rx + 8, pillY + (pillH - pillTextH) / 2, {
            width: labCols[3].w - 16,
            align: "center",
            lineGap: 1.5,
          });
        rx += labCols[3].w;

        doc
          .font(fontRegular)
          .fontSize(7.9)
          .fillColor(PALETTE.text)
          .text(row.interpretation, rx + 6, flow.y + 7, {
            width: labCols[4].w - 12,
            lineGap: 2.2,
          });
        doc.restore();
        flow.y += rowH;
      });
      flow.y += 12;
    } else {
      flow.drawUnavailableNotice(tr("No laboratory soil parameters were recorded for this report."));
    }

    // Macronutrient Bar Chart
    const npkTitle = tr("Macronutrient Profile vs. Minimum Preliminary Screening Cutoffs (mg/kg)");
    const npkSub = tr("Bar = Measured Laboratory Level   |   Green vertical marker = Adequate Cutoff");
    const npkTitleH = flow.measureText(npkTitle, contentW - 24, 9.2, fontBold, 2);
    const npkSubH = flow.measureText(npkSub, contentW - 24, 7.6, fontRegular, 2);
    const npkTopOffset = 14 + npkTitleH + 3 + npkSubH + 10;
    const npkCardH = npkTopOffset + 3 * 29 + 6;

    flow.ensureSpace(npkCardH + 14);
    drawCardBox(doc, marginX, flow.y, contentW, npkCardH, PALETTE.aquaBorder, "#ffffff");
    doc
      .font(fontBold)
      .fontSize(9.2)
      .fillColor(PALETTE.sectionBg)
      .text(npkTitle, marginX + 12, flow.y + 10, { width: contentW - 24, lineGap: 2 });
    doc
      .font(fontRegular)
      .fontSize(7.6)
      .fillColor(PALETTE.muted)
      .text(npkSub, marginX + 12, flow.y + 12 + npkTitleH + 2, {
        width: contentW - 24,
        lineGap: 2,
      });

    const npkBars = [
      {
        label: tr("Nitrogen (N)"),
        val: Number(data.parameters?.nitrogen || 0),
        cutoff: 140,
        maxScale: Math.max(250, Number(data.parameters?.nitrogen || 0) * 1.15),
      },
      {
        label: tr("Phosphorus (P)"),
        val: Number(data.parameters?.phosphorus || 0),
        cutoff: 10,
        maxScale: Math.max(60, Number(data.parameters?.phosphorus || 0) * 1.15),
      },
      {
        label: tr("Potassium (K)"),
        val: Number(data.parameters?.potassium || 0),
        cutoff: 110,
        maxScale: Math.max(250, Number(data.parameters?.potassium || 0) * 1.15),
      },
    ];
    let barY = flow.y + npkTopOffset;
    const barLabelW = 108;
    const barValW = 68;
    const barTrackW = contentW - 24 - barLabelW - barValW - 14;
    for (const item of npkBars) {
      doc
        .font(fontBold)
        .fontSize(8)
        .fillColor(PALETTE.text)
        .text(item.label, marginX + 12, barY + 2, { width: barLabelW });
      const tx = marginX + 12 + barLabelW;
      doc.roundedRect(tx, barY, barTrackW, 13, 3.5).fill("#e2eff5");
      const valW = Math.max(4, Math.min(barTrackW, (item.val / item.maxScale) * barTrackW));
      const cutX = tx + Math.min(barTrackW - 2, (item.cutoff / item.maxScale) * barTrackW);
      doc.roundedRect(tx, barY, valW, 13, 3.5).fill(item.val < item.cutoff ? "#d97706" : "#0891b2");
      doc.save();
      doc.moveTo(cutX, barY - 3).lineTo(cutX, barY + 16).lineWidth(1.5).stroke(PALETTE.emerald);
      doc.restore();
      doc
        .font(fontBold)
        .fontSize(8)
        .fillColor("#0b4f8c")
        .text(`${item.val} / ${item.cutoff}`, tx + barTrackW + 8, barY + 2, {
          width: barValW,
          lineBreak: false,
        });
      barY += 29;
    }
    flow.y += npkCardH + 14;

    // =========================================================================
    // 6. SOIL TYPE CLASSIFICATION  +  7. SOIL TEXTURE CLASSIFICATION
    // =========================================================================
    const topClassesStr =
      Array.isArray(data.soilTopClasses) && data.soilTopClasses.length > 0
        ? `${tr("Top Candidates")}: ${data.soilTopClasses
            .slice(0, 3)
            .map(
              (c) =>
                `${reportSoilClass(c.label, language)} (${(Number(c.score || 0) * 100).toFixed(1)}%)`
            )
            .join(", ")}`
        : null;

    let visibleSymptomText = tr("No leaf deficiency scan recorded");
    if (data.visibleSymptomClass) {
      const cls = tr(safeStr(data.visibleSymptomClass).replaceAll("_", " "));
      visibleSymptomText = data.visibleSymptomConfidencePct
        ? `${cls} (${data.visibleSymptomConfidencePct})`
        : cls;
    } else if (data.visibleSymptomSummary) {
      visibleSymptomText = tr(safeStr(data.visibleSymptomSummary));
    }

    const soilTypeBodyLines = [
      `${tr("Confidence")}: ${safeStr(data.soilTypeConfidencePct, tr("Not recorded"))}`,
      `${tr("Uncertainty Check")}: ${
        data.soilTypeUncertain ? tr("Below threshold (uncertain)") : tr("Above threshold")
      }`,
      ...(topClassesStr ? [topClassesStr] : []),
      `${tr("Foliar Symptoms")}: ${visibleSymptomText}`,
      tr("Note: Soil photography identifies surface appearance and does not measure lab NPK."),
    ].join("\n");

    const textureStatusStr = data.soilTextureStatus
      ? tr(data.soilTextureStatus)
      : data.textureAvailable
        ? tr("Verified Model Prediction")
        : tr("Unavailable — Manual Field Check Required");

    const textureBodyLines = [
      `${tr("Status")}: ${textureStatusStr}`,
      data.textureAvailable
        ? `${tr("Estimated Texture Class")}: ${tr(safeStr(data.soilTextureDisplay))}`
        : tr(
            "Reason: No verified agricultural soil-texture photo dataset or trained model is configured. Determine texture using hand-ribbon feel or laboratory hydrometer/sieve analysis."
          ),
    ].join("\n");

    const innerCardW = halfW - 24;
    const typeTitleH = flow.measureText(tr("06 · SOIL TYPE CLASSIFICATION (CNN)"), innerCardW, 8, fontBold, 2);
    const typeHeadlineH = flow.measureText(soilTypeLocalized, innerCardW, 12, fontBold, 2);
    const typeBodyH = flow.measureText(soilTypeBodyLines, innerCardW, 8, fontRegular, 2.5);

    const texTitleH = flow.measureText(tr("07 · SOIL TEXTURE CLASSIFICATION"), innerCardW, 8, fontBold, 2);
    const texHeadlineText = data.textureAvailable
      ? tr(safeStr(data.soilTextureDisplay))
      : tr("Manual Observation Needed");
    const texHeadlineH = flow.measureText(texHeadlineText, innerCardW, 12, fontBold, 2);
    const texBodyH = flow.measureText(textureBodyLines, innerCardW, 8, fontRegular, 2.5);

    const classCardH =
      Math.max(typeTitleH + typeHeadlineH + typeBodyH, texTitleH + texHeadlineH + texBodyH) + 34;

    flow.drawSectionHeader("06 & 07", tr("Soil Type & Soil Texture Classification"), classCardH + 14);
    drawCardBox(doc, marginX, flow.y, halfW, classCardH, PALETTE.aquaBorder, "#ffffff");
    drawCardBox(doc, marginX + halfW + gap, flow.y, halfW, classCardH, PALETTE.cardBorder, PALETTE.slateBg);

    doc.font(fontBold).fontSize(8).fillColor("#0369a1").text(tr("06 · SOIL TYPE CLASSIFICATION (CNN)"), marginX + 12, flow.y + 10, {
      width: innerCardW,
      lineGap: 2,
    });
    doc.font(fontBold).fontSize(12).fillColor(PALETTE.navy).text(soilTypeLocalized, marginX + 12, flow.y + 14 + typeTitleH, {
      width: innerCardW,
      lineGap: 2,
    });
    doc.font(fontRegular).fontSize(8).fillColor(PALETTE.muted).text(soilTypeBodyLines, marginX + 12, flow.y + 18 + typeTitleH + typeHeadlineH, {
      width: innerCardW,
      lineGap: 2.5,
    });

    const texX = marginX + halfW + gap;
    doc.font(fontBold).fontSize(8).fillColor(PALETTE.muted).text(tr("07 · SOIL TEXTURE CLASSIFICATION"), texX + 12, flow.y + 10, {
      width: innerCardW,
      lineGap: 2,
    });
    doc.font(fontBold).fontSize(12).fillColor(data.textureAvailable ? PALETTE.navy : PALETTE.amber).text(
      texHeadlineText,
      texX + 12,
      flow.y + 14 + texTitleH,
      { width: innerCardW, lineGap: 2 }
    );
    doc.font(fontRegular).fontSize(8).fillColor(PALETTE.muted).text(textureBodyLines, texX + 12, flow.y + 18 + texTitleH + texHeadlineH, {
      width: innerCardW,
      lineGap: 2.5,
    });
    flow.y += classCardH + 14;

    // =========================================================================
    // 8. NUTRIENT DEFICIENCY ANALYSIS
    // =========================================================================
    const defMethodLabel = data.deficiencyIsMl
      ? `${safeStr(data.deficiencyModelName, "XGBClassifier")} (${tr("Trained ML")})`
      : data.deficiencySourceLabel
        ? tr(data.deficiencySourceLabel)
        : tr("Preliminary Rule-Based Screening");
    const defConfLabel = data.deficiencyConfidencePct
      ? tr(data.deficiencyConfidencePct)
      : tr("N/A (rule-based cutoff)");
    const provRaw = data.deficiencyProvenance ? String(data.deficiencyProvenance).replaceAll("_", " ") : null;

    const defLines = [
      `${tr("Prediction Method")}: ${defMethodLabel}`,
      `${tr("Model Confidence")}: ${defConfLabel}`,
      ...(provRaw ? [`${tr("Label Provenance")}: ${tr(provRaw)}`] : []),
      ...(data.hybridPrediction
        ? [
            `${tr("Hybrid Fusion Output")}: ${reportDeficiencyLabel(data.hybridPrediction, language)} (${safeStr(
              data.hybridConfidencePct
            )})`,
          ]
        : []),
    ].join("   |   ");

    const defBadgeTitleH = flow.measureText(tr("PRIMARY DEFICIENCY DIAGNOSIS"), contentW - 24, 8, fontBold, 2);
    const defHeadH = flow.measureText(deficiencyLocalized, contentW - 24, 12.5, fontBold, 2);
    const defMetaH = flow.measureText(defLines, contentW - 24, 8, fontRegular, 2.5);

    const indNutrients = Array.isArray(data.individualNutrientsList) ? data.individualNutrientsList : [];
    const nutStripH = indNutrients.length > 0 ? 44 : 0;
    const defCardH = 12 + defBadgeTitleH + 4 + defHeadH + 4 + defMetaH + (nutStripH ? 10 + nutStripH : 0) + 12;

    flow.drawSectionHeader("08", tr("Nutrient Deficiency Analysis"), defCardH + 14);
    drawCardBox(doc, marginX, flow.y, contentW, defCardH, PALETTE.mintBorder, PALETTE.mintBg);
    doc.font(fontBold).fontSize(8).fillColor(PALETTE.emerald).text(tr("PRIMARY DEFICIENCY DIAGNOSIS"), marginX + 12, flow.y + 10, {
      width: contentW - 24,
      lineGap: 2,
    });
    doc.font(fontBold).fontSize(12.5).fillColor("#065f46").text(deficiencyLocalized, marginX + 12, flow.y + 14 + defBadgeTitleH, {
      width: contentW - 24,
      lineGap: 2,
    });
    doc.font(fontRegular).fontSize(8).fillColor(PALETTE.muted).text(defLines, marginX + 12, flow.y + 18 + defBadgeTitleH + defHeadH, {
      width: contentW - 24,
      lineGap: 2.5,
    });

    if (indNutrients.length > 0) {
      const nGap = 8;
      const nCardW = (contentW - 24 - nGap * (indNutrients.length - 1)) / indNutrients.length;
      const ny = flow.y + 18 + defBadgeTitleH + defHeadH + defMetaH + 8;
      indNutrients.forEach((nut, i) => {
        const nx = marginX + 12 + i * (nCardW + nGap);
        const rawStatus = nut.rawStatus || nut.status || (nut.deficient ? "Deficient" : "Normal");
        const dispStatus = tr(safeStr(rawStatus));
        const badge = statusColors(rawStatus);
        drawCardBox(doc, nx, ny, nCardW, nutStripH, "#cbd5e1", "#ffffff");
        doc.font(fontBold).fontSize(7.8).fillColor(PALETTE.text).text(tr(safeStr(nut.label)), nx + 8, ny + 6, {
          width: nCardW - 16,
          lineBreak: false,
        });
        doc.font(fontRegular).fontSize(7.8).fillColor(PALETTE.muted).text(safeStr(nut.valueDisplay), nx + 8, ny + 21, {
          width: nCardW * 0.48,
          lineBreak: false,
        });
        const pillW = Math.min(68, nCardW * 0.45);
        doc.roundedRect(nx + nCardW - pillW - 8, ny + 18, pillW, 17, 3).fill(badge.bg);
        const stH = flow.measureText(dispStatus, pillW - 4, 7, fontBold, 1);
        doc.font(fontBold).fontSize(7).fillColor(badge.fg).text(dispStatus, nx + nCardW - pillW - 6, ny + 18 + Math.max(2, (17 - stH) / 2), {
          width: pillW - 4,
          align: "center",
        });
      });
    }
    flow.y += defCardH + 14;

    // =========================================================================
    // 9. SOIL HEALTH SCORE  +  10. SOIL DEGRADATION RISK ASSESSMENT
    // =========================================================================
    const healthScoreNum = typeof data.soilHealthScore === "number" ? data.soilHealthScore : null;
    const riskScoreNum = typeof data.degradationRiskIndex === "number" ? data.degradationRiskIndex : null;
    const healthScoreStr = healthScoreNum !== null ? `${healthScoreNum} / 100` : tr("Not Scored");
    const riskScoreStr = riskScoreNum !== null ? `${riskScoreNum} / 100` : tr("Not Scored");

    const healthExplain =
      data.soilHealthSummary && language === "en"
        ? data.soilHealthSummary
        : formatSoilHealthExplanation(language, qualityCatKey);
    const riskExplain =
      data.degradationRiskSummary && language === "en"
        ? data.degradationRiskSummary
        : formatDegradationRiskExplanation(language, riskCatKey);

    const hExplainH = flow.measureText(healthExplain, innerCardW, 8, fontRegular, 2.5);
    const rExplainH = flow.measureText(riskExplain, innerCardW, 8, fontRegular, 2.5);
    const scoreCardH = 80 + Math.max(hExplainH, rExplainH) + 12;

    flow.drawSectionHeader("09 & 10", tr("Soil Health Score & Degradation Risk Assessment"), scoreCardH + 14);
    drawCardBox(doc, marginX, flow.y, halfW, scoreCardH, PALETTE.aquaBorder, "#ffffff");
    drawCardBox(doc, marginX + halfW + gap, flow.y, halfW, scoreCardH, PALETTE.amberBorder, PALETTE.amberBg);

    // Health Card
    doc.font(fontBold).fontSize(8).fillColor("#0369a1").text(tr("09 · SOIL HEALTH SCORE"), marginX + 12, flow.y + 10, {
      width: innerCardW,
    });
    doc.font(fontBold).fontSize(16.5).fillColor(PALETTE.navy).text(healthScoreStr, marginX + 12, flow.y + 25, {
      width: innerCardW - 104,
      lineBreak: false,
    });
    const hBadge = statusColors(qualityCatKey);
    const hCatH = flow.measureText(qualityCatLocalized, 92, 7.1, fontBold, 1.5);
    const hPillH = Math.max(17, hCatH + 7);
    doc.roundedRect(marginX + halfW - 108, flow.y + 25, 96, hPillH, 4).fill(hBadge.bg);
    doc.font(fontBold).fontSize(7.1).fillColor(hBadge.fg).text(qualityCatLocalized, marginX + halfW - 106, flow.y + 25 + (hPillH - hCatH) / 2, {
      width: 92,
      align: "center",
      lineGap: 1.5,
    });
    doc.roundedRect(marginX + 12, flow.y + 54, innerCardW, 8, 4).fill("#e2e8f0");
    if (healthScoreNum !== null && healthScoreNum > 0) {
      doc
        .roundedRect(marginX + 12, flow.y + 54, Math.max(8, innerCardW * Math.min(1, healthScoreNum / 100)), 8, 4)
        .fill(healthScoreNum >= 75 ? PALETTE.emerald : healthScoreNum >= 50 ? PALETTE.cobalt : PALETTE.red);
    }
    doc.font(fontRegular).fontSize(8).fillColor(PALETTE.muted).text(healthExplain, marginX + 12, flow.y + 70, {
      width: innerCardW,
      lineGap: 2.5,
    });

    // Degradation Risk Card
    const rCardX = marginX + halfW + gap;
    doc.font(fontBold).fontSize(8).fillColor(PALETTE.amber).text(tr("10 · DEGRADATION RISK INDEX"), rCardX + 12, flow.y + 10, {
      width: innerCardW,
    });
    doc.font(fontBold).fontSize(16.5).fillColor("#78350f").text(riskScoreStr, rCardX + 12, flow.y + 25, {
      width: innerCardW - 106,
      lineBreak: false,
    });
    const rBadge = statusColors(riskCatKey);
    const rCatH = flow.measureText(riskCatLocalized, 96, 7.1, fontBold, 1.5);
    const rPillH = Math.max(17, rCatH + 7);
    doc.roundedRect(rCardX + halfW - 112, flow.y + 25, 100, rPillH, 4).fill(rBadge.bg);
    doc.font(fontBold).fontSize(7.1).fillColor(rBadge.fg).text(riskCatLocalized, rCardX + halfW - 110, flow.y + 25 + (rPillH - rCatH) / 2, {
      width: 96,
      align: "center",
      lineGap: 1.5,
    });
    doc.roundedRect(rCardX + 12, flow.y + 54, innerCardW, 8, 4).fill("#fde68a");
    if (riskScoreNum !== null && riskScoreNum > 0) {
      doc
        .roundedRect(rCardX + 12, flow.y + 54, Math.max(8, innerCardW * Math.min(1, riskScoreNum / 100)), 8, 4)
        .fill(riskScoreNum <= 30 ? PALETTE.emerald : riskScoreNum <= 60 ? "#d97706" : PALETTE.red);
    }
    doc.font(fontRegular).fontSize(8).fillColor("#78350f").text(riskExplain, rCardX + 12, flow.y + 70, {
      width: innerCardW,
      lineGap: 2.5,
    });
    flow.y += scoreCardH + 14;

    // =========================================================================
    // 11. GRAD-CAM VISUALIZATION
    // =========================================================================
    const gOverlayImg = openImageSafe(doc, data.gradcamOverlayBuffer);
    const gHeatmapImg = openImageSafe(doc, data.gradcamHeatmapBuffer);
    if (gOverlayImg || gHeatmapImg) {
      const subText = formatGradcamSubtitle(language, data.gradcamTargetLayer);
      const subH = flow.measureText(subText, contentW, 8.1, fontRegular, 2.5);
      const gFrameH = 148;
      flow.drawSectionHeader("11", tr("Grad-CAM Spatial Attention Visualization"), subH + gFrameH + 34);

      doc.font(fontRegular).fontSize(8.1).fillColor(PALETTE.muted).text(subText, marginX, flow.y, {
        width: contentW,
        lineGap: 2.5,
      });
      flow.y += subH + 8;

      const boxY = flow.y;
      if (gOverlayImg && gHeatmapImg) {
        const c1 = flow.drawFramedImage(
          gOverlayImg,
          marginX,
          boxY,
          halfW,
          gFrameH,
          tr("Grad-CAM Overlay on Soil Specimen")
        );
        const c2 = flow.drawFramedImage(
          gHeatmapImg,
          marginX + halfW + gap,
          boxY,
          halfW,
          gFrameH,
          tr("Class Activation Spatial Heatmap")
        );
        flow.y = Math.max(c1, c2) + 10;
      } else {
        const single = gOverlayImg || gHeatmapImg;
        const sw = Math.min(300, contentW);
        const sx = marginX + (contentW - sw) / 2;
        flow.y =
          flow.drawFramedImage(
            single,
            sx,
            boxY,
            sw,
            gFrameH,
            gOverlayImg ? tr("Grad-CAM Overlay") : tr("Class Activation Spatial Heatmap")
          ) + 10;
      }
    } else {
      flow.drawSectionHeader("11", tr("Grad-CAM Spatial Attention Visualization"), 48);
      flow.drawUnavailableNotice(
        tr(
          "Grad-CAM heatmap artifacts are unavailable for this record (generated only when the CNN image classifier is online at analysis time)."
        )
      );
    }

    // =========================================================================
    // 12. SHAP FEATURE CONTRIBUTIONS (DYNAMIC ROW TABLE + HEADER REPEAT)
    // =========================================================================
    const shapContribs = Array.isArray(data.shapContributions) ? data.shapContributions : [];
    const sCols = { featW: 150, barW: contentW - (150 + 186), impactW: 186 };
    const sHeadH = 24;
    flow.drawSectionHeader(
      "12",
      tr("SHAP Feature Contributions (TreeExplainer)"),
      shapContribs.length > 0 ? sHeadH + 26 : 48
    );

    if (shapContribs.length > 0) {
      function drawShapHeader() {
        doc.save();
        doc.rect(marginX, flow.y, contentW, sHeadH).fill(PALETTE.sectionBg);
        const hLabels = [
          [tr("Parameter (Measured)"), marginX + 6, sCols.featW - 10],
          [tr("Relative Magnitude"), marginX + sCols.featW + 6, sCols.barW - 10],
          [tr("SHAP Contribution & Direction"), marginX + sCols.featW + sCols.barW + 6, sCols.impactW - 10],
        ];
        for (const [lbl, lx, lw] of hLabels) {
          const lh = flow.measureText(lbl, lw, 7.6, fontBold, 1.5);
          doc.font(fontBold).fontSize(7.6).fillColor("#ffffff").text(lbl, lx, flow.y + Math.max(4, (sHeadH - lh) / 2), {
            width: lw,
            lineGap: 1.5,
          });
        }
        doc.restore();
        flow.y += sHeadH;
      }

      drawShapHeader();

      const maxAbs = Math.max(1e-5, ...shapContribs.map((c) => Math.abs(Number(c.contribution || 0))));
      shapContribs.forEach((item, idx) => {
        const sRowH = 25;
        flow.ensureSpace(sRowH, drawShapHeader);

        const val = Number(item.contribution || 0);
        const pos = val >= 0;
        const bg = idx % 2 === 0 ? "#ffffff" : PALETTE.tableStripe;
        doc.save();
        doc.rect(marginX, flow.y, contentW, sRowH).lineWidth(0.5).fillAndStroke(bg, PALETTE.tableBorder);

        const featNameLocalized = reportFeatureLabel(item.feature, language);
        const valStr = item.value === null || item.value === undefined || item.value === "" ? tr("imputed") : String(item.value);
        const featLabel = `${featNameLocalized} (${valStr})`;
        doc.font(fontBold).fontSize(7.8).fillColor(PALETTE.text).text(featLabel, marginX + 6, flow.y + 7.5, {
          width: sCols.featW - 12,
          lineBreak: false,
        });

        const tx = marginX + sCols.featW + 6;
        const tw = sCols.barW - 16;
        doc.roundedRect(tx, flow.y + 8, tw, 9, 3).fill("#e2e8f0");
        const barWidth = Math.max(4, (Math.abs(val) / maxAbs) * tw);
        doc.roundedRect(tx, flow.y + 8, barWidth, 9, 3).fill(pos ? "#0891b2" : "#dc2626");

        const impactText = formatShapImpact(language, val);
        doc
          .font(fontBold)
          .fontSize(7.5)
          .fillColor(pos ? "#0369a1" : "#b91c1c")
          .text(impactText, marginX + sCols.featW + sCols.barW + 6, flow.y + 7.5, {
            width: sCols.impactW - 12,
            lineBreak: false,
          });
        doc.restore();
        flow.y += sRowH;
      });
      flow.y += 12;
    } else {
      flow.drawUnavailableNotice(
        tr(
          "Genuine per-sample SHAP feature contributions are unavailable for this record (generated only when the trained gradient-boosted model runs)."
        )
      );
    }

    // =========================================================================
    // 13. RECOMMENDATIONS (ALL ITEMS WRAPPED & PAGINATED WITHOUT TRUNCATION)
    // =========================================================================
    flow.drawSectionHeader("13", tr("Agronomic Recommendations & Action Plan"), 64);

    function drawBulletGroup(subTitle, accentColor, items, emptyFallback) {
      const list = Array.isArray(items) && items.length > 0 ? items : [emptyFallback];
      const localizedFirst = tr(safeStr(list[0]));
      const firstItemH = flow.measureText(`• ${localizedFirst}`, contentW - 24, 8.4, fontRegular, 2.5);
      flow.ensureSpace(24 + firstItemH);
      doc.font(fontBold).fontSize(9).fillColor(accentColor).text(subTitle, marginX, flow.y, {
        width: contentW,
      });
      flow.y += 16;

      for (const rawItem of list) {
        const line = `• ${tr(safeStr(rawItem))}`;
        const lh = flow.measureText(line, contentW - 18, 8.4, fontRegular, 2.5);
        flow.ensureSpace(lh + 5);
        doc.font(fontRegular).fontSize(8.4).fillColor(PALETTE.text).text(line, marginX + 10, flow.y, {
          width: contentW - 18,
          lineGap: 2.5,
        });
        flow.y += lh + 4;
      }
      flow.y += 6;
    }

    drawBulletGroup(
      tr("Priority Improvement Actions"),
      PALETTE.emerald,
      data.priorityActions,
      tr("Verify NPK amendment rates with your regional agricultural extension office before application.")
    );
    drawBulletGroup(
      tr("Fertilizer & Soil Amendment Guidance"),
      "#0369a1",
      data.fertilizerLines,
      tr("Apply balanced organic compost and periodically verify soil NPK levels.")
    );
    drawBulletGroup(
      tr("Irrigation & Moisture Management"),
      "#0f766e",
      data.irrigationSummary ? [data.irrigationSummary] : [],
      tr("Schedule irrigation according to crop stage and measured volumetric moisture.")
    );
    drawBulletGroup(
      tr("Preliminary Crop Suitability (Rule-Based Matching)"),
      PALETTE.sectionBg,
      data.cropLines,
      tr("Consult your local agricultural extension office for crop-specific planting suitability.")
    );

    // =========================================================================
    // 14. MODEL INFORMATION, LIMITATIONS & TIMESTAMPS
    // =========================================================================
    const modelVerText = data.modelVersionSummary
      ? String(data.modelVersionSummary)
          .replace("Rule-based screening", tr("Rule-based screening"))
          .replace("Deficiency:", `${tr("Nutrient Deficiency Analysis")}:`)
      : tr("Recorded at analysis time");

    const metaInfoLines = [
      `${tr("Active Model Versions")}: ${modelVerText}`,
      `${tr("Sample & Analysis Timestamp")}: ${tr("Sample")} ${safeStr(data.sampleId)}  |  ${tr("Analyzed")}: ${safeStr(
        data.analysisDateFormatted
      )}  |  ${tr("PDF Generated")}: ${safeStr(data.generatedAtFormatted)}`,
      ...(Array.isArray(data.keyFindings) && data.keyFindings.length > 0
        ? [`${tr("Key Findings Summary")}: ${data.keyFindings.map((f) => tr(safeStr(f))).join("  •  ")}`]
        : []),
    ].join("\n");

    const limitBullets = [
      tr("• Soil images alone cannot directly measure laboratory nutrient concentrations (N, P, K, pH, or EC)."),
      tr("• CNN soil-type and foliar-symptom outputs reflect dataset training boundaries and carry confidence/uncertainty thresholds."),
      tr("• Nutrient cutoffs, Soil Health Score, Crop Matching, and Degradation Risk Index are transparent screening indicators, not certified agronomic prescriptions."),
      tr("• Confirm liming requirements and commercial fertilizer rates with an accredited soil laboratory before field application."),
    ].join("\n");

    const infoTextH = flow.measureText(metaInfoLines, contentW - 24, 8, fontRegular, 2.5);
    const limitTitleH = flow.measureText(tr("SCIENTIFIC SCOPE & LIMITATIONS"), contentW - 24, 8.1, fontBold, 2);
    const limitTextH = flow.measureText(limitBullets, contentW - 24, 7.9, fontRegular, 2.4);
    const closeCardH = 12 + infoTextH + 10 + limitTitleH + 4 + limitTextH + 12;

    flow.drawSectionHeader("14", tr("Model Information, Scientific Limitations & Timestamps"), closeCardH + 8);
    drawCardBox(doc, marginX, flow.y, contentW, closeCardH, PALETTE.cardBorder, PALETTE.slateBg);
    doc.font(fontRegular).fontSize(8).fillColor(PALETTE.text).text(metaInfoLines, marginX + 12, flow.y + 10, {
      width: contentW - 24,
      lineGap: 2.5,
    });
    const limTitleY = flow.y + 10 + infoTextH + 8;
    doc.font(fontBold).fontSize(8.1).fillColor(PALETTE.amber).text(tr("SCIENTIFIC SCOPE & LIMITATIONS"), marginX + 12, limTitleY, {
      width: contentW - 24,
      lineGap: 2,
    });
    doc.font(fontRegular).fontSize(7.9).fillColor(PALETTE.muted).text(limitBullets, marginX + 12, limTitleY + limitTitleH + 3, {
      width: contentW - 24,
      lineGap: 2.4,
    });
    flow.y += closeCardH;

    // =========================================================================
    // RUNNING HEADERS & FOOTERS ACROSS ALL BUFFERED PAGES
    // =========================================================================
    const range = doc.bufferedPageRange();
    const totalPages = range.count;
    for (let i = range.start; i < range.start + totalPages; i++) {
      doc.switchToPage(i);
      const pageNum = i - range.start + 1;

      if (pageNum > 1) {
        doc.save();
        doc.font(fontBold).fontSize(7.5).fillColor(PALETTE.cobalt);
        drawPinnedText(doc, systemTitle, marginX, 18, {
          width: contentW * 0.65,
          lineBreak: false,
        });
        doc.font(fontRegular).fontSize(7.5).fillColor(PALETTE.muted);
        drawPinnedText(doc, `${tr("Sample")}: ${safeStr(data.sampleId)}`, marginX + contentW * 0.65, 18, {
          width: contentW * 0.35,
          align: "right",
          lineBreak: false,
        });
        doc.moveTo(marginX, 32).lineTo(pageW - marginX, 32).lineWidth(0.6).stroke(PALETTE.aquaBorder);
        doc.restore();
      }

      doc.save();
      const footY = doc.page.height - 28;
      doc.moveTo(marginX, footY - 7).lineTo(pageW - marginX, footY - 7).lineWidth(0.6).stroke(PALETTE.cardBorder);
      doc.font(fontRegular).fontSize(6.9).fillColor(PALETTE.muted);
      drawPinnedText(
        doc,
        formatFooterText(language, safeStr(data.generatedAtFormatted), safeStr(data.sampleId)),
        marginX,
        footY,
        { width: contentW * 0.8, lineBreak: false }
      );
      doc.font(fontBold).fontSize(7.3).fillColor(PALETTE.sectionBg);
      drawPinnedText(doc, formatPageNumber(language, pageNum, totalPages), marginX + contentW * 0.8, footY, {
        width: contentW * 0.2,
        align: "right",
        lineBreak: false,
      });
      doc.restore();
    }

    doc.end();
  });
}

export function createReportPdf(reportLinesOrStructured) {
  if (
    !Array.isArray(reportLinesOrStructured) &&
    typeof reportLinesOrStructured === "object" &&
    reportLinesOrStructured !== null
  ) {
    return createStructuredSoilReportPdf(reportLinesOrStructured);
  }

  const reportLines = Array.isArray(reportLinesOrStructured) ? reportLinesOrStructured : [];
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({
      size: "A4",
      margin: 48,
    });
    const chunks = [];

    document.on("data", (chunk) => chunks.push(chunk));
    document.on("error", reject);
    document.on("end", () => resolve(Buffer.concat(chunks)));

    document.registerFont("NotoSansTamil", FONT_PATHS.ta);
    document.font("NotoSansTamil").fontSize(10).fillColor("#172b3a");

    for (const line of reportLines) {
      if (line === "") {
        document.moveDown(0.55);
      } else {
        document.text(String(line), {
          width:
            document.page.width -
            document.page.margins.left -
            document.page.margins.right,
          lineGap: 3,
        });
      }
    }

    document.end();
  });
}
