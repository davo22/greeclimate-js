/**
 * Direct connection example - when you know the device IP
 * Use this if discovery doesn't work
 */

import { Device } from '../infrastructure/device/device.js'
import { createDeviceInfo } from '../domain/device-info.js'
import { Mode, TemperatureUnits } from '../domain/enums.js'

async function main(): Promise<void> {
  console.log('=== Direct Device Connection ===\n')

  // CHANGE THIS to your device's IP address
  // You can find it in:
  // - Gree+ app (device settings)
  // - Your router's connected devices list
  const DEVICE_IP = '192.168.68.113' // <-- CHANGE THIS!

  if (DEVICE_IP.includes('XXX')) {
    console.error('❌ Please edit this file and set DEVICE_IP to your actual device IP!')
    console.log('\nHow to find your device IP:')
    console.log('1. Open Gree+ app')
    console.log('2. Go to device settings')
    console.log('3. Look for "Device Info" or "Network Info"')
    console.log('4. Note the IP address (e.g., 192.168.68.50)')
    console.log('\nOr check your router for connected devices\n')
    process.exit(1)
  }

  console.log(`Connecting to device at ${DEVICE_IP}...\n`)

  // Create device info manually
  const deviceInfo = createDeviceInfo(
    DEVICE_IP,
    7000,
    'unknown-mac', // MAC doesn't matter for direct connection
    'My Gree AC'
  )

  const device = new Device(deviceInfo, {
    timeout: 10000,
    bindTimeout: 10000,
  })

  // Event listeners
  device.on('bound', (key) => {
    console.log(`✓ Device bound successfully!`)
    console.log(`  Encryption key: ${key}\n`)
  })

  device.on('stateUpdate', (state) => {
    console.log('✓ State updated:')
    console.log(`  Power: ${state.power ? 'ON' : 'OFF'}`)
    console.log(`  Mode: ${state.mode}`)
    console.log(`  Target temp: ${state.targetTemperature}°`)
    console.log(`  Current temp: ${state.currentTemperature}°`)
    console.log(`  Fan speed: ${state.fanSpeed}`)
    console.log()
  })

  device.on('error', (error) => {
    console.error('✗ Device error:', error.message)
  })

  try {
    // Step 1: Bind to device
    console.log('Step 1: Binding to device...')
    await device.bind()

    // Step 2: Get current state
    console.log('Step 2: Fetching current state...')
    await device.updateState()

    // Step 3: Control the device
    console.log('Step 3: Sending commands...')
    device.setState({
      power: true,
      mode: Mode.Cool,
      targetTemperature: 24,
      temperatureUnits: TemperatureUnits.Celsius,
    })

    await device.pushStateUpdate()
    console.log('✓ Commands sent successfully!\n')

    // Step 4: Verify changes
    console.log('Step 4: Verifying changes...')
    await new Promise((resolve) => setTimeout(resolve, 2000))
    await device.updateState()

    console.log('\n✅ Success! Device is responding.')
    console.log('\nYou can now use this IP for future connections.')
    console.log('Save the encryption key above for faster binding next time.')
  } catch (error) {
    console.error('\n❌ Connection failed:', error)
    console.log('\nTroubleshooting:')
    console.log('1. Verify the IP address is correct')
    console.log('2. Check if device is powered on')
    console.log('3. Ensure device is connected to WiFi')
    console.log('4. Try pinging the device: ping ' + DEVICE_IP)
    console.log('5. Check if port 7000 is accessible')
    console.log('6. Verify device works in Gree+ app')
  } finally {
    device.close()
  }
}

main().catch(console.error)
