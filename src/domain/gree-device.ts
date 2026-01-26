import type { DeviceState, WritableDeviceState } from './device-state.js'
import type { DeviceInfo } from './device-info.js'

/**
 * Events emitted by GreeDevice
 */
export interface GreeDeviceEvents {
  /** Emitted when device state is updated */
  stateUpdate: (state: Partial<DeviceState>) => void
  /** Emitted when device is bound/connected */
  connected: () => void
  /** Emitted when an error occurs */
  error: (error: Error) => void
}

/**
 * Domain interface for Gree HVAC device
 *
 * Defines the contract for controlling Gree air conditioners
 * regardless of the underlying transport (UDP/MQTT)
 */
export interface GreeDevice {
  /**
   * Get device information (MAC, name, etc.)
   */
  getDeviceInfo(): DeviceInfo

  /**
   * Get current device state
   */
  getState(): DeviceState

  /**
   * Set device state (partial update)
   * Changes are queued until pushStateUpdate() is called
   */
  setState(state: Partial<WritableDeviceState>): void

  /**
   * Request current state from device
   */
  updateState(): Promise<void>

  /**
   * Push pending state changes to device
   */
  pushStateUpdate(): Promise<void>

  /**
   * Connect to device (bind for local, subscribe for cloud)
   */
  connect(): Promise<void>

  /**
   * Disconnect from device
   */
  disconnect(): Promise<void>

  /**
   * Check if device is connected
   */
  isConnected(): boolean

  /**
   * Register event listener
   */
  on<K extends keyof GreeDeviceEvents>(event: K, listener: GreeDeviceEvents[K]): this

  /**
   * Remove event listener
   */
  off<K extends keyof GreeDeviceEvents>(event: K, listener: GreeDeviceEvents[K]): this
}
