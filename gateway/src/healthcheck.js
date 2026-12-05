// Docker HEALTHCHECK：本机连 IMAP 端口，收到 "* OK" 问候语就算健康
import net from 'node:net';
import tls from 'node:tls';

const port = Number(process.env.IMAP_PORT || (process.env.TLS_CERT ? 993 : 1143));
const s = process.env.TLS_CERT ? tls.connect({ port, host: '127.0.0.1', rejectUnauthorized: false }) : net.connect(port, '127.0.0.1');
s.setTimeout(5000, () => process.exit(1));
s.once('data', (d) => process.exit(String(d).startsWith('* OK') ? 0 : 1));
s.on('error', () => process.exit(1));
