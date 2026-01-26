/**
 * Basic discovery example
 * Scans the network for Gree devices
 */

import { Discovery } from '../infrastructure/discovery.js'

async function main(): Promise<void> {
  console.log('Starting Gree local device discovery...\n')

  const discovery = new Discovery({ timeout: 5000 })

  // Listen for device found events
  discovery.on('deviceFound', (deviceInfo) => {
    console.log('✓ Device found:')
    console.log(`  Name: ${deviceInfo.name}`)
    console.log(`  IP: ${deviceInfo.ip}:${deviceInfo.port}`)
    console.log(`  MAC: ${deviceInfo.mac}`)
    if (deviceInfo.brand) console.log(`  Brand: ${deviceInfo.brand}`)
    if (deviceInfo.model) console.log(`  Model: ${deviceInfo.model}`)
    if (deviceInfo.version) console.log(`  Version: ${deviceInfo.version}`)
    console.log()
  })

  // Listen for device updates
  discovery.on('deviceUpdate', (deviceInfo) => {
    console.log('↻ Device updated:')
    console.log(`  Name: ${deviceInfo.name}`)
    console.log(`  New IP: ${deviceInfo.ip}`)
    console.log()
  })

  // Listen for errors
  discovery.on('error', (error) => {
    console.error('✗ Discovery error:', error.message)
  })

  // Scan for 5 seconds
  const devices = await discovery.scan(5)

  console.log(`\nDiscovery complete. Found ${devices.length} device(s).`)

  // Clean up
  discovery.close()

  // Force exit
  setTimeout(() => process.exit(0), 100)
}

main().catch(console.error)
