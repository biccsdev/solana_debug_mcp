import { PublicKey } from "@solana/web3.js";
import { RPCService } from "../services/rpc.js";
import { assertIdlWithinLimit, decodeAnchorAccount, decodeAnchorInstruction, IDL, IDLService } from "../services/idl.js";
import { getDecodedInstructions, parseTransaction } from "../services/transaction.js";
import { ToolResult, createJsonResult, createErrorResult } from "../utils/types.js";
import { z } from "zod";

interface AccountInfoView {
  lamports: number;
  owner: string;
  executable: boolean;
  rentEpoch?: number | bigint;
  data: Buffer;
}

interface AccountRpc {
  getAccountInfo(address: string): Promise<AccountInfoView | null>;
  getConnection?: () => any;
}

interface IdlServiceView {
  fetchIDL(programId: string): Promise<IDL | null>;
}

export const decodeAccountSchema = {
  address: z.string().describe("Account address to decode"),
  program_id: z.string().describe("Program ID that owns the account"),
  idl: z.any().optional().describe("Optional IDL object (if not provided, will attempt to fetch from chain)"),
};

export async function decodeAccount(
  params: z.infer<z.ZodObject<typeof decodeAccountSchema>>,
  deps: { rpc?: AccountRpc; idlService?: IdlServiceView } = {}
): Promise<ToolResult> {
  try {
    const rpc = deps.rpc ?? new RPCService();
    if (params.idl) {
      assertIdlWithinLimit(params.idl);
    }
    const expectedOwner = new PublicKey(params.program_id).toBase58();
    const accountInfo = await rpc.getAccountInfo(params.address);

    if (!accountInfo) {
      return createErrorResult(`Account not found: ${params.address}`);
    }

    const ownerMatches = accountInfo.owner === expectedOwner;

    const idl = await resolveIdl(params.idl, expectedOwner, deps.idlService, rpc);
    const decodedAccount = idl
      ? decodeAnchorAccount(idl, accountInfo.data)
      : null;

    const result = {
      address: params.address,
      program_id: expectedOwner,
      owner_matches_program_id: ownerMatches,
      owner_mismatch: ownerMatches
        ? undefined
        : {
            expected: expectedOwner,
            actual: accountInfo.owner,
          },
      account_type: decodedAccount?.accountType ?? "unknown",
      decoded: decodedAccount?.decoded,
      data: {
        lamports: accountInfo.lamports,
        sol_balance: accountInfo.lamports / 1e9,
        owner: accountInfo.owner,
        executable: accountInfo.executable,
        data_length: accountInfo.data.length,
        note: decodedAccount
          ? "Decoded using caller-provided IDL. Raw account metadata included."
          : "Full IDL decoding requires a matching IDL. Raw account metadata included.",
      },
    };

    return createJsonResult(result);
  } catch (error) {
    return createErrorResult(
      error instanceof Error ? error.message : String(error)
    );
  }
}

export const decodeInstructionSchema = {
  transaction: z.string().describe("Base64 or base58 encoded transaction"),
  instruction_index: z.number().optional().describe("Specific instruction index to decode (all if omitted)"),
  idl: z.any().optional().describe("Optional Anchor IDL for instruction argument decoding"),
  program_id: z.string().optional().describe("Optional program ID used to fetch an on-chain IDL"),
};

export async function decodeInstruction(
  params: z.infer<z.ZodObject<typeof decodeInstructionSchema>>,
  deps: { idlService?: IdlServiceView } = {}
): Promise<ToolResult> {
  try {
    const parsed = parseTransaction(params.transaction);
    const instructions = getDecodedInstructions(parsed);
    const idl = await resolveIdl(params.idl, params.program_id, deps.idlService);
    if (idl) {
      for (const instruction of instructions) {
        const decoded = decodeAnchorInstruction(
          idl,
          Buffer.from(instruction.data, "base64")
        );
        if (decoded) {
          Object.assign(instruction, { decoded });
        }
      }
    }

    if (params.instruction_index !== undefined) {
      if (params.instruction_index < 0 || params.instruction_index >= instructions.length) {
        return createErrorResult(
          `Instruction index ${params.instruction_index} out of range (0-${instructions.length - 1})`
        );
      }

      return createJsonResult({
        transaction_type: parsed.type,
        encoding: parsed.encoding,
        instruction: instructions[params.instruction_index],
      });
    }

    return createJsonResult({
      transaction_type: parsed.type,
      encoding: parsed.encoding,
      instructions,
    });
  } catch (error) {
    return createErrorResult(
      error instanceof Error ? error.message : String(error)
    );
  }
}

async function resolveIdl(
  providedIdl: unknown,
  programId?: string,
  idlService?: IdlServiceView,
  rpc?: AccountRpc
): Promise<IDL | null> {
  if (providedIdl) {
    assertIdlWithinLimit(providedIdl);
    return providedIdl as IDL;
  }

  if (!programId) {
    return null;
  }

  const service =
    idlService ??
    (rpc?.getConnection ? new IDLService(rpc.getConnection()) : null);
  if (!service) {
    return null;
  }

  return service.fetchIDL(programId);
}
