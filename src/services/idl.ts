import { Connection, PublicKey } from "@solana/web3.js";
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";

/**
 * IDL fetching and caching service
 * For MVP, provides basic IDL lookup from chain
 */

export interface IDL {
  version: string;
  name: string;
  instructions: Array<{
    name: string;
    accounts: Array<{
      name: string;
      isMut: boolean;
      isSigner: boolean;
    }>;
    args: Array<{
      name: string;
      type: IDLType;
    }>;
  }>;
  accounts?: Array<{
    name: string;
    type: {
      kind: string;
      fields: Array<{
        name: string;
        type: IDLType;
      }>;
    };
  }>;
  errors?: Array<{
    code: number;
    name: string;
    msg?: string;
  }>;
  types?: Array<{
    name: string;
    type: {
      kind: string;
      fields?: Array<{
        name: string;
        type: IDLType;
      }>;
      variants?: Array<{
        name: string;
        fields?: Array<{
          name: string;
          type: IDLType;
        }>;
      }>;
    };
  }>;
}

export type IDLType =
  | string
  | {
      option?: IDLType;
      vec?: IDLType;
      array?: [IDLType, number];
      defined?: string | { name: string };
    };

// Simple in-memory cache for IDLs
const idlCache = new Map<string, IDL>();
export const MAX_IDL_INPUT_CHARS = 200_000;

export class IDLService {
  private connection: Connection;

  constructor(connection: Connection) {
    this.connection = connection;
  }

  async fetchIDL(programId: string): Promise<IDL | null> {
    // Check cache first
    if (idlCache.has(programId)) {
      return idlCache.get(programId)!;
    }

    try {
      const pubkey = new PublicKey(programId);
      const idlAddress = await anchorIdlAddress(pubkey);

      const idlAccount = await this.connection.getAccountInfo(idlAddress);
      if (!idlAccount) {
        return null;
      }

      const idl = decodeOnchainIdlAccount(idlAccount.data);
      assertIdlWithinLimit(idl);
      idlCache.set(programId, idl);

      return idl;
    } catch (error) {
      console.error(`Failed to fetch IDL for ${programId}:`, error);
      return null;
    }
  }

  decodeAccountData(idl: IDL, accountType: string, data: Buffer): Record<string, unknown> | null {
    if (!idl.accounts) {
      return null;
    }

    const account = idl.accounts.find((acc) => acc.name === accountType);
    if (!account) {
      return null;
    }

    // For MVP, return raw data with account type info
    // Full implementation would decode according to IDL schema
    return {
      accountType: account.name,
      rawLength: data.length,
      note: "Full IDL decoding not implemented in MVP",
    };
  }

  decodeInstructionData(idl: IDL, instructionName: string, data: Buffer): Record<string, unknown> | null {
    const instruction = idl.instructions.find((ix) => ix.name === instructionName);
    if (!instruction) {
      return null;
    }

    // For MVP, return basic info
    return {
      instructionName: instruction.name,
      args: instruction.args,
      rawLength: data.length,
      note: "Full IDL decoding not implemented in MVP",
    };
  }
}

export function decodeAnchorAccount(
  idl: IDL,
  data: Buffer
): { accountType: string; decoded: Record<string, unknown> } | null {
  if (!idl.accounts) {
    return null;
  }

  for (const account of idl.accounts) {
    const discriminator = accountDiscriminator(account.name);
    if (!data.subarray(0, 8).equals(discriminator)) {
      continue;
    }

    if (account.type.kind !== "struct") {
      return {
        accountType: account.name,
        decoded: {
          note: `Unsupported account kind: ${account.type.kind}`,
        },
      };
    }

    let offset = 8;
    const decoded: Record<string, unknown> = {};
    for (const field of account.type.fields) {
      const value = decodeType(field.type, data, offset, idl);
      decoded[field.name] = value.value;
      offset = value.offset;
    }

    return {
      accountType: account.name,
      decoded,
    };
  }

  return null;
}

export function decodeAnchorInstruction(
  idl: IDL,
  data: Buffer
): { name: string; args: Record<string, unknown> } | null {
  for (const instruction of idl.instructions) {
    const discriminator = instructionDiscriminator(instruction.name);
    if (!data.subarray(0, 8).equals(discriminator)) {
      continue;
    }

    let offset = 8;
    const args: Record<string, unknown> = {};
    for (const arg of instruction.args) {
      const value = decodeType(arg.type, data, offset, idl);
      args[arg.name] = value.value;
      offset = value.offset;
    }

    return {
      name: instruction.name,
      args,
    };
  }

  return null;
}

export function assertIdlWithinLimit(idl: unknown): void {
  const size = JSON.stringify(idl).length;
  if (size > MAX_IDL_INPUT_CHARS) {
    throw new Error(`IDL input exceeds ${MAX_IDL_INPUT_CHARS} characters`);
  }
}

