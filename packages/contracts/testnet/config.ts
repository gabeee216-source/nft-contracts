import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { Address } from "ton";
import { readEnv } from "./loadEnv";

export type WalletVersion = "v4R2" | "v5R1";

export type DeployConfig = {
    walletVersion: WalletVersion
    collectionName: string
    collectionDescription: string
    collectionImage: string
    collectionMetadataUrl: string
    collectionCommonContent: string
    itemName: string
    itemDescription: string
    itemImage: string
    itemIndex: number
    itemContent: string
    royaltyPercent: number
    royaltyAddress?: Address
    collectionDeployTon: string
    mintTon: string
    mintForwardTon: string
}

type FileConfig = {
    collection?: {
        name?: string
        description?: string
        image?: string
        metadataUrl?: string
        commonContent?: string
    }
    item?: {
        name?: string
        description?: string
        image?: string
        index?: number
        content?: string
    }
    royaltyPercent?: number
}

const DEFAULT_CONFIG_PATH = resolve(process.cwd(), "deploy.config.json");

function readFileConfig(filePath = DEFAULT_CONFIG_PATH): FileConfig {
    if (!existsSync(filePath)) {
        return {};
    }
    return JSON.parse(readFileSync(filePath, "utf8")) as FileConfig;
}

function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
    for (const value of values) {
        if (value !== undefined && value.trim() !== "") {
            return value.trim();
        }
    }
    return undefined;
}

function parseWalletVersion(value: string | undefined): WalletVersion {
    const normalized = (value || "v4R2").trim();
    if (normalized === "v4R2" || normalized === "v5R1") {
        return normalized;
    }
    throw new Error(`Unsupported WALLET_VERSION "${normalized}". Use v4R2 or v5R1.`);
}

function parseNonNegativeInt(value: string | undefined, fallback: number, label: string): number {
    if (value === undefined) {
        return fallback;
    }
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 0) {
        throw new Error(`${label} must be a non-negative integer`);
    }
    return parsed;
}

function parseRoyaltyPercent(value: string | undefined, fallback: number): number {
    if (value === undefined) {
        return fallback;
    }
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
        throw new Error("ROYALTY_PERCENT must be a number between 0 and 100");
    }
    return parsed;
}

export function loadDeployConfig(options?: { configPath?: string }): DeployConfig {
    const fileConfig = readFileConfig(options?.configPath);
    const collection = fileConfig.collection || {};
    const item = fileConfig.item || {};

    const collectionName = firstNonEmpty(readEnv("COLLECTION_NAME"), collection.name, "Testnet Sample Collection")!;
    const collectionDescription = firstNonEmpty(
        readEnv("COLLECTION_DESCRIPTION"),
        collection.description,
        "A free TON testnet NFT collection deployed from the nft-contracts repository."
    )!;
    const collectionImage = firstNonEmpty(
        readEnv("COLLECTION_IMAGE"),
        collection.image,
        "https://upload.wikimedia.org/wikipedia/commons/2/2e/TON_ICON.png"
    )!;
    const collectionMetadataUrl = firstNonEmpty(
        readEnv("COLLECTION_METADATA_URL"),
        collection.metadataUrl,
        "https://raw.githubusercontent.com/gabeee216-source/nft-contracts/main/metadata/collection.json"
    )!;
    const collectionCommonContent = firstNonEmpty(
        readEnv("COLLECTION_COMMON_CONTENT"),
        collection.commonContent,
        "https://raw.githubusercontent.com/gabeee216-source/nft-contracts/main/metadata/"
    )!;

    const itemName = firstNonEmpty(readEnv("ITEM_NAME"), item.name, "Testnet Sample NFT #0")!;
    const itemDescription = firstNonEmpty(
        readEnv("ITEM_DESCRIPTION"),
        item.description,
        "A free test NFT minted on TON testnet."
    )!;
    const itemImage = firstNonEmpty(
        readEnv("ITEM_IMAGE"),
        item.image,
        "https://upload.wikimedia.org/wikipedia/commons/2/2e/TON_ICON.png"
    )!;
    const itemIndex = parseNonNegativeInt(
        firstNonEmpty(readEnv("ITEM_INDEX"), item.index !== undefined ? String(item.index) : undefined),
        0,
        "ITEM_INDEX"
    );
    const itemContent = firstNonEmpty(readEnv("ITEM_CONTENT"), item.content, `${itemIndex}.json`)!;

    const royaltyAddressRaw = readEnv("ROYALTY_ADDRESS");

    return {
        walletVersion: parseWalletVersion(readEnv("WALLET_VERSION")),
        collectionName,
        collectionDescription,
        collectionImage,
        collectionMetadataUrl,
        collectionCommonContent,
        itemName,
        itemDescription,
        itemImage,
        itemIndex,
        itemContent,
        royaltyPercent: parseRoyaltyPercent(
            firstNonEmpty(readEnv("ROYALTY_PERCENT"), fileConfig.royaltyPercent !== undefined ? String(fileConfig.royaltyPercent) : undefined),
            5
        ),
        royaltyAddress: royaltyAddressRaw ? Address.parse(royaltyAddressRaw) : undefined,
        collectionDeployTon: firstNonEmpty(readEnv("COLLECTION_DEPLOY_TON"), "0.05")!,
        mintTon: firstNonEmpty(readEnv("MINT_TON"), "0.08")!,
        mintForwardTon: firstNonEmpty(readEnv("MINT_FORWARD_TON"), "0.05")!,
    };
}

export function royaltyParamsFromPercent(percent: number): { royaltyFactor: number, royaltyBase: number } {
    return {
        royaltyFactor: Math.round(percent * 10),
        royaltyBase: 1000,
    };
}
