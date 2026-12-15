from copy import deepcopy

DEFAULT_SOIL_HEALTH_CONFIG = {
    "version": "soil-health-rules-v2",
    "degradation_risk_method": "provisional-rule-based-v1",
    "nutrients": {
        "nitrogen": {
            "label": "Nitrogen (N)",
            "unit": "mg/kg",
            "low": 140.0,
            "medium": 280.0,
            "max_score": 20.0,
            "risk_weight": 20.0,
        },
        "phosphorus": {
            "label": "Phosphorus (P)",
            "unit": "mg/kg",
            "low": 10.0,
            "medium": 25.0,
            "max_score": 20.0,
            "risk_weight": 15.0,
        },
        "potassium": {
            "label": "Potassium (K)",
            "unit": "mg/kg",
            "low": 110.0,
            "medium": 280.0,
            "max_score": 20.0,
            "risk_weight": 15.0,
        },
    },
    "ph": {
        "label": "Soil pH",
        "unit": "pH",
        "optimal_min": 6.0,
        "optimal_max": 7.5,
        "acceptable_min": 5.5,
        "acceptable_max": 8.0,
        "max_score": 15.0,
        "risk_weight": 20.0,
    },
    "organicMatter": {
        "label": "Organic Matter",
        "unit": "%",
        "low": 1.0,
        "optimal": 2.0,
        "max_score": 15.0,
        "risk_weight": 20.0,
    },
    "moisture": {
        "label": "Moisture",
        "unit": "%",
        "low": 20.0,
        "optimal_max": 40.0,
        "severe_high": 65.0,
        "max_score": 10.0,
        "risk_weight": 10.0,
    },
    "temperature": {
        "label": "Temperature",
        "unit": "°C",
        "optimal_min": 15.0,
        "optimal_max": 32.0,
        "extreme_low": 5.0,
        "extreme_high": 38.0,
    },
    "ec": {
        "label": "Electrical Conductivity (EC)",
        "unit": "dS/m",
        "normal_max": 2.0,
        "moderate_saline": 4.0,
    },
}


def _finite_number(value):
    if value is None or isinstance(value, bool):
        return None
    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return None
    return numeric if numeric == numeric and abs(numeric) != float("inf") else None


