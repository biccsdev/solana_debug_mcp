import { Connection, PublicKey } from "@solana/web3.js";
import { parseTransaction } from "./transaction.js";

interface RpcConnection {
  simulateTransaction: Connection["simulateTransaction"];
  getAccountInfo: Connection["getAccountInfo"];
}

interface RPCServiceOptions {
  connection?: RpcConnection;
  retries?: number;
  retryDelayMs?: number;
  timeoutMs?: number;
}

export class RPCService {
  private connection: RpcConnection;
  private heliusApiKey: string | undefined;
  private retries: number;
  private retryDelayMs: number;
  private timeoutMs: number;

  constructor(rpcUrl?: string, options: RPCServiceOptions = {}) {
    this.heliusApiKey = process.env.HELIUS_API_KEY;
    this.retries = options.retries ?? 2;
    this.retryDelayMs = options.retryDelayMs ?? 250;
    this.timeoutMs = options.timeoutMs ?? 15_000;
    
    let url: string;
    if (rpcUrl) {
      url = rpcUrl;
    } else if (this.heliusApiKey) {
      // Use Helius RPC if API key provided
      url = `https://mainnet.helius-rpc.com/?api-key=${this.heliusApiKey}`;
    } else {
      url = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
    }
    
    this.connection = options.connection ?? new Connection(url, "confirmed");
  }

  async simulateTransaction(transactionBase64: string) {
    try {
      const parsed = parseTransaction(transactionBase64);
      const result = await this.withRetry("simulateTransaction", () =>
        parsed.type === "legacy"
          ? this.connection.simulateTransaction(parsed.transaction)
          : this.connection.simulateTransaction(parsed.transaction)
      );
      
      return {
        success: result.value.err === null,
        error: result.value.err,
        logs: result.value.logs || [],
        accounts: result.value.accounts,
        unitsConsumed: result.value.unitsConsumed,
        transactionType: parsed.type,
        encoding: parsed.encoding,
      };
    } catch (error) {
      throw new Error(`Simulation failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async getAccountInfo(address: string) {
    const pubkey = new PublicKey(address);
    const info = await this.withRetry("getAccountInfo", () =>
      this.connection.getAccountInfo(pubkey)
    );
    
    if (!info) {
      return null;
    }

    return {
      lamports: info.lamports,
      owner: info.owner.toBase58(),
      executable: info.executable,
      rentEpoch: info.rentEpoch,
      data: info.data,
    };
  }

  async getProgramIdl(programId: string): Promise<any> {
    try {
      const pubkey = new PublicKey(programId);
      // Anchor IDL is stored in a PDA derived from program ID
      const [idlAddress] = PublicKey.findProgramAddressSync(
        [Buffer.from("anchor:idl"), pubkey.toBuffer()],
        pubkey
      );

      const idlAccount = await this.withRetry("getProgramIdl", () =>
        this.connection.getAccountInfo(idlAddress)
      );
      if (!idlAccount) {
        return null;
      }

      // IDL account format: 8 bytes discriminator + IDL data (zstd compressed)
      // For MVP, we'll return raw data and let the caller handle decompression
      return {
        address: idlAddress.toBase58(),
        data: idlAccount.data,
      };
    } catch (error) {
      console.error(`Failed to fetch IDL: ${error}`);
      return null;
    }
  }

  getConnection(): Connection {
    return this.connection as Connection;
  }

  private async withRetry<T>(
    operation: string,
    fn: () => Promise<T>
  ): Promise<T> {
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.retries; attempt += 1) {
      try {
        return await withTimeout(fn(), this.timeoutMs, operation);
      } catch (error) {
        lastError = error;
        if (attempt === this.retries) {
          break;
        }
        await delay(this.retryDelayMs);
      }
    }

    throw lastError;
  }
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  operation: string
): Promise<T> {
  let timeout: ReturnType<typeof setTimeout>;

  return Promise.race([
    promise.finally(() => clearTimeout(timeout)),
    new Promise<T>((_, reject) => {
      timeout = setTimeout(
        () => reject(new Error(`${operation} timed out after ${timeoutMs}ms`)),
        timeoutMs
      );
    }),
  ]);
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }

  return new Promise((resolve) => setTimeout(resolve, ms));
}
