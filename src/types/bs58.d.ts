declare module "bs58" {
  const bs58: {
    encode(buffer: Uint8Array): string;
    decode(value: string): Uint8Array;
    decodeUnsafe(value: string): Uint8Array | undefined;
  };

  export default bs58;
}
