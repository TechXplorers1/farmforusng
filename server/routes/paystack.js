import express from 'express';
import crypto from 'crypto';
import { query } from '../db/index.js';
import { recordOrderPayouts } from './payouts.js';
import { SUBSCRIPTION_PLANS, activateVendorFarmSubscription } from './subscriptions.js';

const router = express.Router();
const PAYSTACK_API_BASE = 'https://api.paystack.co';

const getPaystackConfig = () => {
  const secretKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  const publicKey = (process.env.VITE_PAYSTACK_PUBLIC_KEY || process.env.PAYSTACK_PUBLIC_KEY || '').trim();
  const appFeUrl = (process.env.APP_FE_URL || 'http://localhost:5173').replace(/\/+$/, '');
  return { secretKey, publicKey, appFeUrl };
};

const parseJson = (val, fallback = {}) => {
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

const paystackRequest = async (path, secretKey, options = {}) => {
  const response = await fetch(`${PAYSTACK_API_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.status === false) {
    throw new Error(data.message || `Paystack API request failed (${response.status})`);
  }
  return data;
};

const settlePaystackTransaction = async (txData) => {
  const reference = String(txData?.reference || '').trim();
  if (!reference) throw new Error('Missing Paystack transaction reference');

  const meta = parseJson(txData.metadata, {});
  let orderType = meta.orderType || '';
  let targetId = meta.targetId || '';

  // Infer orderType/targetId from database if webhook/callback lacks metadata
  if (!orderType || !targetId) {
    const orderLookup = await query(
      `SELECT order_id FROM orders WHERE payment_details->>'reference' = $1 LIMIT 1`,
      [reference]
    );
    if (orderLookup.rows.length > 0) {
      orderType = 'order';
      targetId = orderLookup.rows[0].order_id;
    } else {
      const bookingLookup = await query(
        `SELECT id FROM farm_bookings WHERE payment_details->>'reference' = $1 LIMIT 1`,
        [reference]
      );
      if (bookingLookup.rows.length > 0) {
        orderType = 'farm_booking';
        targetId = bookingLookup.rows[0].id;
      }
    }
  }

  const verifiedKobo = Number(txData.amount || 0);
  const paymentMetaPatch = {
    gateway: 'Paystack',
    reference,
    paystackTransactionId: txData.id ? String(txData.id) : reference,
    channel: txData.channel || 'card',
    currency: txData.currency || 'NGN',
    paidAt: txData.paid_at || new Date().toISOString(),
    gatewayResponse: txData.gateway_response || 'Approved',
    verifiedViaPaystack: true
  };

  if (orderType === 'farm_subscription') {
    const vendorId = meta.vendorId;
    const planId = meta.planId;
    const plan = SUBSCRIPTION_PLANS.find((p) => p.id === planId);
    if (!vendorId || !plan) {
      throw new Error('Subscription metadata missing vendorId or valid planId');
    }
    const expectedKobo = Math.round(Number(plan.price) * 100);
    if (verifiedKobo < expectedKobo) {
      throw new Error(`Paid amount (${verifiedKobo} kobo) does not match plan amount (${expectedKobo} kobo)`);
    }

    const activation = await activateVendorFarmSubscription({
      vendorId,
      planId,
      paymentMethod: `Paystack (${txData.channel || 'online'})`,
      paymentReference: reference,
      paymentDetails: {
        ...paymentMetaPatch,
        planName: plan.name,
        amount: plan.price,
        durationMonths: plan.durationMonths
      }
    });

    return {
      orderType: 'farm_subscription',
      targetId: activation.subscription?.subscriptionId || reference,
      record: activation.subscription
    };
  }

  if (orderType === 'farm_booking') {
    const existingRes = await query(
      `SELECT * FROM farm_bookings WHERE id = $1 OR payment_details->>'reference' = $2 LIMIT 1`,
      [targetId || '', reference]
    );
    if (existingRes.rows.length === 0) {
      throw new Error(`Farm booking record not found for reference ${reference}`);
    }
    const booking = existingRes.rows[0];
    const expectedKobo = Math.round(parseFloat(booking.total_amount || booking.total_price || 0) * 100);
    if (expectedKobo > 0 && verifiedKobo < expectedKobo) {
      throw new Error(`Paid amount (${verifiedKobo} kobo) is less than booking total (${expectedKobo} kobo)`);
    }

    const existingDetails = parseJson(booking.payment_details, {});
    const mergedDetails = { ...existingDetails, ...paymentMetaPatch };

    if (booking.payment_status === 'paid') {
      return { orderType: 'farm_booking', targetId: booking.id, record: booking };
    }

    const updateRes = await query(
      `UPDATE farm_bookings
       SET payment_status = 'paid',
           payment_method = 'Paystack',
           status = 'confirmed',
           payment_details = $1::jsonb
       WHERE id = $2
       RETURNING *`,
      [JSON.stringify(mergedDetails), booking.id]
    );
    const updatedBooking = updateRes.rows[0];

    try {
      await query(
        `INSERT INTO notifications (id, user_id, title, message, type, read, link)
         VALUES ($1, $2, $3, $4, 'farm', false, $5)`,
        [
          `notif_${Date.now()}_psfb`,
          updatedBooking.customer_id || updatedBooking.user_id,
          '🌿 Farm Booking Confirmed via Paystack!',
          `Your visit to ${updatedBooking.farm_name} on ${updatedBooking.visit_date} has been paid (₦${parseFloat(updatedBooking.total_amount || updatedBooking.total_price || 0).toFixed(2)}) and confirmed.`,
          '/visit-farms'
        ]
      );
    } catch (nErr) {
      console.warn('[Paystack] Farm booking notification warning:', nErr.message);
    }

    return {
      orderType: 'farm_booking',
      targetId: updatedBooking.id,
      record: {
        id: updatedBooking.id,
        farmName: updatedBooking.farm_name,
        totalAmount: parseFloat(updatedBooking.total_amount || updatedBooking.total_price || 0),
        paymentStatus: updatedBooking.payment_status,
        status: updatedBooking.status
      }
    };
  }

  // Standard product order settlement
  const orderRes = await query(
    `SELECT * FROM orders WHERE order_id = $1 OR payment_details->>'reference' = $2 LIMIT 1`,
    [targetId || '', reference]
  );
  if (orderRes.rows.length === 0) {
    throw new Error(`Order record not found for reference ${reference}`);
  }

  const orderRow = orderRes.rows[0];
  const expectedKobo = Math.round(parseFloat(orderRow.total || 0) * 100);
  if (expectedKobo > 0 && verifiedKobo < expectedKobo) {
    throw new Error(`Paid amount (${verifiedKobo} kobo) is less than order total (${expectedKobo} kobo)`);
  }

  if (orderRow.payment_status === 'paid') {
    return {
      orderType: 'order',
      targetId: orderRow.order_id,
      record: {
        orderId: orderRow.order_id,
        total: parseFloat(orderRow.total || 0),
        paymentStatus: orderRow.payment_status,
        status: orderRow.status
      }
    };
  }

  const existingDetails = parseJson(orderRow.payment_details, {});
  const mergedDetails = { ...existingDetails, ...paymentMetaPatch };

  const updateRes = await query(
    `UPDATE orders
     SET payment_status = 'paid',
         payment_method = 'Paystack',
         status = 'confirmed',
         payment_details = $1::jsonb
     WHERE order_id = $2
     RETURNING *`,
    [JSON.stringify(mergedDetails), orderRow.order_id]
  );
  const updatedOrder = updateRes.rows[0];

  // Deduct stock once on payment confirmation
  try {
    const items = parseJson(updatedOrder.items, []);
    for (const item of items) {
      const prodId = item.id || item.productId;
      const qtyOrdered = parseInt(item.quantity || 1, 10);
      if (prodId && qtyOrdered > 0) {
        await query(
          `UPDATE products
           SET stock_quantity = GREATEST(0, COALESCE(stock_quantity, 100) - $1)
           WHERE id = $2 OR LOWER(id) = LOWER($2)`,
          [qtyOrdered, String(prodId)]
        );
      }
    }
  } catch (sErr) {
    console.warn('[Paystack] Stock deduction warning:', sErr.message);
  }

  // Clear customer's cart
  if (updatedOrder.customer_id && updatedOrder.customer_id !== 'guest') {
    await query(
      `UPDATE carts SET items = '[]'::jsonb WHERE user_id = $1`,
      [updatedOrder.customer_id]
    ).catch((cErr) => console.warn('[Paystack] Cart clear notice:', cErr.message));
  }

  // Customer confirmation notification
  try {
    await query(
      `INSERT INTO notifications (id, user_id, title, message, type, read, link)
       VALUES ($1, $2, $3, $4, 'order', false, $5)`,
      [
        `notif_${Date.now()}_pso`,
        updatedOrder.customer_id,
        '✅ Payment Received via Paystack',
        `Your order #${updatedOrder.order_id} of ₦${parseFloat(updatedOrder.total || 0).toFixed(2)} has been verified and confirmed.`,
        `/order/${updatedOrder.order_id}`
      ]
    );
  } catch (nErr) {
    console.warn('[Paystack] Notification warning:', nErr.message);
  }

  // Record 10% platform commission & 90% vendor payout ledger
  try {
    await recordOrderPayouts(updatedOrder.order_id);
  } catch (pErr) {
    console.error('[Paystack] Payout recording warning:', pErr.message);
  }

  return {
    orderType: 'order',
    targetId: updatedOrder.order_id,
    record: {
      orderId: updatedOrder.order_id,
      total: parseFloat(updatedOrder.total || 0),
      paymentStatus: updatedOrder.payment_status,
      status: updatedOrder.status
    }
  };
};

