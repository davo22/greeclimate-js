import { networkInterfaces } from 'node:os'

/**
 * Network interface information
 */
export interface NetworkInterface {
  address: string
  broadcast?: string
  netmask: string
  family: string
}

/**
 * Get all broadcast addresses from network interfaces
 */
export const getBroadcastAddresses = (allowLoopback = false): string[] => {
  const interfaces = networkInterfaces()
  const broadcasts: string[] = []

  for (const [_name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue

    for (const addr of addrs) {
      if (addr.family !== 'IPv4') continue

      const isLoopback = addr.address.startsWith('127.')

      if (isLoopback && !allowLoopback) continue

      // Calculate broadcast address if not provided
      if (addr.address && addr.netmask) {
        const broadcast = calculateBroadcast(addr.address, addr.netmask)
        if (broadcast) {
          broadcasts.push(broadcast)
        }
      }
    }
  }

  return [...new Set(broadcasts)] // Remove duplicates
}

/**
 * Calculate broadcast address from IP and netmask
 */
const calculateBroadcast = (ip: string, netmask: string): string | null => {
  try {
    const ipParts = ip.split('.').map(Number)
    const maskParts = netmask.split('.').map(Number)

    if (ipParts.length !== 4 || maskParts.length !== 4) return null

    const broadcast = ipParts.map((part, i) => {
      const mask = maskParts[i]
      if (mask === undefined) return 0
      return part | (~mask & 0xff)
    })

    return broadcast.join('.')
  } catch {
    return null
  }
}

/**
 * Validate IPv4 address
 */
export const isValidIPv4 = (ip: string): boolean => {
  const parts = ip.split('.')
  if (parts.length !== 4) return false

  return parts.every((part) => {
    const num = parseInt(part, 10)
    return num >= 0 && num <= 255 && part === num.toString()
  })
}
