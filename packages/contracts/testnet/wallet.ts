import { mnemonicToPrivateKey } from "@ton/crypto";
import {
    Address,
    OpenedContract,
    SendMode,
    TonClient,
    WalletContractV4,
    WalletContractV5R1,
} from "@ton/ton";
import { MessageRelaxed } from "@ton/core";
import { WalletVersion } from "./config";

type WalletV4Handle = {
    version: "v4R2"
    address: Address
    publicKey: Buffer
    secretKey: Buffer
    contract: OpenedContract<WalletContractV4>
}

type WalletV5Handle = {
    version: "v5R1"
    address: Address
    publicKey: Buffer
    secretKey: Buffer
    contract: OpenedContract<WalletContractV5R1>
}

export type TestnetWallet = WalletV4Handle | WalletV5Handle

export function parseMnemonic(mnemonic: string): string[] {
    const words = mnemonic.trim().split(/\s+/).filter(Boolean);
    if (words.length !== 12 && words.length !== 24) {
        throw new Error("TESTNET_MNEMONIC must contain 12 or 24 words");
    }
    return words;
}

export async function openTestnetWallet(params: {
    client: TonClient
    mnemonic: string
    version: WalletVersion
}): Promise<TestnetWallet> {
    const keyPair = await mnemonicToPrivateKey(parseMnemonic(params.mnemonic));

    if (params.version === "v5R1") {
        const wallet = WalletContractV5R1.create({
            workchain: 0,
            publicKey: keyPair.publicKey,
        });
        return {
            version: params.version,
            address: wallet.address,
            publicKey: keyPair.publicKey,
            secretKey: keyPair.secretKey,
            contract: params.client.open(wallet),
        };
    }

    const wallet = WalletContractV4.create({
        workchain: 0,
        publicKey: keyPair.publicKey,
    });
    return {
        version: "v4R2",
        address: wallet.address,
        publicKey: keyPair.publicKey,
        secretKey: keyPair.secretKey,
        contract: params.client.open(wallet),
    };
}

export async function getWalletSeqno(wallet: TestnetWallet): Promise<number> {
    try {
        return await wallet.contract.getSeqno();
    } catch {
        return 0;
    }
}

export async function sendWalletTransfer(wallet: TestnetWallet, messages: MessageRelaxed[]) {
    const seqno = await getWalletSeqno(wallet);
    if (wallet.version === "v5R1") {
        await wallet.contract.sendTransfer({
            seqno,
            secretKey: wallet.secretKey,
            messages,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
        });
    } else {
        await wallet.contract.sendTransfer({
            seqno,
            secretKey: wallet.secretKey,
            messages,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
        });
    }
    return seqno;
}
