import { BaseDevice, type BaseDeviceOptions } from './base-device.js'
import { CipherV1 } from '../crypto/cipher-v1.js'
import { CipherV2 } from '../crypto/cipher-v2.js'
import type { GreeMqttClient, MqttDeviceMessage } from '../cloud/gree-mqtt-client.js'
import type { DeviceInfo } from '../../domain/device-info.js'
import { DeviceProperty } from '../../domain/enums.js'

/**
 * Cloud device configuration
 */
export interface CloudDeviceConfig {
  /** Device MAC address */
  mac: string
  /** Device encryption key (from Cloud API) */
  key: string
  /** Device name (optional) */
  name?: string
  /** Cipher version (1 = ECB, 2 = GCM), defaults to 1 */
  cipherVersion?: 1 | 2
}

/**
 * Options for CloudDevice
 */
export interface CloudDeviceOptions extends BaseDeviceOptions {
  /** Timeout for command responses in ms */
  commandTimeout?: number
}

/**
 * Cloud device connected via MQTT
 *
 * Communicates with Gree devices through the Gree Cloud MQTT broker.
 * Supports both CipherV1 (AES-128-ECB) and CipherV2 (AES-128-GCM).
 *
 * @example
 * ```typescript
 * const mqttClient = new GreeMqttClient(userId, token)
 * await mqttClient.connect()
 *
 * const device = new CloudDevice(mqttClient, {
 *   mac: 'c03937a616ab00',
 *   key: 'vyJb0KU05QjdCiZm',
 *   name: 'Office AC'
 * })
 *
 * await device.connect()
 * await device.updateState()
 *
 * device.setState({ power: true, targetTemperature: 24 })
 * await device.pushStateUpdate()
 * ```
 */
export class CloudDevice extends BaseDevice {
  private mqttClient: GreeMqttClient
  private config: Required<Omit<CloudDeviceConfig, 'cipherVersion'>> & { cipherVersion: 1 | 2 }
  private parentMac: string
  private childMac: string
  private commandTimeout: number
  private responseHandler: (() => void) | null = null

