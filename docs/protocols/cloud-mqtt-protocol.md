# Gree Cloud MQTT Protocol

This document describes the cloud-based MQTT protocol used by Gree air conditioners for remote control via the Gree Cloud service.

## Overview

- **Protocol**: MQTT over TLS
- **Broker**: `mqtt.gree.com:8883`
- **TLS**: Required (port 8883)
- **Encryption**: AES-128-ECB (CipherV1)
- **Authentication**: Username/Password (User ID and Token)

## Cloud Authentication

Before using MQTT, you must authenticate with the Gree Cloud API to obtain credentials.

### Login Request

**Endpoint**: `POST https://eugrih.gree.com/App/LoginNew`

**Request Body:**
```json
{
  "account": "user@example.com",
  "password": "hashed_password",
  "t": "1737489123"
}
```

**Password Hashing:**
```javascript
const crypto = require('crypto')
const hashedPassword = crypto
  .createHash('sha256')
  .update(plainPassword)
  .digest('hex')
```

**Response:**
```json
{
  "msg": "ok",
  "data": {
    "uid": 4496196,
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "uname": "user@example.com"
  }
}
```

### Get Homes

**Endpoint**: `POST https://eugrih.gree.com/App/GetHomeList`

**Request Body:**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "t": "1737489123"
}
```

**Response:**
```json
{
  "msg": "ok",
  "data": [
    {
      "id": 123456,
      "name": "My Home"
    }
  ]
}
```

### Get Devices

**Endpoint**: `POST https://eugrih.gree.com/App/GetDeviceList`

