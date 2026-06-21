import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
import {
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { anchorErrorLookup } from "../dist/tools/errors.js";
import { decodeAccount, decodeInstruction } from "../dist/tools/decode.js";
import { IDLService } from "../dist/services/idl.js";

function readJson(result) {
  return JSON.parse(result.content[0].text);
}

function accountDiscriminator(name) {
  return createHash("sha256").update(`account:${name}`).digest().subarray(0, 8);
}

function instructionDiscriminator(name) {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}

async function idlAddress(programId) {
  const [base] = PublicKey.findProgramAddressSync([], programId);
  return PublicKey.createWithSeed(base, "anchor:idl", programId);
}

function encodeIdlAccount(idl, authority = PublicKey.unique()) {
  const inflated = Buffer.from(JSON.stringify(idl));
  const compressed = deflateSync(inflated);
  const length = Buffer.alloc(4);
  length.writeUInt32LE(compressed.length, 0);

  return Buffer.concat([
    Buffer.alloc(8),
    authority.toBuffer(),
    length,
    compressed,
  ]);
}

test("anchorErrorLookup resolves custom errors from caller-provided IDL", async () => {
  const idl = {
    version: "0.1.0",
    name: "fixture_program",
    instructions: [],
    errors: [
      {
        code: 6001,
        name: "Unauthorized",
        msg: "The signer is not authorized",
      },
    ],
  };

  const body = readJson(
    await anchorErrorLookup({
      error_code: "6001",
      program_id: PublicKey.unique().toBase58(),
      idl,
    })
  );

  assert.equal(body.ok, true);
  assert.equal(body.data.source, "idl");
  assert.equal(body.data.error_name, "Unauthorized");
  assert.equal(body.data.description, "The signer is not authorized");
});

test("decodeAccount decodes primitive Anchor account fields from caller-provided IDL", async () => {
  const programId = PublicKey.unique();
  const account = PublicKey.unique();
  const idl = {
    version: "0.1.0",
    name: "fixture_program",
    instructions: [],
    accounts: [
      {
        name: "Counter",
        type: {
          kind: "struct",
          fields: [
            { name: "count", type: "u64" },
            { name: "enabled", type: "bool" },
            { name: "authority", type: "publicKey" },
          ],
        },
      },
    ],
  };
  const authority = PublicKey.unique();
  const data = Buffer.concat([
    accountDiscriminator("Counter"),
    Buffer.from([42, 0, 0, 0, 0, 0, 0, 0]),
    Buffer.from([1]),
    authority.toBuffer(),
  ]);
  const rpc = {
    async getAccountInfo(address) {
      assert.equal(address, account.toBase58());
      return {
        lamports: 1_000_000_000,
        owner: programId.toBase58(),
        executable: false,
        rentEpoch: 0,
        data,
      };
    },
  };

  const body = readJson(
    await decodeAccount(
      {
        address: account.toBase58(),
        program_id: programId.toBase58(),
        idl,
      },
      { rpc }
    )
  );

  assert.equal(body.ok, true);
  assert.equal(body.data.account_type, "Counter");
  assert.deepEqual(body.data.decoded, {
    count: "42",
    enabled: true,
    authority: authority.toBase58(),
  });
});

test("decodeInstruction decodes primitive Anchor instruction args from caller-provided IDL", async () => {
  const programId = PublicKey.unique();
  const payer = PublicKey.unique();
  const authority = PublicKey.unique();
  const idl = {
    version: "0.1.0",
    name: "fixture_program",
    instructions: [
      {
        name: "setCount",
        accounts: [],
        args: [
          { name: "count", type: "u64" },
          { name: "enabled", type: "bool" },
          { name: "authority", type: "publicKey" },
        ],
      },
    ],
  };
  const data = Buffer.concat([
    instructionDiscriminator("setCount"),
    Buffer.from([9, 0, 0, 0, 0, 0, 0, 0]),
    Buffer.from([1]),
    authority.toBuffer(),
  ]);
  const transaction = new Transaction({
    feePayer: payer,
    recentBlockhash: "11111111111111111111111111111111",
  }).add(
    new TransactionInstruction({
      programId,
      keys: [],
      data,
    })
  );
  const serialized = transaction.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });

  const body = readJson(
    await decodeInstruction({
      transaction: serialized.toString("base64"),
      instruction_index: 0,
      idl,
    })
  );

  assert.equal(body.ok, true);
  assert.equal(body.data.instruction.decoded.name, "setCount");
  assert.deepEqual(body.data.instruction.decoded.args, {
    count: "9",
    enabled: true,
    authority: authority.toBase58(),
  });
});

test("tools reject oversized caller-provided IDLs", async () => {
  const oversizedIdl = {
    version: "0.1.0",
    name: "x".repeat(250_000),
    instructions: [],
  };

  const body = readJson(
    await anchorErrorLookup({
      error_code: "6001",
      idl: oversizedIdl,
    })
  );

  assert.equal(body.ok, false);
  assert.match(body.error, /IDL input exceeds/);
});

test("IDLService fetches and inflates on-chain Anchor IDL accounts", async () => {
  const programId = PublicKey.unique();
  const idl = {
    version: "0.1.0",
    name: "onchain_fixture",
    instructions: [{ name: "initialize", accounts: [], args: [] }],
  };
  const expectedAddress = await idlAddress(programId);
  const connection = {
    async getAccountInfo(address) {
      assert.equal(address.toBase58(), expectedAddress.toBase58());
      return {
        data: encodeIdlAccount(idl),
      };
    },
  };

  const service = new IDLService(connection);
  const fetched = await service.fetchIDL(programId.toBase58());

  assert.deepEqual(fetched, idl);
});

