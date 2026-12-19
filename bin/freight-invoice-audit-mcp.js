#!/usr/bin/env node
'use strict';

const readline = require('readline');
const {
  auditFreightInvoice,
  checkAccessorialOvercharges,
  detectDuplicateFreightBills
} = require('../src/audit');

const SERVER_INFO = {
  name: 'freight-invoice-audit-mcp',
  version: '1.0.0'
};

const TOOLS = [
  {
    name: 'audit_freight_invoice',
    description: 'Audit an FTL or LTL freight invoice against contracted linehaul rate, fuel surcharge cap, and approved accessorials; returns overcharge total, line-item flags, GL split, and dispute notice.',
    inputSchema: {
      type: 'object',
      properties: {
        pro_number: { type: 'string', description: 'Carrier PRO or invoice number' },
        bol_number: { type: 'string', description: 'Bill of Lading (BOL) number' },
        carrier: { type: 'string', description: 'Carrier name or SCAC code' },
        mode: { type: 'string', enum: ['LTL', 'FTL'], default: 'LTL' },
        billed_linehaul: { type: 'number', description: 'Billed linehaul amount in USD' },
        contracted_linehaul: { type: 'number', description: 'Contracted linehaul amount in USD' },
        billed_fuel: { type: 'number', description: 'Billed fuel surcharge in USD' },
        fuel_cap_pct: { type: 'number', description: 'Contract fuel surcharge cap percentage (default 28 for LTL, 24 for FTL)' },
        approved_accessorials: { type: 'array', items: { type: 'string' }, description: 'Pre-approved accessorial codes (e.g. ["LFT"])' },
        accessorials: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              code: { type: 'string', description: 'DET, LFT, RES, LIM, RWG, INS, LAY, TONU' },
              amount: { type: 'number' }
            },
            required: ['code', 'amount']
          }
        }
      },
      required: ['billed_linehaul']
    }
  },
  {
    name: 'check_accessorial_overcharges',
    description: 'Evaluate carrier accessorial charges against shipper policy caps and compute recoverable leakage.',
    inputSchema: {
      type: 'object',
      properties: {
        charges: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              amount: { type: 'number' }
            },
            required: ['code', 'amount']
          }
        },
        approved_codes: { type: 'array', items: { type: 'string' } },
        monthly_invoice_volume: { type: 'number', default: 100 }
      },
      required: ['charges']
    }
  },
  {
    name: 'detect_duplicate_freight_bills',
    description: 'Scan a batch of freight invoices to detect exact or near-duplicate PRO#, BOL#, or carrier+lane+date+amount double-billing.',
    inputSchema: {
      type: 'object',
      properties: {
        invoices: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              pro_number: { type: 'string' },
              bol_number: { type: 'string' },
              carrier: { type: 'string' },
              pickup_date: { type: 'string' },
              origin_zip: { type: 'string' },
              dest_zip: { type: 'string' },
              amount: { type: 'number' }
            },
            required: ['amount']
          }
        },
        amount_tolerance_usd: { type: 'number', default: 5 }
      },
      required: ['invoices']
    }
  }
];

if (process.argv.includes('--self-test')) {
  const r1 = auditFreightInvoice({
    pro_number: 'PRO-992817',
    bol_number: 'BOL-44821',
    carrier: 'XPO',
    mode: 'LTL',
    billed_linehaul: 840,
    contracted_linehaul: 720,
    billed_fuel: 245,
    fuel_cap_pct: 28,
    approved_accessorials: [],
    accessorials: [{ code: 'LFT', amount: 135 }, { code: 'RWG', amount: 180 }]
  });
  const r2 = checkAccessorialOvercharges({
    charges: [{ code: 'DET', amount: 150 }, { code: 'LFT', amount: 120 }],
    approved_codes: ['LFT']
  });
  const r3 = detectDuplicateFreightBills({
    invoices: [
      { pro_number: 'PRO-101', bol_number: 'BOL-55', carrier: 'ODFL', pickup_date: '2026-12-10', origin_zip: '60601', dest_zip: '75201', amount: 1450 },
      { pro_number: 'PRO-101-B', bol_number: 'BOL-55', carrier: '3PL-Broker', pickup_date: '2026-12-10', origin_zip: '60601', dest_zip: '75201', amount: 1450 }
    ]
  });
  if (r1.overcharge_usd <= 0 || r2.total_recoverable_usd <= 0 || r3.duplicates_found !== 1) {
    console.error('SELF_TEST_FAIL', { r1, r2, r3 });
    process.exit(1);
  }
  console.log('SELF_TEST_OK', JSON.stringify({ overcharge: r1.overcharge_usd, acc_rec: r2.total_recoverable_usd, dups: r3.duplicates_found }));
  process.exit(0);
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch (e) {
    return;
  }
  const { id, method, params } = req;
  if (method === 'initialize') {
    return send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO
      }
    });
  }
  if (method === 'notifications/initialized') return;
  if (method === 'tools/list') {
    return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
  }
  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    let out;
    if (name === 'audit_freight_invoice') out = auditFreightInvoice(args);
    else if (name === 'check_accessorial_overcharges') out = checkAccessorialOvercharges(args);
    else if (name === 'detect_duplicate_freight_bills') out = detectDuplicateFreightBills(args);
    else {
      return send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } });
    }
    return send({
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(out, null, 2) }]
      }
    });
  }
  if (id !== undefined) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
});
