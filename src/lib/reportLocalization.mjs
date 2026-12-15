// Complete multilingual localization dictionary and dynamic sentence formatters
// for PDF soil analysis reports across English (en), Tamil (ta), Hindi (hi), and Kannada (kn).

export const SUPPORTED_REPORT_LANGUAGES = ["en", "ta", "hi", "kn"];

const LOCALE_MAP = {
  en: "en-US",
  ta: "ta-IN",
  hi: "hi-IN",
  kn: "kn-IN",
};

const LANGUAGE_LABELS = {
  en: "English",
  ta: "தமிழ்",
  hi: "हिन्दी",
  kn: "ಕನ್ನಡ",
};

export function normalizeReportLanguage(raw) {
  return SUPPORTED_REPORT_LANGUAGES.includes(raw) ? raw : "en";
}

export function getLocaleForLanguage(language) {
  return LOCALE_MAP[normalizeReportLanguage(language)] || "en-US";
}

export function formatLocalizedDateTime(value, language, dateOnly = false) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value || "");
  const lang = normalizeReportLanguage(language);
  const locale = getLocaleForLanguage(lang);
  try {
    if (dateOnly) {
      return date.toLocaleDateString(locale, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
    }
    return date.toLocaleString(locale, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    return date.toISOString();
  }
}

const tamil = {
  "AI-Powered Soil Analytics System": "AI மூலம் இயங்கும் மண் பகுப்பாய்வு அமைப்பு",
  "AI-POWERED SOIL ANALYTICS SYSTEM": "AI மூலம் இயங்கும் மண் பகுப்பாய்வு அமைப்பு",
  "Soil Laboratory & AI Diagnostic Report": "மண் ஆய்வக மற்றும் AI கண்டறிதல் அறிக்கை",
  "SOIL ANALYTICS - SOIL HEALTH REPORT": "மண் பகுப்பாய்வு - மண் நல அறிக்கை",
  "Report ID": "அறிக்கை ID",
  "Sample ID": "மாதிரி ID",
  Generated: "உருவாக்கப்பட்டது",
  Language: "மொழி",
  "Language Name": "தமிழ்",
  Sample: "மாதிரி",
  Analyzed: "பகுப்பாய்வு செய்த நேரம்",
  Section: "பிரிவு",
  "SECTION": "பிரிவு",
  User: "பயனர்",
  Farm: "பண்ணை",
  Field: "வயல்",
  "Sample date": "மாதிரி தேதி",
  "Farmer / Analyst": "விவசாயி / ஆய்வாளர்",
  "Contact Email": "மின்னஞ்சல்",
  "Farm Name": "பண்ணையின் பெயர்",
  "Field / Plot": "வயல் / பகுதி",
  "Analysis Date": "பகுப்பாய்வு தேதி",
  "Soil Photo File": "மண் படக் கோப்பு",
  Segmentation: "படப் பிரிப்பு",
  "Uploaded soil image": "பதிவேற்றிய மண் படம்",

  "01 · EXECUTIVE DIAGNOSTIC SUMMARY": "01 · முதன்மை கண்டறிதல் சுருக்கம்",
  "02 · FARMER & FARM DETAILS": "02 · விவசாயி மற்றும் பண்ணை விவரங்கள்",
  "03 · SOIL SAMPLE INFORMATION": "03 · மண் மாதிரி விவரங்கள்",
  "Provenance Notice: Measured laboratory parameters, trained ML predictions, Grad-CAM/SHAP explanations, and preliminary rule-based indicators are explicitly separated throughout this report.":
    "ஆதார அறிவிப்பு: ஆய்வக அளவீடுகள், பயிற்சி பெற்ற ML கணிப்புகள், Grad-CAM/SHAP விளக்கங்கள் மற்றும் ஆரம்ப விதி-அடிப்படையிலான குறியீடுகள் இந்த அறிக்கையில் தெளிவாகப் பிரிக்கப்பட்டுள்ளன.",

  "Soil Specimen Imaging": "மண் மாதிரிப் படப்பதிவு",
  "Original soil specimen image binary is unavailable for this archived record.":
    "இந்தக் காப்பகப் பதிவிற்கு அசல் மண் மாதிரிப் படம் கிடைக்கவில்லை.",
  "Image unavailable": "படம் கிடைக்கவில்லை",

  "Laboratory Soil Test Parameters": "ஆய்வக மண் பரிசோதனை அளவுருக்கள்",
  Parameter: "அளவுரு",
  Measured: "அளவிடப்பட்டது",
  "Reference Range": "குறிப்பு வரம்பு",
  Status: "நிலை",
  "Agronomic Interpretation": "வேளாண் விளக்கம்",
  "No laboratory soil parameters were recorded for this report.":
    "இந்த அறிக்கைக்கு ஆய்வக மண் அளவுருக்கள் எதுவும் பதிவு செய்யப்படவில்லை.",
  "Macronutrient Profile vs. Minimum Preliminary Screening Cutoffs (mg/kg)":
    "பேரூட்டச்சத்து நிலை மற்றும் குறைந்தபட்ச ஆரம்பநிலை வரம்புகள் (mg/kg)",
  "Bar = Measured Laboratory Level   |   Green vertical marker = Adequate Cutoff":
    "பட்டை = ஆய்வக அளவீடு   |   பச்சைக் கோடு = போதுமான குறைந்தபட்ச வரம்பு",

  "Soil Type & Soil Texture Classification": "மண் வகை மற்றும் மண் அமைப்பு வகைப்பாடு",
  "06 · SOIL TYPE CLASSIFICATION (CNN)": "06 · மண் வகை வகைப்பாடு (CNN)",
  "07 · SOIL TEXTURE CLASSIFICATION": "07 · மண் அமைப்பு வகைப்பாடு",
  "Soil classification": "மண் வகைப்பாடு",
  "Confidence": "நம்பகத்தன்மை",
  "Uncertainty Check": "நிச்சயமற்ற நிலைச் சரிபார்ப்பு",
  "Above threshold": "வரம்பிற்கு மேல் (உறுதி)",
  "Below threshold (uncertain)": "வரம்பிற்குக் கீழ் (நிச்சயமற்றது)",
  "Top Candidates": "முதன்மை கணிப்புகள்",
  "Foliar Symptoms": "இலைக் குறைபாட்டு அறிகுறிகள்",
  "No leaf deficiency scan recorded": "இலை குறைபாடு ஸ்கேன் பதிவு செய்யப்படவில்லை",
  "Note: Soil photography identifies surface appearance and does not measure lab NPK.":
    "குறிப்பு: மண் புகைப்படம் மேற்பரப்புத் தோற்றத்தை மட்டுமே அடையாளம் காணும்; ஆய்வக NPK அளவுகளை அளவிடாது.",
  "Manual Observation Needed": "நேரடி பரிசோதனை தேவை",
  "Verified Model Prediction": "சரிபார்க்கப்பட்ட மாதிரி கணிப்பு",
  "Unavailable — Manual Field Check Required": "கிடைக்கவில்லை — நேரடி வயல் சரிபார்ப்பு தேவை",
  "Unavailable — Manual Observation Required": "கிடைக்கவில்லை — நேரடி பரிசோதனை தேவை",
  "Estimated Texture Class": "மதிப்பிடப்பட்ட மண் அமைப்பு",
  "Unavailable (Manual observation required)": "கிடைக்கவில்லை (நேரடி பரிசோதனை தேவை)",
  "Reason: No verified agricultural soil-texture photo dataset or trained model is configured. Determine texture using hand-ribbon feel or laboratory hydrometer/sieve analysis.":
    "காரணம்: சரிபார்க்கப்பட்ட வேளாண் மண்-அமைப்பு படத் தரவுத்தொகுப்போ பயிற்சி பெற்ற மாதிரியோ அமைக்கப்படவில்லை. கை-நாடா சோதனை அல்லது ஆய்வக ஹைட்ரோமீட்டர்/சல்லடை பகுப்பாய்வு மூலம் மண் அமைப்பை அறியவும்.",

  "Nutrient Deficiency Analysis": "ஊட்டச்சத்து குறைபாடு பகுப்பாய்வு",
  "PRIMARY DEFICIENCY DIAGNOSIS": "முதன்மை ஊட்டச்சத்துக் குறைபாடு கண்டறிதல்",
  "Prediction Method": "கணிப்பு முறை",
  "Trained ML": "பயிற்சி பெற்ற ML மாதிரி",
  "Preliminary Rule-Based Screening": "ஆரம்பநிலை விதி-அடிப்படையிலான பரிசோதனை",
  "Rule-based screening": "விதி-அடிப்படையிலான பரிசோதனை",
  "Model Confidence": "மாதிரி நம்பகத்தன்மை",
  "N/A (rule-based cutoff)": "பொருந்தாது (விதி வரம்பு)",
  "Label Provenance": "குறியீட்டு ஆதாரம்",
  "agronomic threshold derived": "வேளாண் வரம்பு அடிப்படையிலானது",
  "Hybrid Fusion Output": "கலப்பின இணைப்பு முடிவு",

  "Soil Health Score & Degradation Risk Assessment": "மண் நல மதிப்பெண் மற்றும் சீரழிவு அபாய மதிப்பீடு",
  "09 · SOIL HEALTH SCORE": "09 · மண் நல மதிப்பெண்",
  "10 · DEGRADATION RISK INDEX": "10 · மண் சீரழிவு அபாயக் குறியீடு",
  "Not Scored": "மதிப்பிடப்படவில்லை",

  "Grad-CAM Spatial Attention Visualization": "Grad-CAM காட்சி கவனம் விளக்கம்",
  "Grad-CAM Overlay on Soil Specimen": "மண் மாதிரியின் மீது Grad-CAM மேலடுக்கு",
  "Class Activation Spatial Heatmap": "வகை இயக்க வெப்ப வரைபடம்",
  "Grad-CAM Overlay": "Grad-CAM மேலடுக்கு",
  "Grad-CAM heatmap artifacts are unavailable for this record (generated only when the CNN image classifier is online at analysis time).":
    "இந்தப் பதிவிற்கு Grad-CAM வெப்ப வரைபடக் கோப்புகள் கிடைக்கவில்லை (பகுப்பாய்வு நேரத்தில் CNN பட வகைப்படுத்தி இயங்கும்போது மட்டுமே உருவாகும்).",

  "SHAP Feature Contributions (TreeExplainer)": "SHAP பண்புப் பங்களிப்புகள் (TreeExplainer)",
  "Parameter (Measured)": "அளவுரு (அளவிடப்பட்டது)",
  "Relative Magnitude": "ஒப்பீட்டு தாக்கம்",
  "SHAP Contribution & Direction": "SHAP பங்களிப்பு மற்றும் திசை",
  imputed: "கணக்கிடப்பட்டது",
  "Genuine per-sample SHAP feature contributions are unavailable for this record (generated only when the trained gradient-boosted model runs).":
    "இந்தப் பதிவிற்கு உண்மையான SHAP பண்புப் பங்களிப்புகள் கிடைக்கவில்லை (பயிற்சி பெற்ற gradient-boosted மாதிரி இயங்கும்போது மட்டுமே உருவாகும்).",

  "Agronomic Recommendations & Action Plan": "வேளாண் பரிந்துரைகள் மற்றும் செயல் திட்டம்",
  "Priority Improvement Actions": "முன்னுரிமை மேம்பாட்டு நடவடிக்கைகள்",
  "Fertilizer & Soil Amendment Guidance": "உரம் மற்றும் மண் திருத்த வழிகாட்டுதல்",
  "Irrigation & Moisture Management": "நீர்ப்பாசனம் மற்றும் ஈரப்பதம் மேலாண்மை",
  "Preliminary Crop Suitability (Rule-Based Matching)": "ஆரம்பநிலை பயிர் பொருத்தம் (விதி-அடிப்படையிலானது)",

  "Model Information, Scientific Limitations & Timestamps": "மாதிரி விவரங்கள், அறிவியல் வரம்புகள் மற்றும் நேர முத்திரைகள்",
  "Active Model Versions": "செயலில் உள்ள மாதிரி பதிப்புகள்",
  "Recorded at analysis time": "பகுப்பாய்வு நேரத்தில் பதிவு செய்யப்பட்டது",
  "Sample & Analysis Timestamp": "மாதிரி மற்றும் பகுப்பாய்வு நேரம்",
  "PDF Generated": "PDF உருவாக்கம்",
  "Key Findings Summary": "முக்கிய கண்டறிதல் சுருக்கம்",
  "SCIENTIFIC SCOPE & LIMITATIONS": "அறிவியல் வரம்புகள் மற்றும் எல்லைகள்",
  "• Soil images alone cannot directly measure laboratory nutrient concentrations (N, P, K, pH, or EC).":
    "• மண் படங்களால் மட்டுமே ஆய்வக ஊட்டச்சத்து அளவுகளை (N, P, K, pH அல்லது EC) நேரடியாக அளவிட முடியாது.",
  "• CNN soil-type and foliar-symptom outputs reflect dataset training boundaries and carry confidence/uncertainty thresholds.":
    "• CNN மண் வகை மற்றும் இலை அறிகுறி முடிவுகள் பயிற்சித் தரவு எல்லைகளைப் பிரதிபலிப்பதோடு நம்பகத்தன்மை வரம்புகளைக் கொண்டுள்ளன.",
  "• Nutrient cutoffs, Soil Health Score, Crop Matching, and Degradation Risk Index are transparent screening indicators, not certified agronomic prescriptions.":
    "• ஊட்டச்சத்து வரம்புகள், மண் நல மதிப்பெண், பயிர் பொருத்தம் மற்றும் சீரழிவு அபாயக் குறியீடு ஆகியவை ஆரம்ப பரிசோதனைக் குறியீடுகள் மட்டுமே; சான்றளிக்கப்பட்ட பரிந்துரைகள் அல்ல.",
  "• Confirm liming requirements and commercial fertilizer rates with an accredited soil laboratory before field application.":
    "• வயலில் இடுவதற்கு முன் அங்கீகரிக்கப்பட்ட மண் ஆய்வகத்தில் சுண்ணாம்பு மற்றும் உர அளவுகளை உறுதிப்படுத்தவும்.",

  "LABORATORY READINGS": "ஆய்வக அளவீடுகள்",
  "Nitrogen (N)": "நைட்ரஜன் (N)",
  "Phosphorus (P)": "பாஸ்பரஸ் (P)",
  "Potassium (K)": "பொட்டாசியம் (K)",
  "Soil pH": "மண் pH",
  Moisture: "ஈரப்பதம்",
  "Organic matter": "கரிமப் பொருள்",
  "Organic Matter": "கரிமப் பொருள்",
  Temperature: "வெப்பநிலை",
  "Electrical Conductivity (EC)": "மின் கடத்துத்திறன் (EC)",
  "Not recorded": "பதிவு செய்யப்படவில்லை",
  "Not Classified": "வகைப்படுத்தப்படவில்லை",
  "Uncertain / Unknown Soil Type": "நிச்சயமற்ற / அறியப்படாத மண் வகை",
  Assessed: "மதிப்பிடப்பட்டது",
  "No NPK Deficiency Detected": "NPK குறைபாடு கண்டறியப்படவில்லை",
  "No Detected Deficiency": "குறைபாடு கண்டறியப்படவில்லை",
  "Incomplete NPK Measurements": "முழுமையற்ற NPK அளவீடுகள்",
  "Multiple Nutrient Deficiencies": "பல ஊட்டச்சத்துக் குறைபாடுகள்",
  "Multiple Nutrient Deficiency": "பல ஊட்டச்சத்துக் குறைபாடு",
  "Nitrogen Deficiency": "நைட்ரஜன் குறைபாடு",
  "Phosphorus Deficiency": "பாஸ்பரஸ் குறைபாடு",
  "Potassium Deficiency": "பொட்டாசியம் குறைபாடு",
  "Healthy Leaf": "ஆரோக்கியமான இலை",

  Low: "குறைவு",
  Medium: "நடுத்தரம்",
  High: "அதிகம்",
  Optimal: "சிறந்தது",
  Good: "நல்லது",
  Adequate: "போதுமானது",
  Normal: "இயல்பு",
  Deficient: "குறைபாடு",
  "Near Neutral": "நடுநிலைக்கு அருகில்",
  Acidic: "அமிலத்தன்மை",
  Alkaline: "காரத்தன்மை",
  "Slightly Acidic": "சிறிது அமிலத்தன்மை",
  "Slightly Alkaline": "சிறிது காரத்தன்மை",
  Moderate: "மிதமானது",
  "Non-Saline": "உப்பு அற்றது",
  "Slightly Saline": "சிறிது உப்புத்தன்மை",
  Saline: "உப்புத்தன்மை",
  "Waterlogged Risk": "நீர்த்தேக்க அபாயம்",
  Cool: "குளிர்ச்சி",
  "Not Measured": "அளவிடப்படவில்லை",
  "Needs attention": "கவனம் தேவை",
  "At risk": "ஆபத்து நிலை",
  "Low Risk": "குறைந்த அபாயம்",
  "Moderate Risk": "மிதமான அபாயம்",
  "High Risk": "அதிக அபாயம்",
  "Critical Risk": "மிக அதிக அபாயம்",
  Provisional: "தற்காலிகமானது",

  "closeup_soil_preserved": "நெருக்கமான மண் படம் பாதுகாக்கப்பட்டது",
  adaptive_opencv: "தகவமைப்பு OpenCV பிரிப்பு",
  grabcut_adaptive: "தகவமைப்பு GrabCut பிரிப்பு",
  lab_otsu_fallback: "Lab-Otsu பின்னணிப் பிரிப்பு",
  fallback_original_preserved: "அசல் படம் பாதுகாக்கப்பட்டது",
  normalized: "சீரமைக்கப்பட்டது",

  "Below preliminary cutoff; monitor foliage and plan nitrogen replenishment.":
    "ஆரம்ப வரம்பிற்குக் கீழே உள்ளது; இலைகளைக் கண்காணித்து நைட்ரஜன் நிரப்பலைத் திட்டமிடவும்.",
  "Within adequate preliminary screening range for vegetative growth.":
    "தழை வளர்ச்சிக்கான போதுமான ஆரம்பப் பரிசோதனை வரம்பிற்குள் உள்ளது.",
  "Low available phosphorus; root establishment may benefit from phosphate amendment.":
    "கிடைக்கும் பாஸ்பரஸ் குறைவு; வேர் வளர்ச்சிக்கு பாஸ்பேட் இடுதல் உதவும்.",
  "Sufficient available phosphorus under preliminary screening thresholds.":
    "ஆரம்பப் பரிசோதனை வரம்புகளின்படி போதுமான பாஸ்பரஸ் உள்ளது.",
  "Low potassium reserve; may reduce drought and stress tolerance.":
    "பொட்டாசியம் குறைவு; வறட்சி மற்றும் அழுத்தத் தாங்குதிறனைக் குறைக்கலாம்.",
  "Adequate potassium reserve for crop resilience.":
    "பயிர் உறுதித்தன்மைக்குப் போதுமான பொட்டாசியம் உள்ளது.",
  "Acidic reaction can limit phosphorus availability; check local lime requirements.":
    "அமிலத் தன்மை பாஸ்பரஸ் கிடைப்பைக் குறைக்கும்; சுண்ணாம்புத் தேவையைச் சரிபார்க்கவும்.",
  "Alkaline reaction can lock micronutrients; organic matter helps buffer pH.":
    "காரத் தன்மை நுண்ணூட்டச்சத்துகளைக் கட்டுப்படுத்தலாம்; கரிமப் பொருள் pH-ஐ சமன்படுத்த உதவும்.",
  "Near-neutral reaction favorable for nutrient availability.":
    "ஊட்டச்சத்து கிடைப்பிற்கு சாதகமான நடுநிலை pH.",
  "Incorporating compost, green manure, or crop residue will strengthen water retention.":
    "கம்போஸ்ட், பசுந்தாள் உரம் அல்லது பயிர்க் கழிவுகளைச் சேர்ப்பது நீர் தக்கவைப்பை வலுப்படுத்தும்.",
  "Supports healthy microbial activity and aggregate stability.":
    "ஆரோக்கியமான நுண்ணுயிர் செயல்பாடு மற்றும் மண் அமைப்பை ஆதரிக்கிறது.",
  "Low volumetric soil moisture; supplemental irrigation should be evaluated.":
    "மண் ஈரப்பதம் குறைவு; கூடுதல் நீர்ப்பாசனத்தை மதிப்பீடு செய்யவும்.",
  "High moisture / saturation; inspect drainage and root aeration.":
    "அதிக ஈரப்பதம்; வடிகால் மற்றும் வேர் காற்றோட்டத்தைச் சரிபார்க்கவும்.",
  "Favorable soil moisture range at time of measurement.":
    "அளவீட்டு நேரத்தில் சாதகமான மண் ஈரப்பத நிலை.",
  "Elevated soil temperature increases moisture evaporation rate.":
    "அதிக மண் வெப்பநிலை ஈரப்பத ஆவியாதலை அதிகரிக்கும்.",
  "Within normal biological root-zone temperature window.":
    "சாதாரண வேர்-மண்டல உயிரியல் வெப்பநிலை வரம்பிற்குள் உள்ளது.",
  "Elevated soluble salts detected; monitor salt-sensitive crops and leaching.":
    "அதிக கரையும் உப்புகள் கண்டறியப்பட்டன; உப்பு-உணர்திறன் பயிர்களையும் கழுவுதலையும் கண்காணிக்கவும்.",
  "Non-saline soil solution safe for general cultivation.":
    "பொது சாகுபடிக்கு பாதுகாப்பான உப்புத்தன்மையற்ற மண்.",

  "Matched checks": "பொருந்திய சரிபார்ப்புகள்",
  "Checks to review": "மதிப்பாய்வு செய்ய வேண்டிய சரிபார்ப்புகள்",
  None: "எதுவுமில்லை",
  Matched: "பொருந்தியவை",
  "rule match": "விதிப் பொருத்தம்",
  "pH 6 to 7.5": "pH 6 முதல் 7.5 வரை",
  "pH 6.2 to 7.5": "pH 6.2 முதல் 7.5 வரை",
  "pH 5.5 to 7.5": "pH 5.5 முதல் 7.5 வரை",
  "pH 5.5 to 8": "pH 5.5 முதல் 8 வரை",
  "pH 6 to 8": "pH 6 முதல் 8 வரை",
  "Moisture >= 20%": "ஈரப்பதம் >= 20%",
  "Moisture >= 15%": "ஈரப்பதம் >= 15%",
  "Moisture >= 10%": "ஈரப்பதம் >= 10%",
  "Temperature >= 18 °C": "வெப்பநிலை >= 18 °C",
  "Temperature >= 12 °C": "வெப்பநிலை >= 12 °C",
  "Nitrogen >= 120 mg/kg": "நைட்ரஜன் >= 120 mg/kg",
  "Nitrogen >= 100 mg/kg": "நைட்ரஜன் >= 100 mg/kg",
  "Potassium >= 100 mg/kg": "பொட்டாசியம் >= 100 mg/kg",
  "Phosphorus >= 8 mg/kg": "பாஸ்பரஸ் >= 8 mg/kg",
  Rice: "நெல்",
  Maize: "மக்காச்சோளம்",
  Cotton: "பருத்தி",
  Groundnut: "நிலக்கடலை",
  Chickpea: "கொண்டைக்கடலை",
  Wheat: "கோதுமை",
  "No rule match": "விதிப் பொருத்தம் இல்லை",
  Nitrogen: "நைட்ரஜன்",
  Phosphorus: "பாஸ்பரஸ்",
  Potassium: "பொட்டாசியம்",
  "Acidic pH": "அமில pH",
  "Alkaline pH": "கார pH",
  "General maintenance": "பொதுப் பராமரிப்பு",

  "Crop-appropriate nitrogen fertilizer, confirmed with local guidance":
    "உள்ளூர் வழிகாட்டுதலுடன் உறுதிப்படுத்தப்படும் பயிருக்கு ஏற்ற நைட்ரஜன் உரம்",
  "Crop-appropriate phosphorus fertilizer, confirmed with local guidance":
    "உள்ளூர் வழிகாட்டுதலுடன் உறுதிப்படுத்தப்படும் பயிருக்கு ஏற்ற பாஸ்பரஸ் உரம்",
  "Crop-appropriate potassium fertilizer, confirmed with local guidance":
    "உள்ளூர் வழிகாட்டுதலுடன் உறுதிப்படுத்தப்படும் பயிருக்கு ஏற்ற பொட்டாசியம் உரம்",
  "Well-composted manure or green manure": "நன்கு மக்கிய தொழு உரம் அல்லது பசுந்தாள் உரம்",
  "Select crop-appropriate material and application timing with a local soil laboratory or agricultural extension office.":
    "உள்ளூர் மண் ஆய்வகம் அல்லது வேளாண் விரிவாக்க அலுவலகத்துடன் ஆலோசித்து உரம் மற்றும் இடும் நேரத்தைத் தேர்ந்தெடுக்கவும்.",
  "Phosphorus-containing fertilizer recommended for local crop conditions":
    "உள்ளூர் பயிர் நிலைமைகளுக்குப் பரிந்துரைக்கப்படும் பாஸ்பரஸ் உரம்",
  "Compost enriched with bone meal or rock phosphate":
    "எலும்புத் தூள் அல்லது பாஸ்பேட் பாறை சேர்த்த கம்போஸ்ட்",
  "Dosage depends on crop, soil-test method and water availability; use local recommendations.":
    "அளவு பயிர், மண் பரிசோதனை முறை மற்றும் நீர் கிடைப்பைப் பொறுத்தது; உள்ளூர் பரிந்துரைகளைப் பின்பற்றவும்.",
  "Potassium-containing fertilizer approved for the crop":
    "பயிருக்கு அனுமதிக்கப்பட்ட பொட்டாசியம் உரம்",
  "Wood ash only if local soil guidance permits": "உள்ளூர் மண் வழிகாட்டுதல் அனுமதித்தால் மட்டுமே மரச்சாம்பல்",
  "Compost or farmyard manure": "கம்போஸ்ட் அல்லது தொழு உரம்",
  "Avoid routine wood-ash use in alkaline or saline soils.":
    "காரத்தன்மை அல்லது உப்புத்தன்மை மண்ணில் மரச்சாம்பலை வழக்கமாகப் பயன்படுத்த வேண்டாம்.",
  "Farmyard manure": "தொழு உரம்",
  Compost: "கம்போஸ்ட்",
  "Cover crops or green manure": "மூடுபயிர்கள் அல்லது பசுந்தாள் உரம்",
  "Improves soil structure and nutrient retention gradually; application plans should follow local guidance.":
    "மண் அமைப்பையும் ஊட்டச்சத்து தக்கவைப்பையும் படிப்படியாக மேம்படுத்தும்; உள்ளூர் வழிகாட்டுதலைப் பின்பற்றவும்.",
  "Agricultural lime only after a lime-requirement test":
    "சுண்ணாம்புத் தேவை பரிசோதனைக்குப் பிறகு மட்டுமே வேளாண் சுண்ணாம்பு",
  "Do not apply liming material without a crop- and soil-specific recommendation.":
    "பயிர் மற்றும் மண்ணுக்கான குறிப்பிட்ட பரிந்துரை இன்றி சுண்ணாம்பு இட வேண்டாம்.",
  "Organic matter addition": "கரிமப் பொருள் சேர்த்தல்",
  "Crop and amendment plan from local soil specialist":
    "உள்ளூர் மண் நிபுணரிடமிருந்து பயிர் மற்றும் மண் திருத்தத் திட்டம்",
  "Confirm nutrient availability and salinity before treatment.":
    "சிகிச்சைக்கு முன் ஊட்டச்சத்து கிடைப்பையும் உப்புத்தன்மையையும் உறுதிப்படுத்தவும்.",
  "Balanced fertilizer only at crop-specific rates": "பயிருக்கு உரிய அளவில் மட்டுமே சமச்சீர் உரம்",
  "No strong deficiency is indicated by the preliminary rules. Retest and follow the selected crop's local recommendation.":
    "ஆரம்ப விதிகள் குறிப்பிடத்தக்க குறைபாட்டைக் காட்டவில்லை. மீண்டும் பரிசோதித்து உள்ளூர் பரிந்துரையைப் பின்பற்றவும்.",
  "Nitrogen is below the preliminary screening cutoff. Confirm with a calibrated soil test.":
    "நைட்ரஜன் ஆரம்ப பரிசோதனை வரம்பைவிடக் குறைவாக உள்ளது. அளவுத்திருத்தப்பட்ட மண் பரிசோதனையில் உறுதிப்படுத்தவும்.",
  "Phosphorus is below the preliminary screening cutoff. Check availability and crop requirements with a soil laboratory.":
    "பாஸ்பரஸ் ஆரம்ப பரிசோதனை வரம்பைவிடக் குறைவாக உள்ளது. மண் ஆய்வகத்தில் கிடைப்பையும் பயிர் தேவையையும் சரிபார்க்கவும்.",
  "Potassium is below the preliminary screening cutoff. Confirm requirements for the selected crop with a soil laboratory.":
    "பொட்டாசியம் ஆரம்ப பரிசோதனை வரம்பைவிடக் குறைவாக உள்ளது. பயிர் தேவையை மண் ஆய்வகத்தில் உறுதிப்படுத்தவும்.",
  "Soil is acidic. Consider a lime requirement test before applying lime.":
    "மண் அமிலத்தன்மையுடன் உள்ளது. சுண்ணாம்பு இடுவதற்கு முன் தேவையைப் பரிசோதிக்கவும்.",
  "Soil is alkaline. Check nutrient availability and soil conditions before treatment.":
    "மண் காரத்தன்மையுடன் உள்ளது. சிகிச்சைக்கு முன் ஊட்டச்சத்து கிடைப்பையும் மண் நிலைகளையும் சரிபார்க்கவும்.",
  "Moisture is low according to the preliminary screening cutoff. Check irrigation requirements.":
    "ஆரம்ப பரிசோதனை வரம்பின்படி ஈரப்பதம் குறைவாக உள்ளது. நீர்ப்பாசனத் தேவையைச் சரிபார்க்கவும்.",
  "Moisture is above the preliminary screening cutoff. Check drainage and actual soil moisture conditions.":
    "ஈரப்பதம் ஆரம்ப பரிசோதனை வரம்பைவிட அதிகமாக உள்ளது. வடிகாலையும் உண்மையான ஈரப்பதத்தையும் சரிபார்க்கவும்.",
  "Organic matter is low according to the preliminary screening cutoff. Consider suitable organic matter management.":
    "கரிமப் பொருள் ஆரம்ப பரிசோதனை வரம்பைவிடக் குறைவாக உள்ளது. கரிமப் பொருள் மேலாண்மையை மேற்கொள்ளவும்.",
  "Soil temperature is high. Monitor moisture and crop root-zone conditions.":
    "மண் வெப்பநிலை அதிகமாக உள்ளது. ஈரப்பதத்தையும் வேர் மண்டல நிலைகளையும் கண்காணிக்கவும்.",
  "The preliminary NPK screen did not flag a low nutrient. Confirm with crop-specific soil recommendations.":
    "ஆரம்ப NPK பரிசோதனையில் குறைந்த ஊட்டச்சத்து எதுவும் குறிக்கப்படவில்லை. பயிர் சார்ந்த பரிந்துரைகளுடன் உறுதிப்படுத்தவும்.",
  "Verify NPK amendment rates with your regional agricultural extension office before application.":
    "வயலில் இடுவதற்கு முன் உங்கள் பகுதி வேளாண் விரிவாக்க அலுவலகத்தில் NPK அளவுகளை உறுதிப்படுத்தவும்.",
  "Soil is acidic (< 5.5). Conduct a buffer-pH / lime requirement test before applying agricultural lime.":
    "மண் அமிலத்தன்மையுடன் உள்ளது (< 5.5). வேளாண் சுண்ணாம்பு இடும் முன் buffer-pH / சுண்ணாம்புத் தேவை பரிசோதனை செய்யவும்.",
  "Soil is alkaline (> 8.0). Check micronutrient availability, sodicity, and irrigation water quality.":
    "மண் காரத்தன்மையுடன் உள்ளது (> 8.0). நுண்ணூட்டச்சத்து கிடைப்பு, உப்புத்தன்மை மற்றும் பாசன நீரின் தரத்தைச் சரிபார்க்கவும்.",
  "Organic matter is low (< 1.0%). Incorporate compost, farmyard manure, crop residue, or cover crops.":
    "கரிமப் பொருள் குறைவாக உள்ளது (< 1.0%). கம்போஸ்ட், தொழு உரம், பயிர்க் கழிவுகள் அல்லது மூடுபயிர்களைச் சேர்க்கவும்.",
  "Soil moisture is below 20%. Evaluate irrigation scheduling and mulching to reduce moisture loss.":
    "மண் ஈரப்பதம் 20%-க்குக் கீழே உள்ளது. நீர்ப்பாசனத் திட்டத்தையும் ஈரப்பதப் பாதுகாப்பையும் மதிப்பீடு செய்யவும்.",
  "Moisture is above 40%. Inspect field drainage and infiltration before irrigation.":
    "ஈரப்பதம் 40%-க்கு மேல் உள்ளது. பாசனத்திற்கு முன் வயல் வடிகால் வசதியைச் சரிபார்க்கவும்.",
  "Very high moisture (> 65%). Check subsurface drainage and avoid heavy machinery compaction.":
    "மிக அதிக ஈரப்பதம் (> 65%). நிலத்தடி வடிகாலைச் சரிபார்த்து கனரக இயந்திர அழுத்தத்தைத் தவிர்க்கவும்.",
  "Measured EC indicates slight salinity (2-4 dS/m). Verify leaching fraction and salt-tolerant crop selection.":
    "அளவிடப்பட்ட EC சிறிது உப்புத்தன்மையைக் காட்டுகிறது (2-4 dS/m). உப்பு தாங்கும் பயிர் தேர்வையும் கழுவுதலையும் சரிபார்க்கவும்.",
  "Measured EC exceeds 4.0 dS/m (saline). Test soil salinity/ESP and improve drainage and leaching management.":
    "அளவிடப்பட்ட EC 4.0 dS/m-ஐ விட அதிகமாக உள்ளது (உப்பு மண்). வடிகால் மற்றும் உப்பு நீக்க மேலாண்மையை மேம்படுத்தவும்.",
  "Soil temperature is elevated. Use surface mulching or residue cover to buffer root-zone heat.":
    "மண் வெப்பநிலை உயர்ந்துள்ளது. வேர் மண்டல வெப்பத்தைக் குறைக்க மேற்பரப்பு மூடாக்கு பயன்படுத்தவும்.",
  "Measured indicators are within provisional operational thresholds. Confirm crop-specific nutrient rates with a local soil laboratory.":
    "அளவிடப்பட்ட குறியீடுகள் ஆரம்ப வரம்புகளுக்குள் உள்ளன. உள்ளூர் மண் ஆய்வகத்தில் பயிர் சார்ந்த அளவுகளை உறுதிப்படுத்தவும்.",
  "Apply balanced organic compost and periodically verify soil NPK levels.":
    "சமச்சீர் இயற்கை கம்போஸ்ட் இட்டு, மண்ணின் NPK அளவுகளை அவ்வப்போது சரிபார்க்கவும்.",
  "Schedule irrigation according to crop stage and measured volumetric moisture.":
    "பயிர் வளர்ச்சி நிலை மற்றும் அளவிடப்பட்ட ஈரப்பதத்திற்கேற்ப நீர்ப்பாசனம் செய்யவும்.",
  "Consult your local agricultural extension office for crop-specific planting suitability.":
    "பயிர் சார்ந்த சாகுபடி பொருத்தத்திற்கு உங்கள் உள்ளூர் வேளாண் விரிவாக்க அலுவலகத்தை அணுகவும்.",
  "SOIL CLASSIFICATION": "மண் வகைப்பாடு",
  "Image classification": "பட வகைப்பாடு",
  "Image classification is experimental and does not determine chemical or nutrient properties.":
    "பட வகைப்பாடு சோதனை நிலையிலுள்ளது; இது மண்ணின் வேதியியல் அல்லது ஊட்டச்சத்து அளவுகளை அளவிடாது.",
  "NUTRIENT ASSESSMENT": "ஊட்டச்சத்து மதிப்பீடு",
  "Preliminary rule-based status": "ஆரம்ப விதி-அடிப்படையிலான நிலை",
  "NPK screening category": "NPK ஆரம்பத் திரையிடல் வகை",
  "This is a preliminary rule-based screen, not a certified soil-laboratory result. The cutoffs are illustrative and are not locally calibrated.":
    "இது ஆரம்ப விதி-அடிப்படையிலான திரையிடல் மட்டுமே; சான்றளிக்கப்பட்ட மண் ஆய்வக முடிவு அல்ல. வரம்புகள் எடுத்துக்காட்டுக்கானவை; உள்ளூரில் அளவுத்திருத்தம் செய்யப்படவில்லை.",
  "RULE-BASED SOIL HEALTH SCORE": "விதி-அடிப்படையிலான மண் நல மதிப்பெண்",
  "Preliminary rule-based v1: up to 20 points each for N >= 140 mg/kg, P >= 10 mg/kg, K >= 110 mg/kg, pH 5.5-7.5, and organic matter >= 1%. Nutrient points scale linearly below their screening cutoffs; pH outside the interval receives 0 points. The cutoffs are illustrative and not locally calibrated.":
    "ஆரம்ப விதி-அடிப்படையிலான v1: N >= 140 mg/kg, P >= 10 mg/kg, K >= 110 mg/kg, pH 5.5-7.5 மற்றும் கரிமப் பொருள் >= 1% ஆகிய ஒவ்வொன்றுக்கும் அதிகபட்சம் 20 புள்ளிகள். ஊட்டச்சத்து புள்ளிகள் திரையிடல் வரம்புகளுக்குக் கீழே நேர்விகிதத்தில் குறையும்; வரம்புக்கு வெளியே உள்ள pH-க்கு 0 புள்ளிகள். இந்த வரம்புகள் எடுத்துக்காட்டுக்கானவை; உள்ளூரில் அளவுத்திருத்தம் செய்யப்படவில்லை.",
  "CROP SUITABILITY (rule-based, not a probability)":
    "பயிர் பொருத்தம் (விதி-அடிப்படையிலானது; நிகழ்தகவு அல்ல)",
  "Crop rule-match score = checks met / four checks (pH, moisture, temperature, and a crop-related nutrient) x 100. Heuristic ranges are not regionally validated and the score is not a probability. Soil type and local climate are not included because validated field-specific mappings are unavailable.":
    "பயிர் விதிப் பொருத்த மதிப்பெண் = பூர்த்தியான சரிபார்ப்புகள் / நான்கு சரிபார்ப்புகள் (pH, ஈரப்பதம், வெப்பநிலை, பயிருடன் தொடர்புடைய ஊட்டச்சத்து) x 100. விதி வரம்புகள் பிராந்திய அளவில் சரிபார்க்கப்படவில்லை; மதிப்பெண் நிகழ்தகவு அல்ல. சரிபார்க்கப்பட்ட வயல்-சார்ந்த தொடர்புகள் இல்லாததால் மண் வகையும் உள்ளூர் காலநிலையும் சேர்க்கப்படவில்லை.",
  "RECORDED SOIL ANALYSIS RECOMMENDATIONS": "பதிவுசெய்யப்பட்ட மண் பகுப்பாய்வு பரிந்துரைகள்",
  "No recommendations recorded.": "பரிந்துரைகள் எதுவும் பதிவு செய்யப்படவில்லை.",
  "Confirm amendments and application rates with a local soil laboratory or agricultural extension professional.":
    "மண் திருத்தங்கள் மற்றும் பயன்பாட்டு அளவுகளை உள்ளூர் மண் ஆய்வகம் அல்லது வேளாண்மை விரிவாக்க நிபுணரிடம் உறுதிப்படுத்தவும்.",
  "Unavailable: no configured image classifier result.": "கிடைக்கவில்லை: பட வகைப்பான் முடிவு அமைக்கப்படவில்லை.",
  "Unavailable: image classifier could not be reached.": "கிடைக்கவில்லை: பட வகைப்பானை அணுக முடியவில்லை.",
  "Upload a JPEG, PNG, or WebP soil photo.": "JPEG, PNG அல்லது WebP மண் படத்தைப் பதிவேற்றவும்.",
  "The uploaded file is not a valid image or exceeds the pixel limit.":
    "பதிவேற்றிய கோப்பு சரியான படமல்ல அல்லது பிக்சல் வரம்பை மீறுகிறது.",
  "The image is too small to preprocess.": "படம் முன்செயலாக்கத்திற்கு மிகவும் சிறியது.",
  "Submit the image as multipart form data.": "படத்தை multipart படிவத் தரவாகச் சமர்ப்பிக்கவும்.",
  "The image form data is invalid.": "படப் படிவத் தரவு தவறானது.",
  "Image must be 5 MB or less.": "படத்தின் அளவு 5 MB அல்லது அதற்குக் குறைவாக இருக்க வேண்டும்.",
  "The image classification model is not trained and configured.":
    "பட வகைப்பாட்டு மாதிரி பயிற்றுவிக்கப்படவோ அமைக்கப்படவோ இல்லை.",
  "The image classification service is not configured.": "பட வகைப்பாட்டு சேவை அமைக்கப்படவில்லை.",
  "The image classification service is unavailable.": "பட வகைப்பாட்டு சேவை கிடைக்கவில்லை.",
  "Could not generate the soil report PDF.": "மண் அறிக்கை PDF-ஐ உருவாக்க முடியவில்லை.",
  "experimental, uncalibrated score": "சோதனை நிலை; மதிப்பெண் அளவுத்திருத்தம் செய்யப்படவில்லை",
};

const hindi = {
  "AI-Powered Soil Analytics System": "एआई-संचालित मिट्टी विश्लेषण प्रणाली",
  "AI-POWERED SOIL ANALYTICS SYSTEM": "एआई-संचालित मिट्टी विश्लेषण प्रणाली",
  "Soil Laboratory & AI Diagnostic Report": "मिट्टी प्रयोगशाला एवं एआई निदान रिपोर्ट",
  "SOIL ANALYTICS - SOIL HEALTH REPORT": "मिट्टी विश्लेषण - मिट्टी स्वास्थ्य रिपोर्ट",
  "Report ID": "रिपोर्ट ID",
  "Sample ID": "नमूना ID",
  Generated: "निर्मित",
  Language: "भाषा",
  "Language Name": "हिन्दी",
  Sample: "नमूना",
  Analyzed: "विश्लेषण समय",
  Section: "अनुभाग",
  SECTION: "अनुभाग",
  User: "उपयोगकर्ता",
  Farm: "खेत",
  Field: "खेत का भाग",
  "Sample date": "नमूना तिथि",
  "Farmer / Analyst": "किसान / विश्लेषक",
  "Contact Email": "संपर्क ईमेल",
  "Farm Name": "खेत का नाम",
  "Field / Plot": "खेत / प्लॉट",
  "Analysis Date": "विश्लेषण तिथि",
  "Soil Photo File": "मिट्टी छवि फ़ाइल",
  Segmentation: "छवि विभाजन",
  "Uploaded soil image": "अपलोड की गई मिट्टी की तस्वीर",

  "01 · EXECUTIVE DIAGNOSTIC SUMMARY": "01 · कार्यकारी निदान सारांश",
  "02 · FARMER & FARM DETAILS": "02 · किसान और खेत विवरण",
  "03 · SOIL SAMPLE INFORMATION": "03 · मिट्टी नमूना जानकारी",
  "Provenance Notice: Measured laboratory parameters, trained ML predictions, Grad-CAM/SHAP explanations, and preliminary rule-based indicators are explicitly separated throughout this report.":
    "स्रोत सूचना: इस रिपोर्ट में प्रयोगशाला के मापे गए मान, प्रशिक्षित ML अनुमान, Grad-CAM/SHAP व्याख्याएँ और प्रारंभिक नियम-आधारित संकेतक स्पष्ट रूप से अलग दिखाए गए हैं।",

  "Soil Specimen Imaging": "मिट्टी नमूना छवि विश्लेषण",
  "Original soil specimen image binary is unavailable for this archived record.":
    "इस संग्रहित रिकॉर्ड के लिए मूल मिट्टी नमूना छवि उपलब्ध नहीं है।",
  "Image unavailable": "छवि उपलब्ध नहीं है",

  "Laboratory Soil Test Parameters": "प्रयोगशाला मिट्टी परीक्षण मान",
  Parameter: "पैरामीटर",
  Measured: "मापा गया मान",
  "Reference Range": "संदर्भ सीमा",
  Status: "स्थिति",
  "Agronomic Interpretation": "कृषि व्याख्या",
  "No laboratory soil parameters were recorded for this report.":
    "इस रिपोर्ट के लिए कोई प्रयोगशाला मिट्टी पैरामीटर दर्ज नहीं किया गया।",
  "Macronutrient Profile vs. Minimum Preliminary Screening Cutoffs (mg/kg)":
    "प्रमुख पोषक तत्व प्रोफ़ाइल बनाम न्यूनतम प्रारंभिक जाँच सीमाएँ (mg/kg)",
  "Bar = Measured Laboratory Level   |   Green vertical marker = Adequate Cutoff":
    "बार = प्रयोगशाला माप   |   हरा ऊर्ध्वाधर चिह्न = पर्याप्त न्यूनतम सीमा",

  "Soil Type & Soil Texture Classification": "मिट्टी का प्रकार और बनावट वर्गीकरण",
  "06 · SOIL TYPE CLASSIFICATION (CNN)": "06 · मिट्टी प्रकार वर्गीकरण (CNN)",
  "07 · SOIL TEXTURE CLASSIFICATION": "07 · मिट्टी बनावट वर्गीकरण",
  "Soil classification": "मिट्टी वर्गीकरण",
  Confidence: "विश्वसनीयता",
  "Uncertainty Check": "अनिश्चितता जाँच",
  "Above threshold": "सीमा से ऊपर (विश्वसनीय)",
  "Below threshold (uncertain)": "सीमा से नीचे (अनिश्चित)",
  "Top Candidates": "प्रमुख संभावित वर्ग",
  "Foliar Symptoms": "पत्तियों में कमी के लक्षण",
  "No leaf deficiency scan recorded": "पत्ती कमी स्कैन दर्ज नहीं किया गया",
  "Note: Soil photography identifies surface appearance and does not measure lab NPK.":
    "नोट: मिट्टी की तस्वीर केवल सतही रूप पहचानती है; यह प्रयोगशाला NPK नहीं मापती।",
  "Manual Observation Needed": "मैनुअल जाँच आवश्यक",
  "Verified Model Prediction": "सत्यापित मॉडल अनुमान",
  "Unavailable — Manual Field Check Required": "अनुपलब्ध — मैनुअल क्षेत्रीय जाँच आवश्यक",
  "Unavailable — Manual Observation Required": "अनुपलब्ध — मैनुअल जाँच आवश्यक",
  "Estimated Texture Class": "अनुमानित बनावट वर्ग",
  "Unavailable (Manual observation required)": "अनुपलब्ध (मैनुअल जाँच आवश्यक)",
  "Reason: No verified agricultural soil-texture photo dataset or trained model is configured. Determine texture using hand-ribbon feel or laboratory hydrometer/sieve analysis.":
    "कारण: सत्यापित कृषि मिट्टी-बनावट छवि डेटासेट या प्रशिक्षित मॉडल उपलब्ध नहीं है। हाथ-रिबन परीक्षण या प्रयोगशाला हाइड्रोमीटर/छलनी विश्लेषण से बनावट निर्धारित करें।",

  "Nutrient Deficiency Analysis": "पोषक तत्व कमी विश्लेषण",
  "PRIMARY DEFICIENCY DIAGNOSIS": "मुख्य पोषक तत्व कमी निदान",
  "Prediction Method": "अनुमान विधि",
  "Trained ML": "प्रशिक्षित ML मॉडल",
  "Preliminary Rule-Based Screening": "प्रारंभिक नियम-आधारित जाँच",
  "Rule-based screening": "नियम-आधारित जाँच",
  "Model Confidence": "मॉडल विश्वसनीयता",
  "N/A (rule-based cutoff)": "लागू नहीं (नियम सीमा)",
  "Label Provenance": "लेबल स्रोत",
  "agronomic threshold derived": "कृषि संदर्भ सीमा आधारित",
  "Hybrid Fusion Output": "हाइब्रिड फ्यूजन परिणाम",

  "Soil Health Score & Degradation Risk Assessment": "मिट्टी स्वास्थ्य स्कोर और क्षरण जोखिम आकलन",
  "09 · SOIL HEALTH SCORE": "09 · मिट्टी स्वास्थ्य स्कोर",
  "10 · DEGRADATION RISK INDEX": "10 · मिट्टी क्षरण जोखिम सूचकांक",
  "Not Scored": "स्कोर उपलब्ध नहीं",

  "Grad-CAM Spatial Attention Visualization": "Grad-CAM स्थानिक ध्यान दृश्य",
  "Grad-CAM Overlay on Soil Specimen": "मिट्टी नमूने पर Grad-CAM ओवरले",
  "Class Activation Spatial Heatmap": "वर्ग सक्रियण हीटमैप",
  "Grad-CAM Overlay": "Grad-CAM ओवरले",
  "Grad-CAM heatmap artifacts are unavailable for this record (generated only when the CNN image classifier is online at analysis time).":
    "इस रिकॉर्ड के लिए Grad-CAM हीटमैप उपलब्ध नहीं हैं (विश्लेषण के समय CNN छवि मॉडल सक्रिय होने पर ही बनते हैं)।",

  "SHAP Feature Contributions (TreeExplainer)": "SHAP विशेषता योगदान (TreeExplainer)",
  "Parameter (Measured)": "पैरामीटर (मापा गया)",
  "Relative Magnitude": "सापेक्ष प्रभाव",
  "SHAP Contribution & Direction": "SHAP योगदान एवं दिशा",
  imputed: "अनुमानित",
  "Genuine per-sample SHAP feature contributions are unavailable for this record (generated only when the trained gradient-boosted model runs).":
    "इस रिकॉर्ड के लिए वास्तविक SHAP विशेषता योगदान उपलब्ध नहीं हैं (प्रशिक्षित gradient-boosted मॉडल चलने पर ही बनते हैं)।",

  "Agronomic Recommendations & Action Plan": "कृषि सिफारिशें और कार्य योजना",
  "Priority Improvement Actions": "प्राथमिक सुधार कार्य",
  "Fertilizer & Soil Amendment Guidance": "उर्वरक और मिट्टी सुधार मार्गदर्शन",
  "Irrigation & Moisture Management": "सिंचाई और नमी प्रबंधन",
  "Preliminary Crop Suitability (Rule-Based Matching)": "प्रारंभिक फसल उपयुक्तता (नियम-आधारित मिलान)",

  "Model Information, Scientific Limitations & Timestamps": "मॉडल जानकारी, वैज्ञानिक सीमाएँ और समय-चिह्न",
  "Active Model Versions": "सक्रिय मॉडल संस्करण",
  "Recorded at analysis time": "विश्लेषण समय पर दर्ज",
  "Sample & Analysis Timestamp": "नमूना एवं विश्लेषण समय",
  "PDF Generated": "PDF निर्माण समय",
  "Key Findings Summary": "प्रमुख निष्कर्ष सारांश",
  "SCIENTIFIC SCOPE & LIMITATIONS": "वैज्ञानिक सीमाएँ और दायरा",
  "• Soil images alone cannot directly measure laboratory nutrient concentrations (N, P, K, pH, or EC).":
    "• केवल मिट्टी की तस्वीरों से प्रयोगशाला पोषक तत्व सांद्रता (N, P, K, pH या EC) सीधे नहीं मापी जा सकती।",
  "• CNN soil-type and foliar-symptom outputs reflect dataset training boundaries and carry confidence/uncertainty thresholds.":
    "• CNN मिट्टी प्रकार और पत्ती लक्षण परिणाम प्रशिक्षण डेटा की सीमाओं को दर्शाते हैं और इनमें विश्वसनीयता सीमाएँ होती हैं।",
  "• Nutrient cutoffs, Soil Health Score, Crop Matching, and Degradation Risk Index are transparent screening indicators, not certified agronomic prescriptions.":
    "• पोषक तत्व सीमाएँ, मिट्टी स्वास्थ्य स्कोर, फसल मिलान और क्षरण जोखिम सूचकांक पारदर्शी प्रारंभिक संकेतक हैं, प्रमाणित कृषि नुस्खे नहीं।",
  "• Confirm liming requirements and commercial fertilizer rates with an accredited soil laboratory before field application.":
    "• खेत में प्रयोग से पहले मान्यता प्राप्त मिट्टी प्रयोगशाला से चूना आवश्यकता और उर्वरक दर की पुष्टि अवश्य करें।",

  "Nitrogen (N)": "नाइट्रोजन (N)",
  "Phosphorus (P)": "फॉस्फोरस (P)",
  "Potassium (K)": "पोटैशियम (K)",
  "Soil pH": "मिट्टी का pH",
  Moisture: "नमी",
  "Organic matter": "कार्बनिक पदार्थ",
  "Organic Matter": "कार्बनिक पदार्थ",
  Temperature: "तापमान",
  "Electrical Conductivity (EC)": "विद्युत चालकता (EC)",
  "Not recorded": "दर्ज नहीं",
  "Not Classified": "वर्गीकृत नहीं",
  "Uncertain / Unknown Soil Type": "अनिश्चित / अज्ञात मिट्टी प्रकार",
  Assessed: "मूल्यांकित",
  "No NPK Deficiency Detected": "कोई NPK कमी नहीं पाई गई",
  "No Detected Deficiency": "कोई कमी नहीं पाई गई",
  "Incomplete NPK Measurements": "अपूर्ण NPK माप",
  "Multiple Nutrient Deficiencies": "एकाधिक पोषक तत्वों की कमी",
  "Multiple Nutrient Deficiency": "एकाधिक पोषक तत्व कमी",
  "Nitrogen Deficiency": "नाइट्रोजन की कमी",
  "Phosphorus Deficiency": "फॉस्फोरस की कमी",
  "Potassium Deficiency": "पोटैशियम की कमी",
  "Healthy Leaf": "स्वस्थ पत्ती",

  Low: "कम",
  Medium: "मध्यम",
  High: "अधिक",
  Optimal: "उत्तम",
  Good: "अच्छा",
  Adequate: "पर्याप्त",
  Normal: "सामान्य",
  Deficient: "कम",
  "Near Neutral": "लगभग तटस्थ",
  Acidic: "अम्लीय",
  Alkaline: "क्षारीय",
  "Slightly Acidic": "हल्का अम्लीय",
  "Slightly Alkaline": "हल्का क्षारीय",
  Moderate: "मध्यम",
  "Non-Saline": "गैर-लवणीय",
  "Slightly Saline": "हल्का लवणीय",
  Saline: "लवणीय",
  "Waterlogged Risk": "जलभराव जोखिम",
  Cool: "ठंडा",
  "Not Measured": "मापा नहीं गया",
  "Needs attention": "ध्यान आवश्यक",
  "At risk": "जोखिम में",
  "Low Risk": "कम जोखिम",
  "Moderate Risk": "मध्यम जोखिम",
  "High Risk": "उच्च जोखिम",
  "Critical Risk": "अत्यधिक जोखिम",
  Provisional: "अनंतिम",

  closeup_soil_preserved: "निकट-दृश्य मिट्टी संरक्षित",
  adaptive_opencv: "अनुकूली OpenCV विभाजन",
  grabcut_adaptive: "अनुकूली GrabCut विभाजन",
  lab_otsu_fallback: "Lab-Otsu पृष्ठभूमि विभाजन",
  fallback_original_preserved: "मूल छवि संरक्षित",
  normalized: "मानकीकृत",

  "Below preliminary cutoff; monitor foliage and plan nitrogen replenishment.":
    "प्रारंभिक सीमा से कम; पत्तियों की निगरानी करें और नाइट्रोजन पूर्ति की योजना बनाएँ।",
  "Within adequate preliminary screening range for vegetative growth.":
    "वानस्पतिक विकास के लिए पर्याप्त प्रारंभिक जाँच सीमा के भीतर।",
  "Low available phosphorus; root establishment may benefit from phosphate amendment.":
    "उपलब्ध फॉस्फोरस कम है; जड़ विकास के लिए फॉस्फेट सुधार लाभदायक होगा।",
  "Sufficient available phosphorus under preliminary screening thresholds.":
    "प्रारंभिक जाँच सीमाओं के अंतर्गत पर्याप्त फॉस्फोरस उपलब्ध है।",
  "Low potassium reserve; may reduce drought and stress tolerance.":
    "पोटैशियम भंडार कम है; यह सूखा और तनाव सहनशीलता घटा सकता है।",
  "Adequate potassium reserve for crop resilience.":
    "फसल सहनशीलता के लिए पर्याप्त पोटैशियम भंडार।",
  "Acidic reaction can limit phosphorus availability; check local lime requirements.":
    "अम्लीय प्रतिक्रिया फॉस्फोरस उपलब्धता सीमित कर सकती है; चूना आवश्यकता जाँचें।",
  "Alkaline reaction can lock micronutrients; organic matter helps buffer pH.":
    "क्षारीय प्रतिक्रिया सूक्ष्म पोषक तत्वों को रोक सकती है; कार्बनिक पदार्थ pH संतुलित करता है।",
  "Near-neutral reaction favorable for nutrient availability.":
    "पोषक तत्वों की उपलब्धता के लिए अनुकूल लगभग तटस्थ प्रतिक्रिया।",
  "Incorporating compost, green manure, or crop residue will strengthen water retention.":
    "कम्पोस्ट, हरी खाद या फसल अवशेष मिलाने से जल धारण क्षमता बढ़ेगी।",
  "Supports healthy microbial activity and aggregate stability.":
    "स्वस्थ सूक्ष्मजीव गतिविधि और मिट्टी संरचना को सहारा देता है।",
  "Low volumetric soil moisture; supplemental irrigation should be evaluated.":
    "मिट्टी की नमी कम है; पूरक सिंचाई का मूल्यांकन किया जाना चाहिए।",
  "High moisture / saturation; inspect drainage and root aeration.":
    "अधिक नमी / संतृप्ति; जल निकासी और जड़ वायु-संचार जाँचें।",
  "Favorable soil moisture range at time of measurement.":
    "माप के समय अनुकूल मिट्टी नमी सीमा।",
  "Elevated soil temperature increases moisture evaporation rate.":
    "उच्च मिट्टी तापमान नमी वाष्पीकरण दर को बढ़ाता है।",
  "Within normal biological root-zone temperature window.":
    "सामान्य जैविक जड़-क्षेत्र तापमान सीमा के भीतर।",
  "Elevated soluble salts detected; monitor salt-sensitive crops and leaching.":
    "घुलनशील लवण अधिक पाए गए; लवण-संवेदनशील फसलों और लीचिंग पर ध्यान दें।",
  "Non-saline soil solution safe for general cultivation.":
    "सामान्य खेती के लिए सुरक्षित गैर-लवणीय मिट्टी।",

  "Matched checks": "मेल खाते मानक",
  "Checks to review": "समीक्षा योग्य मानक",
  None: "कोई नहीं",
  Matched: "मेल",
  "rule match": "नियम मेल",
  "pH 6 to 7.5": "pH 6 से 7.5",
  "pH 6.2 to 7.5": "pH 6.2 से 7.5",
  "pH 5.5 to 7.5": "pH 5.5 से 7.5",
  "pH 5.5 to 8": "pH 5.5 से 8",
  "pH 6 to 8": "pH 6 से 8",
  "Moisture >= 20%": "नमी >= 20%",
  "Moisture >= 15%": "नमी >= 15%",
  "Moisture >= 10%": "नमी >= 10%",
  "Temperature >= 18 °C": "तापमान >= 18 °C",
  "Temperature >= 12 °C": "तापमान >= 12 °C",
  "Nitrogen >= 120 mg/kg": "नाइट्रोजन >= 120 mg/kg",
  "Nitrogen >= 100 mg/kg": "नाइट्रोजन >= 100 mg/kg",
  "Potassium >= 100 mg/kg": "पोटैशियम >= 100 mg/kg",
  "Phosphorus >= 8 mg/kg": "फॉस्फोरस >= 8 mg/kg",
  Rice: "धान",
  Maize: "मक्का",
  Cotton: "कपास",
  Groundnut: "मूंगफली",
  Chickpea: "चना",
  Wheat: "गेहूँ",
  "No rule match": "कोई नियम मेल नहीं",
  Nitrogen: "नाइट्रोजन",
  Phosphorus: "फॉस्फोरस",
  Potassium: "पोटैशियम",
  "Acidic pH": "अम्लीय pH",
  "Alkaline pH": "क्षारीय pH",
  "General maintenance": "सामान्य रखरखाव",

  "Crop-appropriate nitrogen fertilizer, confirmed with local guidance":
    "स्थानीय सलाह से पुष्टि किया गया फसल-उपयुक्त नाइट्रोजन उर्वरक",
  "Crop-appropriate phosphorus fertilizer, confirmed with local guidance":
    "स्थानीय सलाह से पुष्टि किया गया फसल-उपयुक्त फॉस्फोरस उर्वरक",
  "Crop-appropriate potassium fertilizer, confirmed with local guidance":
    "स्थानीय सलाह से पुष्टि किया गया फसल-उपयुक्त पोटैशियम उर्वरक",
  "Well-composted manure or green manure": "अच्छी तरह सड़ी खाद या हरी खाद",
  "Select crop-appropriate material and application timing with a local soil laboratory or agricultural extension office.":
    "स्थानीय मिट्टी प्रयोगशाला या कृषि विस्तार कार्यालय के साथ उपयुक्त उर्वरक और समय का चयन करें।",
  "Phosphorus-containing fertilizer recommended for local crop conditions":
    "स्थानीय फसल परिस्थितियों के लिए अनुशंसित फॉस्फोरस उर्वरक",
  "Compost enriched with bone meal or rock phosphate": "बोन मील या रॉक फॉस्फेट युक्त कम्पोस्ट",
  "Dosage depends on crop, soil-test method and water availability; use local recommendations.":
    "मात्रा फसल, मिट्टी परीक्षण विधि और जल उपलब्धता पर निर्भर करती है; स्थानीय अनुशंसा अपनाएँ।",
  "Potassium-containing fertilizer approved for the crop": "फसल के लिए स्वीकृत पोटैशियम उर्वरक",
  "Wood ash only if local soil guidance permits": "स्थानीय मिट्टी सलाह की अनुमति पर ही लकड़ी की राख",
  "Compost or farmyard manure": "कम्पोस्ट या गोबर की खाद",
  "Avoid routine wood-ash use in alkaline or saline soils.":
    "क्षारीय या लवणीय मिट्टी में लकड़ी की राख का नियमित उपयोग न करें।",
  "Farmyard manure": "गोबर की खाद",
  Compost: "कम्पोस्ट",
  "Cover crops or green manure": "आवरण फसलें या हरी खाद",
  "Improves soil structure and nutrient retention gradually; application plans should follow local guidance.":
    "मिट्टी की संरचना और पोषक धारण क्षमता धीरे-धीरे सुधारता है; स्थानीय मार्गदर्शन का पालन करें।",
  "Agricultural lime only after a lime-requirement test":
    "चूना आवश्यकता जाँच के बाद ही कृषि चूना",
  "Do not apply liming material without a crop- and soil-specific recommendation.":
    "फसल और मिट्टी के विशिष्ट सुझाव के बिना चूना न डालें।",
  "Organic matter addition": "कार्बनिक पदार्थ मिलाना",
  "Crop and amendment plan from local soil specialist":
    "स्थानीय मिट्टी विशेषज्ञ से फसल एवं सुधार योजना",
  "Confirm nutrient availability and salinity before treatment.":
    "उपचार से पहले पोषक तत्व उपलब्धता और लवणता की पुष्टि करें।",
  "Balanced fertilizer only at crop-specific rates": "केवल फसल-विशिष्ट दरों पर संतुलित उर्वरक",
  "No strong deficiency is indicated by the preliminary rules. Retest and follow the selected crop's local recommendation.":
    "प्रारंभिक नियमों में कोई बड़ी कमी नहीं मिली। पुनः जाँच करें और चुनी गई फसल की स्थानीय सिफारिश मानें।",
  "Nitrogen is below the preliminary screening cutoff. Confirm with a calibrated soil test.":
    "नाइट्रोजन प्रारंभिक जाँच सीमा से नीचे है। अंशांकित मिट्टी परीक्षण से पुष्टि करें।",
  "Phosphorus is below the preliminary screening cutoff. Check availability and crop requirements with a soil laboratory.":
    "फॉस्फोरस प्रारंभिक जाँच सीमा से नीचे है। मिट्टी प्रयोगशाला से उपलब्धता और फसल आवश्यकता जाँचें।",
  "Potassium is below the preliminary screening cutoff. Confirm requirements for the selected crop with a soil laboratory.":
    "पोटैशियम प्रारंभिक जाँच सीमा से नीचे है। चुनी गई फसल की आवश्यकता प्रयोगशाला से सत्यापित करें।",
  "Soil is acidic. Consider a lime requirement test before applying lime.":
    "मिट्टी अम्लीय है। चूना डालने से पहले चूना आवश्यकता परीक्षण कराएँ।",
  "Soil is alkaline. Check nutrient availability and soil conditions before treatment.":
    "मिट्टी क्षारीय है। उपचार से पहले पोषक तत्व उपलब्धता और मिट्टी स्थिति जाँचें।",
  "Moisture is low according to the preliminary screening cutoff. Check irrigation requirements.":
    "प्रारंभिक जाँच सीमा के अनुसार नमी कम है। सिंचाई आवश्यकता जाँचें।",
  "Moisture is above the preliminary screening cutoff. Check drainage and actual soil moisture conditions.":
    "नमी प्रारंभिक जाँच सीमा से ऊपर है। जल निकासी और वास्तविक नमी स्थिति जाँचें।",
  "Organic matter is low according to the preliminary screening cutoff. Consider suitable organic matter management.":
    "प्रारंभिक जाँच सीमा के अनुसार कार्बनिक पदार्थ कम है। उचित कार्बनिक पदार्थ प्रबंधन करें।",
  "Soil temperature is high. Monitor moisture and crop root-zone conditions.":
    "मिट्टी का तापमान अधिक है। नमी और जड़-क्षेत्र की स्थिति की निगरानी करें।",
  "The preliminary NPK screen did not flag a low nutrient. Confirm with crop-specific soil recommendations.":
    "प्रारंभिक NPK जाँच में कोई पोषक तत्व कम नहीं पाया गया। फसल-विशिष्ट मिट्टी सिफारिशों से पुष्टि करें।",
  "Verify NPK amendment rates with your regional agricultural extension office before application.":
    "प्रयोग से पहले क्षेत्रीय कृषि विस्तार कार्यालय से NPK दरों की पुष्टि करें।",
  "Soil is acidic (< 5.5). Conduct a buffer-pH / lime requirement test before applying agricultural lime.":
    "मिट्टी अम्लीय (< 5.5) है। कृषि चूना डालने से पहले बफर-pH / चूना आवश्यकता परीक्षण कराएँ।",
  "Soil is alkaline (> 8.0). Check micronutrient availability, sodicity, and irrigation water quality.":
    "मिट्टी क्षारीय (> 8.0) है। सूक्ष्म पोषक उपलब्धता, क्षारीयता और सिंचाई जल गुणवत्ता जाँचें।",
  "Organic matter is low (< 1.0%). Incorporate compost, farmyard manure, crop residue, or cover crops.":
    "कार्बनिक पदार्थ कम (< 1.0%) है। कम्पोस्ट, गोबर खाद, फसल अवशेष या आवरण फसलें मिलाएँ।",
  "Soil moisture is below 20%. Evaluate irrigation scheduling and mulching to reduce moisture loss.":
    "मिट्टी की नमी 20% से कम है। सिंचाई कार्यक्रम और मल्चिंग का मूल्यांकन करें।",
  "Moisture is above 40%. Inspect field drainage and infiltration before irrigation.":
    "नमी 40% से अधिक है। सिंचाई से पहले जल निकासी और रिसाव जाँचें।",
  "Very high moisture (> 65%). Check subsurface drainage and avoid heavy machinery compaction.":
    "अत्यधिक नमी (> 65%)। भूमिगत जल निकासी जाँचें और भारी मशीनों से दबाव से बचें।",
  "Measured EC indicates slight salinity (2-4 dS/m). Verify leaching fraction and salt-tolerant crop selection.":
    "मापा गया EC हल्की लवणता (2-4 dS/m) दर्शाता है। लीचिंग और लवण-सहिष्णु फसल चयन जाँचें।",
  "Measured EC exceeds 4.0 dS/m (saline). Test soil salinity/ESP and improve drainage and leaching management.":
    "मापा गया EC 4.0 dS/m से अधिक (लवणीय) है। जल निकासी और लवण प्रबंधन सुधारें।",
  "Soil temperature is elevated. Use surface mulching or residue cover to buffer root-zone heat.":
    "मिट्टी का तापमान बढ़ा हुआ है। जड़-क्षेत्र की गर्मी कम करने के लिए मल्चिंग या अवशेष आवरण उपयोग करें।",
  "Measured indicators are within provisional operational thresholds. Confirm crop-specific nutrient rates with a local soil laboratory.":
    "मापे गए संकेतक प्रारंभिक सीमाओं के भीतर हैं। स्थानीय मिट्टी प्रयोगशाला से फसल-विशिष्ट पोषक दरों की पुष्टि करें।",
  "Apply balanced organic compost and periodically verify soil NPK levels.":
    "संतुलित जैविक कम्पोस्ट डालें और समय-समय पर मिट्टी के NPK स्तर जाँचें।",
  "Schedule irrigation according to crop stage and measured volumetric moisture.":
    "फसल चरण और मापी गई नमी के अनुसार सिंचाई निर्धारित करें।",
  "Consult your local agricultural extension office for crop-specific planting suitability.":
    "फसल-विशिष्ट बुवाई उपयुक्तता के लिए अपने स्थानीय कृषि विस्तार कार्यालय से परामर्श लें।",
};

const kannada = {
  "AI-Powered Soil Analytics System": "AI-ಆಧಾರಿತ ಮಣ್ಣು ವಿಶ್ಲೇಷಣಾ ವ್ಯವಸ್ಥೆ",
  "AI-POWERED SOIL ANALYTICS SYSTEM": "AI-ಆಧಾರಿತ ಮಣ್ಣು ವಿಶ್ಲೇಷಣಾ ವ್ಯವಸ್ಥೆ",
  "Soil Laboratory & AI Diagnostic Report": "ಮಣ್ಣು ಪ್ರಯೋಗಾಲಯ ಮತ್ತು AI ರೋಗನಿರ್ಣಯ ವರದಿ",
  "SOIL ANALYTICS - SOIL HEALTH REPORT": "ಮಣ್ಣು ವಿಶ್ಲೇಷಣೆ - ಮಣ್ಣಿನ ಆರೋಗ್ಯ ವರದಿ",
  "Report ID": "ವರದಿ ID",
  "Sample ID": "ಮಾದರಿ ID",
  Generated: "ರಚಿಸಿದ ಸಮಯ",
  Language: "ಭಾಷೆ",
  "Language Name": "ಕನ್ನಡ",
  Sample: "ಮಾದರಿ",
  Analyzed: "ವಿಶ್ಲೇಷಿಸಿದ ಸಮಯ",
  Section: "ವಿಭಾಗ",
  SECTION: "ವಿಭಾಗ",
  User: "ಬಳಕೆದಾರರು",
  Farm: "ಜಮೀನು",
  Field: "ಕ್ಷೇತ್ರ",
  "Sample date": "ಮಾದರಿ ದಿನಾಂಕ",
  "Farmer / Analyst": "ರೈತ / ವಿಶ್ಲೇಷಕ",
  "Contact Email": "ಇಮೇಲ್ ವಿಳಾಸ",
  "Farm Name": "ಜಮೀನಿನ ಹೆಸರು",
  "Field / Plot": "ಕ್ಷೇತ್ರ / ಪ್ಲಾಟ್",
  "Analysis Date": "ವಿಶ್ಲೇಷಣೆ ದಿನಾಂಕ",
  "Soil Photo File": "ಮಣ್ಣಿನ ಚಿತ್ರ ಫೈಲ್",
  Segmentation: "ಚಿತ್ರ ವಿಭಜನೆ",
  "Uploaded soil image": "ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಮಣ್ಣಿನ ಚಿತ್ರ",

  "01 · EXECUTIVE DIAGNOSTIC SUMMARY": "01 · ಕಾರ್ಯನಿರ್ವಾಹಕ ವಿಶ್ಲೇಷಣಾ ಸಾರಾಂಶ",
  "02 · FARMER & FARM DETAILS": "02 · ರೈತ ಮತ್ತು ಜಮೀನಿನ ವಿವರಗಳು",
  "03 · SOIL SAMPLE INFORMATION": "03 · ಮಣ್ಣಿನ ಮಾದರಿ ಮಾಹಿತಿ",
  "Provenance Notice: Measured laboratory parameters, trained ML predictions, Grad-CAM/SHAP explanations, and preliminary rule-based indicators are explicitly separated throughout this report.":
    "ಮೂಲ ಸೂಚನೆ: ಈ ವರದಿಯಲ್ಲಿ ಪ್ರಯೋಗಾಲಯದ ಮೌಲ್ಯಗಳು, ತರಬೇತಿ ಪಡೆದ ML ಊಹೆಗಳು, Grad-CAM/SHAP ವಿವರಣೆಗಳು ಮತ್ತು ಪ್ರಾಥಮಿಕ ನಿಯಮಾಧಾರಿತ ಸೂಚಕಗಳನ್ನು ಸ್ಪಷ್ಟವಾಗಿ ಪ್ರತ್ಯೇಕಿಸಲಾಗಿದೆ.",

  "Soil Specimen Imaging": "ಮಣ್ಣಿನ ಮಾದರಿ ಚಿತ್ರಣ",
  "Original soil specimen image binary is unavailable for this archived record.":
    "ಈ ಸಂಗ್ರಹಿಸಿದ ದಾಖಲೆಗೆ ಮೂಲ ಮಣ್ಣಿನ ಮಾದರಿ ಚಿತ್ರ ಲಭ್ಯವಿಲ್ಲ.",
  "Image unavailable": "ಚಿತ್ರ ಲಭ್ಯವಿಲ್ಲ",

  "Laboratory Soil Test Parameters": "ಪ್ರಯೋಗಾಲಯ ಮಣ್ಣು ಪರೀಕ್ಷಾ ಮೌಲ್ಯಗಳು",
  Parameter: "ಪ್ಯಾರಾಮೀಟರ್",
  Measured: "ಅಳತೆ ಮಾಡಿದ ಮೌಲ್ಯ",
  "Reference Range": "ಉಲ್ಲೇಖ ಮಿತಿ",
  Status: "ಸ್ಥಿತಿ",
  "Agronomic Interpretation": "ಕೃಷಿ ವ್ಯಾಖ್ಯಾನ",
  "No laboratory soil parameters were recorded for this report.":
    "ಈ ವರದಿಗೆ ಯಾವುದೇ ಪ್ರಯೋಗಾಲಯ ಮಣ್ಣಿನ ಮೌಲ್ಯಗಳು ದಾಖಲಾಗಿಲ್ಲ.",
  "Macronutrient Profile vs. Minimum Preliminary Screening Cutoffs (mg/kg)":
    "ಮುಖ್ಯ ಪೋಷಕಾಂಶ ವಿವರ ಮತ್ತು ಕನಿಷ್ಠ ಪ್ರಾಥಮಿಕ ಮಿತಿಗಳು (mg/kg)",
  "Bar = Measured Laboratory Level   |   Green vertical marker = Adequate Cutoff":
    "ಬಾರ್ = ಪ್ರಯೋಗಾಲಯ ಅಳತೆ   |   ಹಸಿರು ಲಂಬ ಗೆರೆ = ಸಾಕಷ್ಟು ಕನಿಷ್ಠ ಮಿತಿ",

  "Soil Type & Soil Texture Classification": "ಮಣ್ಣಿನ ಪ್ರಕಾರ ಮತ್ತು ವಿನ್ಯಾಸ ವರ್ಗೀಕರಣ",
  "06 · SOIL TYPE CLASSIFICATION (CNN)": "06 · ಮಣ್ಣಿನ ಪ್ರಕಾರ ವರ್ಗೀಕರಣ (CNN)",
  "07 · SOIL TEXTURE CLASSIFICATION": "07 · ಮಣ್ಣಿನ ವಿನ್ಯಾಸ ವರ್ಗೀಕರಣ",
  "Soil classification": "ಮಣ್ಣು ವರ್ಗೀಕರಣ",
  Confidence: "ವಿಶ್ವಾಸಾರ್ಹತೆ",
  "Uncertainty Check": "ಅನಿಶ್ಚಿತತೆ ಪರಿಶೀಲನೆ",
  "Above threshold": "ಮಿತಿಗಿಂತ ಹೆಚ್ಚು (ವಿಶ್ವಾಸಾರ್ಹ)",
  "Below threshold (uncertain)": "ಮಿತಿಗಿಂತ ಕಡಿಮೆ (ಅನಿಶ್ಚಿತ)",
  "Top Candidates": "ಪ್ರಮುಖ ಅಭ್ಯರ್ಥಿಗಳು",
  "Foliar Symptoms": "ಎಲೆ ಕೊರತೆ ಲಕ್ಷಣಗಳು",
  "No leaf deficiency scan recorded": "ಎಲೆ ಕೊರತೆ ಸ್ಕ್ಯಾನ್ ದಾಖಲಾಗಿಲ್ಲ",
  "Note: Soil photography identifies surface appearance and does not measure lab NPK.":
    "ಗಮನಿಸಿ: ಮಣ್ಣಿನ ಛಾಯಾಚಿತ್ರವು ಮೇಲ್ಮೈ ನೋಟವನ್ನು ಮಾತ್ರ ಗುರುತಿಸುತ್ತದೆ; ಪ್ರಯೋಗಾಲಯ NPK ಅಳೆಯುವುದಿಲ್ಲ.",
  "Manual Observation Needed": "ಕೈಯಾರೆ ಪರಿಶೀಲನೆ ಅಗತ್ಯ",
  "Verified Model Prediction": "ಪರಿಶೀಲಿತ ಮಾದರಿ ಊಹೆ",
  "Unavailable — Manual Field Check Required": "ಲಭ್ಯವಿಲ್ಲ — ಕ್ಷೇತ್ರದಲ್ಲಿ ಕೈಯಾರೆ ಪರಿಶೀಲನೆ ಅಗತ್ಯ",
  "Unavailable — Manual Observation Required": "ಲಭ್ಯವಿಲ್ಲ — ಕೈಯಾರೆ ಪರಿಶೀಲನೆ ಅಗತ್ಯ",
  "Estimated Texture Class": "ಅಂದಾಜು ವಿನ್ಯಾಸ ವರ್ಗ",
  "Unavailable (Manual observation required)": "ಲಭ್ಯವಿಲ್ಲ (ಕೈಯಾರೆ ಪರಿಶೀಲನೆ ಅಗತ್ಯ)",
  "Reason: No verified agricultural soil-texture photo dataset or trained model is configured. Determine texture using hand-ribbon feel or laboratory hydrometer/sieve analysis.":
    "ಕಾರಣ: ಪರಿಶೀಲಿತ ಕೃಷಿ ಮಣ್ಣಿನ-ವಿನ್ಯಾಸ ಚಿತ್ರ ಡೇಟಾಸೆಟ್ ಅಥವಾ ತರಬೇತಿ ಪಡೆದ ಮಾದರಿ ಲಭ್ಯವಿಲ್ಲ. ಕೈ-ರಿಬ್ಬನ್ ಪರೀಕ್ಷೆ ಅಥವಾ ಪ್ರಯೋಗಾಲಯ ಹೈಡ್ರೋಮೀಟರ್/ಜರಡಿ ವಿಶ್ಲೇಷಣೆಯಿಂದ ವಿನ್ಯಾಸವನ್ನು ನಿರ್ಧರಿಸಿ.",

  "Nutrient Deficiency Analysis": "ಪೋಷಕಾಂಶ ಕೊರತೆ ವಿಶ್ಲೇಷಣೆ",
  "PRIMARY DEFICIENCY DIAGNOSIS": "ಪ್ರಮುಖ ಪೋಷಕಾಂಶ ಕೊರತೆ ನಿರ್ಣಯ",
  "Prediction Method": "ಊಹಾ ವಿಧಾನ",
  "Trained ML": "ತರಬೇತಿ ಪಡೆದ ML ಮಾದರಿ",
  "Preliminary Rule-Based Screening": "ಪ್ರಾಥಮಿಕ ನಿಯಮಾಧಾರಿತ ಪರಿಶೀಲನೆ",
  "Rule-based screening": "ನಿಯಮಾಧಾರಿತ ಪರಿಶೀಲನೆ",
  "Model Confidence": "ಮಾದರಿ ವಿಶ್ವಾಸಾರ್ಹತೆ",
  "N/A (rule-based cutoff)": "ಅನ್ವಯಿಸುವುದಿಲ್ಲ (ನಿಯಮ ಮಿತಿ)",
  "Label Provenance": "ಲೇಬಲ್ ಮೂಲ",
  "agronomic threshold derived": "ಕೃಷಿ ಮಿತಿ ಆಧಾರಿತ",
  "Hybrid Fusion Output": "ಹೈಬ್ರಿಡ್ ಸಮ್ಮಿಳನ ಫಲಿತಾಂಶ",

  "Soil Health Score & Degradation Risk Assessment": "ಮಣ್ಣಿನ ಆರೋಗ್ಯ ಅಂಕ ಮತ್ತು ಕ್ಷೀಣತೆ ಅಪಾಯ ಮೌಲ್ಯಮಾಪನ",
  "09 · SOIL HEALTH SCORE": "09 · ಮಣ್ಣಿನ ಆರೋಗ್ಯ ಅಂಕ",
  "10 · DEGRADATION RISK INDEX": "10 · ಮಣ್ಣು ಕ್ಷೀಣತೆ ಅಪಾಯ ಸೂಚ್ಯಂಕ",
  "Not Scored": "ಅಂಕ ಲಭ್ಯವಿಲ್ಲ",

  "Grad-CAM Spatial Attention Visualization": "Grad-CAM ದೃಶ್ಯ ಗಮನ ವಿವರಣೆ",
  "Grad-CAM Overlay on Soil Specimen": "ಮಣ್ಣಿನ ಮಾದರಿಯ ಮೇಲೆ Grad-CAM ಮೇಲ್ಪದರ",
  "Class Activation Spatial Heatmap": "ವರ್ಗ ಸಕ್ರಿಯಣ ಹೀಟ್‌ಮ್ಯಾಪ್",
  "Grad-CAM Overlay": "Grad-CAM ಮೇಲ್ಪದರ",
  "Grad-CAM heatmap artifacts are unavailable for this record (generated only when the CNN image classifier is online at analysis time).":
    "ಈ ದಾಖಲೆಗೆ Grad-CAM ಹೀಟ್‌ಮ್ಯಾಪ್‌ಗಳು ಲಭ್ಯವಿಲ್ಲ (ವಿಶ್ಲೇಷಣೆಯ ಸಮಯದಲ್ಲಿ CNN ಚಿತ್ರ ಮಾದರಿ ಸಕ್ರಿಯವಾಗಿದ್ದಾಗ ಮಾತ್ರ ರಚನೆಯಾಗುತ್ತದೆ).",

  "SHAP Feature Contributions (TreeExplainer)": "SHAP ಗುಣಲಕ್ಷಣ ಕೊಡುಗೆಗಳು (TreeExplainer)",
  "Parameter (Measured)": "ಪ್ಯಾರಾಮೀಟರ್ (ಅಳತೆ)",
  "Relative Magnitude": "ತುಲನಾತ್ಮಕ ಪ್ರಭಾವ",
  "SHAP Contribution & Direction": "SHAP ಕೊಡುಗೆ ಮತ್ತು ದಿಕ್ಕು",
  imputed: "ಅಂದಾಜಿತ",
  "Genuine per-sample SHAP feature contributions are unavailable for this record (generated only when the trained gradient-boosted model runs).":
    "ಈ ದಾಖಲೆಗೆ ನಿಜವಾದ SHAP ಗುಣಲಕ್ಷಣ ಕೊಡುಗೆಗಳು ಲಭ್ಯವಿಲ್ಲ (ತರಬೇತಿ ಪಡೆದ gradient-boosted ಮಾದರಿ ಚಾಲನೆಯಲ್ಲಿದ್ದಾಗ ಮಾತ್ರ ರಚನೆಯಾಗುತ್ತದೆ).",

  "Agronomic Recommendations & Action Plan": "ಕೃಷಿ ಶಿಫಾರಸುಗಳು ಮತ್ತು ಕ್ರಿಯಾ ಯೋಜನೆ",
  "Priority Improvement Actions": "ಆದ್ಯತಾ ಸುಧಾರಣಾ ಕ್ರಮಗಳು",
  "Fertilizer & Soil Amendment Guidance": "ರಸಗೊಬ್ಬರ ಮತ್ತು ಮಣ್ಣು ಸುಧಾರಣಾ ಮಾರ್ಗದರ್ಶನ",
  "Irrigation & Moisture Management": "ನೀರಾವರಿ ಮತ್ತು ತೇವಾಂಶ ನಿರ್ವಹಣೆ",
  "Preliminary Crop Suitability (Rule-Based Matching)": "ಪ್ರಾಥಮಿಕ ಬೆಳೆ ಸೂಕ್ತತೆ (ನಿಯಮಾಧಾರಿತ ಹೊಂದಾಣಿಕೆ)",

  "Model Information, Scientific Limitations & Timestamps": "ಮಾದರಿ ಮಾಹಿತಿ, ವೈಜ್ಞಾನಿಕ ಮಿತಿಗಳು ಮತ್ತು ಸಮಯ",
  "Active Model Versions": "ಸಕ್ರಿಯ ಮಾದರಿ ಆವೃತ್ತಿಗಳು",
  "Recorded at analysis time": "ವಿಶ್ಲೇಷಣೆ ಸಮಯದಲ್ಲಿ ದಾಖಲಾಗಿದೆ",
  "Sample & Analysis Timestamp": "ಮಾದರಿ ಮತ್ತು ವಿಶ್ಲೇಷಣೆ ಸಮಯ",
  "PDF Generated": "PDF ರಚಿಸಿದ ಸಮಯ",
  "Key Findings Summary": "ಪ್ರಮುಖ ಸಂಶೋಧನೆಗಳ ಸಾರಾಂಶ",
  "SCIENTIFIC SCOPE & LIMITATIONS": "ವೈಜ್ಞಾನಿಕ ವ್ಯಾಪ್ತಿ ಮತ್ತು ಮಿತಿಗಳು",
  "• Soil images alone cannot directly measure laboratory nutrient concentrations (N, P, K, pH, or EC).":
    "• ಮಣ್ಣಿನ ಚಿತ್ರಗಳಿಂದ ಮಾತ್ರ ಪ್ರಯೋಗಾಲಯ ಪೋಷಕಾಂಶ ಸಾಂದ್ರತೆಯನ್ನು (N, P, K, pH ಅಥವಾ EC) ನೇರವಾಗಿ ಅಳೆಯಲು ಸಾಧ್ಯವಿಲ್ಲ.",
  "• CNN soil-type and foliar-symptom outputs reflect dataset training boundaries and carry confidence/uncertainty thresholds.":
    "• CNN ಮಣ್ಣಿನ ಪ್ರಕಾರ ಮತ್ತು ಎಲೆ ಲಕ್ಷಣ ಫಲಿತಾಂಶಗಳು ತರಬೇತಿ ಡೇಟಾ ಮಿತಿಗಳನ್ನು ಪ್ರತಿಬಿಂಬಿಸುತ್ತವೆ ಮತ್ತು ವಿಶ್ವಾಸಾರ್ಹತೆ ಮಿತಿಗಳನ್ನು ಹೊಂದಿರುತ್ತವೆ.",
  "• Nutrient cutoffs, Soil Health Score, Crop Matching, and Degradation Risk Index are transparent screening indicators, not certified agronomic prescriptions.":
    "• ಪೋಷಕಾಂಶ ಮಿತಿಗಳು, ಮಣ್ಣಿನ ಆರೋಗ್ಯ ಅಂಕ, ಬೆಳೆ ಹೊಂದಾಣಿಕೆ ಮತ್ತು ಕ್ಷೀಣತೆ ಅಪಾಯ ಸೂಚ್ಯಂಕವು ಪಾರದರ್ಶಕ ಪ್ರಾಥಮಿಕ ಸೂಚಕಗಳೇ ಹೊರತು ಪ್ರಮಾಣಿತ ಕೃಷಿ ಶಿಫಾರಸುಗಳಲ್ಲ.",
  "• Confirm liming requirements and commercial fertilizer rates with an accredited soil laboratory before field application.":
    "• ಕ್ಷೇತ್ರದಲ್ಲಿ ಬಳಸುವ ಮೊದಲು ಮಾನ್ಯತೆ ಪಡೆದ ಮಣ್ಣು ಪ್ರಯೋಗಾಲಯದಲ್ಲಿ ಸುಣ್ಣದ ಅಗತ್ಯ ಮತ್ತು ಗೊಬ್ಬರ ಪ್ರಮಾಣವನ್ನು ದೃಢೀಕರಿಸಿ.",

  "Nitrogen (N)": "ಸಾರಜನಕ (N)",
  "Phosphorus (P)": "ರಂಜಕ (P)",
  "Potassium (K)": "ಪೊಟಾಶಿಯಂ (K)",
  "Soil pH": "ಮಣ್ಣಿನ pH",
  Moisture: "ತೇವಾಂಶ",
  "Organic matter": "ಸಾವಯವ ಪದಾರ್ಥ",
  "Organic Matter": "ಸಾವಯವ ಪದಾರ್ಥ",
  Temperature: "ತಾಪಮಾನ",
  "Electrical Conductivity (EC)": "ವಿದ್ಯುತ್ ವಾಹಕತೆ (EC)",
  "Not recorded": "ದಾಖಲಾಗಿಲ್ಲ",
  "Not Classified": "ವರ್ಗೀಕರಿಸಲಾಗಿಲ್ಲ",
  "Uncertain / Unknown Soil Type": "ಅನಿಶ್ಚಿತ / ತಿಳಿದಿಲ್ಲದ ಮಣ್ಣಿನ ಪ್ರಕಾರ",
  Assessed: "ಮೌಲ್ಯಮಾಪನ ಮಾಡಲಾಗಿದೆ",
  "No NPK Deficiency Detected": "NPK ಕೊರತೆ ಕಂಡುಬಂದಿಲ್ಲ",
  "No Detected Deficiency": "ಯಾವುದೇ ಕೊರತೆ ಕಂಡುಬಂದಿಲ್ಲ",
  "Incomplete NPK Measurements": "ಅಪೂರ್ಣ NPK ಅಳತೆಗಳು",
  "Multiple Nutrient Deficiencies": "ಬಹು ಪೋಷಕಾಂಶ ಕೊರತೆಗಳು",
  "Multiple Nutrient Deficiency": "ಬಹು ಪೋಷಕಾಂಶ ಕೊರತೆ",
  "Nitrogen Deficiency": "ಸಾರಜನಕ ಕೊರತೆ",
  "Phosphorus Deficiency": "ರಂಜಕ ಕೊರತೆ",
  "Potassium Deficiency": "ಪೊಟಾಶಿಯಂ ಕೊರತೆ",
  "Healthy Leaf": "ಆರೋಗ್ಯಕರ ಎಲೆ",

  Low: "ಕಡಿಮೆ",
  Medium: "ಮಧ್ಯಮ",
  High: "ಹೆಚ್ಚು",
  Optimal: "ಉತ್ತಮ",
  Good: "ಉತ್ತಮ",
  Adequate: "ಸಾಕಷ್ಟು",
  Normal: "ಸಾಮಾನ್ಯ",
  Deficient: "ಕೊರತೆ",
  "Near Neutral": "ಪ್ರಾಯಶಃ ತಟಸ್ಥ",
  Acidic: "ಆಮ್ಲೀಯ",
  Alkaline: "ಕ್ಷಾರೀಯ",
  "Slightly Acidic": "ಸ್ವಲ್ಪ ಆಮ್ಲೀಯ",
  "Slightly Alkaline": "ಸ್ವಲ್ಪ ಕ್ಷಾರೀಯ",
  Moderate: "ಮಧ್ಯಮ",
  "Non-Saline": "ಲವಣರಹಿತ",
  "Slightly Saline": "ಸ್ವಲ್ಪ ಲವಣಯುಕ್ತ",
  Saline: "ಲವಣಯುಕ್ತ",
  "Waterlogged Risk": "ನೀರು ನಿಲ್ಲುವ ಅಪಾಯ",
  Cool: "ತಂಪಾದ",
  "Not Measured": "ಅಳೆದಿಲ್ಲ",
  "Needs attention": "ಗಮನ ಅಗತ್ಯ",
  "At risk": "ಅಪಾಯದಲ್ಲಿದೆ",
  "Low Risk": "ಕಡಿಮೆ ಅಪಾಯ",
  "Moderate Risk": "ಮಧ್ಯಮ ಅಪಾಯ",
  "High Risk": "ಹೆಚ್ಚಿನ ಅಪಾಯ",
  "Critical Risk": "ತೀವ್ರ ಅಪಾಯ",
  Provisional: "ತಾತ್ಕಾಲಿಕ",

  closeup_soil_preserved: "ನಿಕಟ ಮಣ್ಣು ಚಿತ್ರ ಸಂರಕ್ಷಿತ",
  adaptive_opencv: "ಅನುಕೂಲಕರ OpenCV ವಿಭಜನೆ",
  grabcut_adaptive: "ಅನುಕೂಲಕರ GrabCut ವಿಭಜನೆ",
  lab_otsu_fallback: "Lab-Otsu ಹಿನ್ನೆಲೆ ವಿಭಜನೆ",
  fallback_original_preserved: "ಮೂಲ ಚಿತ್ರ ಸಂರಕ್ಷಿತ",
  normalized: "ಸಾಮಾನ್ಯೀಕರಿಸಿದ",

  "Below preliminary cutoff; monitor foliage and plan nitrogen replenishment.":
    "ಪ್ರಾಥಮಿಕ ಮಿತಿಗಿಂತ ಕಡಿಮೆ; ಎಲೆಗಳನ್ನು ಗಮನಿಸಿ ಸಾರಜನಕ ಪೂರೈಕೆ ಯೋಜಿಸಿ.",
  "Within adequate preliminary screening range for vegetative growth.":
    "ಸಸ್ಯ ಬೆಳವಣಿಗೆಗೆ ಸಾಕಾಗುವ ಪ್ರಾಥಮಿಕ ಪರಿಶೀಲನಾ ಮಿತಿಯೊಳಗಿದೆ.",
  "Low available phosphorus; root establishment may benefit from phosphate amendment.":
    "ಲಭ್ಯವಿರುವ ರಂಜಕ ಕಡಿಮೆ; ಬೇರು ಬೆಳವಣಿಗೆಗೆ ಫಾಸ್ಫೇಟ್ ಸುಧಾರಣೆ ಸಹಕಾರಿ.",
  "Sufficient available phosphorus under preliminary screening thresholds.":
    "ಪ್ರಾಥಮಿಕ ಪರಿಶೀಲನಾ ಮಿತಿಗಳ ಪ್ರಕಾರ ಸಾಕಷ್ಟು ರಂಜಕ ಲಭ್ಯವಿದೆ.",
  "Low potassium reserve; may reduce drought and stress tolerance.":
    "ಪೊಟಾಶಿಯಂ ಮೀಸಲು ಕಡಿಮೆ; ಬರ ಮತ್ತು ಒತ್ತಡ ಸಹನಶಕ್ತಿಯನ್ನು ಕಡಿಮೆ ಮಾಡಬಹುದು.",
  "Adequate potassium reserve for crop resilience.":
    "ಬೆಳೆ ಸ್ಥಿರತೆಗೆ ಸಾಕಷ್ಟು ಪೊಟಾಶಿಯಂ ಮೀಸಲಿದೆ.",
  "Acidic reaction can limit phosphorus availability; check local lime requirements.":
    "ಆಮ್ಲೀಯ ಸ್ಥಿತಿ ರಂಜಕದ ಲಭ್ಯತೆಯನ್ನು ಮಿತಿಗೊಳಿಸಬಹುದು; ಸುಣ್ಣದ ಅಗತ್ಯ ಪರಿಶೀಲಿಸಿ.",
  "Alkaline reaction can lock micronutrients; organic matter helps buffer pH.":
    "ಕ್ಷಾರೀಯ ಸ್ಥಿತಿ ಸೂಕ್ಷ್ಮ ಪೋಷಕಾಂಶಗಳನ್ನು ತಡೆಯಬಹುದು; ಸಾವಯವ ಪದಾರ್ಥ pH ಸಮತೋಲನಕ್ಕೆ ಸಹಾಯ ಮಾಡುತ್ತದೆ.",
  "Near-neutral reaction favorable for nutrient availability.":
    "ಪೋಷಕಾಂಶ ಲಭ್ಯತೆಗೆ ಅನುಕೂಲಕರ ತಟಸ್ಥ ಮಣ್ಣು.",
  "Incorporating compost, green manure, or crop residue will strengthen water retention.":
    "ಕಾಂಪೋಸ್ಟ್, ಹಸಿರು ಗೊಬ್ಬರ ಅಥವಾ ಬೆಳೆ ಅವಶೇಷ ಸೇರಿಸುವುದರಿಂದ ನೀರಿನ ಹಿಡಿತ ಹೆಚ್ಚುತ್ತದೆ.",
  "Supports healthy microbial activity and aggregate stability.":
    "ಆರೋಗ್ಯಕರ ಸೂಕ್ಷ್ಮಜೀವಿ ಚಟುವಟಿಕೆ ಮತ್ತು ಮಣ್ಣಿನ ಸ್ಥಿರತೆಯನ್ನು ಬೆಂಬಲಿಸುತ್ತದೆ.",
  "Low volumetric soil moisture; supplemental irrigation should be evaluated.":
    "ಮಣ್ಣಿನ ತೇವಾಂಶ ಕಡಿಮೆ; ಪೂರಕ ನೀರಾವರಿಯನ್ನು ಮೌಲ್ಯಮಾಪನ ಮಾಡಿ.",
  "High moisture / saturation; inspect drainage and root aeration.":
    "ಹೆಚ್ಚು ತೇವಾಂಶ; ನೀರಿನ ಬಸಿಯುವಿಕೆ ಮತ್ತು ಬೇರು ಗಾಳಿಯಾಟವನ್ನು ಪರಿಶೀಲಿಸಿ.",
  "Favorable soil moisture range at time of measurement.":
    "ಅಳತೆ ಸಮಯದಲ್ಲಿ ಅನುಕೂಲಕರ ಮಣ್ಣಿನ ತೇವಾಂಶ ವ್ಯಾಪ್ತಿ.",
  "Elevated soil temperature increases moisture evaporation rate.":
    "ಹೆಚ್ಚಿದ ಮಣ್ಣಿನ ತಾಪಮಾನವು ತೇವಾಂಶ ಆವಿಯಾಗುವ ದರವನ್ನು ಹೆಚ್ಚಿಸುತ್ತದೆ.",
  "Within normal biological root-zone temperature window.":
    "ಸಾಮಾನ್ಯ ಜೈವಿಕ ಬೇರು-ವಲಯ ತಾಪಮಾನ ಮಿತಿಯೊಳಗಿದೆ.",
  "Elevated soluble salts detected; monitor salt-sensitive crops and leaching.":
    "ಹೆಚ್ಚಿನ ಕರಗುವ ಲವಣಗಳು ಪತ್ತೆಯಾಗಿವೆ; ಲವಣ-ಸಂವೇದಿ ಬೆಳೆಗಳು ಮತ್ತು ಲೀಚಿಂಗ್ ಗಮನಿಸಿ.",
  "Non-saline soil solution safe for general cultivation.":
    "ಸಾಮಾನ್ಯ ಕೃಷಿಗೆ ಸುರಕ್ಷಿತ ಲವಣರಹಿತ ಮಣ್ಣು.",

  "Matched checks": "ಹೊಂದಾಣಿಕೆಯಾದ ಪರೀಕ್ಷೆಗಳು",
  "Checks to review": "ಪರಿಶೀಲಿಸಬೇಕಾದ ಅಂಶಗಳು",
  None: "ಯಾವುದೂ ಇಲ್ಲ",
  Matched: "ಹೊಂದಾಣಿಕೆ",
  "rule match": "ನಿಯಮ ಹೊಂದಾಣಿಕೆ",
  "pH 6 to 7.5": "pH 6 ರಿಂದ 7.5",
  "pH 6.2 to 7.5": "pH 6.2 ರಿಂದ 7.5",
  "pH 5.5 to 7.5": "pH 5.5 ರಿಂದ 7.5",
  "pH 5.5 to 8": "pH 5.5 ರಿಂದ 8",
  "pH 6 to 8": "pH 6 ರಿಂದ 8",
  "Moisture >= 20%": "ತೇವಾಂಶ >= 20%",
  "Moisture >= 15%": "ತೇವಾಂಶ >= 15%",
  "Moisture >= 10%": "ತೇವಾಂಶ >= 10%",
  "Temperature >= 18 °C": "ತಾಪಮಾನ >= 18 °C",
  "Temperature >= 12 °C": "ತಾಪಮಾನ >= 12 °C",
  "Nitrogen >= 120 mg/kg": "ಸಾರಜನಕ >= 120 mg/kg",
  "Nitrogen >= 100 mg/kg": "ಸಾರಜನಕ >= 100 mg/kg",
  "Potassium >= 100 mg/kg": "ಪೊಟಾಶಿಯಂ >= 100 mg/kg",
  "Phosphorus >= 8 mg/kg": "ರಂಜಕ >= 8 mg/kg",
  Rice: "ಭತ್ತ",
  Maize: "ಮೆಕ್ಕೆಜೋಳ",
  Cotton: "ಹತ್ತಿ",
  Groundnut: "ಕಡಲೆಕಾಯಿ",
  Chickpea: "ಕಡಲೆ",
  Wheat: "ಗೋಧಿ",
  "No rule match": "ಯಾವುದೇ ನಿಯಮ ಹೊಂದಾಣಿಕೆಯಿಲ್ಲ",
  Nitrogen: "ಸಾರಜನಕ",
  Phosphorus: "ರಂಜಕ",
  Potassium: "ಪೊಟಾಶಿಯಂ",
  "Acidic pH": "ಆಮ್ಲೀಯ pH",
  "Alkaline pH": "ಕ್ಷಾರೀಯ pH",
  "General maintenance": "ಸಾಮಾನ್ಯ ನಿರ್ವಹಣೆ",

  "Crop-appropriate nitrogen fertilizer, confirmed with local guidance":
    "ಸ್ಥಳೀಯ ಮಾರ್ಗದರ್ಶನದೊಂದಿಗೆ ದೃಢೀಕರಿಸಿದ ಬೆಳೆ-ಸೂಕ್ತ ಸಾರಜನಕ ರಸಗೊಬ್ಬರ",
  "Crop-appropriate phosphorus fertilizer, confirmed with local guidance":
    "ಸ್ಥಳೀಯ ಮಾರ್ಗದರ್ಶನದೊಂದಿಗೆ ದೃಢೀಕರಿಸಿದ ಬೆಳೆ-ಸೂಕ್ತ ರಂಜಕ ರಸಗೊಬ್ಬರ",
  "Crop-appropriate potassium fertilizer, confirmed with local guidance":
    "ಸ್ಥಳೀಯ ಮಾರ್ಗದರ್ಶನದೊಂದಿಗೆ ದೃಢೀಕರಿಸಿದ ಬೆಳೆ-ಸೂಕ್ತ ಪೊಟಾಶಿಯಂ ರಸಗೊಬ್ಬರ",
  "Well-composted manure or green manure": "ಚೆನ್ನಾಗಿ ಕೊಳೆತ ಗೊಬ್ಬರ ಅಥವಾ ಹಸಿರು ಗೊಬ್ಬರ",
  "Select crop-appropriate material and application timing with a local soil laboratory or agricultural extension office.":
    "ಸ್ಥಳೀಯ ಮಣ್ಣು ಪ್ರಯೋಗಾಲಯ ಅಥವಾ ಕೃಷಿ ವಿಸ್ತರಣಾ ಕಚೇರಿಯೊಂದಿಗೆ ಸೂಕ್ತ ಗೊಬ್ಬರ ಮತ್ತು ಸಮಯ ಆಯ್ಕೆಮಾಡಿ.",
  "Phosphorus-containing fertilizer recommended for local crop conditions":
    "ಸ್ಥಳೀಯ ಬೆಳೆ ಪರಿಸ್ಥಿತಿಗಳಿಗೆ ಶಿಫಾರಸು ಮಾಡಿದ ರಂಜಕ ಗೊಬ್ಬರ",
  "Compost enriched with bone meal or rock phosphate": "ಬೋನ್ ಮೀಲ್ ಅಥವಾ ರಾಕ್ ಫಾಸ್ಫೇಟ್ ಬೆರೆಸಿದ ಕಾಂಪೋಸ್ಟ್",
  "Dosage depends on crop, soil-test method and water availability; use local recommendations.":
    "ಪ್ರಮಾಣವು ಬೆಳೆ, ಮಣ್ಣು ಪರೀಕ್ಷಾ ವಿಧಾನ ಮತ್ತು ನೀರಿನ ಲಭ್ಯತೆಯನ್ನು ಅವಲಂಬಿಸಿದೆ; ಸ್ಥಳೀಯ ಶಿಫಾರಸು ಅನುಸರಿಸಿ.",
  "Potassium-containing fertilizer approved for the crop": "ಬೆಳೆಗೆ ಅನುಮೋದಿತ ಪೊಟಾಶಿಯಂ ರಸಗೊಬ್ಬರ",
  "Wood ash only if local soil guidance permits": "ಸ್ಥಳೀಯ ಮಣ್ಣು ಮಾರ್ಗದರ್ಶನ ಅನುಮತಿಸಿದರೆ ಮಾತ್ರ ಮರದ ಬೂದಿ",
  "Compost or farmyard manure": "ಕಾಂಪೋಸ್ಟ್ ಅಥವಾ ಕೊಟ್ಟಿಗೆ ಗೊಬ್ಬರ",
  "Avoid routine wood-ash use in alkaline or saline soils.":
    "ಕ್ಷಾರೀಯ ಅಥವಾ ಲವಣಯುಕ್ತ ಮಣ್ಣಿನಲ್ಲಿ ನಿಯಮಿತವಾಗಿ ಮರದ ಬೂದಿ ಬಳಸಬೇಡಿ.",
  "Farmyard manure": "ಕೊಟ್ಟಿಗೆ ಗೊಬ್ಬರ",
  Compost: "ಕಾಂಪೋಸ್ಟ್",
  "Cover crops or green manure": "ಮುಚ್ಚು ಬೆಳೆಗಳು ಅಥವಾ ಹಸಿರು ಗೊಬ್ಬರ",
  "Improves soil structure and nutrient retention gradually; application plans should follow local guidance.":
    "ಮಣ್ಣಿನ ರಚನೆ ಮತ್ತು ಪೋಷಕಾಂಶ ಹಿಡಿತವನ್ನು ಕ್ರಮೇಣ ಸುಧಾರಿಸುತ್ತದೆ; ಸ್ಥಳೀಯ ಮಾರ್ಗದರ್ಶನ ಅನುಸರಿಸಿ.",
  "Agricultural lime only after a lime-requirement test":
    "ಸುಣ್ಣದ ಅಗತ್ಯ ಪರೀಕ್ಷೆಯ ನಂತರ ಮಾತ್ರ ಕೃಷಿ ಸುಣ್ಣ",
  "Do not apply liming material without a crop- and soil-specific recommendation.":
    "ಬೆಳೆ ಮತ್ತು ಮಣ್ಣಿಗೆ ನಿರ್ದಿಷ್ಟ ಶಿಫಾರಸು ಇಲ್ಲದೆ ಸುಣ್ಣ ಬಳಸಬೇಡಿ.",
  "Organic matter addition": "ಸಾವಯವ ಪದಾರ್ಥ ಸೇರಿಸುವುದು",
  "Crop and amendment plan from local soil specialist":
    "ಸ್ಥಳೀಯ ಮಣ್ಣು ತಜ್ಞರಿಂದ ಬೆಳೆ ಮತ್ತು ಸುಧಾರಣಾ ಯೋಜನೆ",
  "Confirm nutrient availability and salinity before treatment.":
    "ಚಿಕಿತ್ಸೆಗೂ ಮುನ್ನ ಪೋಷಕಾಂಶ ಲಭ್ಯತೆ ಮತ್ತು ಲವಣತೆಯನ್ನು ದೃಢೀಕರಿಸಿ.",
  "Balanced fertilizer only at crop-specific rates": "ಬೆಳೆ-ನಿರ್ದಿಷ್ಟ ಪ್ರಮಾಣದಲ್ಲಿ ಮಾತ್ರ ಸಮತೋಲಿತ ಗೊಬ್ಬರ",
  "No strong deficiency is indicated by the preliminary rules. Retest and follow the selected crop's local recommendation.":
    "ಪ್ರಾಥಮಿಕ ನಿಯಮಗಳಲ್ಲಿ ತೀವ್ರ ಕೊರತೆ ಕಂಡುಬಂದಿಲ್ಲ. ಮರುಪರೀಕ್ಷೆ ನಡೆಸಿ ಸ್ಥಳೀಯ ಶಿಫಾರಸು ಪಾಲಿಸಿ.",
  "Nitrogen is below the preliminary screening cutoff. Confirm with a calibrated soil test.":
    "ಸಾರಜನಕ ಪ್ರಾಥಮಿಕ ಮಿತಿಗಿಂತ ಕಡಿಮೆಯಿದೆ. ಕ್ಯಾಲಿಬ್ರೇಟ್ ಮಾಡಿದ ಮಣ್ಣು ಪರೀಕ್ಷೆಯಿಂದ ದೃಢೀಕರಿಸಿ.",
  "Phosphorus is below the preliminary screening cutoff. Check availability and crop requirements with a soil laboratory.":
    "ರಂಜಕ ಪ್ರಾಥಮಿಕ ಮಿತಿಗಿಂತ ಕಡಿಮೆಯಿದೆ. ಮಣ್ಣು ಪ್ರಯೋಗಾಲಯದಲ್ಲಿ ಲಭ್ಯತೆ ಮತ್ತು ಬೆಳೆ ಅಗತ್ಯ ಪರಿಶೀಲಿಸಿ.",
  "Potassium is below the preliminary screening cutoff. Confirm requirements for the selected crop with a soil laboratory.":
    "ಪೊಟಾಶಿಯಂ ಪ್ರಾಥಮಿಕ ಮಿತಿಗಿಂತ ಕಡಿಮೆಯಿದೆ. ಆಯ್ದ ಬೆಳೆಯ ಅಗತ್ಯವನ್ನು ಪ್ರಯೋಗಾಲಯದಿಂದ ದೃಢೀಕರಿಸಿ.",
  "Soil is acidic. Consider a lime requirement test before applying lime.":
    "ಮಣ್ಣು ಆಮ್ಲೀಯವಾಗಿದೆ. ಸುಣ್ಣ ಹಾಕುವ ಮೊದಲು ಸುಣ್ಣದ ಅಗತ್ಯ ಪರೀಕ್ಷೆ ಪರಿಗಣಿಸಿ.",
  "Soil is alkaline. Check nutrient availability and soil conditions before treatment.":
    "ಮಣ್ಣು ಕ್ಷಾರೀಯವಾಗಿದೆ. ಚಿಕಿತ್ಸೆಗೆ ಮುನ್ನ ಪೋಷಕಾಂಶ ಲಭ್ಯತೆ ಮತ್ತು ಮಣ್ಣಿನ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ.",
  "Moisture is low according to the preliminary screening cutoff. Check irrigation requirements.":
    "ಪ್ರಾಥಮಿಕ ಮಿತಿಯ ಪ್ರಕಾರ ತೇವಾಂಶ ಕಡಿಮೆಯಿದೆ. ನೀರಾವರಿ ಅಗತ್ಯ ಪರಿಶೀಲಿಸಿ.",
  "Moisture is above the preliminary screening cutoff. Check drainage and actual soil moisture conditions.":
    "ಪ್ರಾಥಮಿಕ ಮಿತಿಗಿಂತ ತೇವಾಂಶ ಹೆಚ್ಚಿದೆ. ಬಸಿಯುವಿಕೆ ಮತ್ತು ನೈಜ ತೇವಾಂಶ ಪರಿಶೀಲಿಸಿ.",
  "Organic matter is low according to the preliminary screening cutoff. Consider suitable organic matter management.":
    "ಪ್ರಾಥಮಿಕ ಮಿತಿಯ ಪ್ರಕಾರ ಸಾವಯವ ಪದಾರ್ಥ ಕಡಿಮೆಯಿದೆ. ಸೂಕ್ತ ಸಾವಯವ ನಿರ್ವಹಣೆ ಅನುಸರಿಸಿ.",
  "Soil temperature is high. Monitor moisture and crop root-zone conditions.":
    "ಮಣ್ಣಿನ ತಾಪಮಾನ ಹೆಚ್ಚಿದೆ. ತೇವಾಂಶ ಮತ್ತು ಬೇರು ವಲಯದ ಸ್ಥಿತಿಯನ್ನು ಗಮನಿಸಿ.",
  "The preliminary NPK screen did not flag a low nutrient. Confirm with crop-specific soil recommendations.":
    "ಪ್ರಾಥಮಿಕ NPK ಪರಿಶೀಲನೆಯಲ್ಲಿ ಕಡಿಮೆ ಪೋಷಕಾಂಶ ಕಂಡುಬಂದಿಲ್ಲ. ಬೆಳೆ-ನಿರ್ದಿಷ್ಟ ಶಿಫಾರಸುಗಳಿಂದ ದೃಢೀಕರಿಸಿ.",
  "Verify NPK amendment rates with your regional agricultural extension office before application.":
    "ಬಳಸುವ ಮೊದಲು ಪ್ರಾದೇಶಿಕ ಕೃಷಿ ವಿಸ್ತರಣಾ ಕಚೇರಿಯಲ್ಲಿ NPK ಪ್ರಮಾಣಗಳನ್ನು ದೃಢೀಕರಿಸಿ.",
  "Soil is acidic (< 5.5). Conduct a buffer-pH / lime requirement test before applying agricultural lime.":
    "ಮಣ್ಣು ಆಮ್ಲೀಯ (< 5.5) ಆಗಿದೆ. ಕೃಷಿ ಸುಣ್ಣ ಹಾಕುವ ಮೊದಲು ಬಫರ್-pH / ಸುಣ್ಣದ ಅಗತ್ಯ ಪರೀಕ್ಷೆ ಮಾಡಿ.",
  "Soil is alkaline (> 8.0). Check micronutrient availability, sodicity, and irrigation water quality.":
    "ಮಣ್ಣು ಕ್ಷಾರೀಯ (> 8.0) ಆಗಿದೆ. ಸೂಕ್ಷ್ಮ ಪೋಷಕಾಂಶ ಲಭ್ಯತೆ, ಕ್ಷಾರತೆ ಮತ್ತು ನೀರಾವರಿ ನೀರಿನ ಗುಣಮಟ್ಟ ಪರಶೀಲಿಸಿ.",
  "Organic matter is low (< 1.0%). Incorporate compost, farmyard manure, crop residue, or cover crops.":
    "ಸಾವಯವ ಪದಾರ್ಥ ಕಡಿಮೆ (< 1.0%) ಇದೆ. ಕಾಂಪೋಸ್ಟ್, ಕೊಟ್ಟಿಗೆ ಗೊಬ್ಬರ, ಬೆಳೆ ಅವಶೇಷ ಅಥವಾ ಮುಚ್ಚು ಬೆಳೆಗಳನ್ನು ಸೇರಿಸಿ.",
  "Soil moisture is below 20%. Evaluate irrigation scheduling and mulching to reduce moisture loss.":
    "ಮಣ್ಣಿನ ತೇವಾಂಶ 20% ಕ್ಕಿಂತ ಕಡಿಮೆಯಿದೆ. ನೀರಾವರಿ ವೇಳಾಪಟ್ಟಿ ಮತ್ತು ಮಲ್ಚಿಂಗ್ ಮೌಲ್ಯಮಾಪನ ಮಾಡಿ.",
  "Moisture is above 40%. Inspect field drainage and infiltration before irrigation.":
    "ತೇವಾಂಶ 40% ಕ್ಕಿಂತ ಹೆಚ್ಚಿದೆ. ನೀರಾವರಿಗೆ ಮುನ್ನ ಕ್ಷೇತ್ರ ಬಸಿಯುವಿಕೆ ಪರಿಶೀಲಿಸಿ.",
  "Very high moisture (> 65%). Check subsurface drainage and avoid heavy machinery compaction.":
    "ಅತ್ಯಧಿಕ ತೇವಾಂಶ (> 65%). ಭೂಗತ ಬಸಿಯುವಿಕೆ ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಭಾರೀ ಯಂತ್ರ ಒತ್ತಡ ತಪ್ಪಿಸಿ.",
  "Measured EC indicates slight salinity (2-4 dS/m). Verify leaching fraction and salt-tolerant crop selection.":
    "ಅಳೆದ EC ಸ್ವಲ್ಪ ಲವಣತೆ (2-4 dS/m) ತೋರಿಸುತ್ತದೆ. ಲೀಚಿಂಗ್ ಮತ್ತು ಲವಣ-ಸಹಿಷ್ಣು ಬೆಳೆ ಆಯ್ಕೆ ಪರಿಶೀಲಿಸಿ.",
  "Measured EC exceeds 4.0 dS/m (saline). Test soil salinity/ESP and improve drainage and leaching management.":
    "ಅಳೆದ EC 4.0 dS/m ಮೀರಿದೆ (ಲವಣಯುಕ್ತ). ಮಣ್ಣಿನ ಬಸಿಯುವಿಕೆ ಮತ್ತು ಲವಣ ನಿರ್ವಹಣೆ ಸುಧಾರಿಸಿ.",
  "Soil temperature is elevated. Use surface mulching or residue cover to buffer root-zone heat.":
    "ಮಣ್ಣಿನ ತಾಪಮಾನ ಹೆಚ್ಚಾಗಿದೆ. ಬೇರು ವಲಯದ ಶಾಖ ತಗ್ಗಿಸಲು ಮಲ್ಚಿಂಗ್ ಅಥವಾ ಬೆಳೆ ಅವಶೇಷ ಹೊದಿಕೆ ಬಳಸಿ.",
  "Measured indicators are within provisional operational thresholds. Confirm crop-specific nutrient rates with a local soil laboratory.":
    "ಅಳೆದ ಸೂಚಕಗಳು ಪ್ರಾಥಮಿಕ ಮಿತಿಗಳೊಳಗಿವೆ. ಸ್ಥಳೀಯ ಮಣ್ಣು ಪ್ರಯೋಗಾಲಯದಲ್ಲಿ ಬೆಳೆ-ನಿರ್ದಿಷ್ಟ ಪ್ರಮಾಣ ದೃಢೀಕರಿಸಿ.",
  "Apply balanced organic compost and periodically verify soil NPK levels.":
    "ಸಮತೋಲಿತ ಸಾವಯವ ಕಾಂಪೋಸ್ಟ್ ಹಾಕಿ, ನಿಯಮಿತವಾಗಿ ಮಣ್ಣಿನ NPK ಮಟ್ಟವನ್ನು ಪರಿಶೀಲಿಸಿ.",
  "Schedule irrigation according to crop stage and measured volumetric moisture.":
    "ಬೆಳೆ ಹಂತ ಮತ್ತು ಅಳೆದ ತೇವಾಂಶಕ್ಕೆ ಅನುಗುಣವಾಗಿ ನೀರಾವರಿ ವೇಳಾಪಟ್ಟಿ ಮಾಡಿ.",
  "Consult your local agricultural extension office for crop-specific planting suitability.":
    "ಬೆಳೆ-ನಿರ್ದಿಷ್ಟ ಬಿತ್ತನೆ ಸೂಕ್ತತೆಗಾಗಿ ಸ್ಥಳೀಯ ಕೃಷಿ ವಿಸ್ತರಣಾ ಕಚೇರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.",
};

const translations = { ta: tamil, hi: hindi, kn: kannada };

const SOIL_CLASSES = {
  ta: {
    alluvial_soil: "வண்டல் மண்",
    arid_soil: "வறண்ட மண்",
    black_soil: "கரிசல் மண்",
    clay_soil: "களிமண்",
    laterite_soil: "செம்மண்",
    mountain_soil: "மலை மண்",
    red_soil: "சிவப்பு மண்",
    sandy_soil: "மணற்பாங்கான மண்",
    yellow_soil: "மஞ்சள் மண்",
  },
  hi: {
    alluvial_soil: "जलोढ़ मिट्टी",
    arid_soil: "शुष्क मिट्टी",
    black_soil: "काली मिट्टी",
    clay_soil: "चिकनी मिट्टी",
    laterite_soil: "लैटेराइट मिट्टी",
    mountain_soil: "पर्वतीय मिट्टी",
    red_soil: "लाल मिट्टी",
    sandy_soil: "बलुई मिट्टी",
    yellow_soil: "पीली मिट्टी",
  },
  kn: {
    alluvial_soil: "ಮೆಕ್ಕಲು ಮಣ್ಣು",
    arid_soil: "ಶುಷ್ಕ ಮಣ್ಣು",
    black_soil: "ಕಪ್ಪು ಮಣ್ಣು",
    clay_soil: "ಜೇಡಿ ಮಣ್ಣು",
    laterite_soil: "ಲ್ಯಾಟರೈಟ್ ಮಣ್ಣು",
    mountain_soil: "ಪರ್ವತ ಮಣ್ಣು",
    red_soil: "ಕೆಂಪು ಮಣ್ಣು",
    sandy_soil: "ಮರಳು ಮಣ್ಣು",
    yellow_soil: "ಹಳದಿ ಮಣ್ಣು",
  },
};

export function reportText(text, language) {
  if (!text || typeof text !== "string") return text;
  const lang = normalizeReportLanguage(language);
  if (lang === "en") return text;

  const direct = translations[lang]?.[text];
  if (direct) return direct;

  // Dynamic soilHealth cutoff notification pattern:
  // "<Nutrient> is below the preliminary cutoff (140 mg/kg). Confirm with a calibrated laboratory test before applying nutrient amendments."
  const cutMatch = text.match(
    /^(Nitrogen \(N\)|Phosphorus \(P\)|Potassium \(K\)) is below the preliminary cutoff \(([^)]+)\)\. Confirm with a calibrated laboratory test before applying nutrient amendments\.$/
  );
  if (cutMatch) {
    const nutLabel = reportText(cutMatch[1], lang);
    const valStr = cutMatch[2];
    if (lang === "ta") {
      return `${nutLabel} ஆரம்ப வரம்பிற்கு (${valStr}) கீழே உள்ளது. உரமிடும் முன் அளவுத்திருத்தப்பட்ட ஆய்வக பரிசோதனையில் உறுதிப்படுத்தவும்.`;
    }
    if (lang === "hi") {
      return `${nutLabel} प्रारंभिक सीमा (${valStr}) से नीचे है। पोषक सुधार से पहले अंशांकित प्रयोगशाला जाँच से पुष्टि करें।`;
    }
    if (lang === "kn") {
      return `${nutLabel} ಪ್ರಾಥಮಿಕ ಮಿತಿ (${valStr}) ಗಿಂತ ಕಡಿಮೆಯಿದೆ. ಪೋಷಕಾಂಶ ಬಳಸುವ ಮೊದಲು ಕ್ಯಾಲಿಬ್ರೇಟ್ ಮಾಡಿದ ಪ್ರಯೋಗಾಲಯ ಪರೀಕ್ಷೆಯಿಂದ ದೃಢೀಕರಿಸಿ.`;
    }
  }

  // Dynamic incomplete measurements notice:
  const incMatch = text.match(
    /^Incomplete measurements \(([^)]+)\)\. Score and risk index reflect measured parameters only; missing values are not treated as normal\.$/
  );
  if (incMatch) {
    const missingTranslated = incMatch[1]
      .split(",")
      .map((s) => reportText(s.trim(), lang))
      .join(", ");
    if (lang === "ta") {
      return `முழுமையற்ற அளவீடுகள் (${missingTranslated}). மதிப்பெண் மற்றும் அபாயக் குறியீடு அளவிடப்பட்டவற்றை மட்டுமே காட்டும்; விடுபட்டவை இயல்பாகக் கருதப்படவில்லை.`;
    }
    if (lang === "hi") {
      return `अपूर्ण माप (${missingTranslated})। स्कोर और जोखिम सूचकांक केवल मापे गए मान दर्शाते हैं; छूटे हुए मान सामान्य नहीं माने गए हैं।`;
    }
    if (lang === "kn") {
      return `ಅಪೂರ್ಣ ಅಳತೆಗಳು (${missingTranslated}). ಅಂಕ ಮತ್ತು ಅಪಾಯ ಸೂಚ್ಯಂಕವು ಅಳೆದ ಮೌಲ್ಯಗಳನ್ನು ಮಾತ್ರ ಪ್ರತಿಬಿಂಬಿಸುತ್ತವೆ; ಬಿಟ್ಟ ಮೌಲ್ಯಗಳನ್ನು ಸಾಮಾನ್ಯವೆಂದು ಪರಿಗಣಿಸಿಲ್ಲ.`;
    }
  }

  return text;
}

