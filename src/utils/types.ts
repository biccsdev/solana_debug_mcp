import { Connection, PublicKey } from "@solana/web3.js";

export interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
  [key: string]: unknown;
}

export interface SimulateResult {
  success: boolean;
  error_code?: string;
  error_message: string;
  logs: string[];
  analysis: string;
}

export interface DecodedAccount {
  account_type: string;
  data: Record<string, unknown> | string;
  lamports: number;
  owner: string;
}

export interface DecodedInstruction {
  program_id: string;
  accounts: string[];
  data: Record<string, unknown> | string;
  description: string;
}

export interface AnchorError {
  error_name: string;
  description: string;
  common_causes: string[];
  suggested_fixes: string[];
}

export interface PDAVerifyResult {
  address: string;
  bump: number;
  exists: boolean;
  account_data?: Record<string, unknown> | string;
}

export function createResult(text: string): ToolResult {
  return {
    content: [{ type: "text", text }],
  };
}

export function createJsonResult(data: unknown): ToolResult {
  return createResult(JSON.stringify({ ok: true, data }, null, 2));
}

export function createErrorResult(error: string): ToolResult {
  return createResult(JSON.stringify({ ok: false, error }, null, 2));
}

export function publicKeyFromString(str: string): PublicKey {
  return new PublicKey(str);
}

export function getConnection(rpcUrl?: string): Connection {
  const url = rpcUrl || process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
  return new Connection(url, "confirmed");
}
