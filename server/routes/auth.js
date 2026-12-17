import express from 'express';
import crypto from 'crypto';
import { query } from '../db/index.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  loginWithKeycloak,
  registerWithKeycloak,
  verifyKeycloakToken,
  refreshKeycloakToken,
  mapKeycloakRolesToAppRole,
  resetKeycloakPassword,
  updateKeycloakUserVerification
} from '../services/keycloak.js';
import {
  PERMISSION_CATALOG,
  ROLE_METADATA,
  VALID_ROLES,
  DEFAULT_ROLE_PERMISSIONS,
  sanitizePermissionList,
  sanitizeRolePermissions
} from '../config/rbac.js';

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'fresveg_secret_key_2026_super_secure';

// Helper to generate legacy JWT Token if needed
const generateToken = (user) => {
  return jwt.sign(
    { uid: user.id, email: user.email, role: user.role || 'customer' },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
};

const parseJsonField = (val, fallback) => {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return val;
};

const OTP_EXPIRY_MS = 15 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const normalizePhoneInput = (raw) => String(raw || '').replace(/[^\d+]/g, '').trim();

const hashVerificationOtp = (scope, target, otp) =>
  crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${scope}:${String(target || '').toLowerCase()}:${String(otp || '').trim()}`)
    .digest('hex');

const safeHexEqual = (a, b) => {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
};

const extractAuthenticatedUid = async (req) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.split(' ')[1];
  try {
    const decoded = await verifyKeycloakToken(token);
    return decoded.sub || decoded.uid || null;
  } catch {
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      return decoded.sub || decoded.uid || null;
    } catch {
      return null;
    }
  }
};

const dispatchVerificationCode = async ({ channel, target, otp, purpose, userName }) => {
  const webhookUrl =
    channel === 'phone'
      ? (process.env.SMS_WEBHOOK_URL || process.env.NOTIFY_WEBHOOK_URL || '')
      : (process.env.EMAIL_WEBHOOK_URL || process.env.NOTIFY_WEBHOOK_URL || '');

  if (webhookUrl) {
    const webhookRes = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel,
        target,
        otp,
        purpose,
        userName: userName || 'FresVeg User'
      })
    });
    if (!webhookRes.ok) {
      throw new Error(`Notification webhook returned ${webhookRes.status}`);
    }
    return { deliveryMode: 'webhook' };
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      channel === 'phone'
        ? 'SMS provider is not configured (set SMS_WEBHOOK_URL or NOTIFY_WEBHOOK_URL).'
        : 'Email provider is not configured (set EMAIL_WEBHOOK_URL or NOTIFY_WEBHOOK_URL).'
    );
  }

  console.info(`[DEV OTP PREVIEW] (${purpose}) ${channel}=${target} -> code=${otp}`);
  return { deliveryMode: 'dev_preview', devOtp: otp };
};

// Helper to format user response payload
const formatUser = (row) => ({
  id: row.id,
  uid: row.id,
  email: row.email,
  displayName: row.display_name,
  role: row.role || 'customer',
  photoURL: row.photo_url || '',
  phone: row.phone || '',
  emailVerified: Boolean(row.email_verified),
  phoneVerified: Boolean(row.phone_verified),
  shops: parseJsonField(row.shops, []),
  addresses: parseJsonField(row.addresses, []),
  bankDetails: parseJsonField(row.bank_details, {}),
  farmSubscription: parseJsonField(row.farm_subscription, {}),
  permissions: row.permissions === null || row.permissions === undefined
    ? null
    : sanitizePermissionList(parseJsonField(row.permissions, [])),
  createdAt: row.created_at
});

const getRolePermissionsMap = async () => {
  try {
    const result = await query(`SELECT value FROM platform_settings WHERE key = 'role_permissions'`);
    const raw = result.rows[0]?.value;
    return sanitizeRolePermissions(parseJsonField(raw, DEFAULT_ROLE_PERMISSIONS), DEFAULT_ROLE_PERMISSIONS);
  } catch (err) {
    console.warn('Fallback to default role permissions:', err.message);
    return sanitizeRolePermissions(DEFAULT_ROLE_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS);
  }
};

// 1. User Registration (Keycloak OIDC + PostgreSQL User Sync)
router.post('/register', async (req, res) => {
  const { email, password, displayName, role, phone } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = normalizePhoneInput(phone);
    const allowedPublicRoles = new Set(['customer', 'vendor', 'delivery_person']);
    const assignedRole = allowedPublicRoles.has(role) ? role : 'customer';
    const nameParts = (displayName || '').trim().split(' ');
    const firstName = nameParts[0] || 'FresVeg';
    const lastName = nameParts.slice(1).join(' ') || 'User';

    // 1. Register in Keycloak (creates user, assigns realm role, and completes login)
    const kcResult = await registerWithKeycloak({
      email: cleanEmail,
      password,
      firstName,
      lastName,
      role: assignedRole,
      phone: cleanPhone,
      emailVerified: false
    });

    const userId = kcResult.keycloakUserId || kcResult.claims.sub;
    const passwordHash = await bcrypt.hash(password, 10);

    // Issue initial email verification OTP so account verification can start right away
    const signupOtp = String(crypto.randomInt(100000, 1000000));
    const initialVerificationState = {
      emailVerification: {
        target: cleanEmail,
        hash: hashVerificationOtp('email', cleanEmail, signupOtp),
        expiresAt: Date.now() + OTP_EXPIRY_MS,
        attempts: 0
      }
    };

    // 2. Insert or update user record in PostgreSQL
    const existing = await query('SELECT * FROM users WHERE id = $1 OR LOWER(email) = LOWER($2)', [userId, cleanEmail]);
    let row;

    if (existing.rows.length > 0) {
      const updateRes = await query(
        `UPDATE users
         SET id = $1,
             display_name = $2,
             role = $3,
             phone = COALESCE(NULLIF($4, ''), phone),
             password_hash = $5,
             email_verified = false,
             phone_verified = false,
             verification_state = $6::jsonb
         WHERE id = $1 OR LOWER(email) = LOWER($7)
         RETURNING *`,
        [
          userId,
          displayName || `${firstName} ${lastName}`,
          assignedRole,
          cleanPhone,
          passwordHash,
          JSON.stringify(initialVerificationState),
          cleanEmail
        ]
      );
      row = updateRes.rows[0];
    } else {
      const insertRes = await query(
        `INSERT INTO users (id, email, password_hash, display_name, role, phone, addresses, shops, email_verified, phone_verified, verification_state)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false, false, $9::jsonb)
         RETURNING *`,
        [
          userId,
          cleanEmail,
          passwordHash,
          displayName || `${firstName} ${lastName}`,
          assignedRole,
          cleanPhone,
          '[]',
          '[]',
          JSON.stringify(initialVerificationState)
        ]
      );
      row = insertRes.rows[0];
    }

    let verificationDispatch = { deliveryMode: 'unavailable' };
    try {
      verificationDispatch = await dispatchVerificationCode({
        channel: 'email',
        target: cleanEmail,
        otp: signupOtp,
        purpose: 'email_verification',
        userName: displayName || `${firstName} ${lastName}`
      });
    } catch (dispatchErr) {
      console.warn('Notice sending initial verification OTP:', dispatchErr.message);
    }

    // 3. Optional sync to account.users for Spring Boot microservices
    try {
      await query(
        `INSERT INTO account.users (user_id, created_at, updated_at, version, oidc_issuer, oidc_subject, display_name, email, status)
         VALUES ($1, NOW(), NOW(), 0, $2, $1, $3, $4, 'ACTIVE')
         ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, email = EXCLUDED.email`,
        [userId, 'http://localhost:8180/realms/fresveg', displayName || 'User', cleanEmail]
      );
    } catch {
      // Ignore if account schema is not accessible directly
    }

    const userObj = formatUser(row);
    res.status(201).json({
      token: kcResult.tokens.access_token,
      refreshToken: kcResult.tokens.refresh_token,
      idToken: kcResult.tokens.id_token,
      user: userObj,
      verification: {
        channel: 'email',
        target: cleanEmail,
        deliveryMode: verificationDispatch.deliveryMode,
        ...(verificationDispatch.devOtp ? { devOtp: verificationDispatch.devOtp } : {})
      }
    });
  } catch (err) {
    console.error('Error during Keycloak registration:', err.message);
    res.status(400).json({ error: err.message || 'Registration failed' });
  }
});

// 2. User Login (Keycloak OIDC Direct Access Grant + PostgreSQL User Sync)
router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const cleanEmail = email.trim().toLowerCase();

    // 1. Authenticate with Keycloak
    const kcResult = await loginWithKeycloak(cleanEmail, password);
    const { tokens, claims } = kcResult;
    const userId = claims.sub;

    // 2. Fetch or provision user record in PostgreSQL
    const userRes = await query('SELECT * FROM users WHERE id = $1 OR LOWER(email) = LOWER($2)', [userId, cleanEmail]);
    let row;

    if (userRes.rows.length > 0) {
      row = userRes.rows[0];
      // Sync ID to Keycloak UUID if different
      if (row.id !== userId) {
        await query('UPDATE users SET id = $1 WHERE id = $2', [userId, row.id]);
        row.id = userId;
      }
    } else {
      // Auto-provision user from Keycloak token claims
      const detectedRole = mapKeycloakRolesToAppRole(claims.realm_access?.roles, 'customer');
      const displayName = claims.name || cleanEmail.split('@')[0];
      const insertRes = await query(
        `INSERT INTO users (id, email, display_name, role, phone, addresses, shops)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [userId, cleanEmail, displayName, detectedRole, '', '[]', '[]']
      );
      row = insertRes.rows[0];
    }

    const userObj = formatUser(row);
    res.json({
      token: tokens.access_token,
      refreshToken: tokens.refresh_token,
      idToken: tokens.id_token,
      user: userObj
    });
  } catch (err) {
    console.error('Error during Keycloak login:', err.message);
    res.status(401).json({ error: err.message || 'Invalid email or password' });
  }
});