export function reportSoilClass(value, language) {
  if (!value) return value;
  const lang = normalizeReportLanguage(language);
  const raw = String(value);
  const key = raw.toLowerCase().trim().replaceAll(" ", "_");
  if (lang === "en") {
    return key.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }
  if (SOIL_CLASSES[lang]?.[key]) return SOIL_CLASSES[lang][key];
  const fallbackTrans = reportText(raw, lang);
  if (fallbackTrans !== raw) return fallbackTrans;
  return reportText(raw.replaceAll("_", " "), lang);
}

export function reportDeficiencyLabel(value, language) {
  if (!value) return reportText("Assessed", language);
  const str = String(value).trim();
  if (str.includes("·")) {
    return str
      .split("·")
      .map((part, idx) =>
        idx === 0 ? reportSoilClass(part.trim(), language) : reportDeficiencyLabel(part.trim(), language)
      )
      .join(" · ");
  }
  const normalized = str.replaceAll("_", " ").trim();
  return reportText(normalized, language);
}

export function reportFeatureLabel(featureKey, language) {
  const key = String(featureKey || "");
  const map = {
    nitrogen: "Nitrogen (N)",
    phosphorus: "Phosphorus (P)",
    potassium: "Potassium (K)",
    ph: "Soil pH",
    ec: "Electrical Conductivity (EC)",
    organicMatter: "Organic Matter",
    organic_matter: "Organic Matter",
    moisture: "Moisture",
    temperature: "Temperature",
  };
  return reportText(map[key] || key, language);
}

