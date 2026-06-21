import { RPCService } from "../services/rpc.js";
import { generateAnalysis } from "../services/analyzer.js";
import { ToolResult, createJsonResult, createErrorResult } from "../utils/types.js";
import { z } from "zod";

interface SimulateRpc {
  simulateTransaction(transaction: string): Promise<{
    success: boolean;
    error: unknown;
    logs: string[];
    unitsConsumed?: number;
    transactionType: string;
    encoding: string;
  }>;
}

export const simulateTransactionSchema = {
  transaction: z.string().describe("Base64 or base58 encoded transaction"),
  rpc_url: z.string().optional().describe("Optional RPC URL (defaults to mainnet)"),
};

export async function simulateTransaction(
  params: z.infer<z.ZodObject<typeof simulateTransactionSchema>>,
  deps: { rpc?: SimulateRpc; maxLogs?: number } = {}
): Promise<ToolResult> {
  try {
    const rpc = deps.rpc ?? new RPCService(params.rpc_url);
    const result = await rpc.simulateTransaction(params.transaction);
    const logView = truncateLogs(result.logs, deps.maxLogs ?? 100);

    if (result.success) {
      const analysis = generateAnalysis(result.logs);
      return createJsonResult({
        success: true,
        error_message: "Transaction simulated successfully",
        transaction_type: result.transactionType,
        encoding: result.encoding,
        logs: logView.logs,
        logs_truncated: logView.truncated,
        units_consumed: result.unitsConsumed,
        analysis,
      });
    } else {
      const analysis = generateAnalysis(result.logs, result.error);
      return createJsonResult({
        success: false,
        error_code: result.error ? String(result.error) : undefined,
        error_message: "Transaction simulation failed",
        transaction_type: result.transactionType,
        encoding: result.encoding,
        logs: logView.logs,
        logs_truncated: logView.truncated,
        analysis,
      });
    }
  } catch (error) {
    return createErrorResult(
      error instanceof Error ? error.message : String(error)
    );
  }
}

function truncateLogs(
  logs: string[],
  maxLogs: number
): {
  logs: string[];
  truncated?: { original_count: number; returned_count: number };
} {
  if (logs.length <= maxLogs) {
    return { logs };
  }

  return {
    logs: logs.slice(0, maxLogs),
    truncated: {
      original_count: logs.length,
      returned_count: maxLogs,
    },
  };
}
