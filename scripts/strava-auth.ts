// One-time helper: authorizes the Strava app against your account and prints
// a refresh token for STRAVA_REFRESH_TOKEN. Run with `bun run strava:auth`.
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

const PORT = 8889;
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = 'read,activity:read';

const clientId = process.env.STRAVA_CLIENT_ID;
const clientSecret = process.env.STRAVA_CLIENT_SECRET;

if (!clientId || !clientSecret) {
  console.error('Set STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET in .env first.');
  process.exit(1);
}

const state = randomBytes(16).toString('hex');
const authorizeUrl = `https://www.strava.com/oauth/authorize?${new URLSearchParams({
  client_id: clientId,
  response_type: 'code',
  redirect_uri: REDIRECT_URI,
  approval_prompt: 'force',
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

  // Strava lets you untick scopes on the consent screen.
  const grantedScopes = url.searchParams.get('scope')?.split(',') ?? [];

  if (!grantedScopes.includes('activity:read')) {
    finish(400, 'The "View data about your activities" permission is required. Run the script again and leave it ticked.');
    process.exitCode = 1;
    return;
  }

  const response = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: 'authorization_code',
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
  console.log(`STRAVA_REFRESH_TOKEN=${refreshToken}\n`);
  finish(200, 'Done. You can close this tab and go back to the terminal.');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('Make sure "Authorization Callback Domain" in your Strava app is 127.0.0.1.');
  console.log('Open this URL to authorize:\n');
  console.log(authorizeUrl);
});
