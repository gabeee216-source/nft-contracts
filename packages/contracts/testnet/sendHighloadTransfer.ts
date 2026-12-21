import { randomBytes } from "crypto";
import { createInterface } from "readline/promises";
import { stdin, stdout } from "process";
import { mnemonicToPrivateKey } from "@ton/crypto";
import { Address, comment, fromNano, toNano } from "@ton/core";
import { TonClient } from "@ton/ton";
import { loadEnvFile, readEnv, requireEnv } from "./loadEnv";
import { HighloadWalletV2 } from "./highloadWalletV2";

const TESTNET_ENDPOINT = "https://testnet.toncenter.com/api/v2/jsonRPC";
const FEE_RESERVE = toNano("0.1");

function parseMnemonic(mnemonic: string): string[] {
    const words = mnemonic.trim().split(/\s+/).filter(Boolean);
    if (words.length !== 12 && words.length !== 24) {
        throw new Error("HIGHLOAD_MNEMONIC must contain 12 or 24 words");
    }
    return words;
}

function createQueryId(): bigint {
    const timestamp = BigInt(Math.floor(Date.now() / 1000) + 60);
    const random = BigInt(randomBytes(4).readUInt32BE(0) & 0x3fffffff);
    return (timestamp << 32n) | random;
}

function formatTestnetAddress(address: Address): string {
    return address.toString({ urlSafe: true, bounceable: true, testOnly: true });
}

function usage(): never {
    throw new Error("Usage: npm run highload:send:testnet -- <destination-address> <amount-in-TON|max> [text-comment]");
}

export function resolveTransferAmount(amountInput: string, balance: bigint): bigint {
    if (amountInput.trim().toLowerCase() === "max") {
        if (balance <= FEE_RESERVE) {
            throw new Error("Wallet balance must exceed the 0.1 TON fee reserve");
        }
        return balance - FEE_RESERVE;
    }

    const amount = toNano(amountInput);
    if (amount <= 0n) {
        throw new Error("Transfer amount must be greater than zero");
    }
    return amount;
}

export async function sendHighloadTransfer(destinationInput?: string, amountInput?: string, commentText?: string) {
    if (!destinationInput || !amountInput) {
        usage();
    }

    const destination = Address.parse(destinationInput);
    loadEnvFile();
    const keyPair = await mnemonicToPrivateKey(parseMnemonic(requireEnv("HIGHLOAD_MNEMONIC")));
    const wallet = await HighloadWalletV2.create(keyPair.publicKey);
    const client = new TonClient({
        endpoint: TESTNET_ENDPOINT,
        apiKey: readEnv("TONCENTER_API_KEY"),
    });
    const balance = await client.getBalance(wallet.address);
    const deployed = await client.isContractDeployed(wallet.address);

    console.log("Network:          TON testnet only");
    console.log(`Highload wallet:  ${formatTestnetAddress(wallet.address)}`);
    console.log(`Wallet status:    ${deployed ? "active" : "not deployed"}`);
    console.log(`Wallet balance:   ${fromNano(balance)} TON`);

    const amount = resolveTransferAmount(amountInput, balance);
    console.log(`Recipient:        ${formatTestnetAddress(destination)}`);
    console.log(`Transfer amount:  ${fromNano(amount)} TON`);
    if (commentText) {
        if (commentText.length > 200) {
            throw new Error("Text comment must be 200 characters or fewer");
        }
        console.log(`Text comment:     ${commentText}`);
    }

    if (balance < amount + FEE_RESERVE) {
        throw new Error(
            `Wallet must have at least ${fromNano(amount + FEE_RESERVE)} TON to cover the transfer and 0.1 TON fee reserve. Fund the Highload address above using Tonkeeper testnet and try again.`
        );
    }

    const queryId = createQueryId();
    const message = wallet.createSignedTransferMessage({
        transfers: [{ destination, amount, body: commentText ? comment(commentText) : undefined }],
        queryId,
        secretKey: keyPair.secretKey,
        includeStateInit: !deployed,
    });

    const terminal = createInterface({ input: stdin, output: stdout });
    try {
        const confirmation = await terminal.question("Type SEND to broadcast this testnet transfer: ");
        if (confirmation !== "SEND") {
            console.log("Transfer cancelled.");
            return;
        }
    } finally {
        terminal.close();
    }

    await client.sendFile(message.toBoc({ idx: false }));
    console.log(`Transfer submitted. Query ID: ${queryId.toString()}`);
    console.log(`Wallet activity: https://testnet.tonviewer.com/${formatTestnetAddress(wallet.address)}`);
}

if (require.main === module) {
    sendHighloadTransfer(process.argv[2], process.argv[3], process.argv[4]).catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`Highload transfer failed: ${message}`);
        process.exit(1);
    });
}
