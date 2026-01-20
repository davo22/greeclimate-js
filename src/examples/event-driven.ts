/**
 * Event-driven example
 * Shows how to use EventEmitter pattern for reactive control
 */

import { Discovery } from '../infrastructure/discovery.js'
import { Device } from '../infrastructure/device/device.js'
import { Mode, TemperatureUnits } from '../domain/enums.js'

async function main(): Promise<void> {
  console.log('Event-driven Gree Climate Control\n')

  // Setup discovery with event listeners
  const discovery = new Discovery()

  discovery.on('deviceFound', async (deviceInfo) => {
    console.log(`✓ Discovered: ${deviceInfo.name} (${deviceInfo.ip})`)

    // Create device and setup event listeners
    const device = new Device(deviceInfo)

    device.on('bound', (key) => {
      console.log(`  → Bound with key: ${key.substring(0, 8)}...`)
    })

    device.on('stateUpdate', (state) => {
      console.log(`  → State: ${state.power ? 'ON' : 'OFF'}, ${state.currentTemperature}°`)
    })

    device.on('error', (error) => {
      console.error(`  ✗ Error: ${error.message}`)
    })

    try {
      // Bind and control
      await device.bind()
      await device.updateState()

      // Example: Turn on and set to cool mode
      device.setState({
        power: true,
        mode: Mode.Cool,
        targetTemperature: 22,
        temperatureUnits: TemperatureUnits.Celsius,
      })

      await device.pushStateUpdate()
      console.log(`  → Commands sent to ${deviceInfo.name}`)

      // Keep monitoring for a while
      const interval = setInterval(async () => {
        try {
          await device.updateState()
        } catch (error) {
          console.error('Update error:', error)
        }
      }, 10000)

      // Cleanup after 30 seconds
      setTimeout(() => {
        clearInterval(interval)
        device.close()
        console.log(`  → Disconnected from ${deviceInfo.name}`)
      }, 30000)
    } catch (error) {
      console.error(`  ✗ Failed to control device: ${error}`)
      device.close()
    }
  })

  discovery.on('deviceUpdate', (deviceInfo) => {
    console.log(`↻ Device IP changed: ${deviceInfo.name} → ${deviceInfo.ip}`)
  })

  discovery.on('error', (error) => {
    console.error(`✗ Discovery error: ${error.message}`)
  })

  // Start scanning
  console.log('Scanning for devices...\n')
  await discovery.scan(5)

  // Keep discovery open for a while
  setTimeout(() => {
    discovery.close()
    console.log('\nDiscovery closed.')
  }, 35000)
}

main().catch(console.error)
