import type { RemoteInfo } from 'node:dgram'
import { UdpProtocol, Command, ResponseType, type NetworkMessage } from '../network/protocol.js'
import { CipherV1 } from '../crypto/cipher-v1.js'
import { CipherV2 } from '../crypto/cipher-v2.js'
import type { Cipher } from '../crypto/cipher-base.js'
import type { DeviceInfo } from '../../domain/device-info.js'
import type { DeviceState, WritableDeviceState } from '../../domain/device-state.js'
import { DeviceProperty, TemperatureUnits } from '../../domain/enums.js'
import { DeviceNotBoundError, DeviceTimeoutError } from '../../domain/errors.js'
import {
  convertToFahrenheit,
  convertFromFahrenheit,
  TEMP_OFFSET,
  TEMP_MIN,
  TEMP_MAX,
} from './temperature-utils.js'

/**
 * Device events
 */
export interface DeviceEvents {
  stateUpdate: (state: Partial<DeviceState>) => void
  bound: (key: string) => void
  error: (error: Error) => void
}

/**
 * Device class for controlling a Gree HVAC device
 * Emits events for state changes and binding
 */
export interface DeviceOptions {
  timeout?: number
  bindTimeout?: number
}

export class Device extends UdpProtocol {
  protected deviceInfo: DeviceInfo
  private properties: Record<string, unknown> = {}
  private dirtyProperties: Set<string> = new Set()
  private bindTimeout: number
  protected isBound = false
  private hid?: string
  private version?: string
  private checkVersion = true

  constructor(deviceInfo: DeviceInfo, options?: DeviceOptions) {
    super(options?.timeout ?? 120000)
    this.deviceInfo = deviceInfo
    this.bindTimeout = options?.bindTimeout ?? 10000
  }

  /**
   * Get device information
   */
  getDeviceInfo(): DeviceInfo {
    return { ...this.deviceInfo }
  }

  /**
   * Get current device state
   */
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

  /**
   * Update device state (partial update)
   */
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

  /**
   * Bind to device (negotiate encryption key)
   */
  async bind(key?: string, cipher?: Cipher): Promise<void> {
    // If key provided, binding is implicit
    if (key) {
      if (!cipher) {
        throw new Error('Cipher must be provided when key is provided')
      }
      cipher.setKey(key)
      this.cipher = cipher
      this.isBound = true
      return
    }

    // Initialize socket if needed
    if (!this.socket) {
      this.socket = await this.createSocket()
    }

    // Try binding with provided cipher or auto-detect
    if (cipher) {
      await this.bindInternal(cipher)
    } else {
      // Try CipherV1 first, then CipherV2
      try {
        await this.bindInternal(new CipherV1())
      } catch {
        await this.bindInternal(new CipherV2())
      }
    }

    if (!this.cipher) {
      throw new DeviceNotBoundError()
    }

    this.isBound = true
  }

  /**
   * Internal binding procedure
   */
  private async bindInternal(cipher: Cipher): Promise<void> {
    // Set cipher temporarily so incoming messages can be decrypted
    this.cipher = cipher
    
    const message = this.createBindMessage()

    await this.send(message, this.deviceInfo.ip, this.deviceInfo.port, cipher)

    // Wait for bind response with timeout
    await new Promise<void>((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new DeviceTimeoutError('Bind timeout'))
      }, this.bindTimeout)

      const onBound = (): void => {
        clearTimeout(timeoutId)
        this.off('bound', onBound)
        resolve()
      }