// 3. Get Current Authenticated User via Keycloak JWT Token
router.get('/me', async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided' });
  }

  const token = authHeader.split(' ')[1];
  try {
    let decoded;
    try {
      // 1. Primary: Verify RS256 token against Keycloak JWKS
      decoded = await verifyKeycloakToken(token);
    } catch (kcErr) {
      // Fallback: Verify legacy HS256 local token or decode
      try {
        decoded = jwt.verify(token, JWT_SECRET);
      } catch {
        decoded = jwt.decode(token);
        if (!decoded) throw kcErr;
      }
    }

    const userId = decoded.sub || decoded.uid;
    const userEmail = (decoded.email || '').toLowerCase();

    const userRes = await query(
      'SELECT * FROM users WHERE id = $1 OR (email IS NOT NULL AND LOWER(email) = LOWER($2))',
      [userId, userEmail]
    );

    if (userRes.rows.length === 0) {
      const detectedRole = mapKeycloakRolesToAppRole(decoded.realm_access?.roles, decoded.role || 'customer');
      return res.json({
        uid: userId,
        email: userEmail,
        displayName: decoded.name || decoded.displayName || 'FresVeg User',
        role: detectedRole,
        photoURL: '',
        phone: '',
        shops: [],
        addresses: []
      });
    }

    const row = userRes.rows[0];
    res.json(formatUser(row));
  } catch (err) {
    console.error('JWT Token verification failed:', err.message);
    res.status(401).json({ error: 'Invalid or expired token' });
  }
});

// 4. Token Refresh Endpoint
router.post('/refresh', async (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    return res.status(400).json({ error: 'Refresh token is required' });
  }

  try {
    const kcResult = await refreshKeycloakToken(refreshToken);
    res.json({
      token: kcResult.tokens.access_token,
      refreshToken: kcResult.tokens.refresh_token,
      idToken: kcResult.tokens.id_token
    });
  } catch (err) {
    console.error('Error refreshing Keycloak token:', err.message);
    res.status(401).json({ error: err.message || 'Token refresh failed' });
  }
});

