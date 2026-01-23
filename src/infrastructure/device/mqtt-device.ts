/**
 * MQTT Device - High-level API for controlling devices via Gree Cloud MQTT
 *
 * Use this for:
 * - Cloud-only devices that don't respond to local UDP
 * - Remote control over the internet
 * - Devices with parent/child hierarchy (commercial units)
 */

import { EventEmitter } from 'node:events'
import type { GreeMqttClient, MqttDeviceMessage } from '../cloud/gree-mqtt-client.js'
import { CipherV1 } from '../crypto/cipher-v1.js'
import type { Cipher } from '../crypto/cipher-base.js'
import type { DeviceState, WritableDeviceState } from '../../domain/device-state.js'
import { DeviceProperty, TemperatureUnits } from '../../domain/enums.js'
import {
  convertToFahrenheit,
  convertFromFahrenheit,
} from './temperature-utils.js'

/**
 * MQTT Device configuration
 */
export interface MqttDeviceConfig {
  /** Device MAC address */
  mac: string
  /** Device encryption key (from Cloud API) */
  key: string
  /** Device name (optional) */
  name?: string
}

/**
 * MQTT Device events
 */
export interface MqttDeviceEvents {
  stateUpdate: (state: Partial<DeviceState>) => void
  connected: () => void
  error: (error: Error) => void
}

/**
 * High-level MQTT Device controller
 *
 * Handles:
 * - Parent/child device detection
 * - Automatic encryption/decryption
 * - State management
 * - Event emission
 *
 * @example
 * ```typescript
 * const device = new MqttDevice(mqttClient, {
 *   mac: 'c03937a616ab00',
 *   key: 'vyJb0KU05QjdCiZm',
 *   name: 'Commercial AC'
 * })
 *
 * await device.connect()
 *
 * device.on('stateUpdate', (state) => {
 *   console.log('Device state:', state)
 * })
 *
 * await device.setPower(true)
 * await device.setTargetTemperature(24)
 * ```
 */
export class MqttDevice extends EventEmitter {
  private mqttClient: GreeMqttClient
  private config: Required<MqttDeviceConfig>
  private cipher: Cipher
  private properties: Record<string, unknown> = {}
  private parentMac: string
  private childMac: string
  private isConnected = false

  constructor(mqttClient: GreeMqttClient, config: MqttDeviceConfig) {
    super()
    this.mqttClient = mqttClient
    this.config = {
      ...config,
      name: config.name || config.mac,
    }

    // Create cipher
    this.cipher = new CipherV1(this.config.key);

    // Detect parent/child devices
    this.childMac = this.config.mac
    this.parentMac = this.detectParentMac(this.config.mac)

    // Listen for MQTT messages
    this.setupMessageHandler()
  }

  /**
   * Detect parent MAC from child MAC
   * For devices ending with '00' and longer than 12 chars, strip last 2 chars
   */
  private detectParentMac(mac: string): string {
    if (mac.endsWith('00') && mac.length > 12) {
      return mac.slice(0, -2)
    }
    return mac
  }

  /**
   * Setup message handler for incoming MQTT messages
   */
  private setupMessageHandler(): void {
    this.mqttClient.on('message', (topic: string, payload: MqttDeviceMessage) => {
      console.log(`MQTT message received: ${topic} - ${JSON.stringify(payload)}`)

      // Check if message is for this device
      if (!topic.includes(this.parentMac) && !topic.includes(this.childMac)) {
        return
      }

      // Handle response messages (command acknowledgments)
      if (topic.includes('response/')) {
        this.emit('response', payload)
        return
      }

      // Handle status messages
      if (topic.includes('status/')) {
        if (payload.pack) {
          try {
            const decrypted = this.cipher.decrypt(payload.pack)
            this.handleStatusUpdate(decrypted)
          } catch (error) {
            // Silently ignore decryption errors
          }
        }
      }
    })
  }

  /**
   * Handle status update from device
   */
  private handleStatusUpdate(data: Record<string, unknown>): void {
    if (data.t === 'dat' && Array.isArray(data.cols) && Array.isArray(data.dat)) {
      const cols = data.cols as string[]
      const dat = data.dat as unknown[]

      // Update properties
      cols.forEach((col, index) => {
        this.properties[col] = dat[index]
      })

      // Emit state update event
      const state = this.getState()

      this.setMode(state.mode as number).then(() => {
        this.emit('stateUpdate', state);
      });
    }
  }

