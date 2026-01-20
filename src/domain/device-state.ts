import type { Mode, FanSpeed, HorizontalSwing, VerticalSwing, TemperatureUnits } from './enums.js'

/**
 * Represents the complete state of a Gree HVAC device
 */
export interface DeviceState {
  /** Power state */
  power?: boolean
  /** Operating mode */
  mode?: Mode
  /** Target temperature */
  targetTemperature?: number
  /** Current temperature reading */
  currentTemperature?: number
  /** Temperature units */
  temperatureUnits?: TemperatureUnits
  /** Fan speed setting */
  fanSpeed?: FanSpeed
  /** Fresh air valve state */
  freshAir?: boolean
  /** XFan (dry coil) state */
  xfan?: boolean
  /** Anion generator state */
  anion?: boolean
  /** Sleep mode state */
  sleep?: boolean
  /** Light state */
  light?: boolean
  /** Horizontal swing position */
  horizontalSwing?: HorizontalSwing
  /** Vertical swing position */
  verticalSwing?: VerticalSwing
  /** Quiet mode state */
  quiet?: boolean
  /** Turbo mode state */
  turbo?: boolean
  /** Steady heat mode state */
  steadyHeat?: boolean
  /** Power save mode state */
  powerSave?: boolean
  /** Target humidity */
  targetHumidity?: number
  /** Current humidity reading */
  currentHumidity?: number
  /** Clean filter indicator */
  cleanFilter?: boolean
  /** Water tank full indicator */
  waterFull?: boolean
}

/**
 * Properties that can be updated on the device
 */
export type WritableDeviceState = Omit<
  DeviceState,
  'currentTemperature' | 'currentHumidity' | 'cleanFilter' | 'waterFull'
>
