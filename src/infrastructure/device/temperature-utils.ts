/**
 * Temperature conversion utilities
 */

export const TEMP_MIN = 8
export const TEMP_MAX = 30
export const TEMP_OFFSET = 40
export const TEMP_MIN_F = 46
export const TEMP_MAX_F = 86
export const TEMP_MIN_TABLE = -60
export const TEMP_MAX_TABLE = 60
export const TEMP_MIN_TABLE_F = -76
export const TEMP_MAX_TABLE_F = 140

interface TemperatureRecord {
  f: number
  temSet: number
  temRec: number
}

/**
 * Generate temperature record for Fahrenheit conversion
 */
const generateTemperatureRecord = (tempF: number): TemperatureRecord => {
  const temSet = Math.round(((tempF - 32.0) * 5.0) / 9.0)
  const temRec = ((tempF - 32.0) * 5.0) / 9.0 - temSet > 0 ? 1 : 0
  return { f: tempF, temSet, temRec }
}

/**
 * Pre-calculated temperature table for Fahrenheit conversions
 */
export const TEMP_TABLE: TemperatureRecord[] = Array.from(
  { length: TEMP_MAX_TABLE_F - TEMP_MIN_TABLE_F + 1 },
  (_, i) => generateTemperatureRecord(TEMP_MIN_TABLE_F + i)
)

/**
 * Convert Celsius to Fahrenheit using temperature table
 */
export const convertToFahrenheit = (celsius: number, bit: number): number | null => {
  if (celsius < TEMP_MIN_TABLE || celsius > TEMP_MAX_TABLE) {
    return null
  }

  const matching = TEMP_TABLE.filter((t) => t.temSet === celsius)

  if (matching.length === 0) {
    return null
  }

  const withBit = matching.find((t) => t.temRec === bit)
  return withBit ? withBit.f : matching[0]!.f
}

/**
 * Convert Fahrenheit to Celsius with temperature bit
 */
export const convertFromFahrenheit = (
  fahrenheit: number
): { temSet: number; temRec: number } | null => {
  if (fahrenheit > TEMP_MAX_F || fahrenheit < TEMP_MIN_F) {
    return null
  }

  const rec = generateTemperatureRecord(fahrenheit)

  if (rec.temSet > TEMP_MAX || rec.temSet < TEMP_MIN) {
    return null
  }

  return { temSet: rec.temSet, temRec: rec.temRec }
}
