import tailwindcss from '@tailwindcss/vite'
import { visualizer } from 'rollup-plugin-visualizer'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import solid from '@solidjs/vite-plugin'
import { tsconfigPathAliases } from './aliases.node.ts'
import { cspDirectives } from './csp.node.ts'

const LAMBDA_DEV_URL = 'http://127.0.0.1:3000'
const API_GATEWAY_FALLBACK = 'https://a4j9exec83.execute-api.us-east-1.amazonaws.com/Prod'

const CHARSET_META = /<meta\s+charset=["']?[^">]*["']?\s*\/?>/i

/**
 * Build-only: the dev server injects an inline HMR preamble and opens a
 * websocket, both of which `script-src 'self'` / `connect-src` would block.
 */
function cspMetaTags(apiGatewayUrl: string): Plugin {
  return {
    name: 'csp-meta-tags',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => {
        const charset = CHARSET_META.exec(html)
        if (!charset) {
          throw new Error('index.html has no <meta charset> to anchor the CSP meta after')
        }

        // Insert immediately after <meta charset> — before the module script, so
        // the policy is in force when it loads, but after the charset
        // declaration, which the HTML spec wants first in <head>.
        const meta =
          `\n    <meta http-equiv="Content-Security-Policy" content="${cspDirectives(apiGatewayUrl)}" />` +
          `\n    <meta name="referrer" content="strict-origin-when-cross-origin" />`

        return html.replace(charset[0], `${charset[0]}${meta}`)
      },
    },
  }
}

/**
 * Opt-in bundle treemap (`bun run analyze:bundle`), the Vite counterpart of
 * `@next/bundle-analyzer`. Gated on `ANALYZE=true` so a normal build pays
 * nothing for it. Written outside `dist/` so the report can never ship with a
 * deploy; gzip and brotli sizes are what the browser actually downloads.
 */
function bundleAnalyzer(): Plugin[] {
  if (process.env.ANALYZE !== 'true') return []
  return [
    visualizer({
      filename: 'bundle-stats/index.html',
      template: 'treemap',
      title: 'budget-visualizer-app bundle',
      gzipSize: true,
      brotliSize: true,
      open: !process.env.CI,
    }) as Plugin,
  ]
}

export default defineConfig(({ mode }) => {
  // Third arg '' loads every var, not just the VITE_-prefixed ones, so
  // VITE_PROXY_LOCAL_LAMBDA set in a `.env` file works the same as in the shell.
  // Plain `process.env` would miss `.env` entirely — and the client *does* read
  // it via import.meta.env, so the CSP would allowlist the wrong origin.
  const env = loadEnv(mode, process.cwd(), '')

  const apiGatewayUrl = env.VITE_APIGATEWAY_URL ?? ''
  /** Dev proxy needs a concrete target even when the env var is absent. */
  const proxyTarget = apiGatewayUrl || API_GATEWAY_FALLBACK
  const apiV1Target = env.VITE_PROXY_LOCAL_LAMBDA === '1' ? LAMBDA_DEV_URL : proxyTarget

  return {
    plugins: [tailwindcss(), solid(), cspMetaTags(apiGatewayUrl), ...bundleAnalyzer()],
    server: {
      host: 'localhost',
      port: 5173,
      proxy: {
        '/api/v1': {
          target: apiV1Target,
          changeOrigin: true,
        },
        // Fallback when local Lambda was used but died: baseURL becomes /api/gateway; paths must map to .../api/v1/*
        '/api/gateway': {
          target: proxyTarget,
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api\/gateway/, '/api/v1'),
        },
      },
    },
    resolve: {
      alias: tsconfigPathAliases(),
    },
  }
})
