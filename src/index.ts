/**
 * Gree Climate JS - TypeScript library for controlling Gree-based HVAC devices
 */

// Domain exports
export * from './domain/index.js'

// Infrastructure exports - New unified device architecture
export { BaseDevice } from './infrastructure/device/base-device.js'
export type { BaseDeviceOptions } from './infrastructure/device/base-device.js'
export { LocalDevice } from './infrastructure/device/local-device.js'
export type { LocalDeviceOptions } from './infrastructure/device/local-device.js'
export { CloudDevice } from './infrastructure/device/cloud-device.js'
export type { CloudDeviceConfig, CloudDeviceOptions } from './infrastructure/device/cloud-device.js'

// Legacy exports (for backwards compatibility)
export { Device } from './infrastructure/device/device.js'
export { MqttDevice } from './infrastructure/device/mqtt-device.js'
export type { MqttDeviceConfig, MqttDeviceEvents } from './infrastructure/device/mqtt-device.js'

// Other infrastructure exports
export { Discovery } from './infrastructure/discovery.js'
export { CipherV1, CipherV2 } from './infrastructure/crypto/index.js'
export type { Cipher } from './infrastructure/crypto/index.js'
export {
  GreeCloudApi,
  GREE_CLOUD_SERVERS,
  type GreeCloudServer,
  type GreeCloudDevice,
  type GreeCloudHome,
  type GreeCloudCredentials,
  GreeMqttClient,
  generateMqttPassword,
  type MqttDeviceMessage,
  type MqttClientOptions,
} from './infrastructure/cloud/index.js'
