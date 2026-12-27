import jwt from 'jsonwebtoken';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length === 0) {
    throw new Error('JWT_SECRET is missing in server/.env');
  }
  return secret;
}

export function signAuthToken(user) {
  return jwt.sign(
    {
      id: user.id,
      role: user.role,
    },
    getJwtSecret(),
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '24h',
    }
  );
}

export function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Provide a Bearer token.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication token is missing.' });
  }

  try {
    const payload = jwt.verify(token, getJwtSecret());

    if (
      typeof payload !== 'object' ||
      payload === null ||
      typeof payload.id !== 'number' ||
      (payload.role !== 'fan' && payload.role !== 'admin')
    ) {
      return res.status(401).json({ error: 'Invalid authentication token payload.' });
    }

    req.user = {
      id: payload.id,
      role: payload.role,
    };

    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Authentication token has expired.' });
    }
    if (err.message === 'JWT_SECRET is missing in server/.env') {
      console.error(err.message);
      return res.status(500).json({ error: 'Server authentication configuration error.' });
    }
    return res.status(401).json({ error: 'Invalid authentication token.' });
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden: insufficient permissions.' });
    }

    return next();
  };
}

export const requireAdmin = requireRole('admin');
export const requireFan = requireRole('fan');
