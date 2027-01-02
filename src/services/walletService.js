const db = require('../config/database');
const DEFAULT_MESSAGE_CREDITS = 1;

async function getMessageCost(connection = db) {
  const [rows] = await connection.query("SELECT setting_value FROM wallet_settings WHERE setting_key='message_cost_credits' LIMIT 1");
  const value = Number(rows[0]?.setting_value);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_MESSAGE_CREDITS;
}

async function ensureWallets(connection, userId) {
  await connection.execute("INSERT IGNORE INTO wallet_accounts (owner_type, owner_id, balance) VALUES ('user', ?, 0.00)", [userId]);
}

async function debitMessage(userId, reference, description) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const MESSAGE_RATE = await getMessageCost(connection);
    await ensureWallets(connection, userId);
    await connection.execute("INSERT IGNORE INTO wallet_accounts (owner_type, owner_id, balance) VALUES ('admin', 0, 0.00)");
    const [[wallet]] = await connection.execute("SELECT id, balance FROM wallet_accounts WHERE owner_type='user' AND owner_id=? FOR UPDATE", [userId]);
    const [[admin]] = await connection.execute("SELECT id, balance FROM wallet_accounts WHERE owner_type='admin' AND owner_id=0 FOR UPDATE");
    if (!wallet || Number(wallet.balance) < MESSAGE_RATE) throw new Error('Insufficient user credits. Please contact your administrator.');
    if (!admin || Number(admin.balance) < MESSAGE_RATE) throw new Error('Admin wallet has insufficient funds. Please contact the platform administrator.');
    await connection.execute('UPDATE wallet_accounts SET balance=balance-? WHERE id IN (?,?)', [MESSAGE_RATE, wallet.id, admin.id]);
    await connection.execute('UPDATE users SET credits=GREATEST(COALESCE(credits,0)-?,0) WHERE id=?', [MESSAGE_RATE, userId]);
    await connection.execute("INSERT INTO wallet_transactions (wallet_id, user_id, transaction_type, direction, amount, reference_type, reference_id, description, status) VALUES (?, ?, 'message_charge', 'debit', ?, 'message', ?, ?, 'completed'), (?, ?, 'message_charge', 'debit', ?, 'message', ?, ?, 'completed')", [wallet.id, userId, MESSAGE_RATE, String(reference), description || 'WhatsApp message charge', admin.id, userId, MESSAGE_RATE, String(reference), description || 'WhatsApp message charge']);
    await connection.commit();
    return { amount: MESSAGE_RATE };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

async function refundMessage(userId, reference, description) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await ensureWallets(connection, userId);
    const [[charge]] = await connection.execute("SELECT amount FROM wallet_transactions WHERE user_id=? AND reference_type='message' AND reference_id=? AND transaction_type='message_charge' ORDER BY id ASC LIMIT 1", [userId, String(reference)]);
    const MESSAGE_RATE = Number(charge?.amount || await getMessageCost(connection));
    const [[wallet]] = await connection.execute("SELECT id FROM wallet_accounts WHERE owner_type='user' AND owner_id=? FOR UPDATE", [userId]);
    const [[admin]] = await connection.execute("SELECT id FROM wallet_accounts WHERE owner_type='admin' AND owner_id=0 FOR UPDATE");
    const [[existing]] = await connection.execute("SELECT id FROM wallet_transactions WHERE user_id=? AND reference_type='message' AND reference_id=? AND transaction_type='message_refund' LIMIT 1", [userId, String(reference)]);
    if (existing) { await connection.commit(); return; }
    await connection.execute('UPDATE wallet_accounts SET balance=balance+? WHERE id IN (?,?)', [MESSAGE_RATE, wallet.id, admin.id]);
    await connection.execute('UPDATE users SET credits=COALESCE(credits,0)+? WHERE id=?', [MESSAGE_RATE, userId]);
    await connection.execute("INSERT INTO wallet_transactions (wallet_id, user_id, transaction_type, direction, amount, reference_type, reference_id, description, status) VALUES (?, ?, 'message_refund', 'credit', ?, 'message', ?, ?, 'completed'), (?, ?, 'message_refund', 'credit', ?, 'message', ?, ?, 'completed')", [wallet.id, userId, MESSAGE_RATE, String(reference), description || 'Refund for rejected WhatsApp message', admin.id, userId, MESSAGE_RATE, String(reference), description || 'Refund for rejected WhatsApp message']);
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

module.exports = { DEFAULT_MESSAGE_CREDITS, getMessageCost, ensureWallets, debitMessage, refundMessage };
