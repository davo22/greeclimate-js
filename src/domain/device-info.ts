/**
 * Device information used to identify and connect to physical devices
 */
export interface DeviceInfo {
  /** IP address (IPv4) of the physical device */
  readonly ip: string
  /** Port number (usually 7000) */
  readonly port: number
  /** MAC address in format 'aabbcc112233' */
  readonly mac: string
  /** Name of the unit */
  readonly name: string
  /** Brand name (optional) */
  brand?: string
  /** Model identifier (optional) */
  model?: string
  /** Firmware version (optional) */
  version?: string
}

/**
 * Creates a DeviceInfo object
 */
export const createDeviceInfo = (
  ip: string,
  port: number,
  mac: string,
  name?: string,
  brand?: string,
  model?: string,
  version?: string
): DeviceInfo => {
  const info: Partial<DeviceInfo> = {
    ip,
    port,
    mac,
    name: name ?? mac.replace(/:/g, ''),
  }
  if (brand !== undefined) info.brand = brand
  if (model !== undefined) info.model = model
  if (version !== undefined) info.version = version
  return info as DeviceInfo
}

/**
 * Checks if two DeviceInfo objects are equal
 */
export const deviceInfoEquals = (a: DeviceInfo, b: DeviceInfo): boolean =>
  a.mac === b.mac &&
  a.name === b.name &&
  a.brand === b.brand &&
  a.model === b.model &&
  a.version === b.version
