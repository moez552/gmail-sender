import express from 'express';
import helmet from 'helmet';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig } from './config.js';
import { decryptJson, encryptJson, safeEqual } from './crypto.js';
import { buildAuthUrl, exchangeCodeForAccount, gmailScopes } from './gmail.js';
import { createStore } from './storage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const app = express();
const csrfCookieName = 'sdr.csrf';
const { config, store, configError } = loadRuntime();

app.set('view engine', 'ejs');
app.set('views', path.join(rootDir, 'views'));

if (configError) {
  app.get('/health', (req, res) => {
    res.status(500).json({ ok: false, error: configError.message });
  });

  app.use((req, res) => {
    res.status(500).type('text/plain').send(`Configuration error: ${configError.message}`);
  });
} else {
app.use(
  helmet({
    contentSecurityPolicy: false,
    hsts: config.nodeEnv === 'production' ? undefined : false
  })
);
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(express.static(path.join(rootDir, 'public')));

app.use((req, res, next) => {
  let csrfToken = readCsrfToken(req);
  if (!csrfToken) {
    csrfToken = crypto.randomBytes(32).toString('hex');
    res.cookie(csrfCookieName, signCsrfToken(csrfToken), {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.nodeEnv === 'production' && config.appBaseUrl.startsWith('https://'),
      maxAge: 1000 * 60 * 60
    });
  }
  res.locals.csrfToken = csrfToken;
  next();
});

app.use((req, res, next) => {
  if (req.method !== 'POST') return next();
  const csrfToken = readCsrfToken(req);
  if (req.body?._csrf && csrfToken && safeEqual(req.body._csrf, csrfToken)) return next();
  res.status(403).render('error', {
    title: 'Invalid Form',
    message: 'The form expired or was submitted from an invalid session.'
  });
});

app.get('/', (req, res) => {
  if (config.connectInviteToken) {
    return res.render('connect_locked');
  }
  res.render('connect', {
    title: 'Connect Gmail',
    inviteToken: ''
  });
});

app.get('/connect/:token', (req, res) => {
  if (!config.connectInviteToken || !safeEqual(req.params.token, config.connectInviteToken)) {
    return res.status(404).render('error', {
      title: 'Invite Not Found',
      message: 'This Gmail connection link is not valid.'
    });
  }

  res.render('connect', {
    title: 'Connect Gmail',
    inviteToken: req.params.token
  });
});

app.get('/:token', (req, res, next) => {
  if (!config.connectInviteToken || !safeEqual(req.params.token, config.connectInviteToken)) {
    return next();
  }

  res.redirect(`/connect/${encodeURIComponent(req.params.token)}`);
});

app.post('/gmail/connect', async (req, res, next) => {
  try {
    const validInvite =
      config.connectInviteToken &&
      req.body.inviteToken &&
      safeEqual(req.body.inviteToken, config.connectInviteToken);

    if (config.connectInviteToken && !validInvite) {
      return res.status(403).render('error', {
        title: 'Access Denied',
        message: 'Use the private Gmail connection link to connect an account.'
      });
    }

    const state = await store.createOAuthState({});

    res.redirect(buildAuthUrl(config, state.id));
  } catch (error) {
    next(error);
  }
});

app.get('/oauth/google/callback', async (req, res, next) => {
  try {
    const { code, state } = req.query;
    if (!code || !state) {
      return res.status(400).render('error', {
        title: 'OAuth Failed',
        message: 'Google did not return the required OAuth code and state.'
      });
    }

    const savedState = await store.consumeOAuthState(String(state));
    if (!savedState) {
      return res.status(400).render('error', {
        title: 'OAuth Expired',
        message: 'This OAuth connection attempt expired. Please start again.'
      });
    }

    const googleAccount = await exchangeCodeForAccount(config, String(code));
    const existing = await store.getAccountByEmail(googleAccount.email);
    const refreshToken =
      googleAccount.tokens.refresh_token ||
      (existing?.encryptedTokens
        ? decryptJson(existing.encryptedTokens, config.tokenEncryptionKey).refresh_token
        : null);

    if (!refreshToken) {
      return res.status(400).render('error', {
        title: 'Missing Refresh Token',
        message:
          'Google did not return a refresh token. Remove this app from the Gmail account security settings, then connect again.'
      });
    }

    const account = await store.upsertAccountByEmail({
      email: googleAccount.email,
      scopes: gmailScopes,
      lastHistoryId: googleAccount.historyId,
      encryptedTokens: encryptJson({ refresh_token: refreshToken }, config.tokenEncryptionKey)
    });

    res.render('connected', { account });
  } catch (error) {
    next(error);
  }
});

app.get('/health', (req, res) => {
  res.json({ ok: true });
});

app.use((req, res) => {
  res.status(404).render('error', {
    title: 'Not Found',
    message: 'Page not found.'
  });
});

app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).render('error', {
    title: 'Server Error',
    message: error.message || 'Unexpected server error.'
  });
});
}

function loadRuntime() {
  try {
    const loadedConfig = readConfig();
    return {
      config: loadedConfig,
      store: createStore(loadedConfig),
      configError: null
    };
  } catch (error) {
    return {
      config: {
        appBaseUrl: process.env.APP_BASE_URL || `http://localhost:${process.env.PORT || 3000}`,
        port: Number(process.env.PORT || 3000),
        nodeEnv: process.env.NODE_ENV || 'development',
        sessionSecret: process.env.SESSION_SECRET || 'configuration-error'
      },
      store: null,
      configError: error
    };
  }
}

function readCookie(req, name) {
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));

  if (!match) return '';
  try {
    return decodeURIComponent(match.slice(name.length + 1));
  } catch {
    return '';
  }
}

function readCsrfToken(req) {
  const cookieValue = readCookie(req, csrfCookieName);
  const [token, signature] = cookieValue.split('.');
  if (!/^[a-f0-9]{64}$/i.test(token || '') || !signature) return '';
  if (!safeEqual(signature, csrfSignature(token))) return '';
  return token;
}

function signCsrfToken(token) {
  return `${token}.${csrfSignature(token)}`;
}

function csrfSignature(token) {
  return crypto.createHmac('sha256', config.sessionSecret).update(token).digest('base64url');
}

if (process.env.VERCEL !== '1' && process.env.NODE_ENV !== 'test') {
  app.listen(config.port, () => {
    console.log(`SDR Gmail connect app running at ${config.appBaseUrl}`);
  });
}

export { app, config, store };
export default app;