export function getReportLanguageDisplayName(language) {
  return LANGUAGE_LABELS[normalizeReportLanguage(language)] || "English";
}

export function formatSectionBadge(numStr, language) {
  const lang = normalizeReportLanguage(language);
  if (lang === "en") return `SECTION ${numStr}`;
  return `${reportText("SECTION", lang)} ${numStr}`;
}

export function formatPageNumber(language, pageNum, totalPages) {
  const lang = normalizeReportLanguage(language);
  if (lang === "ta") return `பக்கம் ${pageNum} / ${totalPages}`;
  if (lang === "hi") return `पृष्ठ ${pageNum} / ${totalPages}`;
  if (lang === "kn") return `ಪುಟ ${pageNum} / ${totalPages}`;
  return `Page ${pageNum} of ${totalPages}`;
}

export function formatFooterText(language, generatedAtFormatted, sampleId) {
  const lang = normalizeReportLanguage(language);
  const proj = reportText("AI-Powered Soil Analytics System", lang);
  if (lang === "ta") {
    return `உருவாக்கப்பட்டது ${generatedAtFormatted}  ·  மாதிரி ${sampleId}  ·  ${proj}`;
  }
  if (lang === "hi") {
    return `निर्मित ${generatedAtFormatted}  ·  नमूना ${sampleId}  ·  ${proj}`;
  }
  if (lang === "kn") {
    return `ರಚಿಸಲಾಗಿದೆ ${generatedAtFormatted}  ·  ಮಾದರಿ ${sampleId}  ·  ${proj}`;
  }
  return `Generated ${generatedAtFormatted}  ·  Sample ${sampleId}  ·  ${proj}`;
}

