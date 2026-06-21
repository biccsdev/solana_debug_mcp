import {
  PublicKey,
  Transaction,
  TransactionInstruction,
  VersionedTransaction,
} from "@solana/web3.js";
import bs58 from "bs58";

const MAX_TRANSACTION_INPUT_CHARS = 200_000;

export type ParsedSolanaTransaction =
  | {
      type: "legacy";
      encoding: "base64" | "base58";
      transaction: Transaction;
    }
  | {
      type: "versioned";
      encoding: "base64" | "base58";
      transaction: VersionedTransaction;
    };

export interface DecodedInstructionView {
  index: number;
  program_id: string;
  accounts: Array<{
    pubkey: string;
    isSigner: boolean;
    isWritable: boolean;
  }>;
  data: string;
  data_length: number;
}

function decodeBase64(input: string): Buffer | null {
  try {
    const normalized = input.trim();
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)) {
      return null;
    }
    const buffer = Buffer.from(normalized, "base64");
    return buffer.length > 0 ? buffer : null;
  } catch {
    return null;
  }
}

function decodeBase58(input: string): Buffer | null {
  try {
    return Buffer.from(bs58.decode(input.trim()));
  } catch {
    return null;
  }
}

function deserializeTransaction(
  bytes: Buffer,
  encoding: "base64" | "base58"
): ParsedSolanaTransaction | null {
  try {
    return {
      type: "legacy",
      encoding,
      transaction: Transaction.from(bytes),
    };
  } catch {
    try {
      return {
        type: "versioned",
        encoding,
        transaction: VersionedTransaction.deserialize(bytes),
      };
    } catch {
      return null;
    }
  }
}

export function parseTransaction(input: string): ParsedSolanaTransaction {
  if (input.length > MAX_TRANSACTION_INPUT_CHARS) {
    throw new Error(
      `Transaction input exceeds ${MAX_TRANSACTION_INPUT_CHARS} characters`
    );
  }

  const base64Bytes = decodeBase64(input);
  if (base64Bytes) {
    const parsed = deserializeTransaction(base64Bytes, "base64");
    if (parsed) {
      return parsed;
    }
  }

  const base58Bytes = decodeBase58(input);
  if (base58Bytes) {
    const parsed = deserializeTransaction(base58Bytes, "base58");
    if (parsed) {
      return parsed;
    }
  }

  throw new Error(
    "Unable to parse transaction. Provide a base64 or base58 serialized legacy or versioned Solana transaction."
  );
}

export function getTransactionForSimulation(
  parsed: ParsedSolanaTransaction
): Transaction | VersionedTransaction {
  return parsed.transaction;
}

export function getDecodedInstructions(
  parsed: ParsedSolanaTransaction
): DecodedInstructionView[] {
  if (parsed.type === "legacy") {
    return parsed.transaction.instructions.map((instruction, index) =>
      decodeLegacyInstruction(instruction, index)
    );
  }

  return parsed.transaction.message.compiledInstructions.map(
    (instruction, index) => {
      const accountKeys = parsed.transaction.message.staticAccountKeys;
      const programId = accountKeys[instruction.programIdIndex];

      if (!programId) {
        throw new Error(
          `Instruction ${index} references missing program id index ${instruction.programIdIndex}`
        );
      }

      return {
        index,
        program_id: programId.toBase58(),
        accounts: instruction.accountKeyIndexes.map((accountIndex) => {
          const pubkey = accountKeys[accountIndex];
          return {
            pubkey: pubkey ? pubkey.toBase58() : `unresolved:${accountIndex}`,
            isSigner: isVersionedSigner(parsed.transaction, pubkey),
            isWritable: isVersionedWritable(parsed.transaction, pubkey),
          };
        }),
        data: Buffer.from(instruction.data).toString("base64"),
        data_length: instruction.data.length,
      };
    }
  );
}

function decodeLegacyInstruction(
  instruction: TransactionInstruction,
  index: number
): DecodedInstructionView {
  return {
    index,
    program_id: instruction.programId.toBase58(),
    accounts: instruction.keys.map((key) => ({
      pubkey: key.pubkey.toBase58(),
      isSigner: key.isSigner,
      isWritable: key.isWritable,
    })),
    data: instruction.data.toString("base64"),
    data_length: instruction.data.length,
  };
}

function isVersionedSigner(
  transaction: VersionedTransaction,
  pubkey: PublicKey | undefined
): boolean {
  if (!pubkey) {
    return false;
  }

  return transaction.message.staticAccountKeys
    .slice(0, transaction.message.header.numRequiredSignatures)
    .some((signer) => signer.equals(pubkey));
}

function isVersionedWritable(
  transaction: VersionedTransaction,
  pubkey: PublicKey | undefined
): boolean {
  if (!pubkey) {
    return false;
  }

  const accountIndex = transaction.message.staticAccountKeys.findIndex((key) =>
    key.equals(pubkey)
  );

  if (accountIndex < 0) {
    return false;
  }

  return transaction.message.isAccountWritable(accountIndex);
}
