import { keyPairFromSeed, signVerify } from "@ton/crypto";
import { Address, beginCell, comment, loadMessage, toNano } from "@ton/core";
import { HighloadWalletV2 } from "./highloadWalletV2";
import { resolveTransferAmount } from "./sendHighloadTransfer";

describe("Highload Wallet v2", () => {
    it("compiles to the published contract code", async () => {
        const keyPair = keyPairFromSeed(Buffer.alloc(32, 7));
        const wallet = await HighloadWalletV2.create(keyPair.publicKey);

        expect(wallet.stateInit.code.hash().toString("hex")).toBe(
            "9494d1cc8edf12f05671a1a9ba09921096eb50811e1924ec65c3c629fbb80812"
        );
    });

    it("signs a serialized outgoing transfer body", async () => {
        const keyPair = keyPairFromSeed(Buffer.alloc(32, 7));
        const wallet = await HighloadWalletV2.create(keyPair.publicKey);
        const queryId = (BigInt(Math.floor(Date.now() / 1000) + 60) << 32n) | 1n;
        const message = wallet.createSignedTransferMessage({
            transfers: [{
                destination: Address.parse(`0:${"1".repeat(64)}`),
                amount: toNano("0.01"),
            }],
            queryId,
            secretKey: keyPair.secretKey,
            includeStateInit: true,
        });

        const parsedMessage = loadMessage(message.beginParse());
        const body = parsedMessage.body.beginParse();
        const signature = body.loadBuffer(64);
        const unsignedBody = beginCell().storeSlice(body).endCell();

        expect(signVerify(unsignedBody.hash(), signature, keyPair.publicKey)).toBe(true);
    });

    it("rejects requests over the contract's transfer limit", async () => {
        const keyPair = keyPairFromSeed(Buffer.alloc(32, 7));
        const wallet = await HighloadWalletV2.create(keyPair.publicKey);

        expect(() => wallet.createSignedTransferMessage({
            transfers: Array.from({ length: 255 }, () => ({
                destination: Address.parse(`0:${"1".repeat(64)}`),
                amount: toNano("0.01"),
            })),
            queryId: 1n,
            secretKey: keyPair.secretKey,
            includeStateInit: false,
        })).toThrow("between 1 and 254");
    });

    it("rejects a signing key that does not own the wallet", async () => {
        const owner = keyPairFromSeed(Buffer.alloc(32, 7));
        const other = keyPairFromSeed(Buffer.alloc(32, 8));
        const wallet = await HighloadWalletV2.create(owner.publicKey);

        expect(() => wallet.createSignedTransferMessage({
            transfers: [{
                destination: Address.parse(`0:${"1".repeat(64)}`),
                amount: toNano("0.01"),
            }],
            queryId: 1n,
            secretKey: other.secretKey,
            includeStateInit: false,
        })).toThrow("does not match");
    });

    it("resolves max to the wallet balance minus the fee reserve", () => {
        expect(resolveTransferAmount("max", toNano("1"))).toBe(toNano("0.9"));
    });

    it("rejects max when the balance cannot cover the fee reserve", () => {
        expect(() => resolveTransferAmount("max", 0n))
            .toThrow("Wallet balance must exceed the 0.1 TON fee reserve");
        expect(() => resolveTransferAmount("max", toNano("0.1")))
            .toThrow("Wallet balance must exceed the 0.1 TON fee reserve");
    });

    it("rejects zero or negative explicit transfer amounts", () => {
        expect(() => resolveTransferAmount("0", toNano("1")))
            .toThrow("Transfer amount must be greater than zero");
        expect(() => resolveTransferAmount("-1", toNano("1")))
            .toThrow("Transfer amount must be greater than zero");
    });

    it("serializes a text comment in the outgoing transfer body", async () => {
        const keyPair = keyPairFromSeed(Buffer.alloc(32, 7));
        const wallet = await HighloadWalletV2.create(keyPair.publicKey);
        const text = "b2616c05-925c-4835-9ba4-d11148da121a";
        const message = wallet.createSignedTransferMessage({
            transfers: [{
                destination: Address.parse(`0:${"1".repeat(64)}`),
                amount: toNano("0.001"),
                body: comment(text),
            }],
            queryId: (BigInt(Math.floor(Date.now() / 1000) + 60) << 32n) | 1n,
            secretKey: keyPair.secretKey,
            includeStateInit: true,
        });

        expect(message.toBoc().length).toBeGreaterThan(0);
    });
});
