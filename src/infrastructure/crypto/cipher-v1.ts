import { createCipheriv, createDecipheriv } from 'node:crypto'
import type { Cipher } from './cipher-base.js'
import { CipherError } from '../../domain/errors.js'

/**
 * CipherV1 - AES ECB encryption for older Gree devices
 * Uses PKCS7 padding and ECB mode
 */
export class CipherV1 implements Cipher {
  private static readonly DEFAULT_KEY = 'a3K8Bx%2r8Y7#xDh'
  private static readonly ALGORITHM = 'aes-128-ecb'
  private key: Buffer

  constructor(key?: string) {
    this.key = Buffer.from(key ?? CipherV1.DEFAULT_KEY, 'utf-8')
  }

  getKey(): string {
    return this.key.toString('utf-8')
  }

  setKey(key: string): void {
    this.key = Buffer.from(key, 'utf-8')
  }

  /**
   * Apply PKCS7 padding to data
   */
  private pad(data: string): string {
    const blockSize = 16
    const padding = blockSize - (data.length % blockSize)
    return data + String.fromCharCode(padding).repeat(padding)
  }

  encrypt(data: Record<string, unknown>): { encrypted: string; tag?: string } {
    try {
      const json = JSON.stringify(data)
      const padded = this.pad(json)
      const cipher = createCipheriv(CipherV1.ALGORITHM, this.key, null)
      cipher.setAutoPadding(false)

      let encrypted = cipher.update(padded, 'utf-8', 'base64')
      encrypted += cipher.final('base64')

      return { encrypted }
    } catch (error) {
      throw new CipherError(`Encryption failed: ${error}`)
    }
  }

  decrypt(data: string, _tag?: string): Record<string, unknown> {
    try {
      const decipher = createDecipheriv(CipherV1.ALGORITHM, this.key, null)
      decipher.setAutoPadding(false)

      let decrypted = decipher.update(data, 'base64', 'utf-8')
      decrypted += decipher.final('utf-8')

      // Remove PKCS7 padding
      const lastBrace = decrypted.lastIndexOf('}')
      if (lastBrace === -1) {
        throw new CipherError('Invalid decrypted data: no closing brace found')
      }
      const cleaned = decrypted.substring(0, lastBrace + 1)

      return JSON.parse(cleaned) as Record<string, unknown>
    } catch (error) {
      throw new CipherError(`Decryption failed: ${error}`)
    }
  }
}
