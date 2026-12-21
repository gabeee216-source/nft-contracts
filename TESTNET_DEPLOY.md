# Deploy a custom NFT on TON testnet

This guide deploys a Getgems-compatible NFT collection and mints one test NFT on **TON testnet**. Testnet coins are free and have no real value.

The deploy script reads secrets only from environment variables. Copy `.env.example` to `.env` and never commit `.env`.

## 1. Install dependencies

Use Node.js 18 or newer.

```bash
npm install
npm test
```

## 2. Create a testnet wallet and save the mnemonic

Use a **dedicated testnet wallet**. Do not paste a mainnet seed phrase that holds real funds.

### Option A: Tonkeeper

1. Install Tonkeeper and create a new wallet.
2. Write down the 24-word recovery phrase and keep it offline.
3. Turn on testnet if your Tonkeeper build offers it. Tonkeeper wallets are usually **v4R2**.
4. Copy the wallet address.

### Option B: wallet.ton.org

1. Open [https://wallet.ton.org](https://wallet.ton.org) and create a wallet.
2. Save the 24-word mnemonic.
3. Open Settings, double-click the wallet version number, then switch **Networks** to **Testnet**.
4. Confirm the address starts with `k` or `0`. wallet.ton.org defaults to **W5 / v5R1**.

If the address printed by the deploy script does not match the wallet app, set `WALLET_VERSION` in `.env` to the other supported value (`v4R2` or `v5R1`) and run the script again.

## 3. Get free testnet TON

1. Open Telegram and start [@testgiver_ton_bot](https://t.me/testgiver_ton_bot).
2. Send `/start`, complete the captcha, and paste your **testnet** wallet address.
3. Wait for about 2 testnet TON. The bot does not always send a second confirmation, so check the balance on [TON Viewer testnet](https://testnet.tonviewer.com).
4. You can request more later with `/get`. One faucet drop is enough for this deploy.

The first outgoing transaction also deploys the wallet contract if it is still `uninit`.

## 4. Configure `.env`

```bash
cp .env.example .env
```

Edit `.env`:

```bash
TESTNET_MNEMONIC=word1 word2 word3 ... word24
WALLET_VERSION=v4R2
```

Use `WALLET_VERSION=v5R1` for wallet.ton.org W5 wallets.

`TONCENTER_API_KEY` is optional. Without a key, TON Center allows about 1 request per second. A free testnet key can be created in the [@toncenter](https://t.me/toncenter) Telegram bot.

Collection name, description, image, metadata URLs, and royalty can be changed in `deploy.config.json` or overridden with the variables listed in `.env.example`.

Default metadata JSON lives in `metadata/`. Getgems reads those files from the public URLs in `deploy.config.json`. If you change the name or image, update the JSON files and host them at a public `https://` URL, then set `COLLECTION_METADATA_URL` and `COLLECTION_COMMON_CONTENT`.

## 5. Deploy the collection and mint the test NFT

```bash
npm run deploy:testnet
```

The script:

1. Derives your testnet wallet from `TESTNET_MNEMONIC`
2. Deploys the NFT collection contract
3. Mints item `#0` to the same wallet
4. Prints the collection address, item address, and explorer links

Example links:

- Collection on TON Viewer: `https://testnet.tonviewer.com/<collection-address>`
- NFT item on TON Viewer: `https://testnet.tonviewer.com/<item-address>`
- Collection on Getgems testnet: `https://testnet.getgems.io/collection/<collection-address>`

## 6. View the NFT

1. Open the TON Viewer links printed by the script. The collection and item accounts should be `active`.
2. Open the Getgems testnet collection link. If the image or name is missing, wait a minute and confirm the metadata URLs open in a browser.
3. In a testnet wallet, the minted NFT should appear under collectibles after the item contract is active.

## Send a TON transfer from a Highload Wallet v2

The Highload Wallet v2 is a separate contract address; Tonkeeper does not natively manage or sign transfers for it. This command signs locally and submits a **testnet TON transfer only**. It does not send anything until you confirm by typing `SEND`.

1. Use a dedicated 12- or 24-word mnemonic with no mainnet funds (TON mnemonics are not network-specific). Add it as `HIGHLOAD_MNEMONIC` in your local `.env`; do not commit `.env` or paste a recovery phrase into chat.
2. Run the command once with your recipient and amount:

   ```bash
   npm run highload:send:testnet -- <recipient-address> <amount-in-TON|max> [text-comment]
   ```

3. The command prints the derived Highload Wallet address. If it has no funds yet, send testnet TON to that address from Tonkeeper, then rerun the command. The first signed request includes the contract's initialization data if needed.
4. Check the printed address, recipient, amount, and balance. Type `SEND` only if they are correct.

Use `max` as the amount to send the wallet balance minus the `0.1 TON` fee reserve. Otherwise, the wallet must retain at least `0.1 TON` beyond the requested amount. This initial tool sends ordinary TON transfers; it does not provide a Tonkeeper send screen or transfer NFTs/jettons.

Highload Wallet v2 has limits on replay-protection storage and cleanup gas. Avoid using it for high-volume workloads unless you monitor those limits; a backlog of expired query IDs can prevent transactions from succeeding.

## Troubleshooting

- **Missing TESTNET_MNEMONIC**: copy `.env.example` to `.env` and paste the 24 words on one line.
- **Balance too low**: request testnet TON from `@testgiver_ton_bot` for the address printed by the script.
- **Wallet address mismatch**: switch `WALLET_VERSION` between `v4R2` and `v5R1`.
- **TON Center rate limit**: wait a few seconds and retry, or set `TONCENTER_API_KEY`.
- **Collection already deployed**: re-running the script skips contracts that are already active and prints the same addresses.
