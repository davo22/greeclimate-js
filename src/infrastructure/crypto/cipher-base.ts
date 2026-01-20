/**
 * Base interface for encryption/decryption operations
 */
export interface Cipher {
  /** Get the current encryption key */
  getKey(): string

  /** Set the encryption key */
  setKey(key: string): void

  /** Encrypt data and return base64 encoded string with optional tag */
  encrypt(data: Record<string, unknown>): { encrypted: string; tag?: string }

  /** Decrypt base64 encoded data */
  decrypt(data: string, tag?: string): Record<string, unknown>
}
