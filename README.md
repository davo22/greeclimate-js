# Gree Climate JS

> TypeScript library for controlling Gree-based mini-split air conditioning systems

A fully async, event-driven TypeScript/Node.js library for discovering and controlling Gree-based HVAC devices. This is a modern TypeScript port of the Python [greeclimate](https://github.com/cmroche/greeclimate) library with zero external dependencies (only Node.js built-ins).

## Features

- 🔍 **Auto-discovery** of Gree devices on local network
- 🔐 **Automatic encryption** with CipherV1 and CipherV2 support
- 📡 **Event-driven architecture** using Node.js EventEmitter
- 🎯 **Full TypeScript support** with complete type definitions
- 🏗️ **Clean architecture** with separated domain and infrastructure layers
- 🚫 **Zero dependencies** - only Node.js built-in modules
- ⚡ **Fully async/await** based API

## Compatibility

This library should work with any device compatible with the Gree+ mobile app, including:

- Gree mini-split systems
- Proklima mini-split units
- Trane mini-split heat pumps (e.g., 4TXK38)
- Many other rebranded Gree-based systems

## Requirements

- Node.js >= 18.0.0
- TypeScript >= 5.0 (for development)

## Installation

```bash
npm install greeclimate-js
```

## Quick Start

### Discovery

```typescript
import { Discovery } from 'greeclimate-js'

const discovery = new Discovery()

// Listen for discovered devices
discovery.on('deviceFound', (deviceInfo) => {
  console.log(`Found: ${deviceInfo.name} at ${deviceInfo.ip}`)
})

// Scan for 5 seconds
const devices = await discovery.scan(5)
console.log(`Found ${devices.length} device(s)`)

discovery.close()
```

### Control a Device

```typescript
import { Discovery, Device, Mode, FanSpeed, TemperatureUnits } from 'greeclimate-js'

// Discover devices
const discovery = new Discovery()
const devices = await discovery.scan(5)
discovery.close()

if (devices.length === 0) {
  console.log('No devices found')
  process.exit(1)
}

// Connect to first device
const device = new Device(devices[0])

// Listen for state updates
device.on('stateUpdate', (state) => {
  console.log('Temperature:', state.currentTemperature)
  console.log('Power:', state.power ? 'ON' : 'OFF')
})

// Bind to device (negotiate encryption key)
await device.bind()

// Get current state
await device.updateState()

// Control the device
device.setState({
  power: true,
  mode: Mode.Cool,
  targetTemperature: 24,
  temperatureUnits: TemperatureUnits.Celsius,
  fanSpeed: FanSpeed.Auto,
})

// Push changes to device
await device.pushStateUpdate()

device.close()
```

## API Documentation

### Discovery

The `Discovery` class is used to find Gree devices on your network.

#### Constructor

```typescript
new Discovery(options?: {
  timeout?: number      // Response timeout in ms (default: 2000)
  allowLoopback?: boolean  // Allow scanning loopback interface (default: false)
})
```

#### Methods

- `scan(waitFor?: number, broadcastAddresses?: string[]): Promise<DeviceInfo[]>`
  - Scan for devices on the network
  - `waitFor`: Optional time to wait in seconds for responses
  - `broadcastAddresses`: Optional specific broadcast addresses to scan
  - Returns array of discovered devices

- `getDevices(): DeviceInfo[]`
  - Get all discovered devices

- `clear(): void`
  - Clear the list of discovered devices

- `close(): void`
  - Close the UDP socket

#### Events

- `deviceFound`: Emitted when a new device is discovered
  - Callback: `(deviceInfo: DeviceInfo) => void`

- `deviceUpdate`: Emitted when a device's IP address changes
  - Callback: `(deviceInfo: DeviceInfo) => void`

- `error`: Emitted on errors
  - Callback: `(error: Error) => void`

### Device

The `Device` class represents a physical HVAC device and provides control capabilities.

#### Constructor

```typescript
new Device(deviceInfo: DeviceInfo, options?: {
  timeout?: number       // Communication timeout in ms (default: 120000)
  bindTimeout?: number   // Binding timeout in ms (default: 10000)
})
```

#### Methods

- `bind(key?: string, cipher?: Cipher): Promise<void>`
  - Bind to the device (negotiate encryption key)
  - If `key` is provided, binding is implicit
  - If `cipher` is not provided, will auto-detect CipherV1 or CipherV2

- `updateState(): Promise<void>`
  - Fetch current state from the device

- `setState(state: Partial<WritableDeviceState>): void`
  - Update local state (doesn't send to device yet)

- `pushStateUpdate(): Promise<void>`
  - Push pending state changes to the device

- `getState(): DeviceState`
  - Get current device state

- `getDeviceInfo(): DeviceInfo`
  - Get device information

- `close(): void`
  - Close the connection

#### Events

- `stateUpdate`: Emitted when device state is updated
  - Callback: `(state: Partial<DeviceState>) => void`

- `bound`: Emitted when device is successfully bound
  - Callback: `(key: string) => void`

- `error`: Emitted on errors
  - Callback: `(error: Error) => void`

#### Device State Properties

```typescript
interface DeviceState {
  power?: boolean                    // Power state
  mode?: Mode                        // Operating mode
  targetTemperature?: number         // Target temperature
  currentTemperature?: number        // Current temperature reading
  temperatureUnits?: TemperatureUnits // Temperature units (C/F)
  fanSpeed?: FanSpeed                // Fan speed
  freshAir?: boolean                 // Fresh air valve state
  xfan?: boolean                     // XFan (dry coil) state
  anion?: boolean                    // Anion generator state
  sleep?: boolean                    // Sleep mode state
  light?: boolean                    // Light state
  horizontalSwing?: HorizontalSwing  // Horizontal swing position
  verticalSwing?: VerticalSwing      // Vertical swing position
  quiet?: boolean                    // Quiet mode state
  turbo?: boolean                    // Turbo mode state
  steadyHeat?: boolean               // Steady heat mode state
  powerSave?: boolean                // Power save mode state
  targetHumidity?: number            // Target humidity (30-80%)
  currentHumidity?: number           // Current humidity reading
  cleanFilter?: boolean              // Clean filter indicator (read-only)
  waterFull?: boolean                // Water tank full indicator (read-only)
}
```

### Enums

#### Mode

```typescript
enum Mode {
  Auto = 0,
  Cool = 1,
  Dry = 2,
  Fan = 3,
  Heat = 4,
}
```

#### TemperatureUnits

```typescript
enum TemperatureUnits {
  Celsius = 0,
  Fahrenheit = 1,
}
```

#### FanSpeed

```typescript
enum FanSpeed {
  Auto = 0,
  Low = 1,
  MediumLow = 2,
  Medium = 3,
  MediumHigh = 4,
  High = 5,
}
```

#### HorizontalSwing

```typescript
enum HorizontalSwing {
  Default = 0,
  FullSwing = 1,
  Left = 2,
  LeftCenter = 3,
  Center = 4,
  RightCenter = 5,
  Right = 6,
}
```

#### VerticalSwing

```typescript
enum VerticalSwing {
  Default = 0,
  FullSwing = 1,
  FixedUpper = 2,
  FixedUpperMiddle = 3,
  FixedMiddle = 4,
  FixedLowerMiddle = 5,
  FixedLower = 6,
  SwingUpper = 7,
  SwingUpperMiddle = 8,
  SwingMiddle = 9,
  SwingLowerMiddle = 10,
  SwingLower = 11,
}
```

## Examples

See the [examples](./src/examples) directory for complete working examples:

- [basic-discovery.ts](./src/examples/basic-discovery.ts) - Simple device discovery
- [control-device.ts](./src/examples/control-device.ts) - Complete device control example
- [event-driven.ts](./src/examples/event-driven.ts) - Event-driven reactive control
- [direct-connection.ts](./src/examples/direct-connection.ts) - Direct connection when you know the device IP

### Running Examples

```bash
# Build the project
npm run build

# Run an example
npx tsx src/examples/basic-discovery.ts
```

## Architecture

This library follows clean architecture principles:

```
src/
├── domain/              # Domain layer (business logic)
│   ├── enums.ts        # Enums and constants
│   ├── device-info.ts  # Device information model
│   ├── device-state.ts # Device state model
│   └── errors.ts       # Domain errors
│
├── infrastructure/      # Infrastructure layer
│   ├── crypto/         # Encryption (CipherV1, CipherV2)
│   ├── network/        # UDP protocol and networking
│   ├── device/         # Device implementation
│   └── discovery.ts    # Discovery implementation
│
└── index.ts            # Public API exports
```

## Important Notes

### Binding

Devices use two encryption keys:
1. A default key for discovery (same on all Gree devices)
2. A device-specific key negotiated during binding

**Binding is finicky!** The device will only respond to binding requests immediately after a scan. If you have the device key from a previous session, you can provide it to skip the binding process:

```typescript
await device.bind(savedKey, new CipherV1())
```

### Device Support

Not all properties are supported on every device. Unsupported commands are simply ignored by the device.

### Temperature Units

When using Fahrenheit, the library handles the conversion and temperature bit automatically. Valid ranges:
- Celsius: 8-30°C
- Fahrenheit: 46-86°F

## Development

```bash
# Install dependencies
npm install

# Build
npm run build

# Lint
npm run lint

# Format
npm run format

# Watch mode
npm run dev
```

## Credits

This library is a TypeScript port of the Python [greeclimate](https://github.com/cmroche/greeclimate) library by [@cmroche](https://github.com/cmroche).

Based on the protocol reverse engineering work:
- [Gree Remote by tomikaa87](https://github.com/tomikaa87/gree-remote)

## License

GPL-3.0 - See [LICENSE](./LICENSE) for details

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

If you've tested this library with a device not listed in the compatibility section, please submit a PR to update the README.

## Troubleshooting

### No devices found

1. Ensure your devices are on the same network
2. Check that UDP broadcast is not blocked by your firewall
3. Try specifying broadcast addresses manually:
   ```typescript
   await discovery.scan(5, ['192.168.1.255'])
   ```

### Binding fails

1. Make sure to bind immediately after scanning
2. Try increasing the bind timeout:
   ```typescript
   const device = new Device(deviceInfo, { bindTimeout: 20000 })
   ```
3. Some devices only work with CipherV1 or CipherV2 - try specifying explicitly:
   ```typescript
   await device.bind(undefined, new CipherV1())
   ```

### Device doesn't respond to commands

1. Verify the device is bound: listen for the `bound` event
2. Check that you're calling `pushStateUpdate()` after `setState()`
3. Some properties may not be supported by your device model