  constructor(mqttClient: GreeMqttClient, config: CloudDeviceConfig, options?: CloudDeviceOptions) {
    // Create DeviceInfo from config
    const deviceInfo: DeviceInfo = {
      ip: 'mqtt.gree.com',
      port: 8883,
      mac: config.mac,
      name: config.name ?? config.mac,
    }

    super(deviceInfo, options)

    this.mqttClient = mqttClient
    this.config = {
      mac: config.mac,
      key: config.key,
      name: config.name ?? config.mac,
      cipherVersion: config.cipherVersion ?? 1,
    }
    this.commandTimeout = options?.commandTimeout ?? 10000

    // Create cipher based on version
    this.cipher = this.config.cipherVersion === 2
      ? new CipherV2(this.config.key)
      : new CipherV1(this.config.key)

    // Detect parent/child devices
    this.childMac = this.config.mac
    this.parentMac = this.detectParentMac(this.config.mac)

    // Setup message handler
    this.setupMessageHandler()
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Temperature offset - cloud MQTT does NOT use offset
  // ─────────────────────────────────────────────────────────────────────────────

  protected applyTemperatureOffset(temp: number): number {
    // Cloud MQTT does not use temperature offset
    return temp
  }

  protected removeTemperatureOffset(temp: number): number {
    // Cloud MQTT returns raw temperature values
    return temp
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Connection management
  // ─────────────────────────────────────────────────────────────────────────────

  async connect(): Promise<void> {
    if (this.connected) return

    await this.mqttClient.subscribeToDevice(this.parentMac)
    this.connected = true
    this.emit('connected')
  }

  async disconnect(): Promise<void> {
    if (!this.connected) return

    await this.mqttClient.unsubscribeFromDevice(this.parentMac)
    this.connected = false
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // State operations
  // ─────────────────────────────────────────────────────────────────────────────

  async updateState(): Promise<void> {
    if (!this.connected) {
      await this.connect()
    }

    return new Promise((resolve) => {
      const handler = (): void => {
        this.off('stateUpdate', handler)
        resolve()
      }

      this.on('stateUpdate', handler)

      // Request all common properties
      const cols = Object.values(DeviceProperty).map((p) => p.toString())

      this.mqttClient.publishCommand(
        this.parentMac,
        { t: 'status', cols },
        this.cipher!,
        this.childMac
      )
    })
  }

  async pushStateUpdate(): Promise<void> {
    if (this.dirtyProperties.size === 0) return

    if (!this.connected) {
      await this.connect()
    }

    const updates = this.getPendingUpdates()

    // MQTT requires sending commands one by one, waiting for response
    // Order: Mode first, then other settings, Power last
    const commands = this.buildCommandSequence(updates)

    for (const cmd of commands) {
      await this.sendCommand(cmd.opt, cmd.p)
    }

    this.clearDirtyProperties()
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Internal helpers
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Detect parent MAC from child MAC
   * For devices ending with '00' and longer than 12 chars, strip last 2 chars
   */
  private detectParentMac(mac: string): string {
    if (mac.endsWith('00') && mac.length > 12) {
      return mac.slice(0, -2)
    }
    return mac
  }

  /**
   * Setup handler for incoming MQTT messages
   */
  private setupMessageHandler(): void {
    this.mqttClient.on('message', (topic: string, payload: MqttDeviceMessage) => {
      // Check if message is for this device
      if (!topic.includes(this.parentMac) && !topic.includes(this.childMac)) {
        return
      }

      // Handle response messages (command acknowledgments)
      if (topic.includes('response/')) {
        if (this.responseHandler) {
          this.responseHandler()
          this.responseHandler = null
        }
        return
      }

      // Handle status messages
      if (topic.includes('status/') && payload.pack) {
        try {
          const decrypted = this.cipher!.decrypt(payload.pack)
          this.handleStatusUpdate(decrypted)
        } catch {
          // Silently ignore decryption errors
        }
      }
    })
  }

  /**
   * Handle status update from device
   */
  private handleStatusUpdate(data: Record<string, unknown>): void {
    if (data.t === 'dat' && Array.isArray(data.cols) && Array.isArray(data.dat)) {
      this.handleDataResponse(data.cols as string[], data.dat as unknown[])
    }
  }

  /**
   * Build command sequence with proper ordering
   * Mode first, Power last (required for commercial/parent-child devices)
   */
  private buildCommandSequence(updates: Record<string, unknown>): Array<{ opt: string[]; p: unknown[] }> {
    const commands: Array<{ opt: string[]; p: unknown[] }> = []
    const remaining = { ...updates }

    // Mode first
    if (DeviceProperty.Mode in remaining) {
      commands.push({ opt: [DeviceProperty.Mode], p: [remaining[DeviceProperty.Mode]] })
      delete remaining[DeviceProperty.Mode]
    }

    // Temperature with bit
    if (DeviceProperty.TemperatureSet in remaining) {
      const tempOpt = [DeviceProperty.TemperatureSet]
      const tempP = [remaining[DeviceProperty.TemperatureSet]]

      if (DeviceProperty.TemperatureBit in remaining) {
        tempOpt.push(DeviceProperty.TemperatureBit)
        tempP.push(remaining[DeviceProperty.TemperatureBit])
        delete remaining[DeviceProperty.TemperatureBit]
      }

      if (DeviceProperty.TemperatureUnit in remaining) {
        tempOpt.push(DeviceProperty.TemperatureUnit)
        tempP.push(remaining[DeviceProperty.TemperatureUnit])
        delete remaining[DeviceProperty.TemperatureUnit]
      }

      commands.push({ opt: tempOpt, p: tempP })
      delete remaining[DeviceProperty.TemperatureSet]
    }

    // Save Power for last
    const hasPower = DeviceProperty.Power in remaining
    const powerValue = remaining[DeviceProperty.Power]
    delete remaining[DeviceProperty.Power]

    // Other properties
    for (const [key, value] of Object.entries(remaining)) {
      commands.push({ opt: [key], p: [value] })
    }

    // Power last
    if (hasPower) {
      commands.push({ opt: [DeviceProperty.Power], p: [powerValue] })
    }

    return commands
  }

  /**
   * Send command and wait for response
   */
  private sendCommand(opt: string[], p: unknown[]): Promise<void> {
    return new Promise((resolve) => {
      const timeoutId = setTimeout(() => {
        this.responseHandler = null
        resolve()
      }, this.commandTimeout)

      this.responseHandler = () => {
        clearTimeout(timeoutId)
        resolve()
      }

      this.mqttClient.publishCommand(
        this.parentMac,
        { t: 'cmd', opt, p },
        this.cipher!,
        this.childMac
      )
    })
  }

  /**
   * Get device info including parent/child MAC
   */
  override getDeviceInfo(): DeviceInfo & { parentMac: string; childMac: string } {
    return {
      ...super.getDeviceInfo(),
      parentMac: this.parentMac,
      childMac: this.childMac,
    }
  }
}