      this.on('bound', onBound)
    })
  }

  /**
   * Update state from device
   */
  async updateState(): Promise<void> {
    if (!this.isBound) {
      await this.bind()
    }

    const props = Object.values(DeviceProperty).map((p) => p.toString())
    if (!this.hid) {
      props.push('hid')
    }

    const message = this.createStatusMessage(props)

    await this.send(message, this.deviceInfo.ip, this.deviceInfo.port)

    // Wait for state update
    await new Promise<void>((resolve) => {
      const timeoutId = setTimeout(() => {
        this.off('stateUpdate', onUpdate)
        resolve()
      }, this.timeout)

      const onUpdate = (): void => {
        clearTimeout(timeoutId)
        this.off('stateUpdate', onUpdate)
        resolve()
      }
      
      this.on('stateUpdate', onUpdate)
    })
  }

  /**
   * Push pending state updates to device
   */
  async pushStateUpdate(): Promise<void> {
    if (this.dirtyProperties.size === 0) {
      return
    }

    if (!this.isBound) {
      await this.bind()
    }

    const updates: Record<string, unknown> = {}

    for (const prop of this.dirtyProperties) {
      updates[prop] = this.properties[prop]

      // Include temperature bit and unit when setting temperature
      if (prop === DeviceProperty.TemperatureSet) {
        updates[DeviceProperty.TemperatureBit] = this.properties[DeviceProperty.TemperatureBit]
        updates[DeviceProperty.TemperatureUnit] = this.properties[DeviceProperty.TemperatureUnit]
      }
    }

    const message = this.createCommandMessage(updates)
    await this.send(message, this.deviceInfo.ip, this.deviceInfo.port)

    this.dirtyProperties.clear()
  }

  /**
   * Handle incoming messages
   */
  protected onMessage(message: NetworkMessage, _rinfo: RemoteInfo): void {
    const pack = message.pack as Record<string, unknown> | undefined

    if (!pack || typeof pack !== 'object') {
      return
    }

    const type = pack.t as string

    switch (type) {
      case ResponseType.BindOk:
        this.handleBindOk(pack)
        break
      case ResponseType.Data:
        this.handleData(pack)
        break
      case ResponseType.Result:
        this.handleResult(pack)
        break
    }
  }

  /**
   * Handle bind response
   */
  private handleBindOk(pack: Record<string, unknown>): void {
    const key = pack.key as string
    if (key && this.cipher) {
      this.cipher.setKey(key)
      this.emit('bound', key)
      // Auto-update state after binding
      void this.updateState()
    }
  }

  /**
   * Handle data response
   */
  private handleData(pack: Record<string, unknown>): void {
    const cols = pack.cols as string[]
    const dat = pack.dat as unknown[]

    if (cols && dat) {
      const updates: Record<string, unknown> = {}
      cols.forEach((col, i) => {
        updates[col] = dat[i]
      })
      this.handleStateUpdate(updates)
    }
  }

  /**
   * Handle result response
   */
  private handleResult(pack: Record<string, unknown>): void {
    const opt = pack.opt as string[]
    const val = (pack.val as unknown[]) ?? (pack.p as unknown[])

    if (opt && val) {
      const updates: Record<string, unknown> = {}
      opt.forEach((key, i) => {
        updates[key] = val[i]
      })
      this.handleStateUpdate(updates)
    }
  }

  /**
   * Handle state update
   */
  private handleStateUpdate(updates: Record<string, unknown>): void {
    // Handle hid/version
    if ('hid' in updates) {
      this.hid = updates.hid as string
      const match = this.hid.match(/V([\d.]+)\.bin$/)
      if (match?.[1]) {
        this.version = match[1]
      }
    }

    // Update properties
    Object.assign(this.properties, updates)

    // Check version based on temperature sensor
    if (this.checkVersion && DeviceProperty.TemperatureSensor in updates) {
      this.checkVersion = false
      const temp = this.properties[DeviceProperty.TemperatureSensor] as number
      if (temp && temp < TEMP_OFFSET) {
        this.version = '4.0'
      }
    }

    this.emit('stateUpdate', this.getState())
  }

  /**
   * Create bind message
   */
  private createBindMessage(): NetworkMessage {
    return {
      cid: 'app',
      i: 1,
      t: Command.Pack,
      uid: 0,
      tcid: this.deviceInfo.mac,
      pack: {
        cid: this.deviceInfo.mac,  // Required for newer devices
        mac: this.deviceInfo.mac,
        t: Command.Bind,
        uid: 0,
      },
    }
  }

  /**
   * Create status message
   */
  private createStatusMessage(props: string[]): NetworkMessage {
    return {
      cid: 'app',
      i: 0,
      t: Command.Pack,
      uid: 0,
      tcid: this.deviceInfo.mac,
      pack: {
        t: Command.Status,
        mac: this.deviceInfo.mac,
        cols: props,
      },
    }
  }

  /**
   * Create command message
   */
  private createCommandMessage(props: Record<string, unknown>): NetworkMessage {
    return {
      cid: 'app',
      i: 0,
      t: Command.Pack,
      uid: 0,
      tcid: this.deviceInfo.mac,
      pack: {
        opt: Object.keys(props),
        p: Object.values(props),
        t: Command.Cmd,
        sub: this.deviceInfo.mac,  // Required for sub-units and some devices
      },
    }
  }

  // Property getters
  private getProperty(prop: DeviceProperty): unknown {
    return this.properties[prop]
  }

  // Property setters
  private setProperty(prop: DeviceProperty, value: unknown): void {
    if (this.properties[prop] !== value) {
      this.properties[prop] = value
      this.dirtyProperties.add(prop)
    }
  }

  // Individual property accessors
  private getPower(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.Power)
    return val !== undefined ? Boolean(val) : undefined
  }

  private setPower(value: boolean): void {
    this.setProperty(DeviceProperty.Power, value ? 1 : 0)
  }

  private getMode(): number | undefined {
    return this.getProperty(DeviceProperty.Mode) as number | undefined
  }

  private setMode(value: number): void {
    this.setProperty(DeviceProperty.Mode, value)
  }

  private getTargetTemperature(): number | undefined {
    const temSet = this.getProperty(DeviceProperty.TemperatureSet) as number | undefined
    const temRec = this.getProperty(DeviceProperty.TemperatureBit) as number | undefined

    if (temSet === undefined || temRec === undefined) {
      return undefined
    }

    const units = this.getTemperatureUnits()
    if (units === TemperatureUnits.Fahrenheit) {
      return convertToFahrenheit(temSet, temRec) ?? temSet
    }

    return temSet
  }

  private setTargetTemperature(value: number): void {
    const units = this.getTemperatureUnits()

    if (units === TemperatureUnits.Fahrenheit) {
      const converted = convertFromFahrenheit(value)
      if (!converted) {
        throw new Error(`Temperature ${value}°F is out of range`)
      }
      if (converted.temSet > TEMP_MAX || converted.temSet < TEMP_MIN) {
        throw new Error(`Temperature ${value}°F is out of range`)
      }
      this.setProperty(DeviceProperty.TemperatureSet, converted.temSet)
      this.setProperty(DeviceProperty.TemperatureBit, converted.temRec)
    } else {
      if (value > TEMP_MAX || value < TEMP_MIN) {
        throw new Error(`Temperature ${value}°C is out of range`)
      }
      this.setProperty(DeviceProperty.TemperatureSet, value)
    }
  }

  private getCurrentTemperature(): number | undefined {
    const sensor = this.getProperty(DeviceProperty.TemperatureSensor) as number | undefined
    const bit = (this.getProperty(DeviceProperty.TemperatureBit) as number | undefined) ?? 0

    if (sensor === undefined) {
      return this.getTargetTemperature()
    }

    const units = this.getTemperatureUnits()
    const ver = this.version ? parseInt(this.version.split('.')[0] ?? '0') : 0

    try {
      if (ver === 4) {
        return units === TemperatureUnits.Fahrenheit
          ? (convertToFahrenheit(sensor, bit) ?? sensor)
          : sensor
      } else if (sensor !== 0) {
        const adjusted = sensor - TEMP_OFFSET
        return units === TemperatureUnits.Fahrenheit
          ? (convertToFahrenheit(adjusted, bit) ?? adjusted)
          : adjusted
      }
    } catch {
      // Fallback to target temperature
    }

    return this.getTargetTemperature()
  }

  private getTemperatureUnits(): TemperatureUnits | undefined {
    return this.getProperty(DeviceProperty.TemperatureUnit) as TemperatureUnits | undefined
  }

  private setTemperatureUnits(value: TemperatureUnits): void {
    this.setProperty(DeviceProperty.TemperatureUnit, value)
  }

  private getFanSpeed(): number | undefined {
    return this.getProperty(DeviceProperty.FanSpeed) as number | undefined
  }

  private setFanSpeed(value: number): void {
    this.setProperty(DeviceProperty.FanSpeed, value)
  }

  private getFreshAir(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.FreshAir)
    return val !== undefined ? Boolean(val) : undefined
  }

  private setFreshAir(value: boolean): void {
    this.setProperty(DeviceProperty.FreshAir, value ? 1 : 0)
  }

  private getXFan(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.XFan)
    return val !== undefined ? Boolean(val) : undefined
  }

  private setXFan(value: boolean): void {
    this.setProperty(DeviceProperty.XFan, value ? 1 : 0)
  }

  private getAnion(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.Anion)
    return val !== undefined ? Boolean(val) : undefined
  }

  private setAnion(value: boolean): void {
    this.setProperty(DeviceProperty.Anion, value ? 1 : 0)
  }

  private getSleep(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.Sleep)
    return val !== undefined ? Boolean(val) : undefined
  }

  private setSleep(value: boolean): void {
    this.setProperty(DeviceProperty.Sleep, value ? 1 : 0)
    this.setProperty(DeviceProperty.SleepMode, value ? 1 : 0)
  }

  private getLight(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.Light)
    return val !== undefined ? Boolean(val) : undefined
  }

  private setLight(value: boolean): void {
    this.setProperty(DeviceProperty.Light, value ? 1 : 0)
  }

  private getHorizontalSwing(): number | undefined {
    return this.getProperty(DeviceProperty.SwingHorizontal) as number | undefined
  }

  private setHorizontalSwing(value: number): void {
    this.setProperty(DeviceProperty.SwingHorizontal, value)
  }

  private getVerticalSwing(): number | undefined {
    return this.getProperty(DeviceProperty.SwingVertical) as number | undefined
  }

  private setVerticalSwing(value: number): void {
    this.setProperty(DeviceProperty.SwingVertical, value)
  }

  private getQuiet(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.Quiet) as number | undefined
    return val !== undefined ? val === 2 : undefined
  }

  private setQuiet(value: boolean): void {
    this.setProperty(DeviceProperty.Quiet, value ? 2 : 0)
  }

  private getTurbo(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.Turbo)
    return val !== undefined ? Boolean(val) : undefined
  }

  private setTurbo(value: boolean): void {
    this.setProperty(DeviceProperty.Turbo, value ? 1 : 0)
  }

  private getSteadyHeat(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.SteadyHeat)
    return val !== undefined ? Boolean(val) : undefined
  }

  private setSteadyHeat(value: boolean): void {
    this.setProperty(DeviceProperty.SteadyHeat, value ? 1 : 0)
  }

  private getPowerSave(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.PowerSave)
    return val !== undefined ? Boolean(val) : undefined
  }

  private setPowerSave(value: boolean): void {
    this.setProperty(DeviceProperty.PowerSave, value ? 1 : 0)
  }

  private getTargetHumidity(): number | undefined {
    const val = this.getProperty(DeviceProperty.HumiditySet) as number | undefined
    return val !== undefined ? 15 + val * 5 : undefined
  }

  private setTargetHumidity(value: number): void {
    const HUMIDITY_MIN = 30
    const HUMIDITY_MAX = 80

    if (value > HUMIDITY_MAX || value < HUMIDITY_MIN) {
      throw new Error(`Humidity ${value}% is out of range`)
    }

    this.setProperty(DeviceProperty.HumiditySet, (value - 15) / 5)
  }

  private getCurrentHumidity(): number | undefined {
    return this.getProperty(DeviceProperty.HumiditySensor) as number | undefined
  }

  private getCleanFilter(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.CleanFilter)
    return val !== undefined ? Boolean(val) : undefined
  }

  private getWaterFull(): boolean | undefined {
    const val = this.getProperty(DeviceProperty.WaterFull)
    return val !== undefined ? Boolean(val) : undefined
  }

  /**
   * Type-safe event listener registration
   */
  on<K extends keyof DeviceEvents>(event: K, listener: DeviceEvents[K]): this {
    return super.on(event, listener)
  }

  /**
   * Type-safe event emitter
   */
  emit<K extends keyof DeviceEvents>(event: K, ...args: Parameters<DeviceEvents[K]>): boolean {
    return super.emit(event, ...args)
  }
}
