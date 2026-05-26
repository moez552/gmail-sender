import { google } from 'googleapis';

export const gmailScopes = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.modify'
];

export function createOAuthClient(config) {
  return new google.auth.OAuth2(
    config.googleClientId,
    config.googleClientSecret,
    `${config.appBaseUrl}/oauth/google/callback`
  );
}

export function buildAuthUrl(config, stateId) {
  const oauth2Client = createOAuthClient(config);
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: true,
    scope: gmailScopes,
    state: stateId
  });
}

export async function exchangeCodeForAccount(config, code) {
  const oauth2Client = createOAuthClient(config);
  const { tokens } = await oauth2Client.getToken(code);
  oauth2Client.setCredentials(tokens);
  const gmail = google.gmail({ version: 'v1', auth: oauth2Client });
  const profile = await gmail.users.getProfile({ userId: 'me' });

  return {
    email: profile.data.emailAddress,
    historyId: profile.data.historyId || null,
    tokens
  };
}

export function getGmailClient(config, refreshToken) {
  const oauth2Client = createOAuthClient(config);
  oauth2Client.setCredentials({ refresh_token: refreshToken });
  return google.gmail({ version: 'v1', auth: oauth2Client });
}
