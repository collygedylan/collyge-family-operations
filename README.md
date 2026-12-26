# Collyge Family Operations

## Morning quickstart

- [ ] On the setup computer, use `SETUP_STATUS.md` to confirm the Apps Script web app is deployed, the Sheets tabs are ready and the Drive folders are connected. Verify the family passcode in the local `.env.local` file. Keep it out of Git, screenshots and chat.
- [ ] Open [Collyge Family Operations](https://collygedylan.github.io/collyge-family-operations/) in Android Chrome or iPhone Safari.
- [ ] Tap **📲 Download App**. Follow the install prompt on Android. On iPhone, use **Share → Add to Home Screen** and tap **Add**.
- [ ] Open the app from the home screen. Sign in with the family passcode and your username.

| Family member | Username |
| --- | --- |
| Dylan | `dylan_collyge` |
| Clarissa | `clarissa_collyge` |
| Jeff | `jeff_collyge` |
| Karen | `karen_collyge` |
| Boston | `boston_collyge` or `bpston_collyge` |

- [ ] Check all seven workspaces appear. Confirm sync before leaving Wi-Fi. After field work, reconnect and check that pending changes have cleared.

## Open the shop

1. In **Wood Shop & QR Manuals**, confirm stock and the kit price. In **Online Store & Shipping**, select each product and save its matching Stripe Payment Link. Configure shipping addresses for physical orders and dates or pickup details for reservations in Stripe.
2. Check **Published**, save the listing, then turn **Storefront Live** on. After syncing, open the [public shop](https://collygedylan.github.io/collyge-family-operations/#shop) while signed out. Check the product, price, checkout destination and [sample assembly manual](https://collygedylan.github.io/collyge-family-operations/#manual/CEDAR-PLANTER-FP24).
3. Verify the payment in Stripe, then use **Record a paid order**. Payment Links do not import orders automatically. Use a unique reference per shipment or pickup.
4. Check packed dimensions in inches and weight in ounces. **Export Open Orders CSV for Pirate Ship** includes shipments only. After printing the label, enter tracking and confirm shipment once. Check **Carton already deducted at build** when applicable. Pickup orders use **Confirm collection**.

## Release checks

Pushes to `main` and manual runs of **Deploy Collyge Family Operations** run the AST and all-module gates before deploying GitHub Pages. Check the [deployment run](https://github.com/collygedylan/collyge-family-operations/actions/workflows/cfo-deploy-pages.yml), then refresh the app on a phone. A successful deployment does not verify a Drive upload or a Stripe payment.
