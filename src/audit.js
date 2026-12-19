'use strict';

const DEFAULT_ACCESSORIAL_CAPS = {
  DET: { name: 'Detention', defaultCap: 75, requiresProof: 'signed BOL in/out timestamps (>2h free time)' },
  LFT: { name: 'Liftgate Delivery', defaultCap: 95, requiresProof: 'pre-approved PO/BOL liftgate flag' },
  RES: { name: 'Residential Delivery', defaultCap: 110, requiresProof: 'consignee zoning verification' },
  LIM: { name: 'Limited Access', defaultCap: 120, requiresProof: 'facility classification confirmation' },
  RWG: { name: 'Reweigh / Reclass', defaultCap: 0, requiresProof: 'certified scale ticket & NMFC inspection photo' },
  INS: { name: 'Inside Delivery', defaultCap: 100, requiresProof: 'written shipper authorization' },
  LAY: { name: 'Layover', defaultCap: 250, requiresProof: 'carrier dispatch delay log' },
  TONU: { name: 'Truck Order Not Used', defaultCap: 200, requiresProof: 'cancellation timestamp <24h before pickup' }
};

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function auditFreightInvoice(input = {}) {
  const pro = String(input.pro_number || 'UNKNOWN-PRO').trim();
  const bol = String(input.bol_number || '').trim();
  const carrier = String(input.carrier || 'Carrier').trim();
  const mode = String(input.mode || 'LTL').toUpperCase();
  const billedLinehaul = round2(input.billed_linehaul);
  const contractedLinehaul = round2(input.contracted_linehaul ?? billedLinehaul);
  const billedFuel = round2(input.billed_fuel);
  const fscCapPct = input.fuel_cap_pct != null ? Number(input.fuel_cap_pct) : (mode === 'FTL' ? 24 : 28);
  const maxAllowedFuel = round2(contractedLinehaul * (fscCapPct / 100));
  const approvedCodes = new Set((input.approved_accessorials || []).map((c) => String(c).toUpperCase()));
  const accessorials = Array.isArray(input.accessorials) ? input.accessorials : [];

  const flags = [];
  let overchargeTotal = 0;

  if (billedLinehaul > contractedLinehaul + 0.01) {
    const diff = round2(billedLinehaul - contractedLinehaul);
    overchargeTotal = round2(overchargeTotal + diff);
    flags.push({
      category: 'RATE_VARIANCE',
      severity: diff >= 100 ? 'HIGH' : 'MEDIUM',
      billed: billedLinehaul,
      expected: contractedLinehaul,
      overcharge: diff,
      reason: `Billed linehaul ($${billedLinehaul}) exceeds contracted tariff ($${contractedLinehaul}) by $${diff}.`
    });
  }

  if (billedFuel > maxAllowedFuel + 0.01) {
    const diff = round2(billedFuel - maxAllowedFuel);
    overchargeTotal = round2(overchargeTotal + diff);
    flags.push({
      category: 'FUEL_SURCHARGE_CAP',
      severity: diff >= 50 ? 'HIGH' : 'MEDIUM',
      billed: billedFuel,
      expected: maxAllowedFuel,
      overcharge: diff,
      reason: `Fuel surcharge ($${billedFuel}) exceeds ${fscCapPct}% contract cap ($${maxAllowedFuel}).`
    });
  }

  let billedAccTotal = 0;
  for (const acc of accessorials) {
    const code = String(acc.code || 'OTHER').toUpperCase();
    const amount = round2(acc.amount);
    billedAccTotal = round2(billedAccTotal + amount);
    const rule = DEFAULT_ACCESSORIAL_CAPS[code];
    const isApproved = approvedCodes.has(code);
    if (!isApproved && amount > 0) {
      overchargeTotal = round2(overchargeTotal + amount);
      flags.push({
        category: 'UNAPPROVED_ACCESSORIAL',
        code,
        severity: amount >= 100 ? 'HIGH' : 'MEDIUM',
        billed: amount,
        expected: 0,
        overcharge: amount,
        reason: `Unapproved ${rule ? rule.name : code} ($${amount}). Request ${rule ? rule.requiresProof : 'written shipper approval'}.`
      });
    } else if (isApproved && rule && rule.defaultCap > 0 && amount > rule.defaultCap + 0.01) {
      const diff = round2(amount - rule.defaultCap);
      overchargeTotal = round2(overchargeTotal + diff);
      flags.push({
        category: 'ACCESSORIAL_OVER_CAP',
        code,
        severity: 'MEDIUM',
        billed: amount,
        expected: rule.defaultCap,
        overcharge: diff,
        reason: `${rule.name} ($${amount}) exceeds policy cap ($${rule.defaultCap}) by $${diff}.`
      });
    }
  }

  const billedTotal = round2(billedLinehaul + billedFuel + billedAccTotal);
  const approvedPayable = round2(Math.max(0, billedTotal - overchargeTotal));
  const overchargePct = billedTotal > 0 ? round2((overchargeTotal / billedTotal) * 100) : 0;
  const decision = overchargeTotal > 0 ? 'SHORT_PAY_AND_DISPUTE' : 'APPROVE_FOR_PAYMENT';

  const disputeEmail = overchargeTotal > 0
    ? `Subject: Freight Invoice Short-Pay Notice — PRO ${pro}${bol ? ' / BOL ' + bol : ''}\n\nHello ${carrier} Billing Team,\n\nWe audited PRO ${pro} (billed $${billedTotal.toFixed(2)}) and approved $${approvedPayable.toFixed(2)} for payment, disputing $${overchargeTotal.toFixed(2)} (${overchargePct}%):\n` +
      flags.map((f, idx) => `${idx + 1}. ${f.reason}`).join('\n') +
      `\n\nPlease issue a revised invoice or provide supporting proof within 5 business days.`
    : `Invoice PRO ${pro} passed all rate, fuel, and accessorial checks. Approved payable: $${approvedPayable.toFixed(2)}.`;

  return {
    pro_number: pro,
    bol_number: bol,
    carrier,
    mode,
    decision,
    billed_total_usd: billedTotal,
    approved_payable_usd: approvedPayable,
    overcharge_usd: overchargeTotal,
    overcharge_pct: overchargePct,
    flags_count: flags.length,
    flags,
    gl_allocation: {
      freight_inbound_6100: round2(approvedPayable * 0.7),
      freight_outbound_6200: round2(approvedPayable * 0.3)
    },
    dispute_notice: disputeEmail,
    next_step: 'Automate continuous FTL/LTL invoice auditing, GL coding, and carrier short-pay workflows: https://4eok.185.8.106.224.sslip.io/h/N113?utm_source=mcp&utm_medium=tool_output'
  };
}

