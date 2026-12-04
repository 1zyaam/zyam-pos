// Local unauthenticated forward proxy for headless-Chromium verification only.
// chrome-headless-shell cannot use the authenticated egress proxy directly, so this
// tiny proxy adds the Proxy-Authorization header from the environment and tunnels
// CONNECT requests through it. Listens on 127.0.0.1:8899. Not part of the app.
import http from 'node:http'
import net from 'node:net'

const UPSTREAM = process.env.https_proxy || process.env.HTTPS_PROXY || ''
if (!UPSTREAM) { console.error('no upstream proxy in env'); process.exit(1) }
const u = new URL(UPSTREAM)
const AUTH = `Basic ${Buffer.from(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`).toString('base64')}`
const HOST = u.hostname
const PORT = Number(u.port) || 3128

const server = http.createServer((req, res) => {
  // Plain HTTP: forward absolute-form request to the upstream proxy.
  const target = new URL(req.url)
  const opts = {
    host: HOST, port: PORT, method: req.method, path: req.url,
    headers: { ...req.headers, host: target.host, 'proxy-authorization': AUTH, 'proxy-connection': 'keep-alive' },
  }
  delete opts.headers['proxy-authorization']
  opts.headers['proxy-authorization'] = AUTH
  const proxyReq = http.request(opts, (proxyRes) => { res.writeHead(proxyRes.statusCode, proxyRes.headers); proxyRes.pipe(res) })
  proxyReq.on('error', (e) => { res.writeHead(502); res.end(String(e)) })
  req.pipe(proxyReq)
})

server.on('connect', (req, socket) => {
  const [host, port] = req.url.split(':')
  const upstream = net.connect(PORT, HOST, () => {
    upstream.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\nProxy-Authorization: ${AUTH}\r\nProxy-Connection: keep-alive\r\n\r\n`)
  })
  let buf = Buffer.alloc(0)
  const onData = (chunk) => {
    buf = Buffer.concat([buf, chunk])
    const idx = buf.indexOf('\r\n\r\n')
    if (idx === -1) return
    const head = buf.slice(0, idx).toString()
    upstream.off('data', onData)
    if (!/^HTTP\/1\.1 200/.test(head)) { socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); upstream.destroy(); return }
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    const rest = buf.slice(idx + 4)
    if (rest.length) socket.write(rest)
    upstream.pipe(socket)
    socket.pipe(upstream)
  }
  upstream.on('data', onData)
  upstream.on('error', () => socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'))
  socket.on('error', () => upstream.destroy())
})

server.listen(8899, '127.0.0.1', () => console.log('local proxy on 127.0.0.1:8899'))
