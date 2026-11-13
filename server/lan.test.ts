import type { NetworkInterfaceInfo } from 'node:os'
import { describe, expect, it } from 'vitest'
import { lanUrls } from './lan.ts'

const nic = (address: string, internal = false, family: 'IPv4' | 'IPv6' = 'IPv4') =>
  ({ address, internal, family }) as NetworkInterfaceInfo

describe('lanUrls', () => {
  it('prefers LAN_URL', () => {
    expect(lanUrls(8080, 'http://a:1/, https://b.example', { eth: [nic('192.168.0.2')] })).toEqual(['http://a:1', 'https://b.example'])
  })
  it('lists non-internal IPv4 addresses with the port', () => {
    const ifs = { lo: [nic('127.0.0.1', true)], eth: [nic('192.168.0.2'), nic('fe80::1', false, 'IPv6')], wl: undefined }
    expect(lanUrls(5173, undefined, ifs)).toEqual(['http://192.168.0.2:5173'])
  })
})
