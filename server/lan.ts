// Addresses players can use to reach this server from the local network.
import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os'

type Interfaces = Record<string, NetworkInterfaceInfo[] | undefined>

/**
 * `LAN_URL` (comma-separated, for Docker where the container cannot see the host IP) wins;
 * otherwise every non-internal IPv4 address of this machine with `port`.
 */
export function lanUrls(port: number, env: string | undefined, interfaces: Interfaces = networkInterfaces()): string[] {
  const fromEnv = (env ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter((s) => /^https?:\/\/[^\s/]+$/i.test(s))
  if (fromEnv.length > 0) return fromEnv
  const found: string[] = []
  for (const list of Object.values(interfaces)) {
    for (const info of list ?? []) {
      if (info.family === 'IPv4' && !info.internal) found.push(`http://${info.address}:${port}`)
    }
  }
  return found
}
