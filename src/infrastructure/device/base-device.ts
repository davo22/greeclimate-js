import { EventEmitter } from 'node:events'
import type { Cipher } from '../crypto/cipher-base.js'
import type { DeviceInfo } from '../../domain/device-info.js'
import type { DeviceState, WritableDeviceState } from '../../domain/device-state.js'
import type { GreeDevice, GreeDeviceEvents } from '../../domain/gree-device.js'
import { DeviceProperty, TemperatureUnits } from '../../domain/enums.js'
import {
  convertToFahrenheit,
  convertFromFahrenheit,
  TEMP_MIN,
  TEMP_MAX,
} from './temperature-utils.js'

/**
 * Base device options
 */
export interface BaseDeviceOptions {
  /** Timeout for operations in ms */
  timeout?: number
}

/**
 * Abstract base class for Gree devices
 *
 * Contains shared logic for:
 * - Property management (getters/setters)
 * - State conversion
 * - Event emission
 *
 * Subclasses implement transport-specific logic (UDP/MQTT)
 */
export abstract class BaseDevice extends EventEmitter implements GreeDevice {
  protected deviceInfo: DeviceInfo
  protected cipher: Cipher | null = null
  protected properties: Record<string, unknown> = {}
  protected dirtyProperties: Set<string> = new Set()
  protected timeout: number
  protected connected = false