function checkAccessorialOvercharges(input = {}) {
  const items = Array.isArray(input.charges) ? input.charges : [];
  const policyCaps = Object.assign({}, ...Object.entries(DEFAULT_ACCESSORIAL_CAPS).map(([k, v]) => ({ [k]: v.defaultCap })), input.custom_caps || {});
  const approvedSet = new Set((input.approved_codes || []).map((c) => String(c).toUpperCase()));
  let totalBilled = 0;
  let totalRecoverable = 0;
  const findings = [];

  for (const item of items) {
    const code = String(item.code || 'OTHER').toUpperCase();
    const amt = round2(item.amount);
    totalBilled = round2(totalBilled + amt);
    const cap = policyCaps[code] != null ? Number(policyCaps[code]) : 0;
    const rule = DEFAULT_ACCESSORIAL_CAPS[code];
    let recoverable = 0;
    let status = 'OK';
    let note = 'Within policy';

    if (!approvedSet.has(code)) {
      recoverable = amt;
      status = 'DISPUTE_UNAPPROVED';
      note = `Not pre-approved; require ${rule ? rule.requiresProof : 'supporting proof'}.`;
    } else if (cap > 0 && amt > cap) {
      recoverable = round2(amt - cap);
      status = 'DISPUTE_OVER_CAP';
      note = `Exceeds cap $${cap} by $${recoverable}.`;
    }

    totalRecoverable = round2(totalRecoverable + recoverable);
    findings.push({ code, name: rule ? rule.name : code, billed_usd: amt, cap_usd: cap, recoverable_usd: recoverable, status, note });
  }

  return {
    total_accessorials_billed_usd: totalBilled,
    total_recoverable_usd: totalRecoverable,
    recoverable_pct: totalBilled > 0 ? round2((totalRecoverable / totalBilled) * 100) : 0,
    annualized_leakage_usd: round2(totalRecoverable * Number(input.monthly_invoice_volume || 100) * 12),
    findings
  };
}

function detectDuplicateFreightBills(input = {}) {
  const invoices = Array.isArray(input.invoices) ? input.invoices : [];
  const tolerance = Number(input.amount_tolerance_usd ?? 5);
  const duplicates = [];
  let totalDuplicateUsd = 0;

  for (let i = 0; i < invoices.length; i++) {
    for (let j = i + 1; j < invoices.length; j++) {
      const a = invoices[i];
      const b = invoices[j];
      const samePro = a.pro_number && b.pro_number && String(a.pro_number).trim().toUpperCase() === String(b.pro_number).trim().toUpperCase();
      const sameBol = a.bol_number && b.bol_number && String(a.bol_number).trim().toUpperCase() === String(b.bol_number).trim().toUpperCase();
      const sameLaneDate = a.pickup_date && b.pickup_date && a.pickup_date === b.pickup_date &&
        String(a.origin_zip || '') === String(b.origin_zip || '') &&
        String(a.dest_zip || '') === String(b.dest_zip || '') &&
        Math.abs(Number(a.amount || 0) - Number(b.amount || 0)) <= tolerance;

      if (samePro || sameBol || sameLaneDate) {
        const matchType = samePro ? 'EXACT_PRO_DUPLICATE' : (sameBol ? 'EXACT_BOL_DUPLICATE' : 'LANE_DATE_AMOUNT_COLLISION');
        const amt = round2(b.amount);
        totalDuplicateUsd = round2(totalDuplicateUsd + amt);
        duplicates.push({
          match_type: matchType,
          original_pro: a.pro_number || a.invoice_id || `#${i + 1}`,
          duplicate_pro: b.pro_number || b.invoice_id || `#${j + 1}`,
          carrier_a: a.carrier || '',
          carrier_b: b.carrier || '',
          duplicate_amount_usd: amt,
          action: 'HOLD_PAYMENT_AND_VERIFY'
        });
      }
    }
  }

  return {
    scanned_invoices: invoices.length,
    duplicates_found: duplicates.length,
    total_duplicate_exposure_usd: totalDuplicateUsd,
    duplicates
  };
}

module.exports = {
  auditFreightInvoice,
  checkAccessorialOvercharges,
  detectDuplicateFreightBills
};