export function formatShapImpact(language, val) {
  const lang = normalizeReportLanguage(language);
  const sign = val >= 0 ? "+" : "";
  const dir =
    lang === "ta"
      ? val >= 0
        ? "அபாயத்தைக் கூட்டுகிறது"
        : "அபாயத்தைக் குறைக்கிறது"
      : lang === "hi"
        ? val >= 0
          ? "जोखिम बढ़ाता है"
          : "जोखिम घटाता है"
        : lang === "kn"
          ? val >= 0
            ? "ಅಪಾಯ ಹೆಚ್ಚಿಸುತ್ತದೆ"
            : "ಅಪಾಯ ಕಡಿಮೆ"
          : val >= 0
            ? "Increases risk"
            : "Lowers risk";
  return `${sign}${val.toFixed(4)} (${dir})`;
}

export function formatExecutiveSummary(
  language,
  { fieldName, farmName, healthScore, qualityCategory, deficiencyHeadline, soilTypeDisplay }
) {
  const lang = normalizeReportLanguage(language);
  const qCat = reportText(qualityCategory, lang);
  const def = reportDeficiencyLabel(deficiencyHeadline, lang);
  const soil = reportSoilClass(soilTypeDisplay, lang);
  if (lang === "ta") {
    return `"${fieldName}" (${farmName}) வயல் பகுதிக்கு மண் நல மதிப்பெண் ${healthScore}/100 (${qCat}) பதிவு செய்யப்பட்டுள்ளது. முதன்மை ஊட்டச்சத்து நிலை: ${def}. படப் பகுப்பாய்வு மண் வகையை "${soil}" என வகைப்படுத்துகிறது.`;
  }
  if (lang === "hi") {
    return `खेत प्लॉट "${fieldName}" (${farmName}) का मिट्टी स्वास्थ्य स्कोर ${healthScore}/100 (${qCat}) दर्ज हुआ है। मुख्य पोषक स्थिति ${def} दर्शाती है। छवि विश्लेषण मिट्टी को "${soil}" वर्ग में पहचानता है।`;
  }
  if (lang === "kn") {
    return `ಕ್ಷೇತ್ರ "${fieldName}" (${farmName}) ಮಣ್ಣಿನ ಆರೋಗ್ಯ ಅಂಕ ${healthScore}/100 (${qCat}) ದಾಖಲಾಗಿದೆ. ಪ್ರಮುಖ ಪೋಷಕಾಂಶ ಸ್ಥಿತಿ: ${def}. ಚಿತ್ರ ವಿಶ್ಲೇಷಣೆ ಮಣ್ಣನ್ನು "${soil}" ಎಂದು ವರ್ಗೀಕರಿಸುತ್ತದೆ.`;
  }
  return `Field plot "${fieldName}" (${farmName}) recorded a Soil Health Score of ${healthScore}/100 (${qCat}). Primary nutrient status indicates ${def}. Soil imaging classifies the specimen as ${soil}.`;
}

