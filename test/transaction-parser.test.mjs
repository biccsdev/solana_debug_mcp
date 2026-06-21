import assert from "node:assert/strict";
import test from "node:test";
import bs58 from "bs58";
import {
  Keypair,
  SystemProgram,
  Transaction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  getDecodedInstructions,
  parseTransaction,
} from "../dist/services/transaction.js";
import { decodeInstruction } from "../dist/tools/decode.js";
import { anchorErrorLookup } from "../dist/tools/errors.js";

const RECENT_BLOCKHASH = "11111111111111111111111111111111";

function makeLegacyTransactionBytes() {
  const from = Keypair.generate();
  const to = Keypair.generate();
  const transaction = new Transaction({
    feePayer: from.publicKey,
    recentBlockhash: RECENT_BLOCKHASH,
  }).add(
    SystemProgram.transfer({
      fromPubkey: from.publicKey,
      toPubkey: to.publicKey,
      lamports: 1,
    })
  );

  return transaction.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });
}

function makeVersionedTransactionBytes() {
  const from = Keypair.generate();
  const to = Keypair.generate();
  const instruction = SystemProgram.transfer({
    fromPubkey: from.publicKey,
    toPubkey: to.publicKey,
    lamports: 1,
  });
  const message = new TransactionMessage({
    payerKey: from.publicKey,
    recentBlockhash: RECENT_BLOCKHASH,
    instructions: [instruction],
  }).compileToV0Message();

  return Buffer.from(new VersionedTransaction(message).serialize());
}

test("parseTransaction parses base64 legacy transactions", () => {
  const bytes = makeLegacyTransactionBytes();
  const parsed = parseTransaction(bytes.toString("base64"));

  assert.equal(parsed.type, "legacy");
  assert.equal(parsed.encoding, "base64");
  assert.equal(getDecodedInstructions(parsed).length, 1);
});

test("parseTransaction parses base58 legacy transactions", () => {
  const bytes = makeLegacyTransactionBytes();
  const parsed = parseTransaction(bs58.encode(bytes));

  assert.equal(parsed.type, "legacy");
  assert.equal(parsed.encoding, "base58");
  assert.equal(getDecodedInstructions(parsed)[0].program_id, SystemProgram.programId.toBase58());
});

test("parseTransaction parses base64 versioned transactions", () => {
  const bytes = makeVersionedTransactionBytes();
  const parsed = parseTransaction(bytes.toString("base64"));

  assert.equal(parsed.type, "versioned");
  assert.equal(parsed.encoding, "base64");
  assert.equal(getDecodedInstructions(parsed)[0].program_id, SystemProgram.programId.toBase58());
});

test("decodeInstruction returns structured JSON", async () => {
  const bytes = makeLegacyTransactionBytes();
  const result = await decodeInstruction({
    transaction: bytes.toString("base64"),
    instruction_index: 0,
  });
  const body = JSON.parse(result.content[0].text);

  assert.equal(body.ok, true);
  assert.equal(body.data.transaction_type, "legacy");
  assert.equal(body.data.instruction.index, 0);
});

test("anchorErrorLookup accepts hex and returns structured JSON", async () => {
  const result = await anchorErrorLookup({ error_code: "0x7d0" });
  const body = JSON.parse(result.content[0].text);

  assert.equal(body.ok, true);
  assert.equal(body.data.error_code_decimal, 2000);
  assert.equal(body.data.error_name, "ConstraintMut");
});

test("tool errors are structured JSON", async () => {
  const result = await decodeInstruction({
    transaction: "not-a-transaction",
    instruction_index: 0,
  });
  const body = JSON.parse(result.content[0].text);

  assert.equal(body.ok, false);
  assert.match(body.error, /Unable to parse transaction/);
});
