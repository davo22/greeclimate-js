/* eslint-disable no-unused-vars */

/**
 * Temperature units supported by Gree devices
 */
export enum TemperatureUnits {
  Celsius = 0,
  Fahrenheit = 1,
}

/**
 * Operating modes for HVAC devices
 */
export enum Mode {
  Auto = 0,
  Cool = 1,
  Dry = 2,
  Fan = 3,
  Heat = 4,
}

/**
 * Fan speed settings
 */
export enum FanSpeed {
  Auto = 0,
  Low = 1,
  MediumLow = 2,
  Medium = 3,
  MediumHigh = 4,
  High = 5,
}

/**
 * Horizontal swing positions
 */
export enum HorizontalSwing {
  Default = 0,
  FullSwing = 1,
  Left = 2,
  LeftCenter = 3,
  Center = 4,
  RightCenter = 5,
  Right = 6,
}

/**
 * Vertical swing positions
 */
export enum VerticalSwing {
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

/**
 * Dehumidifier operating modes
 */
export enum DehumidifierMode {
  Default = 0,
  AnionOnly = 9,
}

/**
 * Device property keys used in protocol communication
 */
export enum DeviceProperty {
  Power = 'Pow',
  Mode = 'Mod',
  HumiditySet = 'Dwet',
  HumiditySensor = 'DwatSen',
  CleanFilter = 'Dfltr',
  WaterFull = 'DwatFul',
  DehumidifierMode = 'Dmod',
  TemperatureSet = 'SetTem',
  TemperatureSensor = 'TemSen',
  TemperatureUnit = 'TemUn',
  TemperatureBit = 'TemRec',
  FanSpeed = 'WdSpd',
  FreshAir = 'Air',
  XFan = 'Blo',
  Anion = 'Health',
  Sleep = 'SwhSlp',
  SleepMode = 'SlpMod',
  Light = 'Lig',
  SwingHorizontal = 'SwingLfRig',
  SwingVertical = 'SwUpDn',
  Quiet = 'Quiet',
  Turbo = 'Tur',
  SteadyHeat = 'StHt',
  PowerSave = 'SvSt',
  HeatCoolType = 'HeatCoolType',
}
