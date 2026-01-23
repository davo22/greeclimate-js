/**
 * Gree Climate JS - TypeScript library for controlling Gree-based HVAC devices
 */

// Domain exports
export * from './domain/index.js'

// Infrastructure exports
export { Discovery } from './infrastructure/discovery.js'
export { Device } from './infrastructure/device/device.js'
export { MqttDevice } from './infrastructure/device/mqtt-device.js'
export type { MqttDeviceConfig, MqttDeviceEvents } from './infrastructure/device/mqtt-device.js'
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
