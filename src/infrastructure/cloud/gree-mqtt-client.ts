/**
 * Gree Cloud MQTT Client
 * 
 * Controls devices via Gree Cloud MQTT broker
 * 
 * Based on PCAP analysis of Gree+ app:
 * - Server: mqtt-eu.gree.com:1984 (TLS)
 * - Protocol: MQTT 3.1.1
 * - Authentication: username=userId, password=MD5(?)
 * - Topics:
 *   - request/[device_mac] - send commands to device
 *   - response/[device_mac]/# - receive responses from device
 *   - status/[device_mac]/# - receive status updates
 *   - connect/[device_mac] - device connection status
 * 
 * Message format (JSON):
 * {
 *   "cid": "[random_client_id]",
 *   "i": [sequence_number],
 *   "pack": "[base64_aes_encrypted_payload]",
 *   "t": "pack",
 *   "tcid": "[target_device_mac]",
 *   "uid": [user_id]
 * }
 */

import mqtt from 'mqtt'
import crypto from 'node:crypto'
import { EventEmitter } from 'node:events'
import type { CipherV2 } from '../crypto/cipher-v2.js'

export interface MqttDeviceMessage {
  cid: string
  i: number
  pack: string
  t: string
  tcid: string
  uid: number
  tag?: string
}

export interface MqttClientOptions {
  server?: string
  port?: number
  keepalive?: number
}

/**
 * Gree Cloud MQTT Client
 */
export class GreeMqttClient extends EventEmitter {
  private client: mqtt.MqttClient | null = null
  private userId: number
  private password: string
  private clientId: string
  private sequenceNumber: number = 0
  private readonly server: string
  private readonly port: number
  private readonly keepalive: number

  constructor(
    userId: number,
    password: string,
    options?: MqttClientOptions
  ) {
    super()
    this.userId = userId
    this.password = password
    this.clientId = this.generateClientId()
    this.server = options?.server || 'mqtt-eu.gree.com'
    this.port = options?.port || 1984
    this.keepalive = options?.keepalive || 60
  }

  /**
   * Generate random client ID (similar to Gree+ app)
   */
  private generateClientId(): string {
    return crypto.randomBytes(11).toString('hex')
  }

  /**
   * Connect to MQTT broker
   */
  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.client = mqtt.connect(`mqtts://${this.server}:${this.port}`, {
          clientId: this.clientId,
          username: String(this.userId),
          password: this.password,
          keepalive: this.keepalive,
          clean: true,
          reconnectPeriod: 5000,
          connectTimeout: 30000,
        })

        this.client.on('connect', () => {
          this.emit('connected')
          resolve()
        })

        this.client.on('error', (error: Error) => {
          this.emit('error', error)
          reject(error)
        })

        this.client.on('disconnect', () => {
          this.emit('disconnected')
        })

