# Deepvein

Write or record a message to yourself. It's emailed back on New Year's Eve, or any date up to a year away.

The trivia game that used to be here is in the history of `main` before this change (last commit `27f16d1`). The iPhone app is built from that code.

## How it works

- `public/` is the site: plain HTML, CSS and JavaScript. Deploying runs `scripts/build.mjs`, which builds the styles and scripts into each page in `dist/`.
- `src/worker.ts` is the Cloudflare Worker: saves messages, confirms emails, and every 5 minutes sends whatever is due.
- Messages live in D1, recordings in R2, email goes through Cloudflare Email Sending.
- Messages open at 6 pm on the chosen date in the writer's time zone. The default is New Year's Eve; in December that means the end of next year.
- The longest wait is one year, or the next New Year's Eve if that's a few days later. Keep the domain, Cloudflare plan and database running until every sealed message has been sent.
- A message is only emailed if its address was confirmed. The private link opens it on the day either way.
- `/privacy/`, `/support/`, `/game/` and `/party/*` must stay: the iPhone app links to them.

## Gifts and payments

- Someone can pay RM5 to send a letter to another person. Billplz takes the payment by FPX or e-wallet, then calls `/api/billplz`.
- The option stays hidden until all three secrets are set, so the site can launch without it:

```bash
npx wrangler secret put BILLPLZ_KEY          # API Secret Key
npx wrangler secret put BILLPLZ_SIGNATURE    # X Signature Key, turn on X Signature Callback URL
npx wrangler secret put BILLPLZ_COLLECTION   # a collection's ID
```

- FPX works by default at Billplz. For Touch 'n Go and other e-wallets, activate DuitNow QR there, then change `PAY_WITH` in `wrangler.jsonc`.
- To try it with fake money, use a billplz-sandbox.com account and set `BILLPLZ_URL` to `https://www.billplz-sandbox.com/api/v3`.
- Paid gifts are delivered even if the sender never opens their receipt. Refunds are made by hand in Billplz.

## Reminder list

People who tick the box and confirm their email are in the `reminders` table. Nothing sends to it automatically: Cloudflare Email Sending doesn't allow marketing email, so use a newsletter service. Put `https://deepvein.app/stop/<stop_key>` in every email, and export a fresh list each time so people who stopped are left out:

```bash
npx wrangler d1 execute DB --remote --json --command "SELECT email, stop_key FROM reminders"
```

## Go live

Once, in the Cloudflare dashboard:

1. Switch to the Workers Paid plan. The free plan can't email the public.
2. Turn on R2.
3. Under Email Sending, add `deepvein.app` as a sending domain.

After that, every push to `new-year-messages` goes live by itself: the Cloudflare Worker `deepvein` builds from this branch with the deploy command `npm run deploy`. To launch the game's website again, set the branch to `main`, the build command to `npx expo export -p web` and the deploy command to `npx wrangler deploy`.

To deploy by hand instead, with Node 22.19 or newer:

```bash
npm install
npx wrangler login
npm run deploy   # updates the database, then the live site (on a brand-new account, run npx wrangler deploy once first)
```

New accounts start with a low daily email limit. Check it under Email Sending > Settings > Limits, and request an increase well before New Year's Eve. Anything over the limit waits and goes out on later runs.

## Develop

```bash
npm run dev         # http://localhost:8787, emails are written to files, not sent
npm test && npm run typecheck
curl localhost:8787/cdn-cgi/handler/scheduled   # run the email timer
```
