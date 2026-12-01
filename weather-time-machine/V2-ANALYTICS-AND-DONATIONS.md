# Version 2 — visitor analytics activation

Site: https://anagenisis-meteo-v2.onrender.com/

Cloudflare Web Analytics is integrated but **OFF** until its own V2 site token is added. Unlike the existing V1 Cloudflare integration, V2 must have its **own** Web Analytics site registered for hostname `anagenisis-meteo-v2.onrender.com`; never reuse V1's site token.

1. Visit https://dash.cloudflare.com/ and sign in or register for the free account.
2. Select **Web Analytics → Add a site** and enter `anagenisis-meteo-v2.onrender.com`.
3. Choose manual JavaScript snippet installation. Copy only the UUID token from the provided snippet, not your Cloudflare credentials or API keys.
4. Insert that token between the quotes in `weather-time-machine/analytics-config.mjs` on the **experiment/anagenisis-meteo-english-monetization** branch (not main).
5. Render deploys V2 from the experiment branch. Confirm the site has a new live deployment and Cloudflare begins showing visits after browsing the website.

Analytics automatically records aggregated traffic metrics only after token activation. It must not be used to collect bank account, payment, form or personal information. No analytics script is loaded while the token is empty.

For optional donations, `support.mjs` also intentionally leaves `DONATION_URL` empty. Use a public HTTPS page from Ko-fi or Buy Me a Coffee only after verifying the checkout/receipt display and confirming tax treatment with a licensed Greek accountant. Do not publish a personal IBAN or email/payment credentials.