  /**
   * Connect to device (subscribe to MQTT topics)
   */
  async connect(): Promise<void> {
    if (this.isConnected) {
      return
    }

    await this.mqttClient.subscribeToDevice(this.parentMac)
    this.isConnected = true
    this.emit('connected')
  }

  /**
   * Request current device status
   */
  async updateState(): Promise<void> {
    return new Promise(resolve => {
      const handler = () => {
        this.off('stateUpdate', handler)
        resolve();
      };

      this.on('stateUpdate', handler);

      this.mqttClient.publishCommand(
        this.parentMac,
        {
          t: 'status',
          cols: ['Pow', 'Mod', 'SetTem', 'WdSpd', 'TemUn'],
        },
        this.cipher,
        this.childMac
      );
    })
  }

  /**
   * Send command to device and wait for response
   */
  private async sendCommand(opt: string[], p: unknown[]): Promise<void> {
    return new Promise(resolve => {
      const handler = () => {
        this.off('response', handler)
        resolve();
      };

      this.on('response', handler);

      this.mqttClient.publishCommand(
        this.parentMac,
        {
          t: 'cmd',
          opt,
          p,
        },
        this.cipher,
        this.childMac
      );
    });
  }

  /**
   * Get current device state
   */
  getState(): DeviceState {
    const state: DeviceState = {}

    const power = this.getPower()
    if (power !== undefined) state.power = power

    const mode = this.getMode()
    if (mode !== undefined) state.mode = mode

    const targetTemperature = this.getTargetTemperature()
    if (targetTemperature !== undefined) state.targetTemperature = targetTemperature

    const currentTemperature = this.getCurrentTemperature()
    if (currentTemperature !== undefined) state.currentTemperature = currentTemperature

    const temperatureUnits = this.getTemperatureUnits()
    if (temperatureUnits !== undefined) state.temperatureUnits = temperatureUnits

    const fanSpeed = this.getFanSpeed()
    if (fanSpeed !== undefined) state.fanSpeed = fanSpeed

    const freshAir = this.getFreshAir()
    if (freshAir !== undefined) state.freshAir = freshAir

    const xfan = this.getXFan()
    if (xfan !== undefined) state.xfan = xfan

    const anion = this.getAnion()
    if (anion !== undefined) state.anion = anion

    const sleep = this.getSleep()
    if (sleep !== undefined) state.sleep = sleep

    const light = this.getLight()
    if (light !== undefined) state.light = light

    const horizontalSwing = this.getHorizontalSwing()
    if (horizontalSwing !== undefined) state.horizontalSwing = horizontalSwing

    const verticalSwing = this.getVerticalSwing()
    if (verticalSwing !== undefined) state.verticalSwing = verticalSwing

    const quiet = this.getQuiet()
    if (quiet !== undefined) state.quiet = quiet

    const turbo = this.getTurbo()
    if (turbo !== undefined) state.turbo = turbo

    const steadyHeat = this.getSteadyHeat()
    if (steadyHeat !== undefined) state.steadyHeat = steadyHeat

    const powerSave = this.getPowerSave()
    if (powerSave !== undefined) state.powerSave = powerSave

    return state
  }

