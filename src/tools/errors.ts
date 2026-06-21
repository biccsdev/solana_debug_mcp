import { ToolResult, createJsonResult, createErrorResult } from "../utils/types.js";
import { assertIdlWithinLimit, IDL, IDLService } from "../services/idl.js";
import { RPCService } from "../services/rpc.js";
import { z } from "zod";

/**
 * Common Anchor error codes database
 * Reference: https://www.anchor-lang.com/docs/reference/errors
 */
const ANCHOR_ERRORS: Record<number, { name: string; description: string; common_causes: string[]; suggested_fixes: string[] }> = {
  100: {
    name: "InstructionMissing",
    description: "8 byte instruction identifier not provided",
    common_causes: ["Instruction data too short", "Wrong instruction format"],
    suggested_fixes: ["Ensure instruction data includes 8-byte discriminator", "Verify instruction serialization matches Anchor format"],
  },
  101: {
    name: "InstructionFallbackNotFound",
    description: "Fallback functions are expected to have an instruction discriminator",
    common_causes: ["Calling fallback without discriminator", "Missing fallback handler"],
    suggested_fixes: ["Add 8-byte discriminator to fallback instruction", "Implement fallback handler in program"],
  },
  102: {
    name: "InstructionDidNotDeserialize",
    description: "The program could not deserialize the instruction",
    common_causes: ["Mismatched instruction args", "Corrupted transaction data"],
    suggested_fixes: ["Verify instruction args match program interface", "Check transaction serialization"],
  },
  103: {
    name: "InstructionDidNotSerialize",
    description: "The program could not serialize the instruction",
    common_causes: ["Invalid instruction data", "Serialization error in program"],
    suggested_fixes: ["Check instruction data format", "Review program serialization logic"],
  },
  1000: {
    name: "IdlInstructionStub",
    description: "The program was compiled without idl instructions",
    common_causes: ["Program built without IDL feature", "IDL not deployed"],
    suggested_fixes: ["Rebuild program with IDL support", "Deploy IDL to chain"],
  },
  1001: {
    name: "IdlInstructionInvalidProgram",
    description: "The transaction was given an invalid program during the IDL instruction",
    common_causes: ["Wrong program ID in transaction", "Invalid program address"],
    suggested_fixes: ["Verify program ID matches deployed program", "Check program address derivation"],
  },
  2000: {
    name: "ConstraintMut",
    description: "A mut constraint was violated",
    common_causes: ["Account marked as mutable but not writable", "Missing isMut flag"],
    suggested_fixes: ["Add is_mut = true to account constraint", "Ensure account is passed as writable"],
  },
  2001: {
    name: "ConstraintHasOne",
    description: "A has one constraint was violated",
    common_causes: ["Account owner mismatch", "Wrong account passed"],
    suggested_fixes: ["Verify account owner matches expected program", "Check account address derivation"],
  },
  2002: {
    name: "ConstraintSigner",
    description: "A signer constraint was violated",
    common_causes: ["Account marked as signer but not signed", "Missing signature"],
    suggested_fixes: ["Ensure account is signed in transaction", "Add signer flag to account constraint"],
  },
  2003: {
    name: "ConstraintRaw",
    description: "A raw constraint was violated",
    common_causes: ["Custom constraint failed", "Invalid account state"],
    suggested_fixes: ["Review constraint logic in program", "Check account data meets requirements"],
  },
  2004: {
    name: "ConstraintOwner",
    description: "An owner constraint was violated",
    common_causes: ["Account not owned by expected program", "Wrong program ID"],
    suggested_fixes: ["Verify account owner", "Check program ID in constraint"],
  },
  2005: {
    name: "ConstraintRentExempt",
    description: "A rent exempt constraint was violated",
    common_causes: ["Account not rent exempt", "Insufficient lamports"],
    suggested_fixes: ["Transfer enough SOL for rent exemption", "Check minimum balance requirement"],
  },
  2006: {
    name: "ConstraintSeeds",
    description: "A seeds constraint was violated",
    common_causes: ["Wrong seeds for PDA derivation", "Invalid bump"],
    suggested_fixes: ["Verify seeds match PDA derivation", "Check bump value"],
  },
  2007: {
    name: "ConstraintExecutable",
    description: "An executable constraint was violated",
    common_causes: ["Account not executable", "Wrong account type"],
    suggested_fixes: ["Ensure account is executable", "Verify account type"],
  },
  2008: {
    name: "ConstraintState",
    description: "A state constraint was violated",
    common_causes: ["Invalid account state", "State mismatch"],
    suggested_fixes: ["Check account state transitions", "Verify account initialization"],
  },
  2009: {
    name: "ConstraintAssociated",
    description: "An associated constraint was violated",
    common_causes: ["Invalid associated token account", "Wrong mint or owner"],
    suggested_fixes: ["Verify associated token account derivation", "Check mint and owner addresses"],
  },
  2010: {
    name: "ConstraintInit",
    description: "An init constraint was violated",
    common_causes: ["Account already initialized", "Invalid initialization"],
    suggested_fixes: ["Check if account already exists", "Review initialization logic"],
  },
  2011: {
    name: "ConstraintSpace",
    description: "A space constraint was violated",
    common_causes: ["Insufficient account space", "Wrong account size"],
    suggested_fixes: ["Allocate more space during account creation", "Verify account size calculation"],
  },
  2012: {
    name: "ConstraintAccountIsNone",
    description: "A required account for the constraint is None",
    common_causes: ["Missing account in instruction", "Null account reference"],
    suggested_fixes: ["Ensure all required accounts are passed", "Check account references"],
  },
  2500: {
    name: "RequireViolated",
    description: "A require expression was violated",
    common_causes: ["Business logic check failed", "Invalid precondition"],
    suggested_fixes: ["Review require statement logic", "Check input parameters"],
  },
  2501: {
    name: "RequireEqViolated",
    description: "A require_eq expression was violated",
    common_causes: ["Values not equal", "Mismatched expectations"],
    suggested_fixes: ["Verify values match expected equality", "Check calculation logic"],
  },
  2502: {
    name: "RequireKeysEqViolated",
    description: "A require_keys_eq expression was violated",
    common_causes: ["Public keys not equal", "Wrong account passed"],
    suggested_fixes: ["Verify account addresses match", "Check key derivation"],
  },
  2503: {
    name: "RequireNeqViolated",
    description: "A require_neq expression was violated",
    common_causes: ["Values should not be equal", "Unexpected equality"],
    suggested_fixes: ["Ensure values are different", "Review inequality logic"],
  },
  2504: {
    name: "RequireKeysNeqViolated",
    description: "A require_keys_neq expression was violated",
    common_causes: ["Public keys should not be equal", "Duplicate account"],
    suggested_fixes: ["Verify accounts are different", "Check for duplicate accounts"],
  },
  2505: {
    name: "RequireGtViolated",
    description: "A require_gt expression was violated",
    common_causes: ["Value not greater than expected", "Insufficient amount"],
    suggested_fixes: ["Ensure value exceeds threshold", "Check comparison logic"],
  },
  2506: {
    name: "RequireGteViolated",
    description: "A require_gte expression was violated",
    common_causes: ["Value not greater than or equal", "Below minimum"],
    suggested_fixes: ["Ensure value meets minimum", "Verify threshold calculation"],
  },
  3000: {
    name: "AccountDiscriminatorAlreadySet",
    description: "The account discriminator was already set on this account",
    common_causes: ["Account already initialized", "Double initialization"],
    suggested_fixes: ["Check if account exists before initializing", "Review account lifecycle"],
  },
  3001: {
    name: "AccountDiscriminatorNotFound",
    description: "No 8 byte discriminator was found on the account",
    common_causes: ["Account not initialized", "Corrupted account data"],
    suggested_fixes: ["Initialize account first", "Verify account data integrity"],
  },
  3002: {
    name: "AccountDiscriminatorMismatch",
    description: "8 byte discriminator did not match the expected value",
    common_causes: ["Wrong account type", "Account data corruption"],
    suggested_fixes: ["Verify account type matches instruction", "Check account derivation"],
  },
  3003: {
    name: "AccountDidNotDeserialize",
    description: "Failed to deserialize the account",
    common_causes: ["Corrupted account data", "Schema mismatch"],
    suggested_fixes: ["Verify account data format", "Check deserialization logic"],
  },
  3004: {
    name: "AccountDidNotSerialize",
    description: "Failed to serialize the account",
    common_causes: ["Invalid account state", "Serialization error"],
    suggested_fixes: ["Review account state before serialization", "Check serialization logic"],
  },
  3005: {
    name: "AccountNotEnoughKeys",
    description: "Not enough account keys given to the instruction",
    common_causes: ["Missing accounts in instruction", "Wrong account count"],
    suggested_fixes: ["Verify all required accounts are passed", "Check instruction account list"],
  },
  3006: {
    name: "AccountNotMutable",
    description: "The given account is not mutable",
    common_causes: ["Account not marked as mutable", "Read-only account"],
    suggested_fixes: ["Add mut constraint to account", "Pass account as writable"],
  },
  3007: {
    name: "AccountOwnedByWrongProgram",
    description: "The given account is owned by a different program",
    common_causes: ["Wrong program owner", "Account created by different program"],
    suggested_fixes: ["Verify account owner", "Close and recreate account with correct owner"],
  },
  3008: {
    name: "InvalidProgramId",
    description: "The given program id does not match the expected program id",
    common_causes: ["Wrong program ID in transaction", "Invalid CPI call"],
    suggested_fixes: ["Verify program ID matches deployed program", "Check program invocation"],
  },
  3009: {
    name: "InvalidProgramExecutable",
    description: "The given program is not executable",
    common_causes: ["Account not a program", "Wrong account type"],
    suggested_fixes: ["Ensure account is executable program", "Verify program account"],
  },
  3010: {
    name: "AccountNotSigner",
    description: "The given account did not sign",
    common_causes: ["Missing signature", "Account not marked as signer"],
    suggested_fixes: ["Sign transaction with required key", "Add signer constraint"],
  },
  3011: {
    name: "AccountNotSystemOwned",
    description: "The given account is not owned by the system program",
    common_causes: ["Account not system-owned", "Wrong account type"],
    suggested_fixes: ["Use system account", "Verify account owner"],
  },
  3012: {
    name: "AccountNotInitialized",
    description: "The given account has not been initialized",
    common_causes: ["Account not created", "Account data empty"],
    suggested_fixes: ["Initialize account first", "Call init instruction"],
  },
  3013: {
    name: "AccountNotProgramData",
    description: "The given account is not a program data account",
    common_causes: ["Wrong account type", "Not a BPF program data"],
    suggested_fixes: ["Use correct program data account", "Verify account type"],
  },
  3014: {
    name: "AccountNotAssociatedTokenAccount",
    description: "The given account is not an associated token account",
    common_causes: ["Wrong token account", "Invalid derivation"],
    suggested_fixes: ["Use associated token account", "Verify token account derivation"],
  },
  3015: {
    name: "AccountSysvarMismatch",
    description: "The given sysvar account does not match the expected sysvar",
    common_causes: ["Wrong sysvar account", "Invalid sysvar ID"],
    suggested_fixes: ["Use correct sysvar account", "Verify sysvar public key"],
  },
  4100: {
    name: "DeclaredProgramIdMismatch",
    description: "The declared program id does not match the actual program id",
    common_causes: ["Wrong program ID in declare_id!", "Program ID mismatch"],
    suggested_fixes: ["Verify program ID in lib.rs matches deployed address", "Check program keypair"],
  },
  6000: {
    name: "TryIntoIntegerFailure",
    description: "Failed to convert to integer",
    common_causes: ["Overflow in conversion", "Invalid numeric data"],
    suggested_fixes: ["Check for overflow", "Verify numeric bounds"],
  },
};

