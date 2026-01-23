/**
 * Example: Discover devices using Gree Cloud API
 *
 * This example shows how to:
 * 1. Login to Gree Cloud
 * 2. Get list of homes
 * 3. Get list of devices with their encryption keys
 *
 * Use this to get MAC addresses and encryption keys for cloud-only devices
 */

import { GreeCloudApi, GREE_CLOUD_SERVERS } from '../index.js'
import * as readline from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'

async function main(): Promise<void> {
  console.log('=== Gree Cloud API - Device Discovery ===\n')

  const rl = readline.createInterface({ input, output })

  try {
    // Get credentials
    console.log('Available servers:')
    Object.entries(GREE_CLOUD_SERVERS).forEach(([name, url]) => {
      console.log(`  - ${name}: ${url}`)
    })
    console.log()

    const serverName = 'Europe'; //await rl.question('Enter server name (e.g., "Europe"): ')
    const username = process.env.GREE_USERNAME || ''; //await rl.question('Enter your Gree+ username (email): ')
    const password = process.env.GREE_PASSWORD || ''; //await rl.question('Enter your Gree+ password: ')

    if (!username || !password) {
      console.error('❌ Error: GREE_USERNAME and GREE_PASSWORD environment variables are required')
      rl.close()
      process.exit(1)
    }

    console.log('\nConnecting to Gree Cloud...')

    // Create API client
    const api = GreeCloudApi.forServer(
      serverName.trim() as keyof typeof GREE_CLOUD_SERVERS,
      username.trim(),
      password.trim()
    )

    // Login
    console.log('Logging in...')
    const credentials = await api.login()
    console.log('✓ Login successful!')
    console.log(`  User ID: ${credentials.userId}`)
    console.log(`  Token:   ${credentials.token}`)

    // Get homes
    console.log('\nFetching homes...')
    const homes = await api.getHomes()
    console.log(`✓ Found ${homes.length} home(s)`)

    // Get devices from all homes
    console.log('\nFetching devices...')
    const allDevices = await api.getAllDevices()
    console.log(`✓ Found ${allDevices.length} device(s)`)

    // Display results
    console.log('\n' + '='.repeat(60))
    console.log('DEVICES FOUND:')
    console.log('='.repeat(60))

    for (const device of allDevices) {
      console.log(`\n📱 ${device.name}`)
      console.log(`   MAC:     ${device.mac}`)
      console.log(`   Key:     ${device.key}`)
      if (device.model) console.log(`   Model:   ${device.model}`)
      if (device.version) console.log(`   Version: ${device.version}`)
    }

    console.log('\n' + '='.repeat(60))
    console.log('\n✓ You can now use these MAC addresses and keys with CloudDevice!')
    console.log('\nExample:')
    console.log(`
import { CloudDevice } from 'greeclimate-js'

const device = CloudDevice.create({
  ip: '192.168.1.XXX',  // Get from your router
  mac: '${allDevices[0]?.mac ?? 'YOUR_MAC'}',
  key: '${allDevices[0]?.key ?? 'YOUR_KEY'}',
  name: '${allDevices[0]?.name ?? 'My AC'}',
})

await device.connect()
device.setState({ power: true, targetTemperature: 24 })
await device.pushStateUpdate()
`)
  } catch (error) {
    console.error('\n❌ Error:', error)
    if (error instanceof Error) {
      console.error('Message:', error.message)
    }
  } finally {
    rl.close()
  }
}

main().catch(console.error)