export function formatIrrigationSummary(language, moisture) {
  const lang = normalizeReportLanguage(language);
  if (moisture < 20) {
    if (lang === "ta") {
      return `அளவிடப்பட்ட ஈரப்பதம் (${moisture}%) உகந்த வரம்பிற்கு (20%-60%) கீழே உள்ளது. சொட்டு அல்லது கால்வாய் நீர்ப்பாசனம் மற்றும் ஆவியாதலைக் குறைக்க மூடாக்கு இடுவதைத் திட்டமிடவும்.`;
    }
    if (lang === "hi") {
      return `मापी गई नमी (${moisture}%) इष्टतम सीमा (20%-60%) से नीचे है। वाष्पीकरण कम करने के लिए नियमित सिंचाई और मल्चिंग अपनाएँ।`;
    }
    if (lang === "kn") {
      return `ಅಳೆದ ತೇವಾಂಶ (${moisture}%) ಉತ್ತಮ ಮಿತಿಗಿಂತ (20%-60%) ಕಡಿಮೆಯಿದೆ. ನಿಯಮಿತ ನೀರಾವರಿ ಮತ್ತು ತೇವಾಂಶ ನಷ್ಟ ತಡೆಯಲು ಮಲ್ಚಿಂಗ್ ಯೋಜಿಸಿ.`;
    }
    return `Measured moisture (${moisture}%) is below optimal field range (20%-60%). Schedule drip/furrow irrigation and apply organic mulching to minimize evaporative loss.`;
  }
  if (moisture > 70) {
    if (lang === "ta") {
      return `அளவிடப்பட்ட ஈரப்பதம் (${moisture}%) அதிகமாக உள்ளது. வயல் வடிகால் வாய்க்கால்களைச் சரிபார்த்து, வேர் மண்டல ஈரப்பதம் சீராகும் வரை பாசனத்தைத் தவிர்க்கவும்.`;
    }
    if (lang === "hi") {
      return `मापी गई नमी (${moisture}%) अधिक है। खेत की जल निकासी नालियों की जाँच करें और जड़-क्षेत्र की नमी सामान्य होने तक सिंचाई रोकें।`;
    }
    if (lang === "kn") {
      return `ಅಳೆದ ತೇವಾಂಶ (${moisture}%) ಹೆಚ್ಚಾಗಿದೆ. ಕ್ಷೇತ್ರದ ಬಸಿಯುವಿಕೆಯನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ತೇವಾಂಶ ಸಾಮಾನ್ಯವಾಗುವವರೆಗೆ ನೀರಾವರಿ ನಿಲ್ಲಿಸಿ.`;
    }
    return `Measured moisture (${moisture}%) is elevated. Verify field surface drainage channels and withhold irrigation until root-zone moisture normalizes.`;
  }
  if (lang === "ta") {
    return `அளவிடப்பட்ட ஈரப்பதம் (${moisture}%) சமநிலையான 20%-60% வரம்பிற்குள் உள்ளது. ஆவியாதல் விகிதத்திற்கேற்ப வழக்கமான பருவகால நீர்ப்பாசனத்தைப் பராமரிக்கவும்.`;
  }
  if (lang === "hi") {
    return `मापी गई नमी (${moisture}%) संतुलित 20%-60% सीमा के भीतर है। वाष्पोत्सर्जन के अनुसार नियमित मौसमी सिंचाई जारी रखें।`;
  }
  if (lang === "kn") {
    return `ಅಳೆದ ತೇವಾಂಶ (${moisture}%) ಸಮತೋಲಿತ 20%-60% ವ್ಯಾಪ್ತಿಯಲ್ಲಿದೆ. ಬೆಳೆ ಅಗತ್ಯಕ್ಕನುಗುಣವಾಗಿ ಸಾಮಾನ್ಯ ನೀರಾವರಿ ಮುಂದುವರಿಸಿ.`;
  }
  return `Measured moisture (${moisture}%) lies within the balanced 20%-60% range. Maintain standard seasonal irrigation scheduling based on evapotranspiration.`;
}

