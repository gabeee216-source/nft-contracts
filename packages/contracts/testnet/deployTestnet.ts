import {
    Address as CoreAddress,
    Cell as CoreCell,
    fromNano,
    internal,
    TonClient,
    toNano,
} from "@ton/ton";
import { Address, Cell } from "ton";
import { loadDeployConfig } from "./config";
import { loadEnvFile, readEnv, requireEnv } from "./loadEnv";
import {
    buildCollectionDeployPayload,
    buildMintPayload,
} from "./payloads";
import {
    getWalletSeqno,
    openTestnetWallet,
    sendWalletTransfer,
    TestnetWallet,
} from "./wallet";

const TESTNET_ENDPOINT = "https://testnet.toncenter.com/api/v2/jsonRPC";
const MIN_BALANCE_NANO = toNano("0.2");

function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function toCoreAddress(address: Address): CoreAddress {
    return CoreAddress.parseRaw(`${address.workChain}:${address.hash.toString("hex")}`);
}

function toCoreCell(cell: Cell): CoreCell {
    return CoreCell.fromBoc(cell.toBoc({ idx: false }))[0];
}

function testnetFriendly(address: CoreAddress | Address): string {
    if (address instanceof Address) {
        return address.toFriendly({ urlSafe: true, bounceable: true, testOnly: true });
    }
    return address.toString({ urlSafe: true, bounceable: true, testOnly: true });
}

function explorerLinks(address: string) {
    return {
        tonviewer: `https://testnet.tonviewer.com/${address}`,
        getgemsCollection: `https://testnet.getgems.io/collection/${address}`,
        getgemsNft: `https://testnet.getgems.io/collection/${address}`,
    };
}

async function waitForSeqno(wallet: TestnetWallet, previousSeqno: number, timeoutMs = 90000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        await sleep(readEnv("TONCENTER_API_KEY") ? 1500 : 2500);
        const seqno = await getWalletSeqno(wallet);
        if (seqno > previousSeqno) {
            return seqno;
        }
    }
    throw new Error("Timed out waiting for the wallet transaction to confirm");
}

async function waitForActive(client: TonClient, address: CoreAddress, label: string, timeoutMs = 90000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        if (await client.isContractDeployed(address)) {
            return;
        }
        await sleep(readEnv("TONCENTER_API_KEY") ? 1500 : 2500);
    }
    throw new Error(`Timed out waiting for ${label} to become active`);
}

function printSummary(params: {
    walletAddress: string
    collectionAddress: string
    itemAddress: string
    collectionMetadataUrl: string
    itemMetadataUrl: string
}) {
    const collectionLinks = explorerLinks(params.collectionAddress);
    const itemLinks = explorerLinks(params.itemAddress);

    console.log("");
    console.log("TON testnet NFT deployment complete");
    console.log("==================================");
    console.log(`Wallet:      ${params.walletAddress}`);
    console.log(`Collection:  ${params.collectionAddress}`);
    console.log(`NFT item:    ${params.itemAddress}`);
    console.log("");
    console.log("Explorers");
    console.log(`  Collection: ${collectionLinks.tonviewer}`);
    console.log(`  NFT item:   ${itemLinks.tonviewer}`);
    console.log("");
    console.log("Getgems testnet");
    console.log(`  Collection: ${collectionLinks.getgemsCollection}`);
    console.log(`  NFT item:   https://testnet.getgems.io/collection/${params.collectionAddress}/${params.itemAddress}`);
    console.log("");
    console.log("Metadata");
    console.log(`  Collection JSON: ${params.collectionMetadataUrl}`);
    console.log(`  Item JSON:       ${params.itemMetadataUrl}`);
}

export async function deployTestnetNft() {
    loadEnvFile();

    const mnemonic = requireEnv("TESTNET_MNEMONIC");
    const config = loadDeployConfig();
    const apiKey = readEnv("TONCENTER_API_KEY");

    const client = new TonClient({
        endpoint: TESTNET_ENDPOINT,
        apiKey,
    });

    const wallet = await openTestnetWallet({
        client,
        mnemonic,
        version: config.walletVersion,
    });

    const walletAddress = testnetFriendly(wallet.address);
    console.log(`Network:          TON testnet`);
    console.log(`Wallet version:   ${wallet.version}`);
    console.log(`Wallet address:   ${walletAddress}`);
    console.log(`Wallet explorer:  https://testnet.tonviewer.com/${walletAddress}`);

    const balance = await client.getBalance(wallet.address);
    console.log(`Wallet balance:   ${fromNano(balance)} TON`);
    if (balance < MIN_BALANCE_NANO) {
        throw new Error(
            `Wallet balance is too low. Request free testnet TON from @testgiver_ton_bot for ${walletAddress}, then retry.`
        );
    }

    const ownerAddress = Address.parse(wallet.address.toRawString());
    const collectionPayload = buildCollectionDeployPayload(config, ownerAddress);
    const collectionAddress = toCoreAddress(collectionPayload.address);
    const collectionFriendly = testnetFriendly(collectionPayload.address);

    console.log(`Collection addr:  ${collectionFriendly}`);

    if (await client.isContractDeployed(collectionAddress)) {
        console.log("Collection is already deployed, skipping collection deploy.");
    } else {
        console.log("Deploying NFT collection...");
        const seqno = await sendWalletTransfer(wallet, [
            internal({
                to: collectionAddress,
                value: toNano(config.collectionDeployTon),
                bounce: false,
                init: {
                    code: toCoreCell(collectionPayload.stateInit.code!),
                    data: toCoreCell(collectionPayload.stateInit.data!),
                },
            }),
        ]);
        await waitForSeqno(wallet, seqno);
        await waitForActive(client, collectionAddress, "NFT collection");
        console.log("Collection deployed.");
    }

    const mintPayload = buildMintPayload({
        config,
        collectionAddress: collectionPayload.address,
        itemOwnerAddress: ownerAddress,
    });
    const itemAddress = toCoreAddress(mintPayload.itemAddress);
    const itemFriendly = testnetFriendly(mintPayload.itemAddress);
    console.log(`NFT item addr:    ${itemFriendly}`);

    if (await client.isContractDeployed(itemAddress)) {
        console.log("NFT item is already deployed, skipping mint.");
    } else {
        console.log(`Minting NFT item #${config.itemIndex}...`);
        const seqno = await sendWalletTransfer(wallet, [
            internal({
                to: collectionAddress,
                value: toNano(config.mintTon),
                bounce: true,
                body: toCoreCell(mintPayload.body),
            }),
        ]);
        await waitForSeqno(wallet, seqno);
        await waitForActive(client, itemAddress, "NFT item");
        console.log("NFT item minted.");
    }

    printSummary({
        walletAddress,
        collectionAddress: collectionFriendly,
        itemAddress: itemFriendly,
        collectionMetadataUrl: config.collectionMetadataUrl,
        itemMetadataUrl: `${config.collectionCommonContent}${config.itemContent}`,
    });
}

if (require.main === module) {
    deployTestnetNft().catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`Deploy failed: ${message}`);
        process.exit(1);
    });
}
