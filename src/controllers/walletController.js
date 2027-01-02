const db = require('../config/database');
const { ensureWallets, getMessageCost } = require('../services/walletService');
const isAdmin = async (req) => {
  const [[row]] = await db.query('SELECT is_admin FROM users WHERE id=?', [req.user.id]);
  return row && Number(row.is_admin) === 1;
};

exports.summary = async (req,res) => {
  try {
    const userId = Number(req.user.id);
    const connection = await db.getConnection();
    try {
      await ensureWallets(connection,userId);
      const [[wallet]] = await connection.query("SELECT balance FROM wallet_accounts WHERE owner_type='user' AND owner_id=?",[userId]);
      const [[admin]] = await connection.query("SELECT balance FROM wallet_accounts WHERE owner_type='admin' AND owner_id=0");
      res.json({success:true,data:{balance:Number(wallet?.balance||0),messageCostCredits:await getMessageCost(connection),adminBalance:await isAdmin(req)?Number(admin?.balance||0):undefined}});
    } finally { connection.release(); }
  } catch(e) { console.error('Wallet summary failed',e); res.status(500).json({success:false,message:'Unable to load wallet'}); }
};

exports.transactions = async (req,res) => {
  try {
    const admin = await isAdmin(req);
    const userId = admin && req.query.userId ? Number(req.query.userId) : Number(req.user.id);
    if (!Number.isSafeInteger(userId) || userId < 1) return res.status(400).json({success:false,message:'Invalid user'});
    let rows;
    if (admin && !req.query.userId) {
      const [adminRows] = await db.query(`SELECT wt.id, wt.transaction_type AS type, wt.direction, wt.amount, wt.reference_type AS referenceType, wt.reference_id AS referenceId, wt.description, wt.status, wt.created_at AS createdAt FROM wallet_transactions wt JOIN wallet_accounts wa ON wa.id=wt.wallet_id WHERE wa.owner_type='admin' AND wa.owner_id=0 ORDER BY wt.id DESC LIMIT 200`);
      rows = adminRows;
    } else {
      const [userRows] = await db.query(`SELECT id, transaction_type AS type, direction, amount, reference_type AS referenceType, reference_id AS referenceId, description, status, created_at AS createdAt FROM wallet_transactions WHERE user_id=? AND wallet_id IN (SELECT id FROM wallet_accounts WHERE owner_type='user' AND owner_id=?) ORDER BY id DESC LIMIT 200`,[userId,userId]);
      rows = userRows;
    }
    res.json({success:true,data:rows});
  } catch(e) { console.error('Wallet transactions failed',e); res.status(500).json({success:false,message:'Unable to load wallet transactions'}); }
};

exports.adminOverview = async (req,res) => {
  try {
    if (!await isAdmin(req)) return res.status(403).json({success:false,message:'Administrator access required'});
    const connection = await db.getConnection();
    try {
      await connection.query("INSERT IGNORE INTO wallet_accounts (owner_type,owner_id,balance) VALUES ('admin',0,0.00)");
      const [[admin]] = await connection.query("SELECT balance FROM wallet_accounts WHERE owner_type='admin' AND owner_id=0");
      const [users] = await connection.query(`SELECT u.id,u.name,u.email,COALESCE(w.balance,u.credits,0) AS balance FROM users u LEFT JOIN wallet_accounts w ON w.owner_type='user' AND w.owner_id=u.id ORDER BY u.id DESC`);
      const messageCostCredits = await getMessageCost(connection);
      res.json({success:true,data:{adminBalance:Number(admin.balance),messageCostCredits,users:users.map(u=>({...u,id:Number(u.id),balance:Number(u.balance)}))}});
    } finally { connection.release(); }
  } catch(e) { console.error('Wallet admin overview failed',e); res.status(500).json({success:false,message:'Unable to load wallet administration'}); }
};

exports.fundAdmin = async (req,res) => {
  const amount = Number(req.body?.amount); const note = String(req.body?.description||'Admin wallet funding').slice(0,250);
  if (!await isAdmin(req)) return res.status(403).json({success:false,message:'Administrator access required'});
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) return res.status(400).json({success:false,message:'Enter a valid funding amount'});
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query("INSERT IGNORE INTO wallet_accounts (owner_type,owner_id,balance) VALUES ('admin',0,0.00)");
    const [[wallet]] = await connection.query("SELECT id FROM wallet_accounts WHERE owner_type='admin' AND owner_id=0 FOR UPDATE");
    await connection.query('UPDATE wallet_accounts SET balance=balance+? WHERE id=?',[amount,wallet.id]);
    await connection.query("INSERT INTO wallet_transactions (wallet_id,user_id,transaction_type,direction,amount,description,status) VALUES (?,NULL,'admin_funding','credit',?,?, 'completed')",[wallet.id,amount,note]);
    await connection.commit(); res.json({success:true,message:'Admin wallet funded'});
  } catch(e) { await connection.rollback(); console.error('Admin wallet funding failed',e); res.status(500).json({success:false,message:'Unable to fund admin wallet'}); }
  finally { connection.release(); }
};

exports.allocate = async (req,res) => {
  if (!await isAdmin(req)) return res.status(403).json({success:false,message:'Administrator access required'});
  const userId=Number(req.body?.userId), amount=Number(req.body?.amount), note=String(req.body?.description||'Credits allocated by administrator').slice(0,250);
  if (!Number.isSafeInteger(userId)||userId<1||!Number.isFinite(amount)||amount<=0||amount>10000000) return res.status(400).json({success:false,message:'Valid user and amount are required'});
  const connection=await db.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query("INSERT IGNORE INTO wallet_accounts (owner_type,owner_id,balance) VALUES ('admin',0,0.00)");
    await ensureWallets(connection,userId);
    const [[user]] = await connection.query("SELECT id FROM users WHERE id=?",[userId]);
    if (!user) throw new Error('User not found');
    const [[userWallet]] = await connection.query("SELECT id FROM wallet_accounts WHERE owner_type='user' AND owner_id=? FOR UPDATE",[userId]);
    await connection.query('UPDATE wallet_accounts SET balance=balance+? WHERE id=?',[amount,userWallet.id]);
    await connection.query('UPDATE users SET credits=COALESCE(credits,0)+? WHERE id=?',[amount,userId]);
    await connection.query("INSERT INTO wallet_transactions (wallet_id,user_id,transaction_type,direction,amount,reference_type,reference_id,description,status) VALUES (?,?,'credit_allocation','credit',?,'admin','0',?, 'completed')",[userWallet.id,userId,amount,note]);
    await connection.commit(); res.json({success:true,message:'Credits allocated successfully'});
  } catch(e) { await connection.rollback(); res.status(400).json({success:false,message:e.message||'Unable to allocate credits'}); }
  finally { connection.release(); }
};


exports.updateMessageCost = async (req,res) => {
  try {
    if (!await isAdmin(req)) return res.status(403).json({success:false,message:'Administrator access required'});
    const cost = Number(req.body?.messageCostCredits);
    if (!Number.isFinite(cost) || cost <= 0 || cost > 100000) return res.status(400).json({success:false,message:'Message cost must be greater than zero'});
    await db.query("INSERT INTO wallet_settings (setting_key,setting_value) VALUES ('message_cost_credits',?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)", [String(cost)]);
    return res.json({success:true,message:'Message cost updated',data:{messageCostCredits:cost}});
  } catch (e) { console.error('Message cost update failed',e); return res.status(500).json({success:false,message:'Unable to update message cost'}); }
};
