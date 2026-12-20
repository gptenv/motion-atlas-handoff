# Motion Atlas Handoff

A browser-local workspace and MCP service for creating animation sprite handoffs. Load image frames, reorder them, set durations, pack an atlas, preview animation and export a ZIP with SHA-256 checksums. Source images stay in the browser.

[Open the live workspace](https://motion-atlas-handoff.pages.dev/) · [MCP endpoint](https://motion-atlas-handoff.pages.dev/mcp)

## Browser workflow

Load the sample or select PNG, JPEG or WebP frames. Adjust ordering, durations, atlas width and padding, then build. Download an alpha-preserving PNG atlas with Phaser-style JSON, CSS, timing data and a checksum manifest in a ZIP. The ZIP also includes a LoaF archive of metadata, a PNGSpeak carrier of that archive, and a gptgif carrier when the archive fits its 8 KiB limit. Source pixels are excluded from the carriers. A separate GIF preview uses a white matte. The verification panel checks included files against the supplied manifest and decodes the visual carriers to compare them with the LoaF archive. Obtain a trusted copy of the manifest to establish authenticity.

Up to eight frames can be exported free. Batch exports support up to 128 frames within a 16-megapixel atlas limit. The browser can verify a US$3 Stripe checkout session when the operator has configured the Stripe secret. Local UI restrictions are not a security boundary.

## MCP and payments

Nine MCP tools plan and validate atlases, generate timelines and metadata, compare revisions, encode and verify LoaF metadata, and describe payment options. Send JSON with a `frames` array of `name`, `width`, `height` and optional `duration` to `POST /v1/preview` for up to eight frames. Optional `options` fields are `width`, `padding` and `powerOfTwo`.

`POST /v1/atlas-report` produces a metadata report for up to 128 frames for US$3 in x402 USDC on Base. Stripe checkout uses `POST /v1/checkout` and `POST /v1/stripe-report` with the session ID in `stripe-checkout-session` and the identical JSON body. Configure `STUDIO_STRIPE_SECRET_KEY` for Stripe. Manual payment methods are listed at `GET /payments` and require separate delivery arrangements. The API never receives image pixels.

## Development

Use Node.js 22 or newer. Run `npm ci`, `npm test`, and `npm run build:pages`. Run `node serve.mjs` to open the local workspace at http://127.0.0.1:18877. The build creates a Cloudflare Pages advanced-mode Worker module at `pages/_worker.js`. The deployment script requires the Cloudflare CLI, account credentials and the `nodejs_compat` flag. Requests share account quotas and may incur usage charges.

MIT licensed.

The LoaF and visual codec implementation is adapted from the [Media Lab](https://github.com/gptenv/loaf-gptgif-pngspeak-media-lab). Its original MIT notice is in `LICENSE-loaf`.