export const anchorErrorLookupSchema = {
  error_code: z.string().describe("Error code in hex (0x1771) or decimal (6001) format"),
  program_id: z.string().optional().describe("Optional program ID to check for custom errors"),
  idl: z.any().optional().describe("Optional Anchor IDL containing custom errors"),
};

export async function anchorErrorLookup(
  params: z.infer<z.ZodObject<typeof anchorErrorLookupSchema>>,
  deps: { idlService?: { fetchIDL(programId: string): Promise<IDL | null> } } = {}
): Promise<ToolResult> {
  try {
    // Parse error code (hex or decimal)
    let errorCode: number;
    if (params.error_code.startsWith("0x") || params.error_code.startsWith("0X")) {
      errorCode = parseInt(params.error_code, 16);
    } else {
      errorCode = parseInt(params.error_code, 10);
    }

    if (isNaN(errorCode)) {
      return createErrorResult(`Invalid error code format: ${params.error_code}`);
    }

    const idl = await resolveIdl(params.idl, params.program_id, deps.idlService);

    const idlError = idl?.errors?.find?.(
      (error: { code?: number }) => error.code === errorCode
    );
    if (idlError) {
      return createJsonResult({
        error_code: params.error_code,
        error_code_decimal: errorCode,
        error_name: idlError.name,
        description: idlError.msg || "Custom Anchor program error",
        common_causes: ["Custom program error"],
        suggested_fixes: [
          "Check the program source for this custom error",
          "Review transaction logs and account constraints around the failing instruction",
        ],
        program_id: params.program_id || "unknown",
        source: "idl",
      });
    }

    // Look up in database
    const errorInfo = ANCHOR_ERRORS[errorCode];

    if (errorInfo) {
      return createJsonResult({
        error_code: params.error_code,
        error_code_decimal: errorCode,
        error_name: errorInfo.name,
        description: errorInfo.description,
        common_causes: errorInfo.common_causes,
        suggested_fixes: errorInfo.suggested_fixes,
        program_id: params.program_id || "system",
      });
    }

    // Not found in database
    return createJsonResult({
      error_code: params.error_code,
      error_code_decimal: errorCode,
      error_name: "Unknown",
      description: "Error code not found in Anchor error database",
      common_causes: ["Custom program error", "Unknown error type"],
      suggested_fixes: [
        "Check program source code for custom error definitions",
        "Review transaction logs for more context",
        "Verify error code is from Anchor framework",
      ],
      program_id: params.program_id || "unknown",
    });
  } catch (error) {
    return createErrorResult(
      `Failed to lookup error code: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

async function resolveIdl(
  providedIdl?: unknown,
  programId?: string,
  idlService?: { fetchIDL(programId: string): Promise<IDL | null> }
): Promise<IDL | null> {
  if (providedIdl) {
    assertIdlWithinLimit(providedIdl);
    return providedIdl as IDL;
  }

  if (!programId) {
    return null;
  }

  const service = idlService ?? new IDLService(new RPCService().getConnection());
  return service.fetchIDL(programId);
}
