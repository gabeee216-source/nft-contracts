import { resolve } from "path";
import { sign, signVerify } from "@ton/crypto";
import { compileFuncCode } from "../../ton/core/func";
import {
    Address,
    beginCell,
    Builder,
    Cell,
    contractAddress,
    Dictionary,
    DictionaryValue,
    external,
    internal,
    SendMode,
    Slice,
    storeMessage,
    storeMessageRelaxed,
} from "@ton/core";

type HighloadMessage = {
    sendMode: number
    message: Cell
}

const highloadMessageValue: DictionaryValue<HighloadMessage> = {
    serialize(value: HighloadMessage, builder: Builder) {
        builder.storeUint(value.sendMode, 8).storeRef(value.message);
    },
    parse(slice: Slice) {
        return {
            sendMode: slice.loadUint(8),
            message: slice.loadRef(),
        };
    },
};

async function loadHighloadWalletCode(): Promise<Cell> {
    const sourcePath = resolve(__dirname, "../sources/highload-wallet-v2-code.fc");
    const result = await compileFuncCode(sourcePath);
    const cells = Cell.fromBoc(Buffer.from(result.codeBoc, "base64"));
    if (cells.length !== 1) {
        throw new Error("Highload Wallet v2 compiler returned an unexpected BOC");
    }
    return cells[0];
}

export type HighloadTransfer = {
    destination: Address
    amount: bigint
    body?: Cell
    sendMode?: number
}

export class HighloadWalletV2 {
    readonly stateInit: { code: Cell; data: Cell }
    readonly address: Address

    private constructor(
        code: Cell,
        readonly publicKey: Buffer,
        readonly subwalletId: number
    ) {
        const emptyQueries = Dictionary.empty<bigint, Cell>(
            Dictionary.Keys.BigUint(64),
            Dictionary.Values.Cell()
        );
        const data = beginCell()
            .storeUint(subwalletId, 32)
            .storeUint(0, 64)
            .storeBuffer(publicKey)
            .storeDict(emptyQueries)
            .endCell();

        this.stateInit = { code, data };
        this.address = contractAddress(0, this.stateInit);
    }

    static async create(publicKey: Buffer, subwalletId = 0): Promise<HighloadWalletV2> {
        if (publicKey.length !== 32) {
            throw new Error("Highload Wallet v2 public key must be 32 bytes");
        }
        if (!Number.isInteger(subwalletId) || subwalletId < 0 || subwalletId > 0xffffffff) {
            throw new Error("Highload Wallet v2 subwallet ID must be a uint32");
        }
        return new HighloadWalletV2(await loadHighloadWalletCode(), publicKey, subwalletId);
    }

    createSignedTransferMessage(params: {
        transfers: HighloadTransfer[]
        queryId: bigint
        secretKey: Buffer
        includeStateInit: boolean
    }): Cell {
        if (params.transfers.length < 1 || params.transfers.length > 254) {
            throw new Error("Highload Wallet v2 supports between 1 and 254 transfers per request");
        }
        if (params.queryId < 0n || params.queryId > 0xffffffffffffffffn) {
            throw new Error("Highload Wallet v2 query ID must be a uint64");
        }
        if (params.secretKey.length !== 64) {
            throw new Error("Highload Wallet v2 secret key must be 64 bytes");
        }

        const messages = Dictionary.empty<number, HighloadMessage>(
            Dictionary.Keys.Int(16),
            highloadMessageValue
        );
        params.transfers.forEach((transfer, index) => {
            if (transfer.amount <= 0n) {
                throw new Error("Transfer amount must be greater than zero");
            }
            const sendMode = transfer.sendMode ?? SendMode.PAY_GAS_SEPARATELY;
            if (!Number.isInteger(sendMode) || sendMode < 0 || sendMode > 255) {
                throw new Error("Transfer send mode must fit in uint8");
            }
            const message = beginCell()
                .store(storeMessageRelaxed(internal({
                    to: transfer.destination,
                    value: transfer.amount,
                    bounce: false,
                    body: transfer.body,
                })))
                .endCell();
            messages.set(index, { sendMode, message });
        });

        const unsignedBody = beginCell()
            .storeUint(this.subwalletId, 32)
            .storeUint(params.queryId, 64)
            .storeDict(messages)
            .endCell();
        const signature = sign(unsignedBody.hash(), params.secretKey);
        if (!signVerify(unsignedBody.hash(), signature, this.publicKey)) {
            throw new Error("Highload Wallet v2 secret key does not match the wallet public key");
        }
        const signedBody = beginCell()
            .storeBuffer(signature)
            .storeSlice(unsignedBody.beginParse())
            .endCell();
        const message = external({
            to: this.address,
            init: params.includeStateInit ? this.stateInit : undefined,
            body: signedBody,
        });

        return beginCell().store(storeMessage(message)).endCell();
    }
}