test("decodeAccount decodes complex IDL field types", async () => {
  const programId = PublicKey.unique();
  const account = PublicKey.unique();
  const nestedKey = PublicKey.unique();
  const idl = {
    version: "0.1.0",
    name: "complex_fixture",
    instructions: [],
    accounts: [
      {
        name: "Complex",
        type: {
          kind: "struct",
          fields: [
            { name: "label", type: "string" },
            { name: "maybeCount", type: { option: "u16" } },
            { name: "scores", type: { vec: "u16" } },
            { name: "flags", type: { array: ["bool", 3] } },
            { name: "nested", type: { defined: { name: "Nested" } } },
          ],
        },
      },
    ],
    types: [
      {
        name: "Nested",
        type: {
          kind: "struct",
          fields: [
            { name: "key", type: "publicKey" },
            { name: "amount", type: "u32" },
          ],
        },
      },
    ],
  };
  const label = Buffer.from("hello");
  const labelLen = Buffer.alloc(4);
  labelLen.writeUInt32LE(label.length, 0);
  const scoresLen = Buffer.alloc(4);
  scoresLen.writeUInt32LE(2, 0);
  const maybeCount = Buffer.alloc(3);
  maybeCount.writeUInt8(1, 0);
  maybeCount.writeUInt16LE(513, 1);
  const scoreA = Buffer.alloc(2);
  scoreA.writeUInt16LE(7, 0);
  const scoreB = Buffer.alloc(2);
  scoreB.writeUInt16LE(11, 0);
  const amount = Buffer.alloc(4);
  amount.writeUInt32LE(99, 0);
  const data = Buffer.concat([
    accountDiscriminator("Complex"),
    labelLen,
    label,
    maybeCount,
    scoresLen,
    scoreA,
    scoreB,
    Buffer.from([1, 0, 1]),
    nestedKey.toBuffer(),
    amount,
  ]);
  const rpc = {
    async getAccountInfo() {
      return {
        lamports: 1,
        owner: programId.toBase58(),
        executable: false,
        rentEpoch: 0,
        data,
      };
    },
  };

  const body = readJson(
    await decodeAccount(
      {
        address: account.toBase58(),
        program_id: programId.toBase58(),
        idl,
      },
      { rpc }
    )
  );

  assert.equal(body.ok, true);
  assert.deepEqual(body.data.decoded, {
    label: "hello",
    maybeCount: 513,
    scores: [7, 11],
    flags: [true, false, true],
    nested: {
      key: nestedKey.toBase58(),
      amount: 99,
    },
  });
});

test("decodeAccount fetches on-chain IDL when caller does not provide one", async () => {
  const programId = PublicKey.unique();
  const account = PublicKey.unique();
  const idl = {
    version: "0.1.0",
    name: "fetched_fixture",
    instructions: [],
    accounts: [
      {
        name: "Fetched",
        type: {
          kind: "struct",
          fields: [{ name: "value", type: "u8" }],
        },
      },
    ],
  };
  const data = Buffer.concat([accountDiscriminator("Fetched"), Buffer.from([77])]);
  const rpc = {
    async getAccountInfo() {
      return {
        lamports: 1,
        owner: programId.toBase58(),
        executable: false,
        rentEpoch: 0,
        data,
      };
    },
  };
  const idlService = {
    async fetchIDL(programIdText) {
      assert.equal(programIdText, programId.toBase58());
      return idl;
    },
  };

  const body = readJson(
    await decodeAccount(
      {
        address: account.toBase58(),
        program_id: programId.toBase58(),
      },
      { rpc, idlService }
    )
  );

  assert.equal(body.ok, true);
  assert.equal(body.data.account_type, "Fetched");
  assert.deepEqual(body.data.decoded, { value: 77 });
});

test("decodeInstruction fetches on-chain IDL by program_id", async () => {
  const programId = PublicKey.unique();
  const payer = PublicKey.unique();
  const idl = {
    version: "0.1.0",
    name: "fetched_instruction_fixture",
    instructions: [
      {
        name: "setFlag",
        accounts: [],
        args: [{ name: "flag", type: "bool" }],
      },
    ],
  };
  const transaction = new Transaction({
    feePayer: payer,
    recentBlockhash: "11111111111111111111111111111111",
  }).add(
    new TransactionInstruction({
      programId,
      keys: [],
      data: Buffer.concat([
        instructionDiscriminator("setFlag"),
        Buffer.from([1]),
      ]),
    })
  );
  const serialized = transaction.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });
  const idlService = {
    async fetchIDL(programIdText) {
      assert.equal(programIdText, programId.toBase58());
      return idl;
    },
  };

  const body = readJson(
    await decodeInstruction(
      {
        transaction: serialized.toString("base64"),
        instruction_index: 0,
        program_id: programId.toBase58(),
      },
      { idlService }
    )
  );

  assert.equal(body.ok, true);
  assert.equal(body.data.instruction.decoded.name, "setFlag");
  assert.deepEqual(body.data.instruction.decoded.args, { flag: true });
});

test("anchorErrorLookup fetches on-chain IDL by program_id", async () => {
  const programId = PublicKey.unique();
  const idlService = {
    async fetchIDL(programIdText) {
      assert.equal(programIdText, programId.toBase58());
      return {
        version: "0.1.0",
        name: "error_fixture",
        instructions: [],
        errors: [{ code: 7000, name: "Nope", msg: "Nope happened" }],
      };
    },
  };

  const body = readJson(
    await anchorErrorLookup(
      {
        error_code: "7000",
        program_id: programId.toBase58(),
      },
      { idlService }
    )
  );

  assert.equal(body.ok, true);
  assert.equal(body.data.source, "idl");
  assert.equal(body.data.error_name, "Nope");
});
