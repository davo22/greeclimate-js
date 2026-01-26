/**
 * Example: Control device via Gree Cloud MQTT
 *
 * This example demonstrates how to control a device using the high-level CloudDevice API.
 * This is the recommended method for cloud-only devices.
 *
 * Usage:
 *   GREE_USERNAME=your@email.com GREE_PASSWORD=yourpass npx tsx src/examples/mqtt-device-control.ts
 *
 * Environment variables:
 *   GREE_USERNAME - Your Gree Cloud username/email
 *   GREE_PASSWORD - Your Gree Cloud password
 *   GREE_SERVER - Server region (default: Europe)
 */

import {
  FanSpeed,
  generateMqttPassword,
  GREE_CLOUD_SERVERS,
  GreeCloudApi,
  type GreeCloudServer,
  GreeMqttClient,
  Mode,
  CloudDevice,
} from '../index.js'

const USERNAME = process.env.GREE_USERNAME || ''
const PASSWORD = process.env.GREE_PASSWORD || ''
const SERVER = (process.env.GREE_SERVER || 'Europe') as GreeCloudServer

if (!USERNAME || !PASSWORD) {
  console.error('❌ Error: GREE_USERNAME and GREE_PASSWORD environment variables are required')
  console.error('   Usage: GREE_USERNAME=your@email.com GREE_PASSWORD=yourpass npx tsx src/examples/mqtt-device-control.ts')
  process.exit(1)
}

async function main(): Promise<void> {
  console.log('🔐 Connecting to Gree Cloud (CloudDevice)...')
  console.log(`   Server: ${GREE_CLOUD_SERVERS[SERVER]}`)
  console.log(`   Username: ${USERNAME}\n`)

  // Step 1: Login to Cloud API to get credentials and device keys
  const api = GreeCloudApi.forServer(SERVER, USERNAME, PASSWORD)

  try {
    console.log('📡 Logging in to Cloud API...')
    const credentials = await api.login()
    console.log(`✅ Logged in successfully`)
    console.log(`   User ID: ${credentials.userId}`)
    console.log(`   Token: ${credentials.token.substring(0, 20)}...\n`)

    // Step 2: Get devices
    console.log('📱 Fetching devices...')
    const devices = await api.getAllDevices()
    console.log(`✅ Found ${devices.length} device(s):\n`)

    devices.forEach((device, i) => {
      console.log(`   ${i + 1}. ${device.name} (${device.mac})`)
      console.log(`      Key: ${device.key}`)
      if (device.model) console.log(`      Model: ${device.model}`)
      if (device.version) console.log(`      Version: ${device.version}`)
      console.log()
    })

    if (devices.length === 0) {
      console.error('❌ No devices found. Make sure you have devices added in Gree+ app.')
      process.exit(1)
    }

    // Find target device by MAC (from env var) or use first device
    const targetMac = process.env.GREE_DEVICE_MAC
    const targetDeviceInfo = targetMac
      ? devices.find(d => d.mac.toLowerCase() === targetMac.toLowerCase())
      : devices[0]

    if (!targetDeviceInfo) {
      console.error(`❌ Device ${targetMac} not found`)
      process.exit(1)
    }

    console.log(`🎯 Targeting device: ${targetDeviceInfo.name} (${targetDeviceInfo.mac})\n`)

    // Step 3: Connect to MQTT broker
    const mqttPassword = generateMqttPassword(credentials.token, 'token')
    const mqttClient = new GreeMqttClient(credentials.userId, mqttPassword)

    console.log('🌐 Connecting to MQTT broker...')
    await mqttClient.connect()
    console.log('✅ Connected to MQTT broker\n')

    // Step 4: Create high-level CloudDevice
    const device = new CloudDevice(mqttClient, {
      mac: targetDeviceInfo.mac,
      key: targetDeviceInfo.key,
      name: targetDeviceInfo.name,
      // cipherVersion: 1, // Use 2 for AES-GCM if your device requires it
    })

    // Step 5: Listen for state updates
    device.on('stateUpdate', (state) => {
      console.log('📊 Device state updated:')

      if (state.power !== undefined) console.log(`   Power: ${state.power ? 'ON' : 'OFF'}`)
      if (state.mode !== undefined) {
        const modeName = ['Auto', 'Cool', 'Dry', 'Fan', 'Heat'][state.mode] || state.mode
        console.log(`   Mode: ${modeName}`)
      }
      if (state.targetTemperature !== undefined) console.log(`   Target Temperature: ${state.targetTemperature}°C`)
      if (state.currentTemperature !== undefined) console.log(`   Current Temperature: ${state.currentTemperature}°C`)
      if (state.fanSpeed !== undefined) console.log(`   Fan Speed: ${state.fanSpeed}`)
      console.log()
    })

    device.on('error', (error) => {
      console.error('❌ Device error:', error)
    })

    // Step 6: Connect to device (subscribes to MQTT topics)
    console.log('📡 Connecting to device...')
    await device.connect()
    console.log('✅ Connected to device\n')

    // Step 7: Get initial status
    console.log('📊 Requesting initial status...')
    await device.updateState()

    // Wait for status
    await new Promise((resolve) => setTimeout(resolve, 3000))

    // Step 8: Control device using setState + pushStateUpdate pattern
    console.log('🎛️  Sending commands...')

    device.setState({
      mode: Mode.Heat,
      targetTemperature: 21,
      power: false,
      fanSpeed: FanSpeed.High,
    })

    await device.pushStateUpdate()

    console.log('   ✅ All commands sent!')
    await new Promise((resolve) => setTimeout(resolve, 2000))

    // Step 9: Get final status
    console.log('📊 Requesting final status...')
    await device.updateState()

    // Wait for final status
    console.log('   ⏳ Waiting for final status...')
    await new Promise((resolve) => setTimeout(resolve, 5000))

    // Display final state
    const finalState = device.getState()
    console.log('\n📋 Final Device State:')
    console.log(`   Power: ${finalState.power ? 'ON' : 'OFF'}`)
    if (finalState.mode !== undefined) {
      const modeName = ['Auto', 'Cool', 'Dry', 'Fan', 'Heat'][finalState.mode]
      console.log(`   Mode: ${modeName}`)
    }
    console.log(`   Target Temperature: ${finalState.targetTemperature}°C`)
    if (finalState.currentTemperature !== undefined) {
      console.log(`   Current Temperature: ${finalState.currentTemperature}°C`)
    }
    console.log(`   Fan Speed: ${finalState.fanSpeed}`)
    console.log()

    // Cleanup
    console.log('👋 Disconnecting...')
    await device.disconnect()
    await mqttClient.disconnect()
    console.log('✅ Disconnected\n')

    console.log('✅ Example completed successfully!')
  } catch (error) {
    console.error('\n❌ Error:', error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}

main()
