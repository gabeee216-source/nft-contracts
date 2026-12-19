import { Cell, CellMessage, CommonMessageInfo, InternalMessage, toNano } from "ton";
import { SendMsgAction } from "ton-contract-executor";
import { randomAddress } from "../../utils/randomAddress";
import { loadEnvFile, requireEnv } from "./loadEnv";
import { loadDeployConfig, royaltyParamsFromPercent } from "./config";
import { buildCollectionDeployPayload, buildMintPayload, nftItemAddress } from "./payloads";
import { NftCollectionLocal } from "../nft-collection/NftCollectionLocal";
import { NftItemLocal } from "../nft-item/NftItemLocal";
import { OperationCodes } from "../nft-collection/NftCollection.data";
import { NftCollectionCodeCell } from "../nft-collection/NftCollection.source";
import { NftItemCodeCell } from "../nft-item/NftItem.source";
import { writeFileSync, unlinkSync } from "fs";
import { resolve } from "path";

describe("testnet deploy config", () => {
    const originalEnv = { ...process.env };

    afterEach(() => {
        process.env = { ...originalEnv };
    });

    it("loads sensible testnet defaults from deploy.config.json", () => {
        delete process.env.COLLECTION_NAME;
        delete process.env.ITEM_NAME;
        delete process.env.ROYALTY_PERCENT;
        delete process.env.WALLET_VERSION;

        const config = loadDeployConfig();

        expect(config.collectionName).toEqual("Testnet Sample Collection");
        expect(config.itemName).toEqual("Testnet Sample NFT #0");
        expect(config.itemIndex).toEqual(0);
        expect(config.itemContent).toEqual("0.json");
        expect(config.royaltyPercent).toEqual(5);
        expect(config.collectionMetadataUrl).toContain("metadata/collection.json");
        expect(config.collectionCommonContent.endsWith("/")).toBe(true);
        expect(config.walletVersion).toEqual("v4R2");
    });

    it("lets environment variables override collection metadata and royalty", () => {
        process.env.COLLECTION_NAME = "Custom Test Collection";
        process.env.COLLECTION_METADATA_URL = "https://example.com/collection.json";
        process.env.COLLECTION_COMMON_CONTENT = "https://example.com/items/";
        process.env.ITEM_CONTENT = "custom.json";
        process.env.ROYALTY_PERCENT = "7.5";
        process.env.WALLET_VERSION = "v5R1";

        const config = loadDeployConfig();

        expect(config.collectionName).toEqual("Custom Test Collection");
        expect(config.collectionMetadataUrl).toEqual("https://example.com/collection.json");
        expect(config.collectionCommonContent).toEqual("https://example.com/items/");
        expect(config.itemContent).toEqual("custom.json");
        expect(config.royaltyPercent).toEqual(7.5);
        expect(config.walletVersion).toEqual("v5R1");
        expect(royaltyParamsFromPercent(config.royaltyPercent)).toEqual({
            royaltyFactor: 75,
            royaltyBase: 1000,
        });
    });

    it("reads TESTNET_MNEMONIC from a local .env file without overriding existing env", () => {
        const envPath = resolve(process.cwd(), ".env.test-loader");
        writeFileSync(envPath, "TESTNET_MNEMONIC=one two three\nTONCENTER_API_KEY=from-file\n");
        process.env.TESTNET_MNEMONIC = "already-set";
        delete process.env.TONCENTER_API_KEY;

        try {
            loadEnvFile(envPath);
            expect(process.env.TESTNET_MNEMONIC).toEqual("already-set");
            expect(process.env.TONCENTER_API_KEY).toEqual("from-file");
        } finally {
            unlinkSync(envPath);
        }
    });

    it("requires TESTNET_MNEMONIC and never falls back to a hardcoded seed", () => {
        delete process.env.TESTNET_MNEMONIC;
        expect(() => requireEnv("TESTNET_MNEMONIC")).toThrow(/TESTNET_MNEMONIC/);
    });
});

