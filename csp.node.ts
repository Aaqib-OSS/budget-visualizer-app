/**
 * Presigned CSV upload target for `connect-src`.
 *
 * resourceQuerier's `createCsvImport` signs a `PutObjectCommand` against the
 * bucket named by SSM `/dev/resourceQuerier/s3/transactionsBucket` — currently
 * `transactions-bucket` in `us-east-1`. AWS SDK v3 emits virtual-hosted-style
 * URLs for DNS-compatible bucket names; both the region-qualified and the legacy
 * bare form are allowed so an SDK or endpoint-config change doesn't break
 * uploads. Path-style (`s3.<region>.amazonaws.com/<bucket>`) is deliberately
 * excluded — it would allowlist every bucket on that endpoint.
 *
 * If the bucket or region changes, this must change with it.
 */
const CSV_UPLOAD_ORIGINS = [
  'https://transactions-bucket.s3.us-east-1.amazonaws.com',
  'https://transactions-bucket.s3.amazonaws.com',
]

const PLAID_ORIGIN = 'https://cdn.plaid.com'

/** Origin only — CSP source expressions match on scheme/host/port, not path. */
function originOf(url: string): string | null {
  try {
    return new URL(url).origin
  } catch {
    return null
  }
}

/**
 * Directives injected into the built `index.html`.
 *
 * `script-src 'self'` blocks injected inline script and foreign script hosts.
 * `connect-src` is the other half of the same goal: the session bearer token
 * lives in localStorage, so restricting where the page may send data is what
 * stops an injected script from exfiltrating it.
 *
 * The `connect-src` allowlist is derived from the *same* `VITE_APIGATEWAY_URL`
 * that `src/constants.ts` builds the client's `baseURL` from, read through
 * `loadEnv` so `.env` files are honoured exactly as the client sees them. That
 * shared origin is deliberate: the policy cannot drift from the URL the app
 * actually calls. When the variable is unset the client falls back to a relative
 * `/api/v1`, which `'self'` already covers.
 *
 * `https://cdn.plaid.com` is allowed in `script-src` and `frame-src` for Plaid
 * Link (the script, and the iframe it renders). Accepted risk: Plaid's script
 * then runs on the origin that holds the bearer token in localStorage. Accepted
 * because it is Plaid's own script and it loads only when the admin clicks Link
 * (see `src/utils/loadPlaidLink.ts`), never on page load.
 *
 * Still no `default-src`: it would inherit into directives this app has not been
 * audited against (`img-src`, `font-src`, `style-src` — d3 sets inline styles),
 * and a miss there fails closed in production only.
 *
 * `frame-ancestors` remains absent because it is ignored when CSP is delivered
 * via meta tag. It, HSTS, and a full `default-src` policy belong on the
 * CloudFront response headers, where `Content-Security-Policy-Report-Only` can
 * validate a stricter policy before enforcing it.
 */
export function cspDirectives(apiGatewayUrl: string): string {
  const apiOrigin = apiGatewayUrl ? originOf(apiGatewayUrl) : null
  const connectSrc = ["'self'", ...(apiOrigin ? [apiOrigin] : []), ...CSV_UPLOAD_ORIGINS]

  return [
    `script-src 'self' ${PLAID_ORIGIN}`,
    `connect-src ${connectSrc.join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-src ${PLAID_ORIGIN}`,
  ].join('; ')
}
