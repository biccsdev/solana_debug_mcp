/**
 * Solana transaction log analyzer
 * Parses logs and identifies error patterns
 */

export interface LogAnalysis {
  failedInstruction?: number;
  errorCode?: string;
  errorType?: string;
  details: string[];
}

/**
 * Common Anchor error patterns
 */
const ERROR_PATTERNS: Array<{ pattern: RegExp; extract: (match: RegExpMatchArray) => { errorCode?: string; programId?: string; account?: string; details?: string; type: string } }> = [
  {
    pattern: /Program (\w+) failed: custom program error: (0x[0-9a-fA-F]+)/i,
    extract: (match: RegExpMatchArray) => ({
      programId: match[1],
      errorCode: match[2],
      type: "custom",
    }),
  },
  {
    pattern: /Program failed to complete: (.+)/i,
    extract: (match: RegExpMatchArray) => ({
      details: match[1],
      type: "runtime",
    }),
  },
  {
    pattern: /insufficient funds for rent, account: (\w+)/i,
    extract: (match: RegExpMatchArray) => ({
      account: match[1],
      type: "rent",
    }),
  },
  {
    pattern: /missing required signature for account: (\w+)/i,
    extract: (match: RegExpMatchArray) => ({
      account: match[1],
      type: "signature",
    }),
  },
];

export function analyzeLogs(logs: string[]): LogAnalysis {
  const analysis: LogAnalysis = {
    details: [],
  };

  const instructionLogsBeforeFailure = [];
  for (const log of logs) {
    if (/Program log: Instruction:/i.test(log)) {
      instructionLogsBeforeFailure.push(log);
    }

    const failedInstructionMatch = log.match(/InstructionError\((\d+),/i);
    if (failedInstructionMatch) {
      analysis.failedInstruction = Number(failedInstructionMatch[1]);
    }

    if (/failed:/i.test(log) && analysis.failedInstruction === undefined) {
      analysis.failedInstruction = Math.max(0, instructionLogsBeforeFailure.length - 1);
    }
  }

  // Extract error codes
  for (const log of logs) {
    for (const pattern of ERROR_PATTERNS) {
      const match = log.match(pattern.pattern);
      if (match) {
        const extracted = pattern.extract(match);
        if (extracted.errorCode) {
          analysis.errorCode = extracted.errorCode;
        }
        if (extracted.type) {
          analysis.errorType = extracted.type;
        }
        analysis.details.push(`[${extracted.type}] ${log}`);
      }
    }
  }

  // If no specific error found, look for common issues
  if (!analysis.errorCode && !analysis.errorType) {
    if (logs.some((l) => /insufficient funds/i.test(l))) {
      analysis.details.push("Transaction failed: insufficient funds");
      analysis.errorType = "funds";
    } else if (logs.some((l) => /account not initialized/i.test(l))) {
      analysis.details.push("Transaction failed: account not initialized");
      analysis.errorType = "account";
    } else if (logs.some((l) => /wrong program owner/i.test(l))) {
      analysis.details.push("Transaction failed: wrong program owner");
      analysis.errorType = "owner";
    }
  }

  return analysis;
}

export function generateAnalysis(logs: string[], _error?: unknown): string {
  const analysis = analyzeLogs(logs);
  const lines: string[] = [];

  if (analysis.failedInstruction !== undefined) {
    lines.push(`❌ Transaction failed at instruction #${analysis.failedInstruction}`);
  }

  if (analysis.errorCode) {
    lines.push(`Error code: ${analysis.errorCode}`);
    // Convert hex to decimal for Anchor lookup
    const decimal = parseInt(analysis.errorCode, 16);
    lines.push(`Use anchor_error_lookup with code "${decimal}" for detailed explanation`);
  }

  if (analysis.errorType === "signature") {
    lines.push("🔑 Missing signature: One or more required signers are missing");
  } else if (analysis.errorType === "rent") {
    lines.push("💰 Rent exemption: Account doesn't have enough SOL for rent");
  } else if (analysis.errorType === "funds") {
    lines.push("💸 Insufficient funds: Not enough SOL to complete transaction");
  }

  if (analysis.details.length > 0) {
    lines.push("\nDetailed logs:");
    analysis.details.slice(0, 5).forEach((d) => lines.push(`  ${d}`));
  }

  if (logs.length > 0) {
    lines.push(`\nFull log output (${logs.length} lines):`);
    logs.slice(0, 10).forEach((l) => lines.push(`  ${l}`));
    if (logs.length > 10) {
      lines.push(`  ... and ${logs.length - 10} more lines`);
    }
  }

  return lines.length > 0 ? lines.join("\n") : "Transaction simulated successfully";
}