describe("testnet collection deploy and mint flow", () => {
    it("builds the deploy payload, deploys the collection locally, and mints an item", async () => {
        const ownerAddress = randomAddress();
        const config = loadDeployConfig();
        const collectionPayload = buildCollectionDeployPayload(config, ownerAddress);

        expect(collectionPayload.data.ownerAddress.toFriendly()).toEqual(ownerAddress.toFriendly());
        expect(collectionPayload.data.collectionContent).toEqual(config.collectionMetadataUrl);
        expect(collectionPayload.data.commonContent).toEqual(config.collectionCommonContent);
        expect(collectionPayload.data.nftItemCode.hash().equals(NftItemCodeCell.hash())).toBe(true);
        expect(collectionPayload.stateInit.code!.hash().equals(NftCollectionCodeCell.hash())).toBe(true);

        const collection = await NftCollectionLocal.create({
            code: NftCollectionCodeCell,
            data: collectionPayload.dataCell,
            address: collectionPayload.address,
        });

        const collectionData = await collection.getCollectionData();
        expect(collectionData.nextItemId).toEqual(0);
        expect(collectionData.ownerAddress.toFriendly()).toEqual(ownerAddress.toFriendly());
        expect(collectionData.collectionContent).toEqual(config.collectionMetadataUrl);

        const royalty = await collection.getRoyaltyParams();
        expect(royalty.royaltyFactor).toEqual(50);
        expect(royalty.royaltyBase).toEqual(1000);
        expect(royalty.royaltyAddress.toFriendly()).toEqual(ownerAddress.toFriendly());

        const mintPayload = buildMintPayload({
            config,
            collectionAddress: collection.address,
            itemOwnerAddress: ownerAddress,
        });

        const mintSlice = mintPayload.body.beginParse();
        expect(mintSlice.readUintNumber(32)).toEqual(OperationCodes.Mint);
        expect(mintSlice.readUintNumber(64)).toEqual(0);
        expect(mintSlice.readUintNumber(64)).toEqual(config.itemIndex);

        const expectedItemAddress = await collection.getNftAddressByIndex(config.itemIndex);
        expect(mintPayload.itemAddress.toFriendly()).toEqual(expectedItemAddress.toFriendly());
        expect(nftItemAddress(collection.address, config.itemIndex).toFriendly()).toEqual(
            expectedItemAddress.toFriendly()
        );

        const mintResult = await collection.contract.sendInternalMessage(new InternalMessage({
            to: collection.address,
            from: ownerAddress,
            value: toNano(config.mintTon),
            bounce: false,
            body: new CommonMessageInfo({
                body: new CellMessage(mintPayload.body),
            }),
        }));

        expect(mintResult.exit_code).toEqual(0);
        if (mintResult.type !== "success") {
            throw new Error("Mint transaction failed");
        }

        expect(mintResult.actionList.length).toBe(1);
        const [initMessage] = mintResult.actionList as [SendMsgAction];
        expect(initMessage.message.init!.code!.hash().equals(NftItemCodeCell.hash())).toBe(true);

        const itemData = new Cell();
        itemData.bits.writeUint(config.itemIndex, 64);
        itemData.bits.writeAddress(collection.address);
        expect(initMessage.message.init!.data!.toString()).toEqual(itemData.toString());

        const item = await NftItemLocal.create({
            code: initMessage.message.init!.code!,
            data: initMessage.message.init!.data!,
            address: mintPayload.itemAddress,
        });

        const initRes = await item.contract.sendInternalMessage(new InternalMessage({
            to: item.address,
            from: collection.address,
            value: toNano(config.mintForwardTon),
            bounce: false,
            body: new CommonMessageInfo({
                body: new CellMessage(initMessage.message.body),
            }),
        }));
        expect(initRes.exit_code).toEqual(0);

        const nftData = await item.getNftData();
        expect(nftData.isInitialized).toBe(true);
        if (!nftData.isInitialized) {
            throw new Error("NFT item was not initialized");
        }
        expect(nftData.index).toEqual(config.itemIndex);
        expect(nftData.collectionAddress!.toFriendly()).toEqual(collection.address.toFriendly());
        expect(nftData.ownerAddress.toFriendly()).toEqual(ownerAddress.toFriendly());
        expect(nftData.content).toEqual(config.itemContent);

        const afterMint = await collection.getCollectionData();
        expect(afterMint.nextItemId).toEqual(config.itemIndex + 1);

        const content = await collection.getNftContent(config.itemIndex, nftData.contentRaw);
        expect(content).toEqual(config.collectionCommonContent + config.itemContent);
    });

    it("refuses to mint when the sender is not the collection owner", async () => {
        const ownerAddress = randomAddress();
        const config = loadDeployConfig();
        const collectionPayload = buildCollectionDeployPayload(config, ownerAddress);
        const collection = await NftCollectionLocal.create({
            code: NftCollectionCodeCell,
            data: collectionPayload.dataCell,
            address: collectionPayload.address,
        });

        const mintPayload = buildMintPayload({
            config,
            collectionAddress: collection.address,
            itemOwnerAddress: ownerAddress,
        });

        const mintResult = await collection.sendDeployNewNft(randomAddress(), toNano(config.mintTon), {
            passAmount: toNano(config.mintForwardTon),
            itemIndex: mintPayload.itemIndex,
            itemOwnerAddress: ownerAddress,
            itemContent: mintPayload.itemContent,
        });

        expect(mintResult.exit_code).not.toEqual(0);
    });
});
