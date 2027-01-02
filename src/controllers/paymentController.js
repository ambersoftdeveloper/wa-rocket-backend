const axios = require('axios');
const crypto = require('crypto');
const db = require('../config/database');
const { ensureWallets } = require('../services/walletService');

exports.createTopupOrder = async (req,res) => {
  try {
    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount < 1 || amount > 100000) return res.status(400).json({success:false,message:'Enter an amount between ₹1 and ₹1,00,000'});
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) return res.status(503).json({success:false,message:'Online payments are not configured yet'});
    const amountPaise = Math.round(amount * 100);
    const response = await axios.post('https://api.razorpay.com/v1/orders', {amount:amountPaise,currency:'INR',receipt:`wa_${req.user.id}_${Date.now()}`,notes:{user_id:String(req.user.id)}}, {auth:{username:process.env.RAZORPAY_KEY_ID,password:process.env.RAZORPAY_KEY_SECRET},headers:{'Content-Type':'application/json'}});
    return res.json({success:true,data:{orderId:response.data.id,amount:amountPaise,currency:'INR',keyId:process.env.RAZORPAY_KEY_ID}});
  } catch(e) { console.error('Razorpay order creation failed',e.response?.data||e.message); return res.status(502).json({success:false,message:'Unable to start payment. Please try again.'}); }
};

exports.verifyTopup = async (req,res) => {
  const {razorpay_order_id:orderId,razorpay_payment_id:paymentId,razorpay_signature:signature} = req.body || {};
  if (!orderId || !paymentId || !signature) return res.status(400).json({success:false,message:'Payment verification details are missing'});
  const expected = crypto.createHmac('sha256',process.env.RAZORPAY_KEY_SECRET||'').update(`${orderId}|${paymentId}`).digest('hex');
  if (!process.env.RAZORPAY_KEY_SECRET || Buffer.byteLength(expected) !== Buffer.byteLength(String(signature)) || !crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(String(signature)))) return res.status(400).json({success:false,message:'Payment signature is invalid'});
  const connection = await db.getConnection();
  try {
    const auth = {username:process.env.RAZORPAY_KEY_ID,password:process.env.RAZORPAY_KEY_SECRET};
    const [paymentResponse, orderResponse] = await Promise.all([
      axios.get(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {auth}),
      axios.get(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`, {auth}),
    ]);
    const payment = paymentResponse.data;
    const order = orderResponse.data;
    if (String(order.notes?.user_id) !== String(req.user.id)) return res.status(403).json({success:false,message:'This payment order does not belong to your account'});
    if (payment.order_id !== orderId || payment.status !== 'captured' || payment.currency !== 'INR' || Number(payment.amount) !== Number(order.amount)) return res.status(400).json({success:false,message:'Payment is not captured or does not match this order'});
    const amount = Number(payment.amount)/100;
    await connection.beginTransaction();
    const [[existing]] = await connection.query('SELECT id FROM wallet_transactions WHERE reference_type=\'razorpay_payment\' AND reference_id=? LIMIT 1 FOR UPDATE',[paymentId]);
    if (existing) { await connection.commit(); return res.json({success:true,message:'Payment was already credited'}); }
    await ensureWallets(connection,req.user.id);
    const [[wallet]] = await connection.query("SELECT id FROM wallet_accounts WHERE owner_type='user' AND owner_id=? FOR UPDATE",[req.user.id]);
    await connection.query('UPDATE wallet_accounts SET balance=balance+? WHERE id=?',[amount,wallet.id]);
    await connection.query('UPDATE users SET credits=COALESCE(credits,0)+? WHERE id=?',[amount,req.user.id]);
    await connection.query("INSERT INTO wallet_transactions (wallet_id,user_id,transaction_type,direction,amount,reference_type,reference_id,description,status) VALUES (?,?,'user_topup','credit',?,'razorpay_payment',?,?,'completed')",[wallet.id,req.user.id,amount,paymentId,`Wallet top-up via Razorpay (${paymentId})`]);
    await connection.commit();
    return res.json({success:true,message:`₹${amount.toFixed(2)} added to your wallet`,data:{credited:amount}});
  } catch(e) { await connection.rollback(); console.error('Razorpay verification failed',e.response?.data||e.message); return res.status(500).json({success:false,message:'Unable to verify and credit payment'}); }
  finally { connection.release(); }
};