  /**
   * Set device state
   */
  async setState(state: Partial<WritableDeviceState>): Promise<void> {
    const commands: Array<{ opt: string[], p: unknown[] }> = []

    // CRITICAL: Send Mode FIRST, then Temperature, then Power LAST
    // This order is required for commercial/parent-child devices

    if (state.mode !== undefined) {
      commands.push({ opt: ['Mod'], p: [state.mode] })
    }

    if (state.targetTemperature !== undefined) {
      // MQTT expects normal values (8-30°C), no offset needed
      let temp = state.targetTemperature
      const units = this.getTemperatureUnits()
      if (units === TemperatureUnits.Fahrenheit) {
        const converted = convertFromFahrenheit(state.targetTemperature)
        if (converted !== null) {
          temp = converted.temSet
          // Also set temperature bit if needed
          if (converted.temRec !== 0) {
            commands.push({ opt: ['TemRec'], p: [converted.temRec] })
          }
        }
      }
      commands.push({ opt: ['SetTem'], p: [Math.round(temp)] })
    }

    if (state.temperatureUnits !== undefined) {
      commands.push({ opt: ['TemUn'], p: [state.temperatureUnits] })
    }

    if (state.fanSpeed !== undefined) {
      commands.push({ opt: ['WdSpd'], p: [state.fanSpeed] })
    }

    if (state.freshAir !== undefined) {
      commands.push({ opt: ['Air'], p: [state.freshAir ? 1 : 0] })
    }

    if (state.xfan !== undefined) {
      commands.push({ opt: ['Blo'], p: [state.xfan ? 1 : 0] })
    }

    if (state.anion !== undefined) {
      commands.push({ opt: ['Health'], p: [state.anion ? 1 : 0] })
    }

    if (state.sleep !== undefined) {
      commands.push({ opt: ['SwhSlp'], p: [state.sleep ? 1 : 0] })
    }

    if (state.light !== undefined) {
      commands.push({ opt: ['Lig'], p: [state.light ? 1 : 0] })
    }

    if (state.horizontalSwing !== undefined) {
      commands.push({ opt: ['SwingLfRig'], p: [state.horizontalSwing] })
    }

    if (state.verticalSwing !== undefined) {
      commands.push({ opt: ['SwUpDn'], p: [state.verticalSwing] })
    }

    if (state.quiet !== undefined) {
      commands.push({ opt: ['Quiet'], p: [state.quiet ? 1 : 0] })
    }

    if (state.turbo !== undefined) {
      commands.push({ opt: ['Tur'], p: [state.turbo ? 1 : 0] })
    }

    if (state.steadyHeat !== undefined) {
      commands.push({ opt: ['StHt'], p: [state.steadyHeat ? 1 : 0] })
    }

    if (state.powerSave !== undefined) {
      commands.push({ opt: ['SvSt'], p: [state.powerSave ? 1 : 0] })
    }

    // CRITICAL: Power command MUST be sent LAST!
    if (state.power !== undefined) {
      commands.push({ opt: ['Pow'], p: [state.power ? 1 : 0] })
    }

    // Send commands ONE BY ONE, waiting for response after each
    for (const cmd of commands) {
      await this.sendCommand(cmd.opt, cmd.p)
    }
  }

  // Getters
  getPower(): boolean | undefined {
    const val = this.properties[DeviceProperty.Power]
    return val !== undefined ? val === 1 : undefined
  }

  getMode(): number | undefined {
    return this.properties[DeviceProperty.Mode] as number | undefined
  }

  getTargetTemperature(): number | undefined {
    const temp = this.properties[DeviceProperty.TemperatureSet] as number | undefined
    if (temp === undefined) return undefined

    // MQTT properties are already in normal values (8-30°C), no offset needed
    const units = this.getTemperatureUnits()
    const bit = (this.properties[DeviceProperty.TemperatureBit] as number) || 0

    if (units === TemperatureUnits.Fahrenheit) {
      const converted = convertToFahrenheit(temp, bit)
      return converted !== null ? converted : temp
    }
    return temp
  }

  getCurrentTemperature(): number | undefined {
    const temp = this.properties[DeviceProperty.TemperatureSensor] as number | undefined
    if (temp === undefined) return undefined

    // MQTT properties are already in normal values, no offset needed
    const units = this.getTemperatureUnits()
    const bit = (this.properties[DeviceProperty.TemperatureBit] as number) || 0

    if (units === TemperatureUnits.Fahrenheit) {
      const converted = convertToFahrenheit(temp, bit)
      return converted !== null ? converted : temp
    }
    return temp
  }

  getTemperatureUnits(): TemperatureUnits | undefined {
    return this.properties[DeviceProperty.TemperatureUnit] as TemperatureUnits | undefined
  }

  getFanSpeed(): number | undefined {
    return this.properties[DeviceProperty.FanSpeed] as number | undefined
  }

  getFreshAir(): boolean | undefined {
    const val = this.properties[DeviceProperty.FreshAir]
    return val !== undefined ? val === 1 : undefined
  }

  getXFan(): boolean | undefined {
    const val = this.properties[DeviceProperty.XFan]
    return val !== undefined ? val === 1 : undefined
  }