export function formatSoilHealthExplanation(language, qualityCategory) {
  const lang = normalizeReportLanguage(language);
  const cat = reportText(qualityCategory, lang);
  if (lang === "ta") {
    return `தர வகை: ${cat}. கிடைக்கும் இடங்களில் அளவிடப்பட்ட pH, கரிமப் பொருள், NPK மற்றும் ஈரப்பதம்/வெப்பநிலை ஆகியவற்றிலிருந்து கணக்கிடப்பட்டது.`;
  }
  if (lang === "hi") {
    return `गुणवत्ता श्रेणी: ${cat}। उपलब्ध मापे गए pH, कार्बनिक पदार्थ, NPK तथा नमी/तापमान से गणना की गई।`;
  }
  if (lang === "kn") {
    return `ಗುಣಮಟ್ಟದ ವರ್ಗ: ${cat}. ಲಭ್ಯವಿರುವ pH, ಸಾವಯವ ಪದಾರ್ಥ, NPK ಮತ್ತು ತೇವಾಂಶ/ತಾಪಮಾನ ಅಳತೆಗಳಿಂದ ಲೆಕ್ಕಹಾಕಲಾಗಿದೆ.`;
  }
  return `Quality Category: ${cat}. Computed from measured pH, organic matter, NPK, and moisture/temperature inputs where available.`;
}