// 5. Get Profile by User ID (Public/Service)
router.get('/user/:uid', async (req, res) => {
  const { uid } = req.params;
  try {
    const userRes = await query('SELECT * FROM users WHERE id = $1', [uid]);
    if (userRes.rows.length === 0) {
      return res.json({
        uid,
        email: '',
        displayName: 'User',
        role: 'customer',
        shops: [],
        addresses: [],
        createdAt: new Date().toISOString()
      });
    }
    const row = userRes.rows[0];
    res.json(formatUser(row));
  } catch (err) {
    console.error('Error fetching user profile:', err);
    res.status(500).json({ error: 'Failed to fetch user profile' });
  }
});

// 6. Update Profile
router.put('/user/:uid', async (req, res) => {
  const { uid } = req.params;
  const { displayName, phone, photoURL, shops, addresses, bankDetails } = req.body;

  try {
    const currentUser = await query('SELECT * FROM users WHERE id = $1', [uid]);
    if (currentUser.rows.length === 0) {
      await query(
        `INSERT INTO users (id, email, display_name, phone, photo_url, shops, addresses, bank_details)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          uid,
          req.body.email || '',
          displayName || 'User',
          phone || '',
          photoURL || '',
          JSON.stringify(shops || []),
          JSON.stringify(addresses || []),
          JSON.stringify(bankDetails || {})
        ]
      );
    } else {
      const existingRow = currentUser.rows[0];
      const nextPhone = phone !== undefined ? normalizePhoneInput(phone) : existingRow.phone;
      const phoneChanged = phone !== undefined && nextPhone !== String(existingRow.phone || '').trim();
      const nextEmail = req.body.email !== undefined ? String(req.body.email || '').trim().toLowerCase() : existingRow.email;
      const emailChanged = Boolean(req.body.email) && nextEmail !== String(existingRow.email || '').trim().toLowerCase();

      await query(
        `UPDATE users
         SET display_name = COALESCE($1, display_name),
             email = COALESCE($2, email),
             phone = COALESCE($3, phone),
             photo_url = COALESCE($4, photo_url),
             shops = COALESCE($5, shops),
             addresses = COALESCE($6, addresses),
             bank_details = COALESCE($7, bank_details),
             email_verified = CASE WHEN $8 THEN false ELSE email_verified END,
             phone_verified = CASE WHEN $9 THEN false ELSE phone_verified END
         WHERE id = $10`,
        [
          displayName !== undefined ? displayName : null,
          emailChanged ? nextEmail : null,
          phone !== undefined ? nextPhone : null,
          photoURL !== undefined ? photoURL : null,
          shops !== undefined ? JSON.stringify(shops) : null,
          addresses !== undefined ? JSON.stringify(addresses) : null,
          bankDetails !== undefined ? JSON.stringify(bankDetails) : null,
          emailChanged,
          phoneChanged,
          uid
        ]
      );
    }

    if (bankDetails !== undefined) {
      await query(`UPDATE shops SET bank_details = $1 WHERE vendor_id = $2`, [JSON.stringify(bankDetails), uid]);
    }

    if (Array.isArray(shops)) {
      for (const s of shops) {
        const shopId = s.id || `shop_${uid}_${(s.shopName || 'shop').toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
        const shopBank = s.bankDetails || bankDetails || {};
        const shopLat = s.lat !== null && s.lat !== undefined && s.lat !== '' && Number.isFinite(Number(s.lat)) ? Number(s.lat) : null;
        const shopLng = s.lng !== null && s.lng !== undefined && s.lng !== '' && Number.isFinite(Number(s.lng)) ? Number(s.lng) : null;
        await query(
          `INSERT INTO shops (id, vendor_id, shop_name, location, gst_number, image, bank_details, social_links, lat, lng)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (id) DO UPDATE
           SET shop_name = EXCLUDED.shop_name,
               location = EXCLUDED.location,
               gst_number = EXCLUDED.gst_number,
               image = EXCLUDED.image,
               bank_details = COALESCE(EXCLUDED.bank_details, shops.bank_details),
               social_links = EXCLUDED.social_links,
               lat = COALESCE(EXCLUDED.lat, shops.lat),
               lng = COALESCE(EXCLUDED.lng, shops.lng)`,
          [shopId, uid, s.shopName || 'Vendor Shop', s.location || '', s.gstNumber || '', s.image || '', JSON.stringify(shopBank), JSON.stringify(s.socialLinks || {}), shopLat, shopLng]
        );
        if (s.location && s.shopName) {
          await query(
            `UPDATE products SET shop_location = $1 WHERE vendor_id = $2 AND LOWER(vendor) = LOWER($3)`,
            [s.location, uid, s.shopName.trim()]
          );
        }
      }
    }

    const updated = await query('SELECT * FROM users WHERE id = $1', [uid]);
    const row = updated.rows[0];
    res.json(formatUser(row));
  } catch (err) {
    console.error('Error updating user profile:', err);
    res.status(500).json({ error: 'Failed to update user profile' });
  }
});

// 6b. Get Vendor Bank & Payout Details (Public for Checkout & Order Settlement)
router.get('/vendor-bank-details', async (req, res) => {
  const { vendorId, shopName, vendorEmail } = req.query;
  try {
    let row = null;
    if (vendorId) {
      const uRes = await query('SELECT id, display_name, email, phone, bank_details, shops FROM users WHERE id = $1', [vendorId]);
      if (uRes.rows.length > 0) row = uRes.rows[0];
    }
    if (!row && shopName) {
      const shopRes = await query(
        `SELECT s.*, u.id as u_id, u.display_name as u_name, u.email as u_email, u.phone as u_phone, u.bank_details as u_bank
         FROM shops s 
         LEFT JOIN users u ON s.vendor_id = u.id 
         WHERE LOWER(s.shop_name) = LOWER($1) OR LOWER(s.shop_name) LIKE LOWER($2)`,
        [shopName.trim(), `%${shopName.trim()}%`]
      );
      if (shopRes.rows.length > 0) {
        const s = shopRes.rows[0];
        const sBank = s.bank_details && Object.keys(s.bank_details).length > 0 ? s.bank_details : (s.u_bank || {});
        return res.json({
          vendorId: s.u_id || s.vendor_id,
          vendorName: s.u_name || s.shop_name,
          shopName: s.shop_name,
          phone: s.u_phone,
          bankDetails: typeof sBank === 'string' ? JSON.parse(sBank) : sBank
        });
      }
    }
    if (!row && vendorEmail) {
      const uRes = await query('SELECT id, display_name, email, phone, bank_details, shops FROM users WHERE LOWER(email) = LOWER($1)', [vendorEmail.trim()]);
      if (uRes.rows.length > 0) row = uRes.rows[0];
    }

    if (row) {
      const bank = typeof row.bank_details === 'string' ? JSON.parse(row.bank_details) : (row.bank_details || {});
      return res.json({
        vendorId: row.id,
        vendorName: row.display_name,
        email: row.email,
        phone: row.phone,
        bankDetails: bank
      });
    }

    // Default verified vendor payout details if not configured yet
    return res.json({
      vendorId: vendorId || 'default_vendor',
      vendorName: 'FresVeg Partner Vendor',
      bankDetails: {
        accountHolderName: 'FresVeg Certified Vendor',
        bankName: 'Access Bank',
        accountNumber: '0128945678',
        ifscCode: '044 (Access Bank)',
        accountType: 'Current',
        branchName: 'Ikeja Branch, Lagos State',
        upiId: 'fresveg.vendor@accessbank',
        isVerified: true,
        acceptDirectPayments: true,
        paymentInstructions: 'Please add your Order ID in transfer remarks for instant automated verification.'
      }
    });
  } catch (err) {
    console.error('Error fetching vendor bank details:', err);
    res.status(500).json({ error: 'Failed to fetch vendor bank details' });
  }
});

// 7. Save Role
router.post('/save-role', async (req, res) => {
  const { uid, role } = req.body;
  if (!uid || !role) {
    return res.status(400).json({ error: 'Missing uid or role' });
  }

  try {
    await query('UPDATE users SET role = $1 WHERE id = $2', [role, uid]);
    res.json({ success: true, uid, role });
  } catch (err) {
    console.error('Error saving role:', err);
    res.status(500).json({ error: 'Failed to save role' });
  }
});

// 8. Get Public Shops
router.get('/public-shops', async (req, res) => {
  try {
    const usersWithShops = await query(`SELECT id, display_name, shops FROM users WHERE shops IS NOT NULL AND jsonb_array_length(shops) > 0`);
    const shopsMap = {};
    usersWithShops.rows.forEach(u => {
      shopsMap[u.id] = u.shops;
    });
    res.json(shopsMap);
  } catch (err) {
    console.error('Error fetching public shops:', err);
    res.status(500).json({ error: 'Failed to fetch public shops' });
  }
});

// 9. Get All Users (Admin/System)
router.get('/users', async (req, res) => {
  try {
    const result = await query('SELECT * FROM users ORDER BY created_at DESC');
    res.json(result.rows.map(formatUser));
  } catch (err) {
    console.error('Error fetching users:', err);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// 10. Update User Role (Admin)
router.put('/users/:uid/role', async (req, res) => {
  const { uid } = req.params;
  const { role } = req.body;
  if (!role || !VALID_ROLES.includes(role)) {
    return res.status(400).json({ error: `Valid role is required (${VALID_ROLES.join(', ')})` });
  }
  try {
    const result = await query('UPDATE users SET role = $1 WHERE id = $2 RETURNING id, role', [role, uid]);
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ success: true, id: uid, uid, role });
  } catch (err) {
    console.error('Error updating user role:', err);
    res.status(500).json({ error: 'Failed to update user role' });
  }
});

// 11. Update User Custom Permissions Override (Admin)
// Passing permissions: null resets the user to inherit role defaults.
router.put('/users/:uid/permissions', async (req, res) => {
  const { uid } = req.params;
  const { permissions } = req.body;

  if (permissions !== null && !Array.isArray(permissions)) {
    return res.status(400).json({ error: 'Permissions must be an array of permission keys or null' });
  }

  const sanitized = permissions === null ? null : sanitizePermissionList(permissions);

  try {
    const result = await query(
      'UPDATE users SET permissions = $1::jsonb WHERE id = $2 RETURNING id, role, permissions',
      [sanitized === null ? null : JSON.stringify(sanitized), uid]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    const row = result.rows[0];
    res.json({
      success: true,
      uid: row.id,
      id: row.id,
      role: row.role,
      permissions: row.permissions === null ? null : sanitizePermissionList(parseJsonField(row.permissions, []))
    });
  } catch (err) {
    console.error('Error updating user permissions:', err);
    res.status(500).json({ error: 'Failed to update user permissions' });
  }
});

// 12. Get Roles & Permissions Matrix + Catalog (Admin)
router.get('/roles-permissions', async (req, res) => {
  try {
    const rolePermissions = await getRolePermissionsMap();
    res.json({
      roles: ROLE_METADATA,
      permissionsCatalog: PERMISSION_CATALOG,
      rolePermissions,
      defaults: DEFAULT_ROLE_PERMISSIONS
    });
  } catch (err) {
    console.error('Error fetching roles & permissions:', err);
    res.status(500).json({ error: 'Failed to fetch roles and permissions' });
  }
});

// 13. Update Role Default Permissions Matrix (Admin)
router.put('/roles-permissions', async (req, res) => {
  const { rolePermissions } = req.body;
  if (!rolePermissions || typeof rolePermissions !== 'object') {
    return res.status(400).json({ error: 'rolePermissions object is required' });
  }

  try {
    const current = await getRolePermissionsMap();
    const sanitized = sanitizeRolePermissions(rolePermissions, current);
    await query(
      `INSERT INTO platform_settings (key, value, updated_at)
       VALUES ('role_permissions', $1::jsonb, CURRENT_TIMESTAMP)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
      [JSON.stringify(sanitized)]
    );
    res.json({ success: true, rolePermissions: sanitized });
  } catch (err) {
    console.error('Error updating role permissions:', err);
    res.status(500).json({ error: 'Failed to update role permissions' });
  }
});

// 14. Admin Analytics Board Summary (Users, Shops, Farms, Orders, Revenue, Bookings)
router.get('/admin/analytics', async (req, res) => {
  try {
    const [
      usersRes,
      shopsRes,
      farmsRes,
      productsRes,
      categoriesRes,
      ordersRes,
      bookingsRes,
      payoutsRes,
      subscriptionsRes,
      commissionRes
    ] = await Promise.all([
      query('SELECT id, email, display_name, role, shops, permissions, farm_subscription, created_at FROM users ORDER BY created_at DESC'),
      query(`SELECT s.id, s.vendor_id, s.shop_name, s.location, s.gst_number, s.image, s.social_links, s.bank_details, s.created_at,
                    u.display_name AS owner_name, u.email AS owner_email
             FROM shops s
             LEFT JOIN users u ON s.vendor_id = u.id
             ORDER BY s.created_at DESC`),
      query(`SELECT f.id, COALESCE(NULLIF(f.farm_name, ''), f.name) AS farm_name, f.location, f.owner_id, f.vendor_id,
                    f.vendor_name, f.vendor_email, f.image, f.cost_per_person, f.price_per_person, f.cost_type, f.rating, f.created_at,
                    COALESCE(
                      (u.farm_subscription IS NOT NULL
                       AND (u.farm_subscription->>'status') = 'active'
                       AND COALESCE(NULLIF(u.farm_subscription->>'endDate', ''), '1970-01-01')::timestamp > CURRENT_TIMESTAMP),
                      false
                    ) AS is_subscribed
             FROM farms f
             LEFT JOIN users u ON (f.owner_id = u.id OR f.vendor_id = u.id OR LOWER(f.vendor_email) = LOWER(u.email))
             ORDER BY f.created_at DESC`),
      query('SELECT id, name, category, sub_category, price, stock_quantity, vendor, vendor_id FROM products'),
      query('SELECT COUNT(*)::int AS count FROM categories'),
      query('SELECT order_id, customer_id, customer_name, customer_email, total, items, status, delivery_status, payment_method, payment_status, timestamp FROM orders ORDER BY timestamp DESC'),
      query(`SELECT b.id, b.farm_id, COALESCE(NULLIF(f.farm_name, ''), f.name, b.farm_id) AS farm_name,
                    b.user_name, b.user_email, b.visit_date, b.guests, b.total_price, b.status, b.created_at
             FROM farm_bookings b
             LEFT JOIN farms f ON b.farm_id = f.id
             ORDER BY b.created_at DESC`),
      query(`SELECT COALESCE(SUM(order_amount), 0) AS gross_payout_base,
                    COALESCE(SUM(commission_amount), 0) AS total_commission,
                    COALESCE(SUM(CASE WHEN payout_status = 'disbursed' THEN payout_amount ELSE 0 END), 0) AS disbursed_amount,
                    COALESCE(SUM(CASE WHEN payout_status != 'disbursed' THEN payout_amount ELSE 0 END), 0) AS pending_payout_amount,
                    COUNT(*)::int AS ledger_count
             FROM vendor_payouts`),
      query(`SELECT COALESCE(COUNT(*) FILTER (WHERE status = 'active' AND end_date > CURRENT_TIMESTAMP), 0)::int AS active_subscriptions,
                    COALESCE(SUM(amount), 0) AS subscription_revenue,
                    COUNT(*)::int AS total_subscriptions
             FROM farm_subscriptions`),
      query(`SELECT value FROM platform_settings WHERE key = 'commission'`)
    ]);

    const users = usersRes.rows;
    const shops = shopsRes.rows;
    const farms = farmsRes.rows;
    const products = productsRes.rows;
    const orders = ordersRes.rows;
    const bookings = bookingsRes.rows;

    // 1. User Role Breakdown
    const roleCounts = { admin: 0, vendor: 0, delivery_person: 0, customer: 0 };
    let customPermissionsCount = 0;
    for (const u of users) {
      const r = u.role || 'customer';
      roleCounts[r] = (roleCounts[r] || 0) + 1;
      if (Array.isArray(u.permissions)) {
        customPermissionsCount += 1;
      }
    }

    // 2. Category & Inventory Stats
    const categoryCountMap = {};
    const productCountByVendor = {};
    let lowStockCount = 0;
    let outOfStockCount = 0;
    for (const p of products) {
      const cat = p.category || 'Uncategorized';
      categoryCountMap[cat] = (categoryCountMap[cat] || 0) + 1;
      const vid = p.vendor_id || 'unknown';
      productCountByVendor[vid] = (productCountByVendor[vid] || 0) + 1;
      const qty = parseInt(p.stock_quantity || 0, 10);
      if (qty <= 0) outOfStockCount += 1;
      else if (qty <= 10) lowStockCount += 1;
    }
    const categoryBreakdown = Object.entries(categoryCountMap)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    // 3. Orders Breakdown & Revenue Attribution
    let orderRevenue = 0;
    let deliveredOrdersCount = 0;
    const orderStatusMap = {};
    const paymentMethodMap = {};
    const vendorRevenueMap = {};
    const vendorOrdersSetMap = {};

    for (const o of orders) {
      const total = parseFloat(o.total || 0);
      const st = (o.delivery_status || o.status || 'pending').toLowerCase();
      orderStatusMap[st] = (orderStatusMap[st] || 0) + 1;
      if (st === 'delivered') deliveredOrdersCount += 1;
      if (o.status !== 'cancelled' && st !== 'cancelled') {
        orderRevenue += total;
      }
      const pm = o.payment_method || 'Cash on Delivery';
      paymentMethodMap[pm] = (paymentMethodMap[pm] || 0) + 1;

      const items = parseJsonField(o.items, []);
      if (Array.isArray(items) && o.status !== 'cancelled' && st !== 'cancelled') {
        for (const item of items) {
          const vid = item.vendorId || item.vendor_id || '';
          if (!vid) continue;
          const itemTotal = parseFloat(item.price || 0) * parseInt(item.quantity || 1, 10);
          vendorRevenueMap[vid] = (vendorRevenueMap[vid] || 0) + itemTotal;
          if (!vendorOrdersSetMap[vid]) vendorOrdersSetMap[vid] = new Set();
          vendorOrdersSetMap[vid].add(o.order_id);
        }
      }
    }

    const orderStatusBreakdown = Object.entries(orderStatusMap)
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count);

    const paymentMethodBreakdown = Object.entries(paymentMethodMap)
      .map(([method, count]) => ({ method, count }))
      .sort((a, b) => b.count - a.count);

    // 4. Bookings Breakdown & Farm Attribution
    let bookingRevenue = 0;
    let confirmedBookingsCount = 0;
    let totalGuests = 0;
    const farmBookingStats = {};

    for (const b of bookings) {
      const st = (b.status || 'confirmed').toLowerCase();
      const price = parseFloat(b.total_price || 0);
      const guests = parseInt(b.guests || 1, 10);
      if (st !== 'cancelled') {
        bookingRevenue += price;
        totalGuests += guests;
      }
      if (st === 'confirmed') confirmedBookingsCount += 1;

      if (!farmBookingStats[b.farm_id]) {
        farmBookingStats[b.farm_id] = { bookings: 0, guests: 0, revenue: 0 };
      }
      farmBookingStats[b.farm_id].bookings += 1;
      if (st !== 'cancelled') {
        farmBookingStats[b.farm_id].guests += guests;
        farmBookingStats[b.farm_id].revenue += price;
      }
    }

    // 5. Enrich Shops List
    const shopsList = shops.map((s) => {
      const social = parseJsonField(s.social_links, {});
      const bank = parseJsonField(s.bank_details, {});
      return {
        id: s.id,
        shopName: s.shop_name,
        location: s.location || 'Location pending',
        vendorId: s.vendor_id,
        ownerName: s.owner_name || 'Vendor',
        ownerEmail: s.owner_email || '',
        gstNumber: s.gst_number || '',
        hasBankDetails: Boolean(bank?.accountNumber || bank?.upiId),
        hasSocialLinks: Boolean(social && Object.values(social).some(Boolean)),
        productCount: productCountByVendor[s.vendor_id] || 0,
        orderCount: vendorOrdersSetMap[s.vendor_id]?.size || 0,
        revenue: parseFloat((vendorRevenueMap[s.vendor_id] || 0).toFixed(2)),
        createdAt: s.created_at
      };
    });

    // 6. Enrich Farms List
    let publishedFarmsCount = 0;
    const farmsList = farms.map((f) => {
      const isPublished = Boolean(f.is_subscribed);
      if (isPublished) publishedFarmsCount += 1;
      const stats = farmBookingStats[f.id] || { bookings: 0, guests: 0, revenue: 0 };
      return {
        id: f.id,
        farmName: f.farm_name,
        location: f.location || 'Location pending',
        vendorId: f.vendor_id || f.owner_id || '',
        vendorName: f.vendor_name || f.vendor_email || 'Farm Host',
        vendorEmail: f.vendor_email || '',
        costPerPerson: parseFloat(f.cost_per_person || f.price_per_person || 0),
        costType: f.cost_type || 'free',
        rating: parseFloat(f.rating || 4.8),
        isPublished,
        isSubscribed: Boolean(f.is_subscribed),
        bookingCount: stats.bookings,
        totalGuests: stats.guests,
        bookingRevenue: parseFloat(stats.revenue.toFixed(2)),
        createdAt: f.created_at
      };
    });

    // 7. Financial Summary
    const payoutRow = payoutsRes.rows[0] || {};
    const subRow = subscriptionsRes.rows[0] || {};
    const commissionRate = parseFloat(commissionRes.rows[0]?.value?.defaultRate ?? 10);
    const totalCommission = parseFloat(payoutRow.total_commission || 0);
    const subscriptionRevenue = parseFloat(subRow.subscription_revenue || 0);
    const totalGrossRevenue = orderRevenue + bookingRevenue + subscriptionRevenue;
    const activeOrdersCount = orders.filter((o) => o.status !== 'cancelled').length;

    res.json({
      overview: {
        totalUsers: users.length,
        customPermissionsCount,
        totalShops: shops.length,
        totalFarms: farms.length,
        publishedFarms: publishedFarmsCount,
        unpublishedFarms: farms.length - publishedFarmsCount,
        totalProducts: products.length,
        lowStockProducts: lowStockCount,
        outOfStockProducts: outOfStockCount,
        totalCategories: categoriesRes.rows[0]?.count || 0,
        totalOrders: orders.length,
        deliveredOrders: deliveredOrdersCount,
        averageOrderValue: activeOrdersCount > 0 ? parseFloat((orderRevenue / activeOrdersCount).toFixed(2)) : 0,
        totalBookings: bookings.length,
        confirmedBookings: confirmedBookingsCount,
        totalBookingGuests: totalGuests,
        orderRevenue: parseFloat(orderRevenue.toFixed(2)),
        bookingRevenue: parseFloat(bookingRevenue.toFixed(2)),
        subscriptionRevenue: parseFloat(subscriptionRevenue.toFixed(2)),
        totalGrossRevenue: parseFloat(totalGrossRevenue.toFixed(2)),
        commissionRate,
        totalCommission: parseFloat(totalCommission.toFixed(2)),
        disbursedPayouts: parseFloat(payoutRow.disbursed_amount || 0),
        pendingPayouts: parseFloat(payoutRow.pending_payout_amount || 0),
        activeSubscriptions: subRow.active_subscriptions || 0
      },
      roleCounts,
      orderStatusBreakdown,
      paymentMethodBreakdown,
      categoryBreakdown,
      shopsList,
      farmsList,
      recentOrders: orders.slice(0, 8).map((o) => ({
        orderId: o.order_id,
        customerName: o.customer_name || o.customer_email || 'Customer',
        total: parseFloat(o.total || 0),
        status: o.delivery_status || o.status || 'pending',
        paymentMethod: o.payment_method || 'Cash on Delivery',
        paymentStatus: o.payment_status || 'pending',
        timestamp: o.timestamp
      })),
      recentBookings: bookings.slice(0, 8).map((b) => ({
        id: b.id,
        farmId: b.farm_id,
        farmName: b.farm_name,
        visitorName: b.user_name || b.user_email || 'Guest',
        visitDate: b.visit_date,
        guests: parseInt(b.guests || 1, 10),
        totalPrice: parseFloat(b.total_price || 0),
        status: b.status || 'confirmed',
        createdAt: b.created_at
      }))
    });
  } catch (err) {
    console.error('Error building admin analytics:', err);
    res.status(500).json({ error: 'Failed to generate platform analytics' });
  }
});

// ============================================================================
// Account Recovery (Forgot Password / Reset Password) & Contact Verification
// ============================================================================

// 13. Request Password Reset OTP
router.post('/forgot-password', async (req, res) => {
  const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  try {
    const userRes = await query('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [cleanEmail]);
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'No account found with that email address.' });
    }

    const row = userRes.rows[0];
    const otp = String(crypto.randomInt(100000, 1000000));
    const state = parseJsonField(row.verification_state, {});
    state.passwordReset = {
      target: cleanEmail,
      hash: hashVerificationOtp('password_reset', cleanEmail, otp),
      expiresAt: Date.now() + OTP_EXPIRY_MS,
      attempts: 0,
      requestedAt: new Date().toISOString()
    };

    const dispatch = await dispatchVerificationCode({
      channel: 'email',
      target: cleanEmail,
      otp,
      purpose: 'password_reset',
      userName: row.display_name
    });

    await query(
      `UPDATE users SET verification_state = $1::jsonb WHERE id = $2`,
      [JSON.stringify(state), row.id]
    );

    res.json({
      ok: true,
      email: cleanEmail,
      expiresInSeconds: Math.round(OTP_EXPIRY_MS / 1000),
      message: `A 6-digit password reset code has been dispatched to ${cleanEmail}.`,
      deliveryMode: dispatch.deliveryMode,
      ...(dispatch.devOtp ? { devOtp: dispatch.devOtp } : {})
    });
  } catch (err) {
    console.error('Error during forgot-password:', err.message);
    res.status(500).json({ error: err.message || 'Unable to initiate password reset.' });
  }
});

// 14. Verify Reset OTP & Update Password (PostgreSQL + Keycloak)
router.post('/reset-password', async (req, res) => {
  const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
  const otp = String(req.body?.otp || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!cleanEmail || !otp || !newPassword) {
    return res.status(400).json({ error: 'Email, 6-digit verification code, and new password are required.' });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
  }

  try {
    const userRes = await query('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [cleanEmail]);
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    const row = userRes.rows[0];
    const state = parseJsonField(row.verification_state, {});
    const pending = state.passwordReset;

    if (!pending || !pending.hash || pending.target !== cleanEmail) {
      return res.status(400).json({ error: 'No active password reset request found. Please request a new code.' });
    }
    if (Date.now() > Number(pending.expiresAt || 0)) {
      return res.status(400).json({ error: 'Reset code has expired. Please request a new one.' });
    }
    if (Number(pending.attempts || 0) >= MAX_OTP_ATTEMPTS) {
      return res.status(429).json({ error: 'Too many invalid attempts. Please request a fresh reset code.' });
    }

    const submittedHash = hashVerificationOtp('password_reset', cleanEmail, otp);
    if (!safeHexEqual(pending.hash, submittedHash)) {
      state.passwordReset = { ...pending, attempts: Number(pending.attempts || 0) + 1 };
      await query(`UPDATE users SET verification_state = $1::jsonb WHERE id = $2`, [JSON.stringify(state), row.id]);
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - state.passwordReset.attempts);
      return res.status(400).json({ error: `Invalid verification code. ${remaining} attempt(s) remaining.` });
    }

    // Update password in Keycloak first so login stays synchronized
    await resetKeycloakPassword(cleanEmail, newPassword);

    const passwordHash = await bcrypt.hash(newPassword, 10);
    delete state.passwordReset;

    await query(
      `UPDATE users
       SET password_hash = $1,
           email_verified = true,
           verification_state = $2::jsonb
       WHERE id = $3`,
      [passwordHash, JSON.stringify(state), row.id]
    );

    res.json({
      reset: true,
      email: cleanEmail,
      message: 'Your password has been reset successfully. You can now sign in.'
    });
  } catch (err) {
    console.error('Error during reset-password:', err.message);
    res.status(500).json({ error: err.message || 'Failed to reset password.' });
  }
});

// 15. Send Verification OTP (Email or Phone)
router.post('/send-verification', async (req, res) => {
  const channel = req.body?.channel === 'phone' ? 'phone' : 'email';
  const authUid = await extractAuthenticatedUid(req);
  const targetUid = authUid || req.body?.uid || null;
  const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
  const cleanPhone = normalizePhoneInput(req.body?.phone || req.body?.target || '');

  try {
    let userRes;
    if (targetUid) {
      userRes = await query('SELECT * FROM users WHERE id = $1', [targetUid]);
    } else if (cleanEmail) {
      userRes = await query('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [cleanEmail]);
    } else if (cleanPhone) {
      userRes = await query('SELECT * FROM users WHERE phone = $1', [cleanPhone]);
    } else {
      return res.status(400).json({ error: 'Account identifier (email or signed-in session) is required.' });
    }

    if (!userRes || userRes.rows.length === 0) {
      return res.status(404).json({ error: 'User account not found.' });
    }

    const row = userRes.rows[0];
    const target = channel === 'phone' ? normalizePhoneInput(cleanPhone || row.phone) : String(cleanEmail || row.email || '').trim().toLowerCase();

    if (channel === 'phone') {
      const digits = target.replace(/\D/g, '');
      if (digits.length < 7) {
        return res.status(400).json({ error: 'Please enter a valid phone number (at least 7 digits) before verifying.' });
      }
    } else if (!target || !target.includes('@')) {
      return res.status(400).json({ error: 'A valid email address is required for verification.' });
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const stateKey = channel === 'phone' ? 'phoneVerification' : 'emailVerification';
    const state = parseJsonField(row.verification_state, {});
    state[stateKey] = {
      target,
      hash: hashVerificationOtp(channel, target, otp),
      expiresAt: Date.now() + OTP_EXPIRY_MS,
      attempts: 0,
      requestedAt: new Date().toISOString()
    };

    const dispatch = await dispatchVerificationCode({
      channel,
      target,
      otp,
      purpose: `${channel}_verification`,
      userName: row.display_name
    });

    await query(`UPDATE users SET verification_state = $1::jsonb WHERE id = $2`, [JSON.stringify(state), row.id]);

    res.json({
      sent: true,
      channel,
      target,
      expiresInSeconds: Math.round(OTP_EXPIRY_MS / 1000),
      message: `6-digit ${channel} verification code sent to ${target}.`,
      deliveryMode: dispatch.deliveryMode,
      ...(dispatch.devOtp ? { devOtp: dispatch.devOtp } : {})
    });
  } catch (err) {
    console.error('Error sending verification code:', err.message);
    res.status(500).json({ error: err.message || 'Failed to send verification code.' });
  }
});

// 16. Verify Email or Phone OTP
router.post('/verify-contact', async (req, res) => {
  const channel = req.body?.channel === 'phone' ? 'phone' : 'email';
  const otp = String(req.body?.otp || '').trim();
  const authUid = await extractAuthenticatedUid(req);
  const targetUid = authUid || req.body?.uid || null;
  const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
  const cleanPhone = normalizePhoneInput(req.body?.phone || req.body?.target || '');

  if (!otp || otp.length !== 6) {
    return res.status(400).json({ error: 'Please enter the 6-digit verification code.' });
  }

  try {
    let userRes;
    if (targetUid) {
      userRes = await query('SELECT * FROM users WHERE id = $1', [targetUid]);
    } else if (cleanEmail) {
      userRes = await query('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [cleanEmail]);
    } else if (cleanPhone) {
      userRes = await query('SELECT * FROM users WHERE phone = $1', [cleanPhone]);
    } else {
      return res.status(400).json({ error: 'User identifier is required.' });
    }

    if (!userRes || userRes.rows.length === 0) {
      return res.status(404).json({ error: 'User account not found.' });
    }

    const row = userRes.rows[0];
    const stateKey = channel === 'phone' ? 'phoneVerification' : 'emailVerification';
    const state = parseJsonField(row.verification_state, {});
    const pending = state[stateKey];

    if (!pending || !pending.hash) {
      return res.status(400).json({ error: `No active ${channel} verification code found. Request a new code.` });
    }
    if (Date.now() > Number(pending.expiresAt || 0)) {
      return res.status(400).json({ error: 'Verification code expired. Please request a fresh code.' });
    }
    if (Number(pending.attempts || 0) >= MAX_OTP_ATTEMPTS) {
      return res.status(429).json({ error: 'Too many invalid attempts. Please request a fresh code.' });
    }

    const submittedTarget =
      channel === 'phone'
        ? normalizePhoneInput(req.body?.target || cleanPhone || pending.target || row.phone)
        : String(req.body?.target || cleanEmail || pending.target || row.email).trim().toLowerCase();

    if (submittedTarget !== pending.target) {
      return res.status(400).json({ error: `The ${channel} being verified does not match the code recipient.` });
    }

    const submittedHash = hashVerificationOtp(channel, pending.target, otp);
    if (!safeHexEqual(pending.hash, submittedHash)) {
      state[stateKey] = { ...pending, attempts: Number(pending.attempts || 0) + 1 };
      await query(`UPDATE users SET verification_state = $1::jsonb WHERE id = $2`, [JSON.stringify(state), row.id]);
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - state[stateKey].attempts);
      return res.status(400).json({ error: `Invalid verification code. ${remaining} attempt(s) remaining.` });
    }

    delete state[stateKey];
    let updatedRes;
    if (channel === 'phone') {
      updatedRes = await query(
        `UPDATE users
         SET phone = $1,
             phone_verified = true,
             verification_state = $2::jsonb
         WHERE id = $3
         RETURNING *`,
        [pending.target, JSON.stringify(state), row.id]
      );
      await updateKeycloakUserVerification(row.email, { phone: pending.target }).catch(() => {});
    } else {
      updatedRes = await query(
        `UPDATE users
         SET email = $1,
             email_verified = true,
             verification_state = $2::jsonb
         WHERE id = $3
         RETURNING *`,
        [pending.target, JSON.stringify(state), row.id]
      );
      await updateKeycloakUserVerification(pending.target, { emailVerified: true }).catch(() => {});
    }

    res.json({
      verified: true,
      channel,
      message: `${channel === 'phone' ? 'Phone number' : 'Email address'} verified successfully!`,
      user: formatUser(updatedRes.rows[0])
    });
  } catch (err) {
    console.error('Error verifying contact OTP:', err.message);
    res.status(500).json({ error: err.message || 'Verification failed.' });
  }
});

export default router;
