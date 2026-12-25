# Set up Fren-ly sync

Do this once, on a computer. It uses your own free Cloudflare account.
Never put a code or key in this repository.

## 1. Make the database

1. Sign in to the Cloudflare dashboard and open **D1 SQL database**.
2. Select **Create Database**, name it `fren-ly-sync`, then **Create**.

## 2. Make the Worker

1. Open **Workers & Pages** and select **Create application**.
2. Choose **Start with Hello World!**, then **Get started**.
3. Name it exactly `fren-ly-sync` and select **Deploy**.
4. Open **Edit code**, delete what is there, and paste everything from [worker.js](worker.js).
5. Select **Deploy** (or **Save**, then deploy the new version).

## 3. Connect the two

1. Open the `fren-ly-sync` Worker, then its **Bindings** tab.
2. Select **Add binding**, then **D1 database**.
3. Variable name: `DB`. Database: `fren-ly-sync`. Add it.

## 3b. Turn on pictures (optional)

1. In the same **Bindings** tab, select **Add binding**, then **Workers AI**.
2. Variable name: `AI`. Add it.

If you made the Worker before version 3, also open **Edit code**, replace everything with the current [worker.js](worker.js), and select **Deploy**.
Picture descriptions, and a picture you ask to change, go to Cloudflare's AI unscrambled.

## 4. Add the code from the app

1. In Fren-ly, open **Memory > Sync between devices > Set up here**, then **Copy SYNC_CODE**.
2. In the Worker, open **Settings > Variables and Secrets > Add**.
3. Type: **Secret**. Name: `SYNC_CODE`. Value: paste the code. Select **Deploy**.
4. Open `https://fren-ly-sync.jeryjosep.workers.dev`. It should say "Fren-ly sync is ready." If not, it says what is missing.
5. Back in Fren-ly, tap **Connect**.

## 5. Join your other device

1. On the first device, tap **Copy link code** and save it in a password app.
2. On the other device, set a passcode, then **Memory > Sync between devices > Join another device**, and paste it.

The link code opens your memory and AI keys. Treat it like a password. If every device is lost, it is the only way back in.
