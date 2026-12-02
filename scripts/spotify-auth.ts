// One-time helper: authorizes the Spotify app against your account and prints
// a refresh token for SPOTIFY_REFRESH_TOKEN. Run with `bun run spotify:auth`.
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

const PORT = 8888;
// Spotify only accepts loopback IPs (not "localhost") for http redirect URIs.
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = 'user-read-currently-playing user-read-recently-played';

const clientId = process.env.SPOTIFY_CLIENT_ID;
const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;

if (!clientId || !clientSecret) {
  console.error('Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in .env first.');
  process.exit(1);
}

const state = randomBytes(16).toString('hex');
const authorizeUrl = `https://accounts.spotify.com/authorize?${new URLSearchParams({
  client_id: clientId,
  response_type: 'code',
  redirect_uri: REDIRECT_URI,
  scope: SCOPES,
  state,
})}`;

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', REDIRECT_URI);

  if (url.pathname !== '/callback') {
    res.writeHead(404).end();
    return;
  }

  const finish = (status: number, message: string) => {
    res.writeHead(status, { 'Content-Type': 'text/plain' }).end(message);
    server.close();
  };

  if (url.searchParams.get('state') !== state) {
    finish(400, 'State mismatch. Run the script again.');
    process.exitCode = 1;
    return;
  }

  const code = url.searchParams.get('code');

  if (!code) {
    finish(400, `Authorization failed: ${url.searchParams.get('error') ?? 'no code'}`);
    process.exitCode = 1;
    return;
  }

  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
    }),
  });

  if (!response.ok) {
    console.error(`Token exchange failed (${response.status}):`, await response.text());
    finish(500, 'Token exchange failed. Check the terminal.');
    process.exitCode = 1;
    return;
  }

  const { refresh_token: refreshToken }: { refresh_token: string } =
    await response.json();

  console.log('\nAdd this to .env and to your Netlify environment variables:\n');
  console.log(`SPOTIFY_REFRESH_TOKEN=${refreshToken}\n`);
  finish(200, 'Done. You can close this tab and go back to the terminal.');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Make sure ${REDIRECT_URI} is a Redirect URI in your Spotify app.`);
  console.log('Open this URL to authorize:\n');
  console.log(authorizeUrl);
});
