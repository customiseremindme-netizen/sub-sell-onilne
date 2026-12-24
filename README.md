# SubSell

An online shop for digital products and prepaid subscriptions in India: storefront, customer accounts, payments, automatic delivery and an admin area.

"SubSell" is a placeholder. Change the name in **Admin > Settings**.

## What it sells

| Type | How the buyer gets it |
| --- | --- |
| Download | You upload files. Buyers download them from their account. |
| Licence key or code | You paste a list of keys. Each buyer gets their own as soon as they pay. |
| Activation | You set it up after payment: on the buyer's mobile number or email, or by sending a link or code. |
| Membership | Opens every download you mark as included, for as long as it runs. |

Plans are prepaid. Nothing is charged automatically: customers are reminded 7 days and 1 day before the end, and a renewal starts when the current period ends.

Every plan says how it arrives, how long that takes, what the buyer has to give, the warranty and its limits **before** payment. Buyers can pay with only a name, mobile number and email. An account is made for them, and they choose a password afterwards.

## Add and price products

**Admin > Products > Edit many at once in a spreadsheet** downloads every plan as a CSV file for Excel or Google Sheets. Change it and import it again.

- One row is one plan. A new product name adds a product, as a hidden draft unless `status` says `active`.
- Empty cells change nothing. If any row has a mistake, nothing is imported and every mistake is listed.
- `supplier_cost` and `supplier_note` are private. Customers never see them, and staff see the note but not the cost. Keep files that contain them out of Git.
- `official_price` is shown crossed out. Use it only for what the brand charges today for the same plan.

Links shared on WhatsApp and social media show the plan's card, name and price. A new price makes a new picture.

Each order shows your supplier note, so whoever delivers it knows where to buy the plan. **Message the customer** on the same page asks for a one-time code when a brand sends one.

Settings also hold the home page headline, a combo offer (off at first) and refer and earn. If an offer would sell a plan below its cost, Settings says which one.

## Run it on your computer

You need Node.js 22 or newer and MySQL 8 or MariaDB 10.6 or newer.

```bash
npm install
cp .env.example .env          # then fill in the "Required" part
npm run db:migrate            # creates the tables
npm run db:seed -- --demo     # policies, answers and 12 fictional sample products
npm run admin:create -- you@example.com "Your name"
npm run dev                   # http://localhost:3000
```

`admin:create` prints a one-time link where you choose your password. Then sign in, turn on 2-step sign-in when asked, and open `/admin`.

On `localhost`, checkout offers a **Test payment**, so you can try the whole journey without moving money.

## Put it online (Hostinger or any Node.js host)

1. Create a MySQL database. On Hostinger, connect to `127.0.0.1`, not `localhost`.
2. Add the variables from `.env.example` in the hosting panel. Set `APP_URL` to your `https://` address.
3. Set `STORAGE_DIR` to a folder **outside** the app folder. Otherwise the next deploy deletes the files you sell.
4. Build with `npm run build` and start with `npm start`.
5. Once, against the live database, run `npm run db:migrate`, `npm run db:seed` (without `--demo`) and `npm run admin:create`.
6. Open **Admin > Overview**. It lists whatever is still missing.

### Payments

Both are set up in **Admin > Settings > Payments**. Changing them needs your password.

- **Razorpay** (UPI, cards, net banking, wallets): paste the key ID and key secret. The shop checks them with Razorpay, saves them encrypted and shows the webhook address, secret and events to copy into Razorpay. With Razorpay's test keys only staff can pay, because its test cards are public.
- **UPI by hand**: enter your UPI ID. Customers pay in their UPI app and enter the reference, and you approve each order after checking your bank.

Until one of them works, the cart and checkout say that the shop is not taking payments yet and offer WhatsApp or the contact form instead.

`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` on the server work too. Keys saved in the admin area come first.

### Email

Connect a mailbox in **Admin > Settings > Email**. The shop sends a test message first and saves the details, encrypted, only if that works. The `SMTP_` variables on the server work too.

Without a mailbox nothing is sent, password resets included, and no page promises an email. You can still help a customer who cannot sign in: **Admin > Customers > their name > Make a password link** gives you a link to send them on WhatsApp.

### Order alerts on your phone

**Admin > Overview > Alerts on this device** sends a notification for every new order, payment to check, customer message and low stock. On an iPhone, add the admin to the Home Screen first (Share > Add to Home Screen) and turn alerts on there. Alerts need no other service or account.

### Automation

The app runs these jobs itself every 5 minutes: finding payments whose notice got lost, closing unpaid orders, delivering orders that waited for stock, renewal reminders, ending plans, low stock alerts and resending failed email.

If your host puts the app to sleep, call this every 5 minutes from a scheduler. It is safe to leave the built-in timer on as well:

```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://YOUR-DOMAIN/api/cron
```

### Backups

Back up three things: the database, the `STORAGE_DIR` folder and `ENCRYPTION_KEY`. Without that key, stored licence keys and delivery details cannot be read again, by anyone.

## Before you open

- Fill in your legal name, address, support contact and Grievance Officer in Settings. They appear in the footer, invoices and policies.
- Have a lawyer read the pages under **Admin > Pages and answers**. They are a careful starting point, not legal advice.
- Sell only what you own or are authorised to resell. Selling shared logins to other companies' services usually breaks their terms, and payment providers close accounts over it.
- Delete the sample products.

## Security

- Passwords are hashed with scrypt. Session, reset and recovery tokens are stored only as hashes.
- 2-step sign-in is required for the admin area. Accounts lock for 15 minutes after 8 wrong passwords, and sign-in, reset, checkout and support forms are rate limited.
- Licence keys, delivery notes and 2-step secrets are encrypted with AES-256-GCM.
- Payment notices must carry a valid signature and the exact amount. Reporting the same payment twice delivers once.
- Files are private and ownership is checked on every download. Uploaded pictures are re-encoded.
- Payment keys and the mailbox password are encrypted, never shown again, and need the administrator's password to change. The other administrators are alerted.
- "Find your order" needs the order number and the mobile number, shows only the progress, and is rate limited.
- Strict Content Security Policy with nonces, HSTS, clickjacking protection and same-origin checks.
- Staff see orders, stock, support and reviews. Only administrators see customers, supplier costs, money settings and exports. Every admin action is logged.

## Tests

```bash
npm run typecheck
npm test                      # needs an empty database whose name ends in _test
```

Set `TEST_DATABASE_URL` to use a database other than `mysql://subsell:devpass@127.0.0.1:3306/subsell_test`. Tests wipe that database, and refuse to run on one whose name does not end in `_test`.

## Where things are

| Folder | Contents |
| --- | --- |
| `src/app/(store)`, `src/app/(auth)`, `src/app/admin` | Pages |
| `src/actions` | Form handling, each with its own permission check |
| `src/lib/orders.ts` | Prices, payment, delivery and refunds |
| `src/lib/jobs.ts` | Automation |
| `src/db/schema.ts`, `drizzle/` | Tables and migrations (`npm run db:generate` after a change) |
| `content/legal` | First versions of the policies. After seeding, edit them in the admin |
