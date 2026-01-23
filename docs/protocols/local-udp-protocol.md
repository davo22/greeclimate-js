# Gree Local UDP Protocol

This document describes the local UDP protocol used by Gree air conditioners for direct communication on the local network.

## Overview

- **Protocol**: UDP
- **Port**: 7000
- **Encryption**: AES-128-ECB (CipherV1) or AES-128-GCM (CipherV2)
- **Message Format**: JSON

## Device Discovery

### Broadcast Scan

Send a broadcast UDP packet to discover devices on the local network.

**Request:**
```json
{
  "t": "scan"
}
```

**Broadcast to**: `255.255.255.255:7000` (or subnet broadcast address)

**Response:**
```json
{
  "t": "pack",
  "i": 1,
  "uid": 0,
  "cid": "f4911e7aca59",
  "tcid": "",
  "pack": "encrypted_base64_string"
}
```

**Decrypted pack:**
```json
{
  "t": "dev",
  "cid": "f4911e7aca59",
  "bc": "gree",
  "brand": "gree",
  "catalog": "gree",
  "mac": "f4911e7aca59",
  "mid": "10001",
  "model": "gree",
  "name": "f4911e7aca59",
  "series": "gree",
  "vender": "1",
  "ver": "V1.2.1",
  "lock": 0
}
```

## Device Binding

Before controlling a device, you must perform a "bind" operation to obtain the encryption key.

### Bind Request

**Message:**
```json
{
  "t": "pack",
  "i": 1,
  "uid": 0,
  "cid": "app",
  "tcid": "f4911e7aca59",
  "pack": "encrypted_base64_string"
}
```

**Encrypted pack (before encryption):**
```json
{
  "mac": "f4911e7aca59",
  "t": "bind",
  "uid": 0
}
```

**Default encryption key for bind**: `a3K8Bx%2r8Y7#xDh`

### Bind Response

**Response:**
```json
{
  "t": "pack",
  "i": 1,
  "uid": 0,
  "cid": "f4911e7aca59",
  "tcid": "app",
  "pack": "encrypted_base64_string"
}
```

**Decrypted pack:**
```json
{
  "t": "bindok",
  "mac": "f4911e7aca59",
  "key": "St8Vw1Yz4Dxe5Pq9",
  "r": 200
}
```

The `key` field contains the device-specific encryption key to use for all subsequent commands.

## Device Control

### Status Request

**Message:**
```json
{
  "t": "pack",
  "i": 0,
  "uid": 0,
  "cid": "app",
  "tcid": "f4911e7aca59",
  "pack": "encrypted_base64_string"
}
```

**Encrypted pack:**
```json
{
  "cols": [
    "Pow",
    "Mod",
    "SetTem",
    "WdSpd",
    "Air",
    "Blo",
    "Health",
    "SwhSlp",
    "Lig",
    "SwingLfRig",
    "SwUpDn",
    "Quiet",
    "Tur",
    "StHt",
    "TemUn",
    "HeatCoolType",
    "TemRec",
    "SvSt"
  ],
  "mac": "f4911e7aca59",
  "t": "status"
}
```

### Status Response

**Response:**
```json
{
  "t": "pack",
  "i": 0,
  "uid": 0,
  "cid": "f4911e7aca59",
  "tcid": "",
  "pack": "encrypted_base64_string"
}
```

**Decrypted pack:**
```json
{
  "t": "dat",
  "mac": "f4911e7aca59",
  "r": 200,
  "cols": [
    "Pow",
    "Mod",
    "SetTem",
    "WdSpd",
    "Air",
    "Blo",
    "Health",
    "SwhSlp",
    "Lig",
    "SwingLfRig",
    "SwUpDn",
    "Quiet",
    "Tur",
    "StHt",
    "TemUn",
    "HeatCoolType",
    "TemRec",
    "SvSt"
  ],
  "dat": [
    1,
    1,
    26,
    1,
    0,
    0,
    1,
    0,
    1,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0
  ]
}
```

The `cols` array contains property names, and `dat` array contains corresponding values.

### Command Request

**Message:**
```json
{
  "t": "pack",
  "i": 0,
  "uid": 0,
  "cid": "app",
  "tcid": "f4911e7aca59",
  "pack": "encrypted_base64_string"
}
```

**Encrypted pack:**
```json
{
  "opt": ["Pow", "Mod", "SetTem"],
  "p": [1, 1, 24],
  "t": "cmd"
}
```

### Command Response

**Response:**
```json
{
  "t": "pack",
  "i": 0,
  "uid": 0,
  "cid": "f4911e7aca59",
  "tcid": "",
  "pack": "encrypted_base64_string"
}
```

