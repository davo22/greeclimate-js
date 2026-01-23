# Gree Protocol Documentation

This directory contains detailed documentation of the Gree HVAC communication protocols.

## Protocol Files

- **[local-udp-protocol.md](./local-udp-protocol.md)** - Local UDP protocol for direct device communication
- **[cloud-mqtt-protocol.md](./cloud-mqtt-protocol.md)** - Cloud MQTT protocol for remote control

## Quick Overview

### Local UDP Protocol

- **Use for**: Direct control on local network
- **Port**: UDP 7000
- **Encryption**: AES-128-ECB or AES-128-GCM
- **Discovery**: Broadcast scan
- **Binding**: Required to get device key
- **Best for**: Consumer devices, local control

### Cloud MQTT Protocol

- **Use for**: Remote control, cloud-only devices
- **Broker**: `mqtt.gree.com:8883` (TLS)
- **Encryption**: AES-128-ECB only
- **Authentication**: Cloud API login required
- **Best for**: Commercial devices, remote access

## Protocol Selection

### When to Use Local UDP

✅ Device responds to broadcast discovery  
✅ Device is on the same local network  
✅ No internet connection required  
✅ Lower latency  
✅ More reliable  

### When to Use Cloud MQTT

✅ Device is cloud-only (no UDP response)  
✅ Remote control needed  
✅ Commercial parent/child devices  
✅ Device behind firewall/NAT  

## Key Differences

| Feature | Local UDP | Cloud MQTT |
|---------|-----------|------------|
| Discovery | Broadcast scan | Cloud API |
| Authentication | Device binding | Cloud login |
| Encryption | ECB or GCM | ECB only |
| Temperature | Offset (+40) | Normal values |
| Parent/Child | Not supported | Supported |
| Response Wait | Optional | **Required** |
| Network | Local only | Internet required |

## Implementation Notes

### Temperature Handling

**Local UDP:**
```javascript
// Send: 24°C → -16 (24 - 40)
// Receive: value + 40
```

**Cloud MQTT:**
```javascript
// Send: 24°C → 24
// Receive: value (no offset)
```

### Command Sequencing

**Local UDP:**
```javascript
// Can send multiple commands at once
await device.sendCommand(['Pow', 'Mod', 'SetTem'], [1, 1, 24])
```

**Cloud MQTT:**
```javascript
// MUST send one by one, waiting for response
await device.sendCommand(['Mod'], [1])
await waitForResponse()

await device.sendCommand(['SetTem'], [24])
await waitForResponse()

await device.sendCommand(['Pow'], [1])
await waitForResponse()
```

### Parent/Child Devices

Only applicable to Cloud MQTT:

```javascript
// Detect parent/child
const isChild = mac.endsWith('00') && mac.length > 12
const parentMac = isChild ? mac.slice(0, -2) : mac
const childMac = mac

// Use parent for topic, child for tcid
const topic = `request/${parentMac}`
const message = {
  tcid: childMac,
  // ...
}
```

## Common Issues

### Local UDP

1. **Device not discovered**
   - Check network connectivity
   - Verify broadcast packets allowed
   - Try subnet broadcast instead of 255.255.255.255

2. **Bind timeout**
   - Device may be cloud-only
   - Check if device is on same network
   - Verify UDP port 7000 is accessible

### Cloud MQTT

1. **Commands not working**
   - Wait for response between commands
   - First command after status is often ignored (send dummy command)
   - Verify parent/child MAC logic

2. **Decryption errors**
   - Use CipherV1 (ECB), not GCM
   - Some response messages may fail (normal)
   - Status messages should decrypt successfully

3. **Connection drops**
   - Implement reconnection logic
   - Re-subscribe after reconnect
   - Check TLS configuration

## Security Considerations

### Local UDP

- Default bind key is public: `a3K8Bx%2r8Y7#xDh`
- Device key is unique per device
- No authentication beyond device key
- Vulnerable to local network attacks

### Cloud MQTT

- Requires cloud account credentials
- TLS encryption for transport
- Device key for payload encryption
- Token-based authentication
- More secure than local UDP

## Testing Tools

### Local UDP Testing

```bash
# Discover devices
npx tsx src/examples/basic-discovery.ts

# Control device
npx tsx src/examples/control-device.ts
```

### Cloud MQTT Testing

```bash
# Discover cloud devices
GREE_USERNAME=user@example.com \
GREE_PASSWORD=password \
npx tsx src/examples/cloud-api-discover.ts

# Control via MQTT
GREE_USERNAME=user@example.com \
GREE_PASSWORD=password \
GREE_DEVICE_MAC=c03937a616ab00 \
npx tsx src/examples/mqtt-device-control.ts
```

## Protocol Evolution

### Version 1 (Older Devices)
- AES-128-ECB encryption
- Simple command structure
- Consumer devices

### Version 2 (Newer Devices)
- AES-128-GCM encryption
- Enhanced security
- Commercial devices

### Version 3 (Cloud-Only)
- MQTT over TLS
- Parent/child hierarchy
- Response synchronization required
- Commercial installations

## References

- [Gree Climate Python Library](https://github.com/cmroche/greeclimate)
- [Home Assistant Gree Integration](https://github.com/RobHofmann/HomeAssistant-GreeClimateComponent)
- [MQTT Protocol Specification](https://mqtt.org/mqtt-specification/)

## Contributing

If you discover new protocol features or corrections, please:

1. Document your findings
2. Include packet captures (sanitized)
3. Test with multiple device models
4. Submit a pull request

## License

This documentation is part of the greeclimate-js project and is licensed under the MIT License.