// ── 1. Initialize Paystack Redirect Checkout Transaction ─────────────────────
router.post('/initialize', async (req, res) => {
  const {
    orderType = 'order',
    orderId,
    bookingId,
    customerId,
    customerName,
    customerEmail,
    customerPhone,
    vendorPhone,
    items,
    total,
    totalAmount,
    address,
    vendorCoords,
    deliveryCoords,
    farmId,
    farmName,
    vendorId,
    vendorName,
    date,
    visitorsCount,
    includeStay,
    accommodationTitle,
    planId
  } = req.body;

  const { secretKey, appFeUrl } = getPaystackConfig();
  if (!secretKey) {
    return res.status(503).json({
      error: 'Paystack Secret Key is not configured on the server. Set PAYSTACK_SECRET_KEY in Fresveg/.env.'
    });
  }

  try {
    const resolvedCustomerId = customerId || vendorId || 'guest';
    let payerEmail = String(customerEmail || '').trim().toLowerCase();

    if (!payerEmail && resolvedCustomerId !== 'guest') {
      const uRes = await query('SELECT email FROM users WHERE id = $1 LIMIT 1', [resolvedCustomerId]);
      payerEmail = String(uRes.rows[0]?.email || '').trim().toLowerCase();
    }
    if (!payerEmail || !payerEmail.includes('@')) {
      return res.status(400).json({ error: 'A valid customer email address is required for Paystack checkout.' });
    }

    let numTotal = parseFloat(total || totalAmount || 0);
    let targetId = '';
    const reference = `FV_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    if (orderType === 'farm_subscription') {
      const selectedPlan = SUBSCRIPTION_PLANS.find((p) => p.id === planId);
      if (!vendorId || !selectedPlan) {
        return res.status(400).json({ error: 'Valid vendorId and planId are required for subscription payment.' });
      }
      numTotal = Number(selectedPlan.price);
      targetId = `sub_pending_${Date.now()}`;
    } else if (orderType === 'farm_booking') {
      if (!farmId) {
        return res.status(400).json({ error: 'A valid farmId is required to pay for a farm booking.' });
      }
      if (isNaN(numTotal) || numTotal <= 0) {
        return res.status(400).json({ error: 'Booking payment amount must be greater than ₦0.' });
      }
      targetId = bookingId || `book_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const initialDetails = {
        gateway: 'Paystack',
        reference,
        initiatedAt: new Date().toISOString()
      };

      await query(
        `INSERT INTO farm_bookings (
          id, farm_id, farm_name, vendor_id, vendor_name,
          user_id, customer_id, user_name, customer_name, user_email, customer_email, user_phone,
          visit_date, date, guests, visitors_count, total_price, total_amount,
          include_stay, accommodation_title, payment_method, payment_status, payment_details, status
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23::jsonb, $24)
        ON CONFLICT (id) DO UPDATE
        SET payment_method = EXCLUDED.payment_method,
            payment_status = EXCLUDED.payment_status,
            payment_details = EXCLUDED.payment_details`,
        [
          targetId,
          farmId,
          farmName || 'Partner Farm',
          vendorId || '',
          vendorName || 'Farm Host',
          resolvedCustomerId,
          resolvedCustomerId,
          customerName || 'Customer',
          customerName || 'Customer',
          payerEmail,
          payerEmail,
          String(customerPhone || ''),
          date || new Date().toISOString().split('T')[0],
          date || new Date().toISOString().split('T')[0],
          visitorsCount || 1,
          visitorsCount || 1,
          numTotal,
          numTotal,
          Boolean(includeStay),
          accommodationTitle || '',
          'Paystack',
          'pending',
          JSON.stringify(initialDetails),
          'pending'
        ]
      );
    } else {
      if (isNaN(numTotal) || numTotal <= 0) {
        return res.status(400).json({ error: 'Order payment amount must be greater than ₦0.' });
      }
      targetId = orderId || `ORD-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const itemsJson = typeof items === 'string' ? items : JSON.stringify(items || []);
      const initialDetails = {
        gateway: 'Paystack',
        reference,
        initiatedAt: new Date().toISOString()
      };

      await query(
        `INSERT INTO orders (
          order_id, customer_id, customer_name, customer_email, customer_phone, vendor_phone,
          items, total, address, payment_method, status, payment_details, payment_status,
          vendor_coords, delivery_coords
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14::jsonb, $15::jsonb)
        ON CONFLICT (order_id) DO UPDATE
        SET payment_method = EXCLUDED.payment_method,
            payment_status = EXCLUDED.payment_status,
            payment_details = EXCLUDED.payment_details,
            vendor_coords = COALESCE(EXCLUDED.vendor_coords, orders.vendor_coords),
            delivery_coords = COALESCE(EXCLUDED.delivery_coords, orders.delivery_coords)`,
        [
          targetId,
          resolvedCustomerId,
          customerName || 'Customer',
          payerEmail,
          String(customerPhone || ''),
          String(vendorPhone || ''),
          itemsJson,
          numTotal,
          address || '',
          'Paystack',
          'pending',
          JSON.stringify(initialDetails),
          'pending',
          vendorCoords && typeof vendorCoords === 'object' ? JSON.stringify(vendorCoords) : null,
          deliveryCoords && typeof deliveryCoords === 'object' ? JSON.stringify(deliveryCoords) : null
        ]
      );
    }

    const amountInKobo = Math.round(numTotal * 100);
    const callbackUrl = `${appFeUrl}/payment/paystack-callback?type=${encodeURIComponent(orderType)}&targetId=${encodeURIComponent(targetId)}`;

    const initResponse = await paystackRequest('/transaction/initialize', secretKey, {
      method: 'POST',
      body: JSON.stringify({
        email: payerEmail,
        amount: amountInKobo,
        currency: 'NGN',
        reference,
        callback_url: callbackUrl,
        channels: ['card', 'bank', 'ussd', 'bank_transfer'],
        metadata: {
          orderType,
          targetId,
          customerId: resolvedCustomerId,
          vendorId: vendorId || '',
          planId: planId || '',
          customerName: customerName || ''
        }
      })
    });

    res.json({
      success: true,
      authorizationUrl: initResponse.data.authorization_url,
      accessCode: initResponse.data.access_code,
      reference: initResponse.data.reference || reference,
      targetId,
      orderType
    });
  } catch (err) {
    console.error('[Paystack Initialize Error]:', err.message);
    res.status(500).json({ error: err.message || 'Failed to initialize Paystack checkout.' });
  }
});

// ── 2. Verify Paystack Payment by Reference ──────────────────────────────────
router.get('/verify/:reference', async (req, res) => {
  const reference = String(req.params.reference || '').trim();
  if (!reference) {
    return res.status(400).json({ error: 'Transaction reference is required.' });
  }

  const { secretKey } = getPaystackConfig();
  if (!secretKey) {
    return res.status(503).json({
      error: 'Paystack Secret Key is not configured (PAYSTACK_SECRET_KEY).'
    });
  }

  try {
    const verifyRes = await paystackRequest(`/transaction/verify/${encodeURIComponent(reference)}`, secretKey, {
      method: 'GET'
    });
    const txData = verifyRes.data || {};
    const txStatus = String(txData.status || '').toLowerCase();
    const meta = parseJson(txData.metadata, {});

    if (txStatus === 'success') {
      const settled = await settlePaystackTransaction(txData);
      return res.json({
        status: 'SUCCESS',
        isPaid: true,
        reference,
        orderType: settled.orderType,
        targetId: settled.targetId,
        amount: Number(txData.amount || 0) / 100,
        channel: txData.channel || 'card',
        gatewayResponse: txData.gateway_response || 'Approved',
        record: settled.record
      });
    }

    if (txStatus === 'failed' || txStatus === 'abandoned' || txStatus === 'reversed') {
      return res.json({
        status: 'FAILED',
        isPaid: false,
        reference,
        orderType: meta.orderType || 'order',
        targetId: meta.targetId || '',
        message: txData.gateway_response || `Payment ${txStatus}`
      });
    }

    return res.json({
      status: 'PENDING',
      isPaid: false,
      reference,
      orderType: meta.orderType || 'order',
      targetId: meta.targetId || ''
    });
  } catch (err) {
    console.error('[Paystack Verify Error]:', err.message);
    res.status(500).json({ error: err.message || 'Unable to verify Paystack transaction.' });
  }
});

// ── 3. Paystack Webhook Endpoint (HMAC-SHA512 Verified) ──────────────────────
router.post('/webhook', async (req, res) => {
  const { secretKey } = getPaystackConfig();
  if (!secretKey) {
    return res.status(503).json({ error: 'Paystack Secret Key not configured.' });
  }

  const signature = String(req.headers['x-paystack-signature'] || '');
  const payloadBytes = req.rawBody ? req.rawBody : Buffer.from(JSON.stringify(req.body || {}));
  const computedSig = crypto.createHmac('sha512', secretKey).update(payloadBytes).digest('hex');

  if (!signature || signature.length !== computedSig.length) {
    return res.status(401).json({ error: 'Invalid Paystack webhook signature.' });
  }

  try {
    const valid = crypto.timingSafeEqual(Buffer.from(signature, 'utf8'), Buffer.from(computedSig, 'utf8'));
    if (!valid) {
      return res.status(401).json({ error: 'Paystack webhook signature mismatch.' });
    }
  } catch {
    return res.status(401).json({ error: 'Paystack webhook signature check failed.' });
  }

  try {
    const event = req.body?.event;
    if (event === 'charge.success' && req.body?.data) {
      await settlePaystackTransaction(req.body.data);
    }
    res.status(200).json({ received: true });
  } catch (err) {
    console.error('[Paystack Webhook Error]:', err.message);
    res.status(500).json({ error: 'Webhook processing failed.' });
  }
});

export default router;