def assess_soil_health(
    measurements: dict,
    ml_deficiency: dict | None = None,
    config: dict | None = None,
) -> dict:
    """Compute a transparent, configurable soil health score (0-100) and provisional degradation risk index.

    Clearly separates measured laboratory inputs, ML predictions (if available), and provisional
    rule-based indicators. Missing measurements are never treated as normal values.
    """
    cfg = deepcopy(config or DEFAULT_SOIL_HEALTH_CONFIG)

    factor_breakdown = []
    recommendations = []
    missing_indicators = []
    earned_points = 0.0
    available_points = 0.0
    risk_numerator = 0.0
    risk_denominator = 0.0

    # 1. Macronutrients (N, P, K)
    nutrient_statuses = {}
    deficient_nutrients = []
    for key, spec in cfg["nutrients"].items():
        val = _finite_number(measurements.get(key))
        max_pts = spec["max_score"]
        r_weight = spec["risk_weight"]
        if val is None:
            missing_indicators.append(spec["label"])
            factor_breakdown.append(
                {
                    "parameter": key,
                    "label": spec["label"],
                    "measuredValue": None,
                    "unit": spec["unit"],
                    "status": "Not Measured",
                    "score": None,
                    "maxScore": max_pts,
                    "riskContribution": None,
                    "sourceType": "missing",
                    "reason": f"{spec['label']} measurement was not provided; not assumed normal.",
                }
            )
            continue

        available_points += max_pts
        risk_denominator += r_weight
        if val < spec["low"]:
            status = "Low"
            ratio = max(0.0, min(1.0, val / spec["low"]))
            pts = max_pts * (0.25 + 0.5 * ratio)
            risk_pct = 0.65 + 0.35 * (1.0 - ratio)
            deficient_nutrients.append(spec["label"].split(" (")[0])
            reason = (
                f"Measured {spec['label']} ({val:.1f} {spec['unit']}) is below the "
                f"provisional screening cutoff of {spec['low']:.0f} {spec['unit']}."
            )
            recommendations.append(
                f"{spec['label']} is below the preliminary cutoff ({spec['low']:.0f} {spec['unit']}). Confirm with a calibrated laboratory test before applying nutrient amendments."
            )
        elif val <= spec["medium"]:
            status = "Medium"
            pts = max_pts * 0.9
            risk_pct = 0.2
            reason = (
                f"Measured {spec['label']} ({val:.1f} {spec['unit']}) is within the moderate "
                f"range ({spec['low']:.0f}-{spec['medium']:.0f} {spec['unit']})."
            )
        else:
            status = "High"
            pts = max_pts
            risk_pct = 0.05
            reason = (
                f"Measured {spec['label']} ({val:.1f} {spec['unit']}) exceeds {spec['medium']:.0f} {spec['unit']}."
            )

        earned_points += pts
        risk_contrib = r_weight * risk_pct
        risk_numerator += risk_contrib
        nutrient_statuses[key] = status
        factor_breakdown.append(
            {
                "parameter": key,
                "label": spec["label"],
                "measuredValue": val,
                "unit": spec["unit"],
                "status": status,
                "score": round(pts, 2),
                "maxScore": max_pts,
                "riskContribution": round(risk_contrib, 2),
                "sourceType": "measured",
                "reason": reason,
            }
        )

    # 2. Soil pH
    ph_spec = cfg["ph"]
    ph_val = _finite_number(measurements.get("ph"))
    if ph_val is None:
        missing_indicators.append(ph_spec["label"])
        factor_breakdown.append(
            {
                "parameter": "ph",
                "label": ph_spec["label"],
                "measuredValue": None,
                "unit": ph_spec["unit"],
                "status": "Not Measured",
                "score": None,
                "maxScore": ph_spec["max_score"],
                "riskContribution": None,
                "sourceType": "missing",
                "reason": "Soil pH measurement was not provided; not assumed normal.",
            }
        )
    else:
        available_points += ph_spec["max_score"]
        risk_denominator += ph_spec["risk_weight"]
        if ph_spec["optimal_min"] <= ph_val <= ph_spec["optimal_max"]:
            ph_status = "Near Neutral"
            ph_pts = ph_spec["max_score"]
            ph_risk = 0.05
            ph_reason = f"Soil pH ({ph_val:.2f}) is in the optimal 6.0-7.5 availability window."
        elif ph_spec["acceptable_min"] <= ph_val <= ph_spec["acceptable_max"]:
            ph_status = "Slightly Acidic" if ph_val < ph_spec["optimal_min"] else "Slightly Alkaline"
            ph_pts = ph_spec["max_score"] * 0.7
            ph_risk = 0.3
            ph_reason = f"Soil pH ({ph_val:.2f}) is slightly outside 6.0-7.5; monitor nutrient availability."
        elif ph_val < ph_spec["acceptable_min"]:
            ph_status = "Acidic"
            ph_pts = ph_spec["max_score"] * max(0.0, ph_val / ph_spec["acceptable_min"] * 0.4)
            ph_risk = min(1.0, 0.65 + (ph_spec["acceptable_min"] - ph_val) * 0.15)
            ph_reason = f"Acidic pH ({ph_val:.2f} < 5.5) can restrict P, Ca, and Mg availability and increase Al/Mn toxicity risk."
            recommendations.append("Soil is acidic (< 5.5). Conduct a buffer-pH / lime requirement test before applying agricultural lime.")
        else:
            ph_status = "Alkaline"
            ph_pts = ph_spec["max_score"] * max(0.0, (14.0 - ph_val) / (14.0 - ph_spec["acceptable_max"]) * 0.4)
            ph_risk = min(1.0, 0.65 + (ph_val - ph_spec["acceptable_max"]) * 0.12)
            ph_reason = f"Alkaline pH ({ph_val:.2f} > 8.0) can reduce Fe, Zn, and P availability."
            recommendations.append("Soil is alkaline (> 8.0). Check micronutrient availability, sodicity, and irrigation water quality.")

        earned_points += ph_pts
        ph_risk_contrib = ph_spec["risk_weight"] * ph_risk
        risk_numerator += ph_risk_contrib
        factor_breakdown.append(
            {
                "parameter": "ph",
                "label": ph_spec["label"],
                "measuredValue": ph_val,
                "unit": ph_spec["unit"],
                "status": ph_status,
                "score": round(ph_pts, 2),
                "maxScore": ph_spec["max_score"],
                "riskContribution": round(ph_risk_contrib, 2),
                "sourceType": "measured",
                "reason": ph_reason,
            }
        )

    # 3. Organic Matter
    om_spec = cfg["organicMatter"]
    om_val = _finite_number(measurements.get("organicMatter"))
    if om_val is None:
        missing_indicators.append(om_spec["label"])
        factor_breakdown.append(
            {
                "parameter": "organicMatter",
                "label": om_spec["label"],
                "measuredValue": None,
                "unit": om_spec["unit"],
                "status": "Not Measured",
                "score": None,
                "maxScore": om_spec["max_score"],
                "riskContribution": None,
                "sourceType": "missing",
                "reason": "Organic matter measurement was not provided; not assumed normal.",
            }
        )
    else:
        available_points += om_spec["max_score"]
        risk_denominator += om_spec["risk_weight"]
        if om_val < om_spec["low"]:
            om_status = "Low"
            ratio = max(0.0, om_val / om_spec["low"])
            om_pts = om_spec["max_score"] * (0.2 + 0.4 * ratio)
            om_risk = 0.75 + 0.25 * (1.0 - ratio)
            om_reason = f"Low organic matter ({om_val:.2f}% < 1.0%) increases structural degradation, crusting, and nutrient-leaching risk."
            recommendations.append("Organic matter is low (< 1.0%). Incorporate compost, farmyard manure, crop residue, or cover crops.")
        elif om_val < om_spec["optimal"]:
            om_status = "Moderate"
            om_pts = om_spec["max_score"] * 0.8
            om_risk = 0.3
            om_reason = f"Organic matter ({om_val:.2f}%) is moderate (1.0-2.0%); continued organic residue management is beneficial."
        else:
            om_status = "Optimal"
            om_pts = om_spec["max_score"]
            om_risk = 0.05
            om_reason = f"Organic matter ({om_val:.2f}% >= 2.0%) supports soil structure, cation exchange, and water retention."

        earned_points += om_pts
        om_risk_contrib = om_spec["risk_weight"] * om_risk
        risk_numerator += om_risk_contrib
        factor_breakdown.append(
            {
                "parameter": "organicMatter",
                "label": om_spec["label"],
                "measuredValue": om_val,
                "unit": om_spec["unit"],
                "status": om_status,
                "score": round(om_pts, 2),
                "maxScore": om_spec["max_score"],
                "riskContribution": round(om_risk_contrib, 2),
                "sourceType": "measured",
                "reason": om_reason,
            }
        )

    # 4. Moisture
    m_spec = cfg["moisture"]
    m_val = _finite_number(measurements.get("moisture"))
    if m_val is None:
        missing_indicators.append(m_spec["label"])
        factor_breakdown.append(
            {
                "parameter": "moisture",
                "label": m_spec["label"],
                "measuredValue": None,
                "unit": m_spec["unit"],
                "status": "Not Measured",
                "score": None,
                "maxScore": m_spec["max_score"],
                "riskContribution": None,
                "sourceType": "missing",
                "reason": "Soil moisture measurement was not provided; not assumed normal.",
            }
        )
    else:
        available_points += m_spec["max_score"]
        risk_denominator += m_spec["risk_weight"]
        if m_val < m_spec["low"]:
            m_status = "Low"
            m_pts = m_spec["max_score"] * max(0.2, m_val / m_spec["low"] * 0.6)
            m_risk = 0.65
            m_reason = f"Low moisture ({m_val:.1f}% < 20%) limits nutrient uptake and increases drought/wind-erosion stress."
            recommendations.append("Soil moisture is below 20%. Evaluate irrigation scheduling and mulching to reduce moisture loss.")
        elif m_val <= m_spec["optimal_max"]:
            m_status = "Optimal"
            m_pts = m_spec["max_score"]
            m_risk = 0.05
            m_reason = f"Soil moisture ({m_val:.1f}%) is within the 20-40% operational band."
        elif m_val <= m_spec["severe_high"]:
            m_status = "High"
            m_pts = m_spec["max_score"] * 0.65
            m_risk = 0.4
            m_reason = f"Elevated moisture ({m_val:.1f}% > 40%) can reduce root aeration and promote leaching."
            recommendations.append("Moisture is above 40%. Inspect field drainage and infiltration before irrigation.")
        else:
            m_status = "Waterlogged Risk"
            m_pts = m_spec["max_score"] * 0.35
            m_risk = 0.8
            m_reason = f"Very high moisture ({m_val:.1f}% > 65%) indicates saturation/waterlogging and denitrification risk."
            recommendations.append("Very high moisture (> 65%). Check subsurface drainage and avoid heavy machinery compaction.")

        earned_points += m_pts
        m_risk_contrib = m_spec["risk_weight"] * m_risk
        risk_numerator += m_risk_contrib
        factor_breakdown.append(
            {
                "parameter": "moisture",
                "label": m_spec["label"],
                "measuredValue": m_val,
                "unit": m_spec["unit"],
                "status": m_status,
                "score": round(m_pts, 2),
                "maxScore": m_spec["max_score"],
                "riskContribution": round(m_risk_contrib, 2),
                "sourceType": "measured",
                "reason": m_reason,
            }
        )

    # 5. Optional Electrical Conductivity (EC) if measured
    ec_spec = cfg["ec"]
    ec_val = _finite_number(measurements.get("ec"))
    if ec_val is not None:
        ec_weight = 15.0
        available_points += ec_weight
        risk_denominator += ec_weight
        if ec_val <= ec_spec["normal_max"]:
            ec_status = "Non-Saline"
            ec_pts = ec_weight
            ec_risk = 0.05
            ec_reason = f"Electrical conductivity ({ec_val:.2f} dS/m <= 2.0) is within non-saline bounds."
        elif ec_val <= ec_spec["moderate_saline"]:
            ec_status = "Slightly Saline"
            ec_pts = ec_weight * 0.55
            ec_risk = 0.55
            ec_reason = f"Electrical conductivity ({ec_val:.2f} dS/m, 2.0-4.0) indicates slight salinity that can affect salt-sensitive crops."
            recommendations.append("Measured EC indicates slight salinity (2-4 dS/m). Verify leaching fraction and salt-tolerant crop selection.")
        else:
            ec_status = "Saline"
            ec_pts = ec_weight * 0.15
            ec_risk = 0.9
            ec_reason = f"High electrical conductivity ({ec_val:.2f} dS/m > 4.0) indicates salinity stress and osmotic degradation risk."
            recommendations.append("Measured EC exceeds 4.0 dS/m (saline). Test soil salinity/ESP and improve drainage and leaching management.")
        earned_points += ec_pts
        ec_risk_contrib = ec_weight * ec_risk
        risk_numerator += ec_risk_contrib
        factor_breakdown.append(
            {
                "parameter": "ec",
                "label": ec_spec["label"],
                "measuredValue": ec_val,
                "unit": ec_spec["unit"],
                "status": ec_status,
                "score": round(ec_pts, 2),
                "maxScore": ec_weight,
                "riskContribution": round(ec_risk_contrib, 2),
                "sourceType": "measured",
                "reason": ec_reason,
            }
        )

    # 6. Temperature contextual indicator
    t_spec = cfg["temperature"]
    t_val = _finite_number(measurements.get("temperature"))
    if t_val is not None:
        if t_val < t_spec["optimal_min"]:
            t_status = "Cool"
            t_reason = f"Soil temperature ({t_val:.1f} °C) is cool; microbial mineralization and root uptake may be slower."
        elif t_val <= t_spec["optimal_max"]:
            t_status = "Moderate"
            t_reason = f"Soil temperature ({t_val:.1f} °C) is within the typical active root-zone range."
        else:
            t_status = "High"
            t_reason = f"Elevated soil temperature ({t_val:.1f} °C > 32 °C) increases evapotranspiration and organic-matter oxidation."
            recommendations.append("Soil temperature is elevated. Use surface mulching or residue cover to buffer root-zone heat.")
        factor_breakdown.append(
            {
                "parameter": "temperature",
                "label": t_spec["label"],
                "measuredValue": t_val,
                "unit": t_spec["unit"],
                "status": t_status,
                "score": None,
                "maxScore": None,
                "riskContribution": None,
                "sourceType": "measured",
                "reason": t_reason,
            }
        )

    if available_points <= 0:
        raise ValueError("At least one valid numeric soil measurement is required.")

    # Normalize score across measured indicators only (missing inputs are never assumed normal)
    completeness = available_points / 100.0 if ec_val is None else available_points / 115.0
    health_score = round(max(0.0, min(100.0, (earned_points / available_points) * 100.0)), 1)
    risk_index = round(max(0.0, min(100.0, (risk_numerator / max(risk_denominator, 1.0)) * 100.0)), 1)

    if missing_indicators:
        recommendations.append(
            f"Incomplete measurements ({', '.join(missing_indicators)}). Score and risk index reflect measured parameters only; missing values are not treated as normal."
        )

    if health_score >= 75:
        quality_category = "Good"
    elif health_score >= 50:
        quality_category = "Needs attention"
    else:
        quality_category = "At risk"

    if risk_index >= 70:
        risk_category = "Critical Risk"
    elif risk_index >= 45:
        risk_category = "High Risk"
    elif risk_index >= 20:
        risk_category = "Moderate Risk"
    else:
        risk_category = "Low Risk"

    if len(deficient_nutrients) > 1:
        rule_category = "Multiple Nutrient Deficiencies"
    elif len(deficient_nutrients) == 1:
        rule_category = f"{deficient_nutrients[0]} Deficiency"
    elif all(k in nutrient_statuses for k in ("nitrogen", "phosphorus", "potassium")):
        rule_category = "No Detected Deficiency"
    else:
        rule_category = "Incomplete NPK Measurements"

    if not recommendations:
        recommendations.append(
            "Measured indicators are within provisional operational thresholds. Confirm crop-specific nutrient rates with a local soil laboratory."
        )

    return {
        "soilHealthScore": health_score,
        "soilQualityCategory": quality_category,
        "degradationRiskIndex": risk_index,
        "degradationRiskCategory": risk_category,
        "degradationRiskMethod": cfg["degradation_risk_method"],
        "degradationRiskModelType": "provisional-rule-based",
        "scoringVersion": cfg["version"],
        "completenessRatio": round(min(1.0, completeness), 3),
        "missingIndicators": missing_indicators,
        "predictionConfidence": {
            "completenessRatio": round(min(1.0, completeness), 3),
            "mlConfidence": ml_deficiency.get("confidenceScore") if ml_deficiency else None,
            "confidenceLevel": (
                "high" if completeness >= 0.95 else ("moderate" if completeness >= 0.7 else "limited")
            ),
            "basis": (
                "All primary indicators measured; deficiency ML confidence reflects held-out calibration."
                if completeness >= 0.95 and ml_deficiency
                else "Reflects fraction of soil health indicators actually measured."
            ),
        },
        "nutrientDeficiencyDiagnosis": {
            "ruleBasedCategory": rule_category,
            "ruleBasedMethod": "preliminary-rule-screen-v1",
            "deficientNutrients": deficient_nutrients,
            "mlPrediction": ml_deficiency,
            "mlModelUsed": bool(ml_deficiency and ml_deficiency.get("prediction")),
        },
        "factorBreakdown": factor_breakdown,
        "recommendations": recommendations,
        "disclaimers": [
            "Soil Health Score and Degradation Risk Index are transparent provisional rule-based indicators, not a trained degradation-risk ML model or certified agronomic lab diagnosis.",
            "Missing soil measurements are explicitly excluded rather than assumed normal.",
        ],
    }
