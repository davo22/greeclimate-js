// Quick test to verify the build works
import {
  Discovery,
  Device,
  Mode,
  FanSpeed,
  TemperatureUnits,
  HorizontalSwing,
  VerticalSwing,
} from './dist/index.js'

console.log('✓ All imports successful!')
console.log('✓ Discovery:', typeof Discovery)
console.log('✓ Device:', typeof Device)
console.log('✓ Mode.Cool:', Mode.Cool)
console.log('✓ FanSpeed.Auto:', FanSpeed.Auto)
console.log('✓ TemperatureUnits.Celsius:', TemperatureUnits.Celsius)
console.log('✓ HorizontalSwing.FullSwing:', HorizontalSwing.FullSwing)
console.log('✓ VerticalSwing.FullSwing:', VerticalSwing.FullSwing)
console.log('\n✅ Build verification successful!')