  getAnion(): boolean | undefined {
    const val = this.properties[DeviceProperty.Anion]
    return val !== undefined ? val === 1 : undefined
  }

  getSleep(): boolean | undefined {
    const val = this.properties[DeviceProperty.Sleep]
    return val !== undefined ? val === 1 : undefined
  }

  getLight(): boolean | undefined {
    const val = this.properties[DeviceProperty.Light]
    return val !== undefined ? val === 1 : undefined
  }

  getHorizontalSwing(): number | undefined {
    return this.properties[DeviceProperty.SwingHorizontal] as number | undefined
  }

  getVerticalSwing(): number | undefined {
    return this.properties[DeviceProperty.SwingVertical] as number | undefined
  }

  getQuiet(): boolean | undefined {
    const val = this.properties[DeviceProperty.Quiet]
    return val !== undefined ? val === 1 : undefined
  }

  getTurbo(): boolean | undefined {
    const val = this.properties[DeviceProperty.Turbo]
    return val !== undefined ? val === 1 : undefined
  }

  getSteadyHeat(): boolean | undefined {
    const val = this.properties[DeviceProperty.SteadyHeat]
    return val !== undefined ? val === 1 : undefined
  }

  getPowerSave(): boolean | undefined {
    const val = this.properties[DeviceProperty.PowerSave]
    return val !== undefined ? val === 1 : undefined
  }

  // Setters (convenience methods)
  async setPower(value: boolean): Promise<void> {
    await this.sendCommand(['Pow'], [value ? 1 : 0])
  }

  async setMode(value: number): Promise<void> {
    await this.sendCommand(['Mod'], [value])
  }

  async setTargetTemperature(value: number): Promise<void> {
    // MQTT expects normal values (8-30°C), no offset needed
    let temp = value
    const units = this.getTemperatureUnits()
    if (units === TemperatureUnits.Fahrenheit) {
      const converted = convertFromFahrenheit(value)
      temp = converted !== null ? converted.temSet : temp
    }
    await this.sendCommand(['SetTem'], [Math.round(temp)])
  }

  async setTemperatureUnits(value: TemperatureUnits): Promise<void> {
    await this.sendCommand(['TemUn'], [value])
  }

  async setFanSpeed(value: number): Promise<void> {
    await this.sendCommand(['WdSpd'], [value])
  }

  async setFreshAir(value: boolean): Promise<void> {
    await this.sendCommand(['Air'], [value ? 1 : 0])
  }

  async setXFan(value: boolean): Promise<void> {
    await this.sendCommand(['Blo'], [value ? 1 : 0])
  }

  async setAnion(value: boolean): Promise<void> {
    await this.sendCommand(['Health'], [value ? 1 : 0])
  }

  async setSleep(value: boolean): Promise<void> {
    await this.sendCommand(['SwhSlp'], [value ? 1 : 0])
  }

  async setLight(value: boolean): Promise<void> {
    await this.sendCommand(['Lig'], [value ? 1 : 0])
  }

  async setHorizontalSwing(value: number): Promise<void> {
    await this.sendCommand(['SwingLfRig'], [value])
  }

  async setVerticalSwing(value: number): Promise<void> {
    await this.sendCommand(['SwUpDn'], [value])
  }

  async setQuiet(value: boolean): Promise<void> {
    await this.sendCommand(['Quiet'], [value ? 1 : 0])
  }

  async setTurbo(value: boolean): Promise<void> {
    await this.sendCommand(['Tur'], [value ? 1 : 0])
  }

  async setSteadyHeat(value: boolean): Promise<void> {
    await this.sendCommand(['StHt'], [value ? 1 : 0])
  }

  async setPowerSave(value: boolean): Promise<void> {
    await this.sendCommand(['SvSt'], [value ? 1 : 0])
  }

  /**
   * Get device info
   */
  getDeviceInfo() {
    return {
      name: this.config.name,
      mac: this.config.mac,
      parentMac: this.parentMac,
      childMac: this.childMac,
    }
  }

  /**
   * Disconnect from device (unsubscribe from MQTT topics)
   */
  async disconnect(): Promise<void> {
    if (!this.isConnected) {
      return
    }

    await this.mqttClient.unsubscribeFromDevice(this.parentMac)
    this.isConnected = false
  }
}
