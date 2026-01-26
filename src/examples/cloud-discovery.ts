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
  console.log('Starting Gree cloud device discovery...\n')

  const rl = readline.createInterface({ input, output })

  try {
    // Get credentials
    console.log('Available servers:')
    Object.entries(GREE_CLOUD_SERVERS).forEach(([name, url]) => {
      console.log(`  - ${name}: ${url}`)
    })
    console.log()

    const serverName = await rl.question('Enter server name (e.g., "Europe"): ')
    const username = await rl.question('Enter your Gree+ username (email): ')
    const password = await rl.question('Enter your Gree+ password: ')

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
    const devices = await api.getAllDevices()


    for (const deviceInfo of devices) {
      console.log('✓ Device found:')
      console.log(`  Name: ${deviceInfo.name}`)
      console.log(`  MAC: ${deviceInfo.mac}`)
      if (deviceInfo.model) console.log(`  Model: ${deviceInfo.model}`)
      if (deviceInfo.version) console.log(`  Version: ${deviceInfo.version}`)
      console.log()
    }

    console.log(`\nDiscovery complete. Found ${devices.length} device(s).`)
  } finally {
    rl.close()
  }
}

main().catch(console.error)