**Request Body:**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "homeId": 123456,
  "t": "1737489123"
}
```

**Response:**
```json
{
  "msg": "ok",
  "data": [
    {
      "id": 789012,
      "name": "Living Room AC",
      "mac": "c03937a616ab00",
      "key": "vyJb0KU05QjdCiZm",
      "version": "V3.2.M",
      "online": 1
    }
  ]
}
```

## MQTT Connection

### Connection Parameters

- **Host**: `mqtt.gree.com`
- **Port**: `8883` (TLS)
- **Protocol**: MQTT v3.1.1
- **Keep Alive**: 60 seconds
- **Clean Session**: true

### Authentication

- **Username**: User ID (from login response, as string)
- **Password**: Token (from login response, raw token - no hashing)
- **Client ID**: Random hex string (e.g., `app_1234567890abcdef`)

**Example:**
```javascript
const clientId = `app_${crypto.randomBytes(8).toString('hex')}`
const username = userId.toString()
const password = token // Raw token, no MD5!
```

### TLS Configuration

```javascript
{
  rejectUnauthorized: true,
  minVersion: 'TLSv1.2'
}
```

## MQTT Topics

### Topic Structure

For parent/child devices (commercial units):
- **Parent MAC**: Base MAC address (e.g., `c03937a616ab`)
- **Child MAC**: Parent MAC + suffix (e.g., `c03937a616ab00`)

### Subscribe Topics

Subscribe to these topics for receiving device messages:

```
status/{parent_mac}/#
response/{parent_mac}/#
connect/{parent_mac}
```

**Example:**
```
status/c03937a616ab/#
response/c03937a616ab/#
connect/c03937a616ab
```

### Publish Topic

Send commands to:
```
request/{parent_mac}
```

**Example:**
```
request/c03937a616ab
```

## Message Format

### MQTT Message Structure

```json
{
  "cid": "1234567890",
  "i": 0,
  "pack": "encrypted_base64_string",
  "t": "pack",
  "tcid": "c03937a616ab00",
  "uid": 4496196
}
```

**Fields:**
- `cid`: Client/Command ID (random number as string)
- `i`: Sequence number (incrementing)
- `pack`: Encrypted payload (Base64)
- `t`: Message type ("pack")
- `tcid`: Target device MAC (child MAC for parent/child devices)
- `uid`: User ID

### Parent/Child Device Logic

For commercial units with parent/child hierarchy:

1. **Topic**: Use parent MAC (e.g., `request/c03937a616ab`)
2. **TCID**: Use child MAC (e.g., `c03937a616ab00`)

**Detection:**
```javascript
// If MAC ends with "00" and is longer than 12 chars, it's a child
const isChild = mac.endsWith('00') && mac.length > 12
const parentMac = isChild ? mac.slice(0, -2) : mac
const childMac = mac
```

## Message Types

### Status Request

**Encrypted payload (before encryption):**
```json
{
  "t": "status",
  "cols": ["Pow", "Mod", "SetTem", "WdSpd", "TemUn"]
}
```

**Full MQTT message:**
```json
{
  "cid": "7160151762",
  "i": 0,
  "pack": "cNLAti155LbKHkKA/RKU8...",
  "t": "pack",
  "tcid": "c03937a616ab00",
  "uid": 4496196
}
```

### Status Response

Received on topic: `status/{parent_mac}/{child_mac}`

**MQTT message:**
```json
{
  "cid": "c03937a616ab",
  "i": 0,
  "pack": "d7mMqm8e5Of4Asq3/5jOja...",
  "t": "pack",
  "tcid": "0",
  "uid": 0,
  "ts": 1769159021169,
  "extras": {}
}
```

**Decrypted pack:**
```json
{
  "r": 200,
  "t": "dat",
  "mac": "c03937a616ab",
  "sub": "c03937a616ab00",
  "cols": ["Pow", "Mod", "SetTem", "WdSpd", "TemUn"],
  "dat": [0, 4, 24, 5, 0]
}
```

### Command Request

**Encrypted payload (before encryption):**
```json
{
  "t": "cmd",
  "opt": ["Pow"],
  "p": [1]
}
```

**Full MQTT message:**
```json
{
  "cid": "2190265891",
  "i": 1,
  "pack": "ui/+vZJdROdEIsJKigu7Vg...",
  "t": "pack",
  "tcid": "c03937a616ab00",
  "uid": 4496196
}
```

### Command Response

Received on topic: `response/{parent_mac}/{child_mac}`

**MQTT message:**
```json
{
  "t": "pack",
  "i": 1,
  "uid": 4496196,
  "cid": "c03937a616ab00",
  "tcid": "2190265891",
  "pack": "MNEx5sHgNn+QBSPHp1YZFX..."
}
```

**Decrypted pack:**
```json
{
  "r": 200,
  "t": "res",
  "opt": ["Pow"],
  "p": [1]
}
```

## Encryption

### CipherV1 (AES-128-ECB)

Cloud MQTT uses **AES-128-ECB** encryption (CipherV1), not GCM.

- **Algorithm**: AES-128-ECB
- **Key**: 16-byte device key (from cloud API)
- **Padding**: PKCS7
- **Encoding**: Base64

**Encryption:**
```javascript
const cipher = crypto.createCipheriv('aes-128-ecb', key, null)
cipher.setAutoPadding(true)
const encrypted = Buffer.concat([
  cipher.update(JSON.stringify(payload), 'utf8'),
  cipher.final()
])
return encrypted.toString('base64')
```

**Decryption:**
```javascript
const decipher = crypto.createDecipheriv('aes-128-ecb', key, null)
decipher.setAutoPadding(true)
const decrypted = Buffer.concat([
  decipher.update(Buffer.from(encrypted, 'base64')),
  decipher.final()
])
return JSON.parse(decrypted.toString('utf8'))
```

## Device Properties

Same as local UDP protocol. See [local-udp-protocol.md](./local-udp-protocol.md#device-properties) for details.

### Temperature Handling

**Important**: MQTT protocol uses **normal temperature values** (8-30°C), **NOT** offset values.

- **Local UDP**: Temperature + 40 offset
- **Cloud MQTT**: Temperature as-is (no offset)

**Example:**
```javascript
// Local UDP: 24°C → send -16 (24 - 40)
// Cloud MQTT: 24°C → send 24
```

## Command Sequencing

### Critical: Wait for Response

Each command **MUST** wait for a response before sending the next command.

**Correct sequence:**
```javascript
// 1. Send Mode command
await sendCommand(['Mod'], [1])
// 2. Wait for response on response/{parent_mac}/{child_mac}
await waitForResponse()

