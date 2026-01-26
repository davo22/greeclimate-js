import type { RemoteInfo } from 'node:dgram'
import { createSocket, type Socket } from 'node:dgram'
import { BaseDevice, type BaseDeviceOptions } from './base-device.js'
import { CipherV1 } from '../crypto/cipher-v1.js'
import { CipherV2 } from '../crypto/cipher-v2.js'
import type { Cipher } from '../crypto/cipher-base.js'
import type { DeviceInfo } from '../../domain/device-info.js'
import { DeviceProperty } from '../../domain/enums.js'
import { DeviceNotBoundError, DeviceTimeoutError, NetworkError } from '../../domain/errors.js'
import { TEMP_OFFSET } from './temperature-utils.js'
import { Command, ResponseType, type NetworkMessage } from '../network/protocol.js'

/**
 * Options for LocalDevice
 */
export interface LocalDeviceOptions extends BaseDeviceOptions {
  /** Timeout for bind operation in ms */
  bindTimeout?: number
}

/**
 * Local device connected via UDP
 *
 * Communicates with Gree devices on the local network using UDP protocol.
 * Supports both CipherV1 (AES-128-ECB) and CipherV2 (AES-128-GCM).
 *
 * @example
 * ```typescript
 * const device = new LocalDevice({
 *   ip: '192.168.1.100',
 *   port: 7000,
 *   mac: 'f4911e7aca59',
 *   name: 'Living Room AC'
 * })
 *
 * await device.connect()
 * await device.updateState()
 *
 * device.setState({ power: true, targetTemperature: 24 })
 * await device.pushStateUpdate()
 * ```
 */
export class LocalDevice extends BaseDevice {
  private socket: Socket | null = null
  private bindTimeout: number
  private hid?: string
  private version?: string
  private checkVersion = true
  private boundHandler: ((key: string) => void) | null = null

  constructor(deviceInfo: DeviceInfo, options?: LocalDeviceOptions) {
    super(deviceInfo, options)
    this.bindTimeout = options?.bindTimeout ?? 10000
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Temperature offset - local UDP uses +40 offset
  // ─────────────────────────────────────────────────────────────────────────────

  protected applyTemperatureOffset(temp: number): number {
    // Local UDP protocol does not apply offset when setting temperature
    // The device handles the offset internally
    return temp
  }

  protected removeTemperatureOffset(temp: number): number {
    // Local UDP returns temperature with +40 offset (for older firmware)
    // Newer firmware (v4+) returns raw temperature
    const ver = this.version ? parseInt(this.version.split('.')[0] ?? '0') : 0
    if (ver >= 4 || temp < TEMP_OFFSET) {
      return temp
    }
    return temp - TEMP_OFFSET
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Connection management
  // ─────────────────────────────────────────────────────────────────────────────

  async connect(key?: string, cipher?: Cipher): Promise<void> {
    if (this.connected) return

    // If key provided, binding is implicit
    if (key) {
      if (!cipher) {
        throw new Error('Cipher must be provided when key is provided')
      }
      cipher.setKey(key)
      this.cipher = cipher
      this.connected = true
      this.emit('connected')
      return
    }

    // Initialize socket
    this.socket = await this.createSocket()

    // Try binding with provided cipher or auto-detect
    if (cipher) {
      await this.bindInternal(cipher)
    } else {
      // Try CipherV1 first, then CipherV2
      try {
        await this.bindInternal(new CipherV1())
      } catch {
        await this.bindInternal(new CipherV2())
      }
    }

    if (!this.cipher) {
      throw new DeviceNotBoundError()
    }

    this.connected = true
    this.emit('connected')

    // Auto-update state after binding
    await this.updateState()
  }

  async disconnect(): Promise<void> {
    if (this.socket) {
      this.socket.close()
      this.socket = null
    }
    this.connected = false
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // State operations
  // ─────────────────────────────────────────────────────────────────────────────

  async updateState(): Promise<void> {
    if (!this.connected) {
      await this.connect()
    }

    const props = Object.values(DeviceProperty).map((p) => p.toString())
    if (!this.hid) {
      props.push('hid')
    }

    const message = this.createStatusMessage(props)
    await this.send(message)

    // Wait for state update
    await new Promise<void>((resolve) => {
      const timeoutId = setTimeout(() => {
        this.off('stateUpdate', onUpdate)
        resolve()
      }, this.timeout)

      const onUpdate = (): void => {
        clearTimeout(timeoutId)
        this.off('stateUpdate', onUpdate)
        resolve()
      }

      this.on('stateUpdate', onUpdate)
    })
  }

  async pushStateUpdate(): Promise<void> {
    if (this.dirtyProperties.size === 0) return

    if (!this.connected) {
      await this.connect()
    }

    const updates = this.getPendingUpdates()
    const message = this.createCommandMessage(updates)
    await this.send(message)

    this.clearDirtyProperties()
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Internal binding
  // ─────────────────────────────────────────────────────────────────────────────

  private async bindInternal(cipher: Cipher): Promise<void> {
    // Set cipher temporarily for incoming message decryption
    this.cipher = cipher

    const message = this.createBindMessage()
    await this.send(message, cipher)

    // Wait for bind response
    await new Promise<void>((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        this.boundHandler = null
        reject(new DeviceTimeoutError('Bind timeout'))
      }, this.bindTimeout)

      this.boundHandler = () => {
        clearTimeout(timeoutId)
        resolve()
      }
    })
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Socket management
  // ─────────────────────────────────────────────────────────────────────────────

  private createSocket(): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const socket = createSocket('udp4')

      socket.on('error', (err) => {
        this.emit('error', new NetworkError(`Socket error: ${err.message}`))
        reject(err)
      })

      socket.on('message', (msg, rinfo) => {
        this.handleIncomingMessage(msg, rinfo)
      })

      socket.on('listening', () => {
        setTimeout(() => resolve(socket), 100)
      })

      socket.bind({ address: '0.0.0.0', port: 0, exclusive: false })
    })
  }