  constructor(deviceInfo: DeviceInfo, options?: BaseDeviceOptions) {
    super()
    this.deviceInfo = deviceInfo
    this.timeout = options?.timeout ?? 10000
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Abstract methods - must be implemented by subclasses
  // ─────────────────────────────────────────────────────────────────────────────

  /** Connect to device (bind for local, subscribe for cloud) */
  abstract connect(): Promise<void>

  /** Disconnect from device */
  abstract disconnect(): Promise<void>

  /** Request current state from device */
  abstract updateState(): Promise<void>

  /** Push pending state changes to device */
  abstract pushStateUpdate(): Promise<void>

  /**
   * Apply temperature offset for protocol
   * Local UDP uses offset (+40), Cloud MQTT does not
   */
  protected abstract applyTemperatureOffset(temp: number): number

  /**
   * Remove temperature offset from protocol value
   * Local UDP uses offset (+40), Cloud MQTT does not
   */
  protected abstract removeTemperatureOffset(temp: number): number

  // ─────────────────────────────────────────────────────────────────────────────
  // Public API
  // ─────────────────────────────────────────────────────────────────────────────

  getDeviceInfo(): DeviceInfo {
    return { ...this.deviceInfo }
  }

  isConnected(): boolean {
    return this.connected
  }

  getState(): DeviceState {
    const state: DeviceState = {}

    const power = this.getPower()
    const mode = this.getMode()
    const targetTemperature = this.getTargetTemperature()
    const currentTemperature = this.getCurrentTemperature()
    const temperatureUnits = this.getTemperatureUnits()
    const fanSpeed = this.getFanSpeed()
    const freshAir = this.getFreshAir()
    const xfan = this.getXFan()
    const anion = this.getAnion()
    const sleep = this.getSleep()
    const light = this.getLight()
    const horizontalSwing = this.getHorizontalSwing()
    const verticalSwing = this.getVerticalSwing()
    const quiet = this.getQuiet()
    const turbo = this.getTurbo()
    const steadyHeat = this.getSteadyHeat()
    const powerSave = this.getPowerSave()
    const targetHumidity = this.getTargetHumidity()
    const currentHumidity = this.getCurrentHumidity()
    const cleanFilter = this.getCleanFilter()
    const waterFull = this.getWaterFull()

    if (power !== undefined) state.power = power
    if (mode !== undefined) state.mode = mode
    if (targetTemperature !== undefined) state.targetTemperature = targetTemperature
    if (currentTemperature !== undefined) state.currentTemperature = currentTemperature
    if (temperatureUnits !== undefined) state.temperatureUnits = temperatureUnits
    if (fanSpeed !== undefined) state.fanSpeed = fanSpeed
    if (freshAir !== undefined) state.freshAir = freshAir
    if (xfan !== undefined) state.xfan = xfan
    if (anion !== undefined) state.anion = anion
    if (sleep !== undefined) state.sleep = sleep
    if (light !== undefined) state.light = light
    if (horizontalSwing !== undefined) state.horizontalSwing = horizontalSwing
    if (verticalSwing !== undefined) state.verticalSwing = verticalSwing
    if (quiet !== undefined) state.quiet = quiet
    if (turbo !== undefined) state.turbo = turbo
    if (steadyHeat !== undefined) state.steadyHeat = steadyHeat
    if (powerSave !== undefined) state.powerSave = powerSave
    if (targetHumidity !== undefined) state.targetHumidity = targetHumidity
    if (currentHumidity !== undefined) state.currentHumidity = currentHumidity
    if (cleanFilter !== undefined) state.cleanFilter = cleanFilter
    if (waterFull !== undefined) state.waterFull = waterFull

    return state
  }

  setState(state: Partial<WritableDeviceState>): void {
    if (state.power !== undefined) this.setPower(state.power)
    if (state.mode !== undefined) this.setMode(state.mode)
    if (state.targetTemperature !== undefined) this.setTargetTemperature(state.targetTemperature)
    if (state.temperatureUnits !== undefined) this.setTemperatureUnits(state.temperatureUnits)
    if (state.fanSpeed !== undefined) this.setFanSpeed(state.fanSpeed)
    if (state.freshAir !== undefined) this.setFreshAir(state.freshAir)
    if (state.xfan !== undefined) this.setXFan(state.xfan)
    if (state.anion !== undefined) this.setAnion(state.anion)
    if (state.sleep !== undefined) this.setSleep(state.sleep)
    if (state.light !== undefined) this.setLight(state.light)
    if (state.horizontalSwing !== undefined) this.setHorizontalSwing(state.horizontalSwing)
    if (state.verticalSwing !== undefined) this.setVerticalSwing(state.verticalSwing)
    if (state.quiet !== undefined) this.setQuiet(state.quiet)
    if (state.turbo !== undefined) this.setTurbo(state.turbo)
    if (state.steadyHeat !== undefined) this.setSteadyHeat(state.steadyHeat)
    if (state.powerSave !== undefined) this.setPowerSave(state.powerSave)
    if (state.targetHumidity !== undefined) this.setTargetHumidity(state.targetHumidity)
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Protected helpers for state updates
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Handle state update from device (cols/dat format)
   */
  protected handleDataResponse(cols: string[], dat: unknown[]): void {
    const updates: Record<string, unknown> = {}
    cols.forEach((col, i) => {
      updates[col] = dat[i]
    })
    this.applyStateUpdate(updates)
  }

  /**
   * Handle result response from device (opt/val format)
   */
  protected handleResultResponse(opt: string[], val: unknown[]): void {
    const updates: Record<string, unknown> = {}
    opt.forEach((key, i) => {
      updates[key] = val[i]
    })
    this.applyStateUpdate(updates)
  }

  /**
   * Apply state update and emit event
   */
  protected applyStateUpdate(updates: Record<string, unknown>): void {
    Object.assign(this.properties, updates)
    this.emit('stateUpdate', this.getState())
  }

  /**
   * Get pending updates for command
   */
  protected getPendingUpdates(): Record<string, unknown> {
    const updates: Record<string, unknown> = {}

    for (const prop of this.dirtyProperties) {
      updates[prop] = this.properties[prop]

      // Include temperature bit and unit when setting temperature
      if (prop === DeviceProperty.TemperatureSet) {
        updates[DeviceProperty.TemperatureBit] = this.properties[DeviceProperty.TemperatureBit]
        updates[DeviceProperty.TemperatureUnit] = this.properties[DeviceProperty.TemperatureUnit]
      }
    }

    return updates
  }

  /**
   * Clear dirty properties after successful push
   */
  protected clearDirtyProperties(): void {
    this.dirtyProperties.clear()
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Property accessors
  // ─────────────────────────────────────────────────────────────────────────────

  protected getProperty(prop: DeviceProperty): unknown {
    return this.properties[prop]
  }

  protected setProperty(prop: DeviceProperty, value: unknown): void {
    if (this.properties[prop] !== value) {
      this.properties[prop] = value
      this.dirtyProperties.add(prop)
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Individual property getters
  // ─────────────────────────────────────────────────────────────────────────────

  protected getPower(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.Power)
    return val !== undefined ? Boolean(val) : undefined
  }

  protected setPower(value: boolean): void {
    this.setProperty(DeviceProperty.Power, value ? 1 : 0)
  }

  protected getMode(): number | undefined {
    return this.getProperty(DeviceProperty.Mode) as number | undefined
  }

  protected setMode(value: number): void {
    this.setProperty(DeviceProperty.Mode, value)
  }

  protected getTargetTemperature(): number | undefined {
    const temSet = this.getProperty(DeviceProperty.TemperatureSet) as number | undefined
    const temRec = this.getProperty(DeviceProperty.TemperatureBit) as number | undefined

    if (temSet === undefined) return undefined

    const units = this.getTemperatureUnits()
    if (units === TemperatureUnits.Fahrenheit) {
      return convertToFahrenheit(temSet, temRec ?? 0) ?? temSet
    }

    return temSet
  }

  protected setTargetTemperature(value: number): void {
    const units = this.getTemperatureUnits()

    if (units === TemperatureUnits.Fahrenheit) {
      const converted = convertFromFahrenheit(value)
      if (!converted) {
        throw new Error(`Temperature ${value}°F is out of range`)
      }
      if (converted.temSet > TEMP_MAX || converted.temSet < TEMP_MIN) {
        throw new Error(`Temperature ${value}°F is out of range`)
      }
      this.setProperty(DeviceProperty.TemperatureSet, this.applyTemperatureOffset(converted.temSet))
      this.setProperty(DeviceProperty.TemperatureBit, converted.temRec)
    } else {
      if (value > TEMP_MAX || value < TEMP_MIN) {
        throw new Error(`Temperature ${value}°C is out of range`)
      }
      this.setProperty(DeviceProperty.TemperatureSet, this.applyTemperatureOffset(value))
    }
  }

  protected getCurrentTemperature(): number | undefined {
    const sensor = this.getProperty(DeviceProperty.TemperatureSensor) as number | undefined
    const bit = (this.getProperty(DeviceProperty.TemperatureBit) as number | undefined) ?? 0

    if (sensor === undefined) {
      return this.getTargetTemperature()
    }

    const units = this.getTemperatureUnits()
    const adjusted = this.removeTemperatureOffset(sensor)

    if (units === TemperatureUnits.Fahrenheit) {
      return convertToFahrenheit(adjusted, bit) ?? adjusted
    }

    return adjusted
  }

  protected getTemperatureUnits(): TemperatureUnits | undefined {
    return this.getProperty(DeviceProperty.TemperatureUnit) as TemperatureUnits | undefined
  }

  protected setTemperatureUnits(value: TemperatureUnits): void {
    this.setProperty(DeviceProperty.TemperatureUnit, value)
  }

  protected getFanSpeed(): number | undefined {
    return this.getProperty(DeviceProperty.FanSpeed) as number | undefined
  }

  protected setFanSpeed(value: number): void {
    this.setProperty(DeviceProperty.FanSpeed, value)
  }

  protected getFreshAir(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.FreshAir)
    return val !== undefined ? Boolean(val) : undefined
  }

  protected setFreshAir(value: boolean): void {
    this.setProperty(DeviceProperty.FreshAir, value ? 1 : 0)
  }

  protected getXFan(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.XFan)
    return val !== undefined ? Boolean(val) : undefined
  }

  protected setXFan(value: boolean): void {
    this.setProperty(DeviceProperty.XFan, value ? 1 : 0)
  }

  protected getAnion(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.Anion)
    return val !== undefined ? Boolean(val) : undefined
  }

  protected setAnion(value: boolean): void {
    this.setProperty(DeviceProperty.Anion, value ? 1 : 0)
  }

  protected getSleep(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.Sleep)
    return val !== undefined ? Boolean(val) : undefined
  }

