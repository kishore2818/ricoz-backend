const ExtractedKPI = require('../../models/ExtractedKPI');

function getPreviousQuarter(quarter, year) {
  const map = {
    Q1: { quarter: 'Q4', year: year - 1 },
    Q2: { quarter: 'Q1', year },
    Q3: { quarter: 'Q2', year },
    Q4: { quarter: 'Q3', year }
  };
  return map[quarter] || null;
}

/**
 * Automated Variance & Anomaly Detection
 * Evaluates extracted KPIs against institutional thresholds and prior-quarter QoQ deltas.
 */
async function detectAnomalies({ kpis = [], companyId, reportingQuarter, reportingYear }) {
  const anomalies = [];
  if (!kpis || kpis.length === 0) return anomalies;

  let prevKpiMap = new Map();
  if (companyId && reportingQuarter && reportingYear) {
    const prevPeriod = getPreviousQuarter(reportingQuarter, parseInt(reportingYear, 10));
    if (prevPeriod) {
      const prevKpis = await ExtractedKPI.find({
        companyId,
        reportingQuarter: prevPeriod.quarter,
        reportingYear: prevPeriod.year
      }).lean();

      prevKpis.forEach((pk) => {
        if (pk.metricName && typeof pk.extractedValue === 'number') {
          prevKpiMap.set(pk.metricName.toLowerCase(), pk.extractedValue);
        }
      });
    }
  }

  for (const kpi of kpis) {
    const val = typeof kpi.extractedValue === 'number' ? kpi.extractedValue : Number(kpi.extractedValue);
    if (Number.isNaN(val) || kpi.extractedValue === null || kpi.extractedValue === undefined) continue;

    const nameLower = (kpi.metricName || '').toLowerCase();
    const prevVal = prevKpiMap.get(nameLower);

    // 1. QoQ variance checks when prior quarter exists
    if (typeof prevVal === 'number' && prevVal > 0) {
      const deltaPct = ((val - prevVal) / prevVal) * 100;

      if (nameLower.includes('ebitda margin') && val - prevVal <= -5) {
        anomalies.push({
          severity: 'High',
          metricName: kpi.metricName,
          title: 'EBITDA Margin Compression (>5% QoQ Drop)',
          message: `${kpi.metricName} dropped by ${Math.abs(val - prevVal).toFixed(1)} percentage points compared to the prior quarter.`,
          currentValue: val,
          previousValue: prevVal,
          deltaPct: Number(deltaPct.toFixed(1))
        });
      } else if ((nameLower.includes('revenue') || nameLower.includes('arr')) && deltaPct <= -5) {
        anomalies.push({
          severity: 'High',
          metricName: kpi.metricName,
          title: 'Top-Line Revenue / ARR Contraction',
          message: `${kpi.metricName} declined by ${Math.abs(deltaPct).toFixed(1)}% QoQ.`,
          currentValue: val,
          previousValue: prevVal,
          deltaPct: Number(deltaPct.toFixed(1))
        });
      }
    }

    // 2. Absolute institutional threshold checks
    if (nameLower.includes('runway') && val < 6) {
      anomalies.push({
        severity: 'High',
        metricName: kpi.metricName,
        title: 'Critical Cash Runway (< 6 Months)',
        message: `Reported runway is ${val} months, below the 6-month institutional liquidity floor.`,
        currentValue: val
      });
    } else if (nameLower.includes('ebitda margin') && val < 10) {
      anomalies.push({
        severity: 'Medium',
        metricName: kpi.metricName,
        title: 'Low Operating Margin (< 10%)',
        message: `${kpi.metricName} is ${val}%, requiring operational efficiency review before LP signoff.`,
        currentValue: val
      });
    } else if ((nameLower === 'ebitda' || nameLower.includes('net income')) && val < 0) {
      anomalies.push({
        severity: 'Medium',
        metricName: kpi.metricName,
        title: 'Negative Operating Profitability',
        message: `${kpi.metricName} is negative (${val}), flagging burn-rate monitoring.`,
        currentValue: val
      });
    }
  }

  return anomalies;
}

module.exports = { detectAnomalies };
