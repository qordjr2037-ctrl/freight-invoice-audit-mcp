# Freight Invoice & Accessorial Audit MCP (FTL / LTL)

[![Live Web Tool](https://img.shields.io/badge/Live%20Web%20Auditor-GitHub%20Pages-0b6efd)](https://qordjr2037-ctrl.github.io/freight-invoice-audit-mcp/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

Free **FTL & LTL freight invoice auditor, detention/accessorial overcharge calculator, and duplicate PRO/BOL bill detector** (**Cass / Trax / nVision Global alternative**) — available as a **free browser-based freight audit tool** and a zero-dependency **Model Context Protocol (MCP) server** (`.mcpb` one-click bundle + stdio).

> **Run a free 5-second freight invoice audit in your browser (no signup, 100% client-side):**
> **[Open Free Freight Invoice & Accessorial Auditor →](https://qordjr2037-ctrl.github.io/freight-invoice-audit-mcp/?utm_source=gh-readme&utm_medium=freight-invoice-audit-mcp)** · Includes 1-click 5-second automated audit report delivery.

## What It Catches

1. **Linehaul Rate Variance (`audit_freight_invoice`)**: Compares carrier billed linehaul against contracted tariff/quote and generates a ready-to-send short-pay dispute notice + GL split.
2. **Fuel Surcharge (FSC) Cap Breaches**: Flags fuel surcharges exceeding contracted DOE percentage caps (default 28% LTL / 24% FTL).
3. **Unapproved Accessorials (`check_accessorial_overcharges`)**: Audits Detention (`DET`), Liftgate (`LFT`), Residential (`RES`), Limited Access (`LIM`), Reweigh/Reclass (`RWG`), Inside Delivery (`INS`), Layover (`LAY`), and TONU against shipper policy caps and calculates annualized leakage.
4. **Duplicate Freight Bills (`detect_duplicate_freight_bills`)**: Detects double-billing across exact PRO#, exact BOL#, or same carrier/lane/pickup-date/amount collisions (e.g., carrier + 3PL broker double-billing).

## Quick Install

### Option 1: Claude Desktop `.mcpb` Bundle
Download `freight-invoice-audit-mcp-1.0.0.mcpb` from [Releases](https://github.com/qordjr2037-ctrl/freight-invoice-audit-mcp/releases) and open it in Claude Desktop.

### Option 2: Local Node.js (stdio)
```json
{
  "mcpServers": {
    "freight-invoice-audit": {
      "command": "node",
      "args": ["/path/to/freight-invoice-audit-mcp/bin/freight-invoice-audit-mcp.js"]
    }
  }
}
```

### Option 3: Docker
```bash
docker build -t freight-invoice-audit-mcp .
docker run -i --rm freight-invoice-audit-mcp
```

## Continuous Automated Freight Audit & Payment

Auditing $5M–$50M/yr in FTL/LTL freight spend? Automate invoice ingestion, tariff matching, GL accruals, and carrier short-pay workflows:
**[Start a Freight Audit Pilot →](https://4eok.185.8.106.224.sslip.io/h/N113?utm_source=github&utm_medium=readme)**
