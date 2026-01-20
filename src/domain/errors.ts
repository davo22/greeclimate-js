/**
 * Base error for all Gree Climate errors
 */
export class GreeClimateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GreeClimateError'
    Object.setPrototypeOf(this, GreeClimateError.prototype)
  }
}

/**
 * Thrown when device is not bound (no encryption key)
 */
export class DeviceNotBoundError extends GreeClimateError {
  constructor(message = 'Device is not bound. Call bind() first or provide a device key.') {
    super(message)
    this.name = 'DeviceNotBoundError'
    Object.setPrototypeOf(this, DeviceNotBoundError.prototype)
  }
}

/**
 * Thrown when device communication times out
 */
export class DeviceTimeoutError extends GreeClimateError {
  constructor(message = 'Device communication timed out') {
    super(message)
    this.name = 'DeviceTimeoutError'
    Object.setPrototypeOf(this, DeviceTimeoutError.prototype)
  }
}

/**
 * Thrown when encryption/decryption fails
 */
export class CipherError extends GreeClimateError {
  constructor(message: string) {
    super(message)
    this.name = 'CipherError'
    Object.setPrototypeOf(this, CipherError.prototype)
  }
}

/**
 * Thrown when network communication fails
 */
export class NetworkError extends GreeClimateError {
  constructor(message: string) {
    super(message)
    this.name = 'NetworkError'
    Object.setPrototypeOf(this, NetworkError.prototype)
  }
}
