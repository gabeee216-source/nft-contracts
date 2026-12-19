import {isNftItemContract} from "./isNftItemContract";
import {NftItemLocal} from "./NftItemLocal";
import {NftItemData} from "./NftItem.data";
import {randomAddress} from "../../utils/randomAddress";

const defaultConfig: NftItemData = {
    index: 0,
    collectionAddress: randomAddress(),
    ownerAddress: randomAddress(),
    content: '0.json',
}

describe('nft detector', () => {
    it('should detect nft', async () => {
        const nft = await NftItemLocal.createFromConfig(defaultConfig)
        const isNft = await isNftItemContract(nft.address, nft.contract.codeCell, nft.contract.dataCell)

        expect(isNft).toBe(true)
    })
})
