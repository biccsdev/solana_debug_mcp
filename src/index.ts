#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { simulateTransaction, simulateTransactionSchema } from "./tools/simulate.js";
import { decodeAccount, decodeAccountSchema, decodeInstruction, decodeInstructionSchema } from "./tools/decode.js";
import { anchorErrorLookup, anchorErrorLookupSchema } from "./tools/errors.js";
import { pdaVerify, pdaVerifySchema } from "./tools/pda.js";

if (existsSync(".env")) {
  loadEnvFile(".env");
}

const server = new McpServer({
  name: "solana-debug",
  version: "0.1.0",
});

// Tool: simulate_transaction
server.tool(
  "simulate_transaction",
  "Simulate a Solana transaction and return detailed error analysis",
  simulateTransactionSchema,
  async (params) => {
    return simulateTransaction(params);
  }
);

// Tool: decode_account
server.tool(
  "decode_account",
  "Decode Solana account data using program IDL",
  decodeAccountSchema,
  async (params) => {
    return decodeAccount(params);
  }
);

// Tool: decode_instruction
server.tool(
  "decode_instruction",
  "Decode transaction instructions into readable format",
  decodeInstructionSchema,
  async (params) => {
    return decodeInstruction(params);
  }
);

// Tool: anchor_error_lookup
server.tool(
  "anchor_error_lookup",
  "Look up Anchor error codes and get fix suggestions",
  anchorErrorLookupSchema,
  async (params) => {
    return anchorErrorLookup(params);
  }
);

// Tool: pda_verify
server.tool(
  "pda_verify",
  "Derive and verify Program Derived Addresses (PDAs)",
  pdaVerifySchema,
  async (params) => {
    return pdaVerify(params);
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Solana Debug MCP server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
