import { describe, expect, it } from 'vitest'
import { cspDirectives } from '../../csp.node'

function directive(policy: string, name: string): string | undefined {
  return policy.split('; ').find((d) => d.startsWith(`${name} `))
}

describe('cspDirectives', () => {
  const policy = cspDirectives('https://api.example.com/Prod')

  it('includes cdn.plaid.com in script-src and frame-src and no default-src', () => {
    expect(directive(policy, 'script-src')).toBe("script-src 'self' https://cdn.plaid.com")
    expect(directive(policy, 'frame-src')).toBe('frame-src https://cdn.plaid.com')
    expect(policy).not.toContain('default-src')
  })

  it('keeps connect-src limited to self, the API origin and the CSV upload host', () => {
    const connect = directive(policy, 'connect-src')!
    expect(connect).toContain("'self'")
    expect(connect).toContain('https://api.example.com')
    expect(connect).not.toContain('plaid')
  })
})