**Decrypted pack:**
```json
{
  "t": "res",
  "mac": "f4911e7aca59",
  "r": 200,
  "opt": ["Pow", "Mod", "SetTem"],
  "p": [1, 1, 24],
  "val": [1, 1, 24]
}
```

## Device Properties

### Common Properties

| Property | Description | Values |
|----------|-------------|--------|
| `Pow` | Power | 0 = Off, 1 = On |
| `Mod` | Mode | 0 = Auto, 1 = Cool, 2 = Dry, 3 = Fan, 4 = Heat |
| `SetTem` | Target Temperature | 16-30 (with offset, actual: 8-30°C) |
| `WdSpd` | Fan Speed | 0 = Auto, 1-5 = Speed levels |
| `Air` | Fresh Air | 0 = Off, 1 = On |
| `Blo` | X-Fan (Blow) | 0 = Off, 1 = On |
| `Health` | Health/Anion | 0 = Off, 1 = On |
| `SwhSlp` | Sleep Mode | 0 = Off, 1 = On |
| `Lig` | Display Light | 0 = Off, 1 = On |
| `SwingLfRig` | Horizontal Swing | 0-6 |
| `SwUpDn` | Vertical Swing | 0-11 |
| `Quiet` | Quiet Mode | 0 = Off, 1 = On, 2 = Auto |
| `Tur` | Turbo Mode | 0 = Off, 1 = On |
| `StHt` | Steady Heat (8°C heating) | 0 = Off, 1 = On |
| `TemUn` | Temperature Units | 0 = Celsius, 1 = Fahrenheit |
| `TemRec` | Temperature Bit (for half degrees) | 0 or 1 |
| `SvSt` | Power Save | 0 = Off, 1 = On |

### Temperature Handling

- **Celsius**: Temperature values are sent with an offset of 40
  - To send 24°C: send `24 - 40 = -16` (but protocol uses unsigned, so this is handled internally)
  - To receive 24°C: receive value and add 40
  
- **Fahrenheit**: Uses lookup table for half-degree precision
  - `SetTem`: Base temperature value
  - `TemRec`: Half-degree bit (0 or 1)

## Encryption

### CipherV1 (AES-128-ECB)

- **Algorithm**: AES-128-ECB
- **Key**: 16-byte device key (from bind response)
- **Padding**: PKCS7
- **Encoding**: Base64

**Encryption:**
```
plaintext → JSON.stringify → AES-128-ECB encrypt → Base64 encode
```

**Decryption:**
```
Base64 decode → AES-128-ECB decrypt → JSON.parse
```

### CipherV2 (AES-128-GCM)

- **Algorithm**: AES-128-GCM
- **Key**: 16-byte device key
- **IV**: Random 12 bytes
- **Tag**: 16 bytes authentication tag
- **Encoding**: Base64

**Encryption:**
```
plaintext → JSON.stringify → AES-128-GCM encrypt → { encrypted: Base64, tag: Base64 }
```

**Decryption:**
```
{ encrypted: Base64, tag: Base64 } → AES-128-GCM decrypt → JSON.parse
```

## Message Flow

### Typical Control Sequence

1. **Discovery**: Broadcast scan to find devices
2. **Binding**: Bind to device to get encryption key
3. **Status**: Request current device status
4. **Command**: Send control commands (power, mode, temperature, etc.)
5. **Status**: Request status again to confirm changes

### Important Notes

- All messages after binding must be encrypted with the device key
- The `i` field is a sequence number (can be incremented or kept at 0)
- The `cid` field identifies the sender (use "app" for application)
- The `tcid` field identifies the target device (use device MAC)
- Response messages swap `cid` and `tcid`

## Error Codes

| Code | Description |
|------|-------------|
| 200 | Success |
| 400 | Bad Request |
| 401 | Unauthorized (invalid key) |
| 404 | Not Found |
| 500 | Internal Server Error |

## Network Requirements

- Device and controller must be on the same local network
- UDP port 7000 must be accessible
- Broadcast packets must be allowed on the network
- Some devices may require multicast support

## Device Compatibility

### Older Devices (CipherV1)
- Use AES-128-ECB encryption
- Simpler protocol
- More common in consumer units

### Newer Devices (CipherV2)
- Use AES-128-GCM encryption
- Better security with authentication
- More common in commercial units

### Cloud-Only Devices
- Do not respond to local UDP discovery
- Must be controlled via MQTT (see cloud protocol documentation)
- Typically newer commercial units with parent/child hierarchy