        this.client.on('message', (topic: string, message: Buffer) => {
          try {
            const payload = JSON.parse(message.toString()) as MqttDeviceMessage
            this.emit('message', topic, payload)
          } catch (error) {
            this.emit('error', new Error(`Failed to parse message: ${error}`))
          }
        })
      } catch (error) {
        reject(error)
      }
    })
  }

  /**
   * Disconnect from MQTT broker
   */
  async disconnect(): Promise<void> {
    return new Promise((resolve) => {
      if (this.client) {
        this.client.end(false, {}, () => {
          resolve()
        })
      } else {
        resolve()
      }
    })
  }

  /**
   * Subscribe to device topics
   * 
   * @param deviceMac Device MAC address (without colons)
   */
  async subscribeToDevice(deviceMac: string): Promise<void> {
    if (!this.client) {
      throw new Error('Not connected to MQTT broker')
    }

    const topics = [
      `response/${deviceMac}/#`,
      `status/${deviceMac}/#`,
      `connect/${deviceMac}`,
    ]

    return new Promise((resolve, reject) => {
      this.client!.subscribe(topics, { qos: 1 }, (error: Error | null) => {
        if (error) {
          reject(error)
        } else {
          resolve()
        }
      })
    })
  }

  /**
   * Unsubscribe from device topics
   * 
   * @param deviceMac Device MAC address (without colons)
   */
  async unsubscribeFromDevice(deviceMac: string): Promise<void> {
    if (!this.client) {
      throw new Error('Not connected to MQTT broker')
    }

    const topics = [
      `response/${deviceMac}/#`,
      `status/${deviceMac}/#`,
      `connect/${deviceMac}`,
    ]

    return new Promise((resolve, reject) => {
      this.client!.unsubscribe(topics, {}, (error) => {
        if (error) {
          reject(error)
        } else {
          resolve()
        }
      })
    })
  }

  /**
   * Publish command to device
   * 
   * @param deviceMac Device MAC address (without colons) - used for topic
   * @param command Command payload (will be encrypted)
   * @param cipher CipherV2 or CipherV1 instance with device key
   * @param targetDeviceMac Optional target device MAC (for child devices) - used in tcid
   */
  async publishCommand(
    deviceMac: string,
    command: Record<string, unknown>,
    cipher: CipherV2 | any, // Accept both CipherV1 and CipherV2
    targetDeviceMac?: string
  ): Promise<void> {
    if (!this.client) {
      throw new Error('Not connected to MQTT broker')
    }

    // Encrypt command - handle both CipherV1 and CipherV2
    let encrypted: string
    let tag: string | undefined

    if ('encrypt' in cipher && typeof cipher.encrypt === 'function') {
      const result = cipher.encrypt(command)
      if (typeof result === 'string') {
        // CipherV1 returns just the encrypted string
        encrypted = result
      } else {
        // CipherV2 returns { encrypted, tag }
        encrypted = result.encrypted
        tag = result.tag
      }
    } else {
      throw new Error('Invalid cipher provided')
    }

    // Create message
    const message: MqttDeviceMessage = {
      cid: crypto.randomInt(1000000000, 9999999999).toString(),
      i: this.sequenceNumber++,
      pack: encrypted,
      t: 'pack',
      tcid: targetDeviceMac || deviceMac, // Use targetDeviceMac if provided
      uid: this.userId,
    }

    // Add tag if present (GCM encryption)
    if (tag) {
      message.tag = tag
    }

    const topic = `request/${deviceMac}`

    return new Promise((resolve, reject) => {
      this.client!.publish(
        topic,
        JSON.stringify(message),
        { qos: 1 },
        (error: Error | null | undefined) => {
          if (error) {
            reject(error)
          } else {
            resolve()
          }
        }
      )
    })
  }

  /**
   * Get current client ID
   */
  getClientId(): string {
    return this.clientId
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.client?.connected ?? false
  }
}

/**
 * Helper to generate MQTT password from token
 * 
 * Note: Based on testing, MD5(token) does NOT work.
 * From PCAP analysis, the password format is unknown.
 * 
 * Possible formats to try:
 * 1. Token itself (no hashing) ← TRY THIS FIRST
 * 2. MD5(login_password)
 * 3. MD5(user_id)
 * 4. Some other algorithm from APK
 * 
 * @param token User token from Gree Cloud API
 * @param algorithm Algorithm to use: 'token' | 'md5' | 'md5-userid'
 */
export function generateMqttPassword(
  token: string,
  algorithm: 'token' | 'md5' | 'md5-userid' = 'token',
  userId?: number
): string {
  switch (algorithm) {
    case 'token':
      // Try token directly (no hashing)
      return token
    case 'md5':
      // MD5(token) - tested and FAILED
      return crypto.createHash('md5').update(token, 'utf-8').digest('hex')
    case 'md5-userid':
      // MD5(user_id)
      if (!userId) {
        throw new Error('userId required for md5-userid algorithm')
      }
      return crypto.createHash('md5').update(String(userId), 'utf-8').digest('hex')
    default:
      return token
  }
}
