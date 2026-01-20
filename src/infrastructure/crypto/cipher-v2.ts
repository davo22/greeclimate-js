import { createCipheriv, createDecipheriv } from 'node:crypto'
import type { Cipher } from './cipher-base.js'
import { CipherError } from '../../domain/errors.js'

/**
 * CipherV2 - AES GCM encryption for newer Gree devices
 * Uses GCM mode with nonce and AEAD
 */
export class CipherV2 implements Cipher {
  private static readonly DEFAULT_KEY = '{yxAHAY_Lm6pbC/<'
  private static readonly ALGORITHM = 'aes-128-gcm'
  private static readonly GCM_NONCE = Buffer.from([
    0x54, 0x40, 0x78, 0x44, 0x49, 0x67, 0x5a, 0x51, 0x6c, 0x5e, 0x63, 0x13,
  ])
  private static readonly GCM_AEAD = Buffer.from('qualcomm-test', 'utf-8')

  private key: Buffer

  constructor(key?: string) {
    this.key = Buffer.from(key ?? CipherV2.DEFAULT_KEY, 'utf-8')
  }

  getKey(): string {
    return this.key.toString('utf-8')
  }

  setKey(key: string): void {
    this.key = Buffer.from(key, 'utf-8')
  }

  encrypt(data: Record<string, unknown>): { encrypted: string; tag: string } {
    try {
      const json = JSON.stringify(data)
      const cipher = createCipheriv(CipherV2.ALGORITHM, this.key, CipherV2.GCM_NONCE)
      cipher.setAAD(CipherV2.GCM_AEAD)

      let encrypted = cipher.update(json, 'utf-8', 'base64')
      encrypted += cipher.final('base64')

      const tag = cipher.getAuthTag().toString('base64')

      return { encrypted, tag }
    } catch (error) {
      throw new CipherError(`Encryption failed: ${error}`)
    }
  }

  decrypt(data: string, tag?: string): Record<string, unknown> {
    try {
      const decipher = createDecipheriv(CipherV2.ALGORITHM, this.key, CipherV2.GCM_NONCE)
      decipher.setAAD(CipherV2.GCM_AEAD)
      
      // Set auth tag if provided (required for GCM)
      if (tag) {
        decipher.setAuthTag(Buffer.from(tag, 'base64'))
      }

      let decrypted = decipher.update(data, 'base64', 'utf-8')
      decrypted += decipher.final('utf-8')

      // Remove any trailing characters after last }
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
