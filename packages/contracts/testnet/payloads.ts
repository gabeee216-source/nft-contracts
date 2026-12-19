import { Address, Cell, contractAddress, StateInit, toNano } from "ton";
import BN from "bn.js";
import {
    buildNftCollectionDataCell,
    NftCollectionData,
    Queries,
} from "../nft-collection/NftCollection.data";
import { NftCollectionCodeCell } from "../nft-collection/NftCollection.source";
import { NftItemCodeCell } from "../nft-item/NftItem.source";
import { DeployConfig, royaltyParamsFromPercent } from "./config";

export type CollectionDeployPayload = {
    data: NftCollectionData
    dataCell: Cell
    stateInit: StateInit
    stateInitCell: Cell
    address: Address
}

export type MintPayload = {
    itemIndex: number
    itemOwnerAddress: Address
    itemContent: string
    body: Cell
    itemAddress: Address
}

export function buildCollectionData(config: DeployConfig, ownerAddress: Address): NftCollectionData {
    const royalty = royaltyParamsFromPercent(config.royaltyPercent);

    return {
        ownerAddress,
        nextItemIndex: 0,
        collectionContent: config.collectionMetadataUrl,
        commonContent: config.collectionCommonContent,
        nftItemCode: NftItemCodeCell,
        royaltyParams: {
            royaltyFactor: royalty.royaltyFactor,
            royaltyBase: royalty.royaltyBase,
            royaltyAddress: config.royaltyAddress || ownerAddress,
        },
    };
}

export function buildCollectionDeployPayload(config: DeployConfig, ownerAddress: Address): CollectionDeployPayload {
    const data = buildCollectionData(config, ownerAddress);
    const dataCell = buildNftCollectionDataCell(data);
    const stateInit = new StateInit({
        code: NftCollectionCodeCell,
        data: dataCell,
    });
    const stateInitCell = new Cell();
    stateInit.writeTo(stateInitCell);
    const address = contractAddress({
        workchain: 0,
        initialCode: NftCollectionCodeCell,
        initialData: dataCell,
    });

    return {
        data,
        dataCell,
        stateInit,
        stateInitCell,
        address,
    };
}

export function nftItemAddress(collectionAddress: Address, itemIndex: number): Address {
    const dataCell = new Cell();
    dataCell.bits.writeUint(itemIndex, 64);
    dataCell.bits.writeAddress(collectionAddress);

    return contractAddress({
        workchain: 0,
        initialCode: NftItemCodeCell,
        initialData: dataCell,
    });
}

export function buildMintPayload(params: {
    config: DeployConfig
    collectionAddress: Address
    itemOwnerAddress: Address
    queryId?: number
}): MintPayload {
    const body = Queries.mint({
        queryId: params.queryId || 0,
        passAmount: toNano(params.config.mintForwardTon),
        itemIndex: params.config.itemIndex,
        itemOwnerAddress: params.itemOwnerAddress,
        itemContent: params.config.itemContent,
    });

    return {
        itemIndex: params.config.itemIndex,
        itemOwnerAddress: params.itemOwnerAddress,
        itemContent: params.config.itemContent,
        body,
        itemAddress: nftItemAddress(params.collectionAddress, params.config.itemIndex),
    };
}

export function collectionDeployValue(config: DeployConfig): BN {
    return toNano(config.collectionDeployTon);
}

export function mintValue(config: DeployConfig): BN {
    return toNano(config.mintTon);
}