export function formatDegradationRiskExplanation(language, riskCategory) {
  const lang = normalizeReportLanguage(language);
  const cat = reportText(riskCategory, lang);
  if (lang === "ta") {
    return `அபாய வகை: ${cat}. அமிலமயமாக்கல், ஊட்டச்சத்துக் குறைவு, உப்புத்தன்மை (EC இருப்பின்) மற்றும் குறைந்த கரிமப் பொருள் ஆகியவற்றை இணைக்கும் தற்காலிக குறியீடு.`;
  }
  if (lang === "hi") {
    return `जोखिम श्रेणी: ${cat}। अम्लीकरण, पोषक क्षरण, लवणता (यदि EC उपलब्ध हो) और कम कार्बनिक पदार्थ को जोड़ने वाला अनंतिम संकेतक।`;
  }
  if (lang === "kn") {
    return `ಅಪಾಯ ವರ್ಗ: ${cat}. ಆಮ್ಲೀಕರಣ, ಪೋಷಕಾಂಶ ಕೊರತೆ, ಲವಣತೆ (EC ಇದ್ದರೆ) ಮತ್ತು ಕಡಿಮೆ ಸಾವಯವ ಪದಾರ್ಥಗಳನ್ನು ಒಟ್ಟುಗೂಡಿಸುವ ತಾತ್ಕಾಲಿಕ ಸೂಚಕ.`;
  }
  return `Risk Category: ${cat}. Provisional indicator combining acidification, nutrient depletion, salinity (if EC provided), and low organic matter.`;
}