  protected setSleep(value: boolean): void {
    this.setProperty(DeviceProperty.Sleep, value ? 1 : 0)
    this.setProperty(DeviceProperty.SleepMode, value ? 1 : 0)
  }

  protected getLight(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.Light)
    return val !== undefined ? Boolean(val) : undefined
  }

  protected setLight(value: boolean): void {
    this.setProperty(DeviceProperty.Light, value ? 1 : 0)
  }

  protected getHorizontalSwing(): number | undefined {
    return this.getProperty(DeviceProperty.SwingHorizontal) as number | undefined
  }

  protected setHorizontalSwing(value: number): void {
    this.setProperty(DeviceProperty.SwingHorizontal, value)
  }

  protected getVerticalSwing(): number | undefined {
    return this.getProperty(DeviceProperty.SwingVertical) as number | undefined
  }

  protected setVerticalSwing(value: number): void {
    this.setProperty(DeviceProperty.SwingVertical, value)
  }

  protected getQuiet(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.Quiet) as number | undefined
    return val !== undefined ? val === 2 : undefined
  }

  protected setQuiet(value: boolean): void {
    this.setProperty(DeviceProperty.Quiet, value ? 2 : 0)
  }

  protected getTurbo(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.Turbo)
    return val !== undefined ? Boolean(val) : undefined
  }

  protected setTurbo(value: boolean): void {
    this.setProperty(DeviceProperty.Turbo, value ? 1 : 0)
  }

  protected getSteadyHeat(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.SteadyHeat)
    return val !== undefined ? Boolean(val) : undefined
  }

  protected setSteadyHeat(value: boolean): void {
    this.setProperty(DeviceProperty.SteadyHeat, value ? 1 : 0)
  }

  protected getPowerSave(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.PowerSave)
    return val !== undefined ? Boolean(val) : undefined
  }

  protected setPowerSave(value: boolean): void {
    this.setProperty(DeviceProperty.PowerSave, value ? 1 : 0)
  }

  protected getTargetHumidity(): number | undefined {
    const val = this.getProperty(DeviceProperty.HumiditySet) as number | undefined
    return val !== undefined ? 15 + val * 5 : undefined
  }

  protected setTargetHumidity(value: number): void {
    const HUMIDITY_MIN = 30
    const HUMIDITY_MAX = 80

    if (value > HUMIDITY_MAX || value < HUMIDITY_MIN) {
      throw new Error(`Humidity ${value}% is out of range`)
    }

    this.setProperty(DeviceProperty.HumiditySet, (value - 15) / 5)
  }

  protected getCurrentHumidity(): number | undefined {
    return this.getProperty(DeviceProperty.HumiditySensor) as number | undefined
  }

  protected getCleanFilter(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.CleanFilter)
    return val !== undefined ? Boolean(val) : undefined
  }

  protected getWaterFull(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.WaterFull)
    return val !== undefined ? Boolean(val) : undefined
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Type-safe event methods
  // ─────────────────────────────────────────────────────────────────────────────

  on<K extends keyof GreeDeviceEvents>(event: K, listener: GreeDeviceEvents[K]): this {
    return super.on(event, listener)
  }

  off<K extends keyof GreeDeviceEvents>(event: K, listener: GreeDeviceEvents[K]): this {
    return super.off(event, listener)
  }

  emit<K extends keyof GreeDeviceEvents>(event: K, ...args: Parameters<GreeDeviceEvents[K]>): boolean {
    return super.emit(event, ...args)
  }
}