function accountDiscriminator(name: string): Buffer {
  return createHash("sha256").update(`account:${name}`).digest().subarray(0, 8);
}

function instructionDiscriminator(name: string): Buffer {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}

async function anchorIdlAddress(programId: PublicKey): Promise<PublicKey> {
  const [base] = PublicKey.findProgramAddressSync([], programId);
  return PublicKey.createWithSeed(base, "anchor:idl", programId);
}

function decodeOnchainIdlAccount(data: Buffer): IDL {
  const idlAccount = data.subarray(8);
  const compressedLength = idlAccount.readUInt32LE(32);
  const compressed = idlAccount.subarray(36, 36 + compressedLength);
  const inflated = inflateSync(compressed);
  return JSON.parse(inflated.toString("utf8")) as IDL;
}

function decodeType(
  type: IDLType,
  data: Buffer,
  offset: number,
  idl: IDL
): { value: unknown; offset: number } {
  if (typeof type !== "string") {
    if ("option" in type && type.option !== undefined) {
      const tag = data.readUInt8(offset);
      if (tag === 0) {
        return { value: null, offset: offset + 1 };
      }
      return decodeType(type.option, data, offset + 1, idl);
    }

    if ("vec" in type && type.vec !== undefined) {
      const length = data.readUInt32LE(offset);
      let currentOffset = offset + 4;
      const values: unknown[] = [];
      for (let i = 0; i < length; i += 1) {
        const decoded = decodeType(type.vec, data, currentOffset, idl);
        values.push(decoded.value);
        currentOffset = decoded.offset;
      }
      return { value: values, offset: currentOffset };
    }

    if ("array" in type && type.array !== undefined) {
      const [arrayType, length] = type.array;
      let currentOffset = offset;
      const values: unknown[] = [];
      for (let i = 0; i < length; i += 1) {
        const decoded = decodeType(arrayType, data, currentOffset, idl);
        values.push(decoded.value);
        currentOffset = decoded.offset;
      }
      return { value: values, offset: currentOffset };
    }

    if ("defined" in type && type.defined !== undefined) {
      const name =
        typeof type.defined === "string" ? type.defined : type.defined.name;
      return decodeDefinedType(name, data, offset, idl);
    }

    return {
      value: `[unsupported type ${JSON.stringify(type)}]`,
      offset,
    };
  }

  if (type === "bool") {
    return {
      value: data.readUInt8(offset) !== 0,
      offset: offset + 1,
    };
  }

  if (type === "u8") {
    return { value: data.readUInt8(offset), offset: offset + 1 };
  }

  if (type === "i8") {
    return { value: data.readInt8(offset), offset: offset + 1 };
  }

  if (type === "u16") {
    return { value: data.readUInt16LE(offset), offset: offset + 2 };
  }

  if (type === "i16") {
    return { value: data.readInt16LE(offset), offset: offset + 2 };
  }

  if (type === "u32") {
    return { value: data.readUInt32LE(offset), offset: offset + 4 };
  }

  if (type === "i32") {
    return { value: data.readInt32LE(offset), offset: offset + 4 };
  }

  if (type === "u64") {
    return { value: data.readBigUInt64LE(offset).toString(), offset: offset + 8 };
  }

  if (type === "i64") {
    return { value: data.readBigInt64LE(offset).toString(), offset: offset + 8 };
  }

  if (type === "string") {
    const length = data.readUInt32LE(offset);
    const start = offset + 4;
    const end = start + length;
    return {
      value: data.subarray(start, end).toString("utf8"),
      offset: end,
    };
  }

  if (type === "bytes") {
    const length = data.readUInt32LE(offset);
    const start = offset + 4;
    const end = start + length;
    return {
      value: data.subarray(start, end).toString("base64"),
      offset: end,
    };
  }

  if (type === "publicKey" || type === "pubkey") {
    return {
      value: new PublicKey(data.subarray(offset, offset + 32)).toBase58(),
      offset: offset + 32,
    };
  }

  return {
    value: `[unsupported type ${type}]`,
    offset,
  };
}

function decodeDefinedType(
  name: string,
  data: Buffer,
  offset: number,
  idl: IDL
): { value: unknown; offset: number } {
  const typeDef = idl.types?.find((type) => type.name === name);
  if (!typeDef) {
    return {
      value: `[unknown defined type ${name}]`,
      offset,
    };
  }

  if (typeDef.type.kind !== "struct" || !typeDef.type.fields) {
    return {
      value: `[unsupported defined kind ${typeDef.type.kind}]`,
      offset,
    };
  }

  let currentOffset = offset;
  const value: Record<string, unknown> = {};
  for (const field of typeDef.type.fields) {
    const decoded = decodeType(field.type, data, currentOffset, idl);
    value[field.name] = decoded.value;
    currentOffset = decoded.offset;
  }

  return {
    value,
    offset: currentOffset,
  };
}