// 3. Send Temperature command
await sendCommand(['SetTem'], [24])
// 4. Wait for response
await waitForResponse()

// 5. Send Power command
await sendCommand(['Pow'], [1])
// 6. Wait for response
await waitForResponse()
```

**Incorrect sequence (will fail):**
```javascript
// ❌ Sending all at once without waiting
await sendCommand(['Mod'], [1])
await sendCommand(['SetTem'], [24])  // Will be ignored!
await sendCommand(['Pow'], [1])      // Will be ignored!
```

### First Command After Status

**Important**: The first command sent after a status request is often ignored by the device (device needs to "wake up").

**Solution**: Always send a dummy command (like setting Mode to current value) after status request:

```javascript
// 1. Request status
await device.updateState()
await waitForResponse()

// 2. "Wake up" device by setting Mode to current value
await device.setMode(currentMode)
await waitForResponse()

// 3. Now send actual commands - they will work
await device.setTemperature(24)
await waitForResponse()

await device.setPower(true)
await waitForResponse()
```

## Message Flow

### Typical Control Sequence

1. **Login**: Authenticate with cloud API
2. **Get Devices**: Retrieve device list with keys
3. **Connect MQTT**: Connect to MQTT broker
4. **Subscribe**: Subscribe to device topics
5. **Status**: Request initial status
6. **Wait**: Wait for status response
7. **Command**: Send control command
8. **Wait**: Wait for command response
9. **Status**: Request status to confirm
10. **Wait**: Wait for status response

### Connection Messages

When device connects/reconnects, you'll receive a message on `connect/{parent_mac}`:

```json
{
  "cid": "c03937a616ab",
  "i": 1,
  "pack": "B5BIlfpG3xRghHfI81NKZa...",
  "t": "pack",
  "tcid": "0",
  "uid": 0,
  "ts": 1769147423849,
  "extras": {}
}
```

## Error Handling

### Common Issues

1. **Decryption Failures on `response/` messages**
   - Normal for some devices
   - Response messages may use different encryption
   - Can be safely ignored if status updates work

2. **Commands Not Working**
   - Ensure waiting for response between commands
   - First command after status is often ignored (send dummy command first)
   - Verify parent/child MAC logic

3. **Connection Drops**
   - Implement reconnection logic
   - Re-subscribe to topics after reconnect
   - Request status after reconnect

### Response Codes

| Code | Description |
|------|-------------|
| 200 | Success |
| 400 | Bad Request |
| 401 | Unauthorized |
| 404 | Device Not Found |
| 500 | Internal Server Error |

## Best Practices

1. **Always wait for responses** between commands
2. **Use parent MAC for topics**, child MAC for `tcid`
3. **Send dummy command after status** (first command is often ignored)
4. **Request status after commands** to confirm changes
5. **Handle reconnections** gracefully
6. **Implement timeouts** (10 seconds recommended)
7. **Log all MQTT traffic** during development
8. **Use CipherV1 (ECB)** for cloud MQTT, not GCM

## Cloud Servers

Different regions use different cloud servers:

| Region | Server |
|--------|--------|
| Europe | `https://eugrih.gree.com` |
| US | `https://usgrih.gree.com` |
| Asia | `https://asgrih.gree.com` |
| Middle East | `https://megrih.gree.com` |

MQTT broker is the same for all regions: `mqtt.gree.com:8883`

## Device Types

### Consumer Devices
- Usually single MAC address
- Respond to local UDP
- May also support cloud MQTT

### Commercial Devices (Parent/Child)
- Parent MAC: Base address (e.g., `c03937a616ab`)
- Child MAC: Parent + suffix (e.g., `c03937a616ab00`)
- Often cloud-only (no local UDP)
- Require parent/child topic logic

### Cloud-Only Devices
- Do not respond to local UDP discovery
- Only controllable via MQTT
- Typically newer commercial units
- Require cloud authentication
