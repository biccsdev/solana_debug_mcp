import { PublicKey } from "@solana/web3.js";
import { RPCService } from "../services/rpc.js";
import { ToolResult, createJsonResult, createErrorResult } from "../utils/types.js";
import { z } from "zod";

interface AccountInfoView {
  lamports: number;
  owner: string;
  data: Buffer;
}

interface AccountRpc {
  getAccountInfo(address: string): Promise<AccountInfoView | null>;
}

const pdaSeedSchema = z.union([
  z.string(),
  z.object({
    type: z.enum(["utf8", "pubkey", "hex", "base64"]),
    value: z.string(),
  }),
]);

export const pdaVerifySchema = {
  program_id: z.string().describe("Program ID for PDA derivation"),
  seeds: z.array(pdaSeedSchema).describe("Array of typed seeds for PDA derivation"),
};

export async function pdaVerify(
  params: z.infer<z.ZodObject<typeof pdaVerifySchema>>,
  deps: { rpc?: AccountRpc } = {}
): Promise<ToolResult> {
  try {
    const programId = new PublicKey(params.program_id);
    
    const seedBuffers = params.seeds.map(seedToBuffer);

    // Derive PDA
    const [pdaAddress, bump] = PublicKey.findProgramAddressSync(seedBuffers, programId);

    // Check if account exists
    const rpc = deps.rpc ?? new RPCService();
    const accountInfo = await rpc.getAccountInfo(pdaAddress.toBase58());

    const result = {
      address: pdaAddress.toBase58(),
      bump: bump,
      exists: accountInfo !== null,
      program_id: params.program_id,
      seeds: params.seeds,
    };

    if (accountInfo) {
      Object.assign(result, {
        account_data: {
          lamports: accountInfo.lamports,
          owner: accountInfo.owner,
          data_length: accountInfo.data.length,
        },
      });
    }

    return createJsonResult(result);
  } catch (error) {
    return createErrorResult(
      error instanceof Error ? error.message : String(error)
    );
  }
}

function seedToBuffer(seed: z.infer<typeof pdaSeedSchema>): Buffer {
  if (typeof seed === "string") {
    return Buffer.from(seed);
  }

  if (seed.type === "utf8") {
    return Buffer.from(seed.value);
  }

  if (seed.type === "pubkey") {
    return new PublicKey(seed.value).toBuffer();
  }

  if (seed.type === "hex") {
    return Buffer.from(seed.value, "hex");
  }

  return Buffer.from(seed.value, "base64");
}
