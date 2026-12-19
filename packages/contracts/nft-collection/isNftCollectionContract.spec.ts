import {isNftCollectionContract} from "./isNftCollectionContract";
import {NftCollectionLocal} from "./NftCollectionLocal";
import {NftCollectionData} from "./NftCollection.data";
import {randomAddress} from "../../utils/randomAddress";
import {NftItemCodeCell} from "../nft-item/NftItem.source";

const defaultConfig: NftCollectionData = {
    ownerAddress: randomAddress(),
    nextItemIndex: 0,
    collectionContent: 'collection_content',
    commonContent: 'common_content',
    nftItemCode: NftItemCodeCell,
    royaltyParams: {
        royaltyFactor: 5,
        royaltyBase: 100,
        royaltyAddress: randomAddress()
    }
}

describe('collection detector', () => {
    it('should detect nft collection', async () => {
        const collection = await NftCollectionLocal.createFromConfig(defaultConfig)
        const isCollection = await isNftCollectionContract(collection.contract)

        expect(isCollection).toBe(true)
    })
})
