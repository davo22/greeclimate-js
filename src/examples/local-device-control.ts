/**
 * Device control example
 * Discovers a device and controls it using LocalDevice
 */

import { Discovery } from '../infrastructure/discovery.js'
import { LocalDevice } from '../infrastructure/device/local-device.js'
import { Mode, FanSpeed, TemperatureUnits } from '../domain/enums.js'

async function main(): Promise<void> {
  console.log('Discovering Gree devices...\n')

  // Discover devices
  const discovery = new Discovery()
  const devices = await discovery.scan(5)

  if (devices.length === 0) {
    console.log('No devices found!')
    discovery.close()
    return
  }

  const deviceInfo = devices[0]!
  console.log(`Found device: ${deviceInfo.name} at ${deviceInfo.ip}\n`)

  discovery.close()

  // Create LocalDevice instance
  const device = new LocalDevice(deviceInfo)

  // Listen for state updates
  device.on('stateUpdate', (state) => {
    console.log('Device state updated:')
    console.log(`  Power: ${state.power ? 'ON' : 'OFF'}`)
    console.log(`  Mode: ${state.mode}`)
    console.log(`  Target Temperature: ${state.targetTemperature}°`)
    console.log(`  Current Temperature: ${state.currentTemperature}°`)
    console.log(`  Fan Speed: ${state.fanSpeed}`)
    console.log()
  })

  // Listen for connection
  device.on('connected', () => {
    console.log('Device connected!\n')
  })

  // Listen for errors
  device.on('error', (error) => {
    console.error('Device error:', error.message)
  })

  throw new Error('Test123');

  try {
    // Connect to device (performs binding automatically)
    console.log('Connecting to device...')
    await device.connect()

    // Get current state
    console.log('Fetching device state...')
    await device.updateState()

    // Control the device
    console.log('\nControlling device...')

    device.setState({
      power: true,
      mode: Mode.Fan,
      targetTemperature: 30,
      temperatureUnits: TemperatureUnits.Celsius,
      fanSpeed: FanSpeed.Low,
    })

    // Push changes to device
    await device.pushStateUpdate()
    console.log('State updated successfully!')

    // Wait a bit and get updated state
    await new Promise((resolve) => setTimeout(resolve, 2000))
    await device.updateState()
  } catch (error) {
    console.error('Error:', error)
  } finally {
    await device.disconnect()
    // Force exit to ensure process terminates
    setTimeout(() => process.exit(0), 100)
  }
}

main().catch(console.error)