  private handleIncomingMessage(msg: Buffer, rinfo: RemoteInfo): void {
    try {
      const data = JSON.parse(msg.toString()) as NetworkMessage

      // Decrypt pack if present
      if (data.pack && typeof data.pack === 'string' && this.cipher) {
        const tag = data.tag as string | undefined
        data.pack = this.cipher.decrypt(data.pack, tag)
      }

      this.onMessage(data, rinfo)
    } catch (error) {
      this.emit('error', new NetworkError(`Failed to parse message: ${error}`))
    }
  }

  private onMessage(message: NetworkMessage, _rinfo: RemoteInfo): void {
    const pack = message.pack as Record<string, unknown> | undefined
    if (!pack || typeof pack !== 'object') return

    const type = pack.t as string

    switch (type) {
      case ResponseType.BindOk:
        this.handleBindOk(pack)
        break
      case ResponseType.Data:
        this.handleData(pack)
        break
      case ResponseType.Result:
        this.handleResult(pack)
        break
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Message handlers
  // ─────────────────────────────────────────────────────────────────────────────

  private handleBindOk(pack: Record<string, unknown>): void {
    const key = pack.key as string
    if (key && this.cipher) {
      this.cipher.setKey(key)
      if (this.boundHandler) {
        this.boundHandler(key)
        this.boundHandler = null
      }
    }
  }

  private handleData(pack: Record<string, unknown>): void {
    const cols = pack.cols as string[]
    const dat = pack.dat as unknown[]

    if (cols && dat) {
      // Handle hid/version detection
      const hidIdx = cols.indexOf('hid')
      if (hidIdx !== -1 && dat[hidIdx]) {
        this.hid = dat[hidIdx] as string
        const match = this.hid.match(/V([\d.]+)\.bin$/)
        if (match?.[1]) {
          this.version = match[1]
        }
      }

      // Check version based on temperature sensor
      if (this.checkVersion) {
        const tempIdx = cols.indexOf(DeviceProperty.TemperatureSensor)
        if (tempIdx !== -1) {
          this.checkVersion = false
          const temp = dat[tempIdx] as number
          if (temp && temp < TEMP_OFFSET) {
            this.version = '4.0'
          }
        }
      }

      this.handleDataResponse(cols, dat)
    }
  }

  private handleResult(pack: Record<string, unknown>): void {
    const opt = pack.opt as string[]
    const val = (pack.val as unknown[]) ?? (pack.p as unknown[])

    if (opt && val) {
      this.handleResultResponse(opt, val)
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Message creation
  // ─────────────────────────────────────────────────────────────────────────────

  private createBindMessage(): NetworkMessage {
    return {
      cid: 'app',
      i: 1,
      t: Command.Pack,
      uid: 0,
      tcid: this.deviceInfo.mac,
      pack: {
        cid: this.deviceInfo.mac,
        mac: this.deviceInfo.mac,
        t: Command.Bind,
        uid: 0,
      },
    }
  }

  private createStatusMessage(props: string[]): NetworkMessage {
    return {
      cid: 'app',
      i: 0,
      t: Command.Pack,
      uid: 0,
      tcid: this.deviceInfo.mac,
      pack: {
        t: Command.Status,
        mac: this.deviceInfo.mac,
        cols: props,
      },
    }
  }

  private createCommandMessage(props: Record<string, unknown>): NetworkMessage {
    return {
      cid: 'app',
      i: 0,
      t: Command.Pack,
      uid: 0,
      tcid: this.deviceInfo.mac,
      pack: {
        opt: Object.keys(props),
        p: Object.values(props),
        t: Command.Cmd,
        sub: this.deviceInfo.mac,
      },
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Send message
  // ─────────────────────────────────────────────────────────────────────────────

  private async send(message: NetworkMessage, cipher?: Cipher): Promise<void> {
    if (!this.socket) {
      throw new NetworkError('Socket not initialized')
    }

    const activeCipher = cipher ?? this.cipher

    // Encrypt pack if present
    if (message.pack && typeof message.pack !== 'string' && activeCipher) {
      const { encrypted, tag } = activeCipher.encrypt(message.pack)
      message.pack = encrypted
      if (tag) {
        message.tag = tag
      }
    }

    const data = JSON.stringify(message)
    const buffer = Buffer.from(data, 'utf-8')

    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new NetworkError('Send timeout'))
      }, this.timeout)

      this.socket?.send(buffer, this.deviceInfo.port, this.deviceInfo.ip, (err) => {
        clearTimeout(timeoutId)
        if (err) {
          reject(new NetworkError(`Send failed: ${err.message}`))
        } else {
          resolve()
        }
      })
    })
  }
}
