import type { RemoteInfo } from 'node:dgram'
import { setTimeout } from 'node:timers/promises'
import { UdpProtocol, Command, type NetworkMessage } from './network/protocol.js'
import { CipherV1 } from './crypto/cipher-v1.js'
import { getBroadcastAddresses } from './network/network-utils.js'
import { createDeviceInfo, deviceInfoEquals, type DeviceInfo } from '../domain/device-info.js'

/**
 * Discovery events
 */
/* eslint-disable no-unused-vars */
export interface DiscoveryEvents {
  deviceFound: (deviceInfo: DeviceInfo) => void
  deviceUpdate: (deviceInfo: DeviceInfo) => void
  error: (error: Error) => void
}
/* eslint-enable no-unused-vars */

/**
 * Discovery class for finding Gree devices on the network
 * Emits events when devices are found or updated
 */
export class Discovery extends UdpProtocol {
  private static readonly SCAN_PORT = 7000
  private devices: DeviceInfo[] = []
  private allowLoopback: boolean

  constructor(options?: { timeout?: number; allowLoopback?: boolean }) {
    super(options?.timeout ?? 2000)
    this.allowLoopback = options?.allowLoopback ?? false
    this.cipher = new CipherV1()
  }

  /**
   * Get all discovered devices
   */
  getDevices(): DeviceInfo[] {
    return [...this.devices]
  }

  /**
   * Scan for devices on the network
   * @param waitFor - Optional time to wait in seconds for responses
   * @param broadcastAddresses - Optional specific broadcast addresses to scan
   * @returns Promise that resolves with discovered devices
   */
  async scan(waitFor?: number, broadcastAddresses?: string[]): Promise<DeviceInfo[]> {
    if (!this.socket) {
      this.socket = await this.createSocket({ broadcast: true, reuseAddr: true })
    }

    const addresses = broadcastAddresses ?? getBroadcastAddresses(this.allowLoopback)

    if (addresses.length === 0) {
      throw new Error('No broadcast addresses found')
    }

    // Send scan message to all broadcast addresses
    const scanMessage: NetworkMessage = { t: Command.Scan }

    // Send to each address sequentially with small delay
    for (const addr of addresses) {
      try {
        // Note: scan message should NOT be encrypted (no pack field)
        await this.send(scanMessage, addr, Discovery.SCAN_PORT)
        // Small delay between broadcasts
        await setTimeout(50)
      } catch (error) {
        this.emit('error', new Error(`Failed to send to ${addr}: ${error}`))
      }
    }

    // Wait for responses if requested
    if (waitFor && waitFor > 0) {
      await setTimeout(waitFor * 1000)
    }

    return this.getDevices()
  }

  /**
   * Handle incoming messages
   */
  protected onMessage(message: NetworkMessage, rinfo: RemoteInfo): void {
    const pack = message.pack as Record<string, unknown> | undefined

    if (!pack || typeof pack !== 'object') {
      return
    }

    // Extract device information from scan response
    const mac = (pack.mac as string) ?? (pack.cid as string)
    const name = pack.name as string | undefined
    const brand = pack.brand as string | undefined
    const model = pack.model as string | undefined
    const version = pack.ver as string | undefined

    if (!mac) {
      return
    }

    const deviceInfo = createDeviceInfo(rinfo.address, rinfo.port, mac, name, brand, model, version)

    this.handleDeviceFound(deviceInfo)
  }

  /**
   * Handle device found/updated
   */
  private handleDeviceFound(deviceInfo: DeviceInfo): void {
    // Check if device already exists
    const existingIndex = this.devices.findIndex((d) => deviceInfoEquals(d, deviceInfo))

    if (existingIndex >= 0) {
      const existing = this.devices[existingIndex]!

      // Check if IP changed
      if (existing.ip !== deviceInfo.ip) {
        this.devices[existingIndex] = deviceInfo
        this.emit('deviceUpdate', deviceInfo)
      }
    } else {
      // New device
      this.devices.push(deviceInfo)
      this.emit('deviceFound', deviceInfo)
    }
  }

  /**
   * Clear discovered devices
   */
  clear(): void {
    this.devices = []
  }

  /**
   * Type-safe event listener registration
   */
  on<K extends keyof DiscoveryEvents>(event: K, listener: DiscoveryEvents[K]): this {
    return super.on(event, listener)
  }

  /**
   * Type-safe event emitter
   */
  emit<K extends keyof DiscoveryEvents>(
    event: K,
    ...args: Parameters<DiscoveryEvents[K]>
  ): boolean {
    return super.emit(event, ...args)
  }
}
