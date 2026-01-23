/**
 * Gree Cloud API Client
 *
 * Based on: https://github.com/luc10/gree-api-client
 *
 * This client allows you to:
 * - Login to Gree Cloud
 * - Get list of homes
 * - Get list of devices with their encryption keys
 */

import crypto from 'node:crypto'
import { Buffer } from 'node:buffer'

export interface GreeCloudDevice {
  name: string
  mac: string
  key: string
  model?: string
  version?: string
}

export interface GreeCloudHome {
  id: number
  name: string
}

export interface GreeCloudCredentials {
  userId: number
  token: string
}

/**
 * Gree Cloud API Servers
 */
export const GREE_CLOUD_SERVERS = {
  Europe: 'https://eugrih.gree.com',
  'East South Asia': 'https://hkgrih.gree.com',
  'North American': 'https://nagrih.gree.com',
  'South American': 'https://sagrih.gree.com',
  'China Mainland': 'https://grih.gree.com',
  India: 'https://ingrih.gree.com',
  'Middle East': 'https://megrih.gree.com',
  Australia: 'https://augrih.gree.com',
  'Russian server': 'https://rugrih.gree.com',
} as const

export type GreeCloudServer = keyof typeof GREE_CLOUD_SERVERS

/**
 * Gree Cloud API Client
 */
export class GreeCloudApi {
  private static readonly APP_ID = '4920681951525131286'
  private static readonly APP_HASH = '0fa513124aa97781d1f3f40d61ca1a89'
  private static readonly AES_KEY = Buffer.from('#G$&^jgfujy6ujxt', 'utf-8')

  private userId: number | null = null
  private token: string | null = null

  constructor(
    private readonly baseUrl: string,
    private readonly username: string,
    private readonly password: string
  ) {}

  /**
   * Create API client for a specific server region
   */
  static forServer(
    server: GreeCloudServer,
    username: string,
    password: string
  ): GreeCloudApi {
    return new GreeCloudApi(GREE_CLOUD_SERVERS[server], username, password)
  }

  /**
   * MD5 hash
   */
  private md5(input: string): string {
    return crypto.createHash('md5').update(input, 'utf-8').digest('hex')
  }

  /**
   * Prepare request body with authentication
   */
  private prepareBody(
    payload: Record<string, unknown>,
    date: Date,
    hashProps: string[]
  ): Record<string, unknown> {
    const t = date.toISOString().replace('T', ' ').substring(0, 19)
    const r = Math.floor(date.getTime() / 1000)

    const vc = this.md5(`${GreeCloudApi.APP_ID}_${GreeCloudApi.APP_HASH}_${t}_${r}`)

    const props = hashProps.map((p) => String(payload[p]))
    const datVc = this.md5(`${GreeCloudApi.APP_HASH}_${props.join('_')}`)

    return {
      api: {
        appId: GreeCloudApi.APP_ID,
        r,
        t,
        vc,
      },
      datVc,
      ...payload,
    }
  }

  /**
   * Encrypt data with AES-128-ECB
   */
  private encrypt(data: string): Buffer {
    const cipher = crypto.createCipheriv('aes-128-ecb', GreeCloudApi.AES_KEY, null)
    cipher.setAutoPadding(true)
    return Buffer.concat([cipher.update(data, 'utf-8'), cipher.final()])
  }

  /**
   * Decrypt data with AES-128-ECB
   */
  private decrypt(data: Buffer): string {
    const decipher = crypto.createDecipheriv('aes-128-ecb', GreeCloudApi.AES_KEY, null)
    decipher.setAutoPadding(true)
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf-8')
  }

  /**
   * Send POST request to API
   */
  private async sendRequest(endpoint: string, data: string): Promise<string> {
    const url = `${this.baseUrl}${endpoint}`

    const encryptedBody = this.encrypt(data)
    const base64Body = encryptedBody.toString('base64')

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Gaen1': '5ac2bdf935bcca70',
        'Charset': 'utf-8',
      },
      body: base64Body,
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`)
    }

    const json = (await response.json()) as { enRes: string }
    return json.enRes
  }

  /**
   * Login to Gree Cloud
   */
  async login(): Promise<GreeCloudCredentials> {
    const date = new Date()
    const t = date.toISOString().replace('T', ' ').substring(0, 19)

    const h = this.md5(this.md5(this.password) + this.password)
    const psw = this.md5(h + t)

    const body = JSON.stringify(
      this.prepareBody(
        {
          psw,
          t,
          user: this.username,
        },
        date,
        ['user', 'psw', 't']
      )
    )

    const encryptedResponse = await this.sendRequest('/App/UserLoginV2', body)
    const decrypted = this.decrypt(Buffer.from(encryptedResponse, 'base64'))
    const data = JSON.parse(decrypted) as { uid: number; token: string }

    this.userId = data.uid
    this.token = data.token

    return {
      userId: data.uid,
      token: data.token,
    }
  }


  /**
   * Get list of homes
   */
  async getHomes(): Promise<GreeCloudHome[]> {
    if (!this.userId || !this.token) {
      throw new Error('Not logged in. Call login() first.')
    }

    const date = new Date()

    const body = JSON.stringify(
      this.prepareBody(
        {
          token: this.token,
          uid: this.userId,
        },
        date,
        ['token', 'uid']
      )
    )

    const encryptedResponse = await this.sendRequest('/App/GetHomes', body)
    const decrypted = this.decrypt(Buffer.from(encryptedResponse, 'base64'))
    const data = JSON.parse(decrypted) as { home: Array<{ id: number; name: string }> }

    return data.home.map((h) => ({
      id: h.id,
      name: h.name.trim(),
    }))
  }

  /**
   * Get list of devices in a home
   */
  async getDevices(homeId: number): Promise<GreeCloudDevice[]> {
    if (!this.userId || !this.token) {
      throw new Error('Not logged in. Call login() first.')
    }

    const date = new Date()

    const body = JSON.stringify(
      this.prepareBody(
        {
          token: this.token,
          homeId,
          uid: this.userId,
        },
        date,
        ['token', 'uid', 'homeId']
      )
    )

    const encryptedResponse = await this.sendRequest('/App/GetDevsInRoomsOfHomeV2', body)
    const decrypted = this.decrypt(Buffer.from(encryptedResponse, 'base64'))
    const data = JSON.parse(decrypted) as {
      rooms: Array<{
        devs: Array<{
          name: string
          mac: string
          key: string
          model?: string
          ver?: string
        }>
      }>
    }

    const devices: GreeCloudDevice[] = []
    for (const room of data.rooms) {
      for (const dev of room.devs) {
        const device: GreeCloudDevice = {
          name: dev.name.trim(),
          mac: dev.mac.trim(),
          key: dev.key.trim(),
        }
        if (dev.model !== undefined) device.model = dev.model.trim()
        if (dev.ver !== undefined) device.version = dev.ver.trim()
        devices.push(device)
      }
    }

    return devices
  }

  /**
   * Get all devices from all homes
   */
  async getAllDevices(): Promise<GreeCloudDevice[]> {
    const homes = await this.getHomes()
    const devices: GreeCloudDevice[] = []

    for (const home of homes) {
      const homeDevices = await this.getDevices(home.id)
      devices.push(...homeDevices)
    }

    return devices
  }
}
