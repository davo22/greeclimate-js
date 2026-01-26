import { EventEmitter } from 'node:events'
import { createSocket, type Socket, type RemoteInfo } from 'node:dgram'
import type { Cipher } from '../crypto/cipher-base.js'
import { NetworkError } from '../../domain/errors.js'

/**
 * Protocol commands
 */
export enum Command {
  Bind = 'bind',
  Cmd = 'cmd',
  Pack = 'pack',
  Scan = 'scan',
  Status = 'status',
}

/**
 * Protocol response types
 */
export enum ResponseType {
  BindOk = 'bindok',
  Data = 'dat',
  Result = 'res',
}

/**
 * Network message structure
 */
export interface NetworkMessage {
  cid?: string
  i?: number
  t: string
  uid?: number
  tcid?: string
  pack?: Record<string, unknown> | string
  tag?: string
}

/**
 * Base UDP protocol handler with EventEmitter
 */
export abstract class UdpProtocol extends EventEmitter {
  protected socket: Socket | null = null
  protected cipher: Cipher | null = null
  protected timeout: number

  constructor(timeout = 10000) {
    super()
    this.timeout = timeout
  }

  /**
   * Initialize UDP socket
   */
  protected createSocket(options?: { broadcast?: boolean; reuseAddr?: boolean }): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const socket = createSocket('udp4')

      socket.on('error', (err) => {
        console.log('err', err);
        this.emit('error', new NetworkError(`Socket error: ${err.message}`))
        reject(err)
      })

      socket.on('message', (msg, rinfo) => {
        console.log('err', msg, rinfo);
        this.handleIncomingMessage(msg, rinfo)
      })

      socket.on('listening', () => {
        console.log('listening');
        try {
          if (options?.broadcast) {
            socket.setBroadcast(true)
          }
          if (options?.reuseAddr) {
            socket.setRecvBufferSize(65536)
            socket.setSendBufferSize(65536)
          }
          // Give socket a moment to fully initialize
          setTimeout(() => resolve(socket), 100)
        } catch (err) {
          reject(err)
        }
      })

      // Bind to any available port on all interfaces
      socket.bind({ address: '0.0.0.0', port: 0, exclusive: false })
    })
  }

  /**
   * Handle incoming UDP messages
   */
  private handleIncomingMessage(msg: Buffer, rinfo: RemoteInfo): void {
    try {
      const data = JSON.parse(msg.toString()) as NetworkMessage

      // Decrypt pack if present and cipher is available
      if (data.pack && typeof data.pack === 'string' && this.cipher) {
        // Pass tag for GCM decryption (CipherV2)
        const tag = data.tag as string | undefined
        data.pack = this.cipher.decrypt(data.pack, tag)
      }

      this.emit('message', data, rinfo)
      this.onMessage(data, rinfo)
    } catch (error) {
      this.emit('error', new NetworkError(`Failed to parse message: ${error}`))
    }
  }

  /**
   * Override this to handle messages
   */
  protected abstract onMessage(message: NetworkMessage, rinfo: RemoteInfo): void

  /**
   * Send a message over UDP
   */
  protected async send(
    message: NetworkMessage,
    address: string,
    port: number,
    cipher?: Cipher
  ): Promise<void> {
    if (!this.socket) {
      throw new NetworkError('Socket not initialized')
    }

    try {
      // Use provided cipher or instance cipher
      const activeCipher = cipher ?? this.cipher

      // Encrypt pack if present
      if (message.pack && typeof message.pack !== 'string' && activeCipher) {
        const { encrypted, tag } = activeCipher.encrypt(message.pack)
        message.pack = encrypted
        if (tag) {
          message.tag = tag
        }
      }

      const data = JSON.stringify(message)
      const buffer = Buffer.from(data, 'utf-8')

      // Emit send event for debugging
      this.emit('send', { message, address, port, data })

      return new Promise((resolve, reject) => {
        const timeoutId = setTimeout(() => {
          reject(new NetworkError('Send timeout'))
        }, this.timeout)

        this.socket?.send(buffer, port, address, (err) => {
          clearTimeout(timeoutId)
          if (err) {
            reject(new NetworkError(`Send failed: ${err.message}`))
          } else {
            resolve()
          }
        })
      })
    } catch (error) {
      throw new NetworkError(`Failed to send message: ${error}`)
    }
  }

  /**
   * Close the socket
   */
  close(): void {
    if (this.socket) {
      this.socket.close()
      this.socket = null
    }
  }
}