export function formatImageAndHybridSummary(
  language,
  { segMethod, segConfidence, hybridPrediction, soilTypeDisplay }
) {
  const lang = normalizeReportLanguage(language);
  const methodLabel = reportText(segMethod || "adaptive_opencv", lang);
  const confPart =
    typeof segConfidence === "number" ? ` (${(segConfidence * 100).toFixed(1)}%)` : "";
  const hybridStr = hybridPrediction
    ? reportDeficiencyLabel(hybridPrediction, lang)
    : null;

  if (lang === "ta") {
    return `OpenCV முன்செயலாக்கம்: "${methodLabel}"${confPart}. ${hybridStr ? `கலப்பின இணைப்பு முடிவு: ${hybridStr}.` : "பட மற்றும் ஆய்வக முடிவுகள் தனித்தனியாகப் பதிவு செய்யப்பட்டுள்ளன."}`;
  }
  if (lang === "hi") {
    return `OpenCV पूर्व-प्रसंस्करण: "${methodLabel}"${confPart}। ${hybridStr ? `हाइब्रिड फ्यूजन परिणाम: ${hybridStr}।` : "छवि और तालिका परिणाम स्वतंत्र रूप से दर्ज किए गए हैं।"}`;
  }
  if (lang === "kn") {
    return `OpenCV ಪೂರ್ವಸಂಸ್ಕರಣೆ: "${methodLabel}"${confPart}. ${hybridStr ? `ಹೈಬ್ರಿಡ್ ಸಮ್ಮಿಳನ ಫಲಿತಾಂಶ: ${hybridStr}.` : "ಚಿತ್ರ ಮತ್ತು ಕೋಷ್ಟಕ ಫಲಿತಾಂಶಗಳನ್ನು ಪ್ರತ್ಯೇಕವಾಗಿ ದಾಖಲಿಸಲಾಗಿದೆ."}`;
  }
  return `OpenCV preprocessing applied "${methodLabel}"${confPart}. ${hybridStr ? `Hybrid fusion output: ${hybridStr}.` : "Image and tabular results are documented independently."}`;
}

export function formatImageCaptions(language, origImg, segMethod) {
  const lang = normalizeReportLanguage(language);
  const dims = origImg ? ` (${origImg.width}×${origImg.height} px)` : "";
  const segLabel = reportText(segMethod || "normalized", lang);
  if (lang === "ta") {
    return {
      original: `அசல் பதிவேற்றிய மண் படம்${dims}`,
      processed: `OpenCV செயலாக்கப்பட்ட மாதிரி (${segLabel})`,
      singleProcessed: "செயலாக்கப்பட்ட மண் மாதிரிப் படம்",
    };
  }
  if (lang === "hi") {
    return {
      original: `मूल अपलोड की गई मिट्टी की तस्वीर${dims}`,
      processed: `OpenCV संसाधित नमूना (${segLabel})`,
      singleProcessed: "संसाधित मिट्टी नमूना तस्वीर",
    };
  }
  if (lang === "kn") {
    return {
      original: `ಮೂಲ ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಮಣ್ಣಿನ ಚಿತ್ರ${dims}`,
      processed: `OpenCV ಸಂಸ್ಕರಿಸಿದ ಮಾದರಿ (${segLabel})`,
      singleProcessed: "ಸಂಸ್ಕರಿಸಿದ ಮಣ್ಣಿನ ಮಾದರಿ ಚಿತ್ರ",
    };
  }
  return {
    original: `Original Uploaded Soil Image${dims}`,
    processed: `OpenCV Preprocessed Specimen (${segLabel})`,
    singleProcessed: "Processed Soil Specimen Image",
  };
}

export function formatGradcamSubtitle(language, targetLayer) {
  const lang = normalizeReportLanguage(language);
  const layerStr = targetLayer || "CNN Final Conv";
  if (lang === "ta") {
    return `இலக்கு அடுக்கு (Conv Target Layer): ${layerStr}  ·  மண் வகை கணிப்பில் அதிக தாக்கம் ஏற்படுத்திய படப் பகுதிகளைக் காட்டுகிறது (காட்சி விளக்கம் மட்டுமே).`;
  }
  if (lang === "hi") {
    return `कन्वोल्यूशनल लक्ष्य परत: ${layerStr}  ·  मिट्टी वर्गीकरण को प्रभावित करने वाले मुख्य छवि क्षेत्रों को दर्शाता है (केवल दृश्य निरीक्षण)।`;
  }
  if (lang === "kn") {
    return `ಕನ್ವೊಲ್ಯೂಷನಲ್ ಗುರಿ ಪದರ: ${layerStr}  ·  ಮಣ್ಣಿನ ವರ್ಗೀಕರಣದ ಮೇಲೆ ಹೆಚ್ಚು ಪ್ರಭಾವ ಬೀರಿದ ಚಿತ್ರದ ಭಾಗಗಳನ್ನು ತೋರಿಸುತ್ತದೆ (ದೃಶ್ಯ ಪರಿಶೀಲನೆ ಮಾತ್ರ).`;
  }
  return `Convolutional Target Layer: ${layerStr}  ·  Highlights image regions contributing most strongly to soil classification (visual inspection only).`;
}

export function formatKeyFindings(
  language,
  { parameters, deficiencyHeadline, isMl, soilTypeDisplay, soilTypeConfidencePct, healthScore, qualityCategory, hybridPrediction, hybridConfidence }
) {
  const lang = normalizeReportLanguage(language);
  const def = reportDeficiencyLabel(deficiencyHeadline, lang);
  const method = isMl
    ? reportText("Trained ML", lang)
    : reportText("Preliminary Rule-Based Screening", lang);
  const soil = reportSoilClass(soilTypeDisplay, lang);
  const qCat = reportText(qualityCategory, lang);
  const findings = [];

  if (lang === "ta") {
    findings.push(`பேரூட்டச்சத்து நிலை: N=${parameters.nitrogen}, P=${parameters.phosphorus}, K=${parameters.potassium} mg/kg; ${def} (${method}).`);
    findings.push(`மண் கார-அமிலம் மற்றும் கரிம கார்பன்: pH ${parameters.ph} மற்றும் கரிமப் பொருள் ${parameters.organicMatter}%.`);
    findings.push(`பட மண் வகைப்பாடு: ${soil} (${reportText("Confidence", lang)}: ${soilTypeConfidencePct}).`);
    findings.push(`மொத்த மண் நல மதிப்பெண்: ${healthScore}/100 (${qCat}).`);
    if (hybridPrediction) {
      findings.push(`கலப்பின இணைப்பு முடிவு: ${reportDeficiencyLabel(hybridPrediction, lang)} (${((hybridConfidence || 0) * 100).toFixed(1)}%).`);
    }
    return findings;
  }
  if (lang === "hi") {
    findings.push(`मुख्य पोषक तत्व: N=${parameters.nitrogen}, P=${parameters.phosphorus}, K=${parameters.potassium} mg/kg; ${def} (${method})।`);
    findings.push(`मिट्टी प्रतिक्रिया और जैविक कार्बन: pH ${parameters.ph} तथा कार्बनिक पदार्थ ${parameters.organicMatter}%।`);
    findings.push(`दृश्य मिट्टी वर्गीकरण: ${soil} (${reportText("Confidence", lang)}: ${soilTypeConfidencePct})।`);
    findings.push(`समग्र मिट्टी स्वास्थ्य स्कोर: ${healthScore}/100 (${qCat})।`);
    if (hybridPrediction) {
      findings.push(`हाइब्रिड फ्यूजन परिणाम: ${reportDeficiencyLabel(hybridPrediction, lang)} (${((hybridConfidence || 0) * 100).toFixed(1)}%)।`);
    }
    return findings;
  }
  if (lang === "kn") {
    findings.push(`ಪ್ರಮುಖ ಪೋಷಕಾಂಶಗಳು: N=${parameters.nitrogen}, P=${parameters.phosphorus}, K=${parameters.potassium} mg/kg; ${def} (${method}).`);
    findings.push(`ಮಣ್ಣಿನ pH ಮತ್ತು ಸಾವಯವ ಇಂಗಾಲ: pH ${parameters.ph} ಮತ್ತು ಸಾವಯವ ಪದಾರ್ಥ ${parameters.organicMatter}%.`);
    findings.push(`ದೃಶ್ಯ ಮಣ್ಣಿನ ವರ್ಗೀಕರಣ: ${soil} (${reportText("Confidence", lang)}: ${soilTypeConfidencePct}).`);
    findings.push(`ಸಮಗ್ರ ಮಣ್ಣಿನ ಆರೋಗ್ಯ ಅಂಕ: ${healthScore}/100 (${qCat}).`);
    if (hybridPrediction) {
      findings.push(`ಹೈಬ್ರಿಡ್ ಸಮ್ಮಿಳನ ಫಲಿತಾಂಶ: ${reportDeficiencyLabel(hybridPrediction, lang)} (${((hybridConfidence || 0) * 100).toFixed(1)}%).`);
    }
    return findings;
  }

  findings.push(`Macronutrient Profile: N=${parameters.nitrogen}, P=${parameters.phosphorus}, K=${parameters.potassium} mg/kg; ${def} identified (${method}).`);
  findings.push(`Soil Reaction & Organic Carbon: pH ${parameters.ph} and Organic Matter ${parameters.organicMatter}%.`);
  findings.push(`Visual Soil Classification: ${soil} (Confidence: ${soilTypeConfidencePct}).`);
  findings.push(`Composite Soil Health Score: ${healthScore}/100 (${qCat}).`);
  if (hybridPrediction) {
    findings.push(`Hybrid Fusion Diagnostic Output: ${reportDeficiencyLabel(hybridPrediction, lang)} (${((hybridConfidence || 0) * 100).toFixed(1)}%).`);
  }
  return findings;
}
