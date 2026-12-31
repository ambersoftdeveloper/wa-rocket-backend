const db = require('../config/database');
const whatsapp = require('../services/whatsappEmbeddedSignupService');

const validId = value => /^\d+$/.test(String(value || '')) && Number(value) > 0;
const owner = req => Number(req.user.id);

async function ownedCampaign(id, userId) {
  const [rows] = await db.query('SELECT * FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1', [id, userId]);
  return rows[0] || null;
}
async function validateRelations(userId, audienceId, accountId) {
  const [[audience]] = await db.query('SELECT id FROM audiences WHERE id = ? AND user_id = ?', [audienceId, userId]);
  const [[account]] = await db.query("SELECT id FROM whatsapp_accounts WHERE id = ? AND user_id = ? AND status = 'connected'", [accountId, userId]);
  return Boolean(audience && account);
}

exports.list = async (req, res) => {
  try {
    const q = String(req.query.search || '').trim();
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
    const where = q ? 'AND (c.name LIKE ? OR a.name LIKE ? OR c.status LIKE ?)' : '';
    const params = q ? [owner(req), `%${q}%`, `%${q}%`, `%${q}%`] : [owner(req)];
    const [[count]] = await db.query(
      `SELECT COUNT(*) total FROM campaigns c JOIN audiences a ON a.id=c.audience_id WHERE c.user_id=? ${where}`, params);
    const [rows] = await db.query(
      `SELECT c.id,c.name,c.audience_id AS audienceId,a.name AS audienceName,
        c.whatsapp_account_id AS accountId,c.template_name AS templateName,
        c.template_language AS templateLanguage,c.body_parameters AS bodyParameters,c.status,c.total_recipients AS totalRecipients,
        c.sent_count AS sentCount,c.failed_count AS failedCount,c.created_at AS createdAt,c.sent_at AS sentAt,c.scheduled_at AS scheduledAt
       FROM campaigns c JOIN audiences a ON a.id=c.audience_id
       WHERE c.user_id=? ${where} ORDER BY c.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, (page-1)*limit]);
    res.json({ success:true, data:rows.map(r=>({...r,id:Number(r.id),audienceId:Number(r.audienceId),accountId:Number(r.accountId)})),
      meta:{page,limit,total:Number(count.total),pages:Math.ceil(Number(count.total)/limit)} });
  } catch (e) { console.error('Campaign list failed',e); res.status(500).json({success:false,message:'Unable to load campaigns'}); }
};

exports.create = async (req,res) => {
  try {
    const { name,audienceId,accountId,templateName,templateLanguage='en',bodyParameters=[] } = req.body || {};
    if (!String(name||'').trim() || String(name).length>180 || !validId(audienceId) || !validId(accountId) || !String(templateName||'').trim()) {
      return res.status(400).json({success:false,message:'Campaign name, audience, WhatsApp sender and approved template are required'});
    }
    if (!Array.isArray(bodyParameters) || bodyParameters.length>20) return res.status(400).json({success:false,message:'Invalid template parameters'});
    if (!await validateRelations(owner(req),audienceId,accountId)) return res.status(400).json({success:false,message:'Select an audience and connected WhatsApp sender belonging to your account'});
    const [result] = await db.query(
      `INSERT INTO campaigns (user_id,audience_id,whatsapp_account_id,name,template_name,template_language,body_parameters)
       VALUES (?,?,?,?,?,?,?)`,
      [owner(req),audienceId,accountId,String(name).trim(),String(templateName).trim(),templateLanguage,JSON.stringify(bodyParameters)]);
    res.status(201).json({success:true,message:'Campaign created',data:{id:Number(result.insertId)}});
  } catch(e) { console.error('Campaign create failed',e); res.status(500).json({success:false,message:'Unable to create campaign'}); }
};

exports.update = async (req,res) => {
  try {
    const campaign = await ownedCampaign(req.params.id,owner(req));
    if (!campaign) return res.status(404).json({success:false,message:'Campaign not found'});
    if (!['draft','failed'].includes(campaign.status)) return res.status(409).json({success:false,message:'Only draft or failed campaigns can be edited'});
    const {name,audienceId,accountId,templateName,templateLanguage='en',bodyParameters=[]}=req.body||{};
    if (!String(name||'').trim() || !validId(audienceId) || !validId(accountId) || !String(templateName||'').trim()) return res.status(400).json({success:false,message:'All campaign fields are required'});
    if (!await validateRelations(owner(req),audienceId,accountId)) return res.status(400).json({success:false,message:'Invalid audience or WhatsApp sender'});
    await db.query(`UPDATE campaigns SET name=?,audience_id=?,whatsapp_account_id=?,template_name=?,template_language=?,body_parameters=?,status='draft',sent_count=0,failed_count=0,total_recipients=0,sent_at=NULL WHERE id=? AND user_id=?`,
      [String(name).trim(),audienceId,accountId,String(templateName).trim(),templateLanguage,JSON.stringify(bodyParameters),req.params.id,owner(req)]);
    res.json({success:true,message:'Campaign updated'});
  } catch(e) { console.error('Campaign update failed',e); res.status(500).json({success:false,message:'Unable to update campaign'}); }
};

exports.remove = async (req,res) => {
  try {
    const [result]=await db.query("DELETE FROM campaigns WHERE id=? AND user_id=? AND status <> 'sending'",[req.params.id,owner(req)]);
    if (!result.affectedRows) return res.status(404).json({success:false,message:'Campaign not found or currently sending'});
    res.json({success:true,message:'Campaign deleted'});
  } catch(e) { console.error('Campaign delete failed',e); res.status(500).json({success:false,message:'Unable to delete campaign'}); }
};

exports.send = async (req,res) => {
  const userId=owner(req);
  const campaign=await ownedCampaign(req.params.id,userId);
  if (!campaign) return res.status(404).json({success:false,message:'Campaign not found'});
  if (!(req.worker === true ? campaign.status === 'scheduled' : ['draft','failed','partial'].includes(campaign.status))) return res.status(409).json({success:false,message:`Campaign cannot be sent while status is ${campaign.status}`});
  const [[audience]]=await db.query('SELECT id,last_sent_at FROM audiences WHERE id=? AND user_id=?',[campaign.audience_id,userId]);
  if (!audience) return res.status(404).json({success:false,message:'Audience not found'});
  const [[totalRow]] = await db.query('SELECT COUNT(*) AS total FROM audience_contacts WHERE audience_id=?',[campaign.audience_id]);
  if (!Number(totalRow.total)) return res.status(400).json({success:false,message:'This audience has no contacts'});
  const [[unapproved]]=await db.query("SELECT COUNT(*) total FROM audience_contacts WHERE audience_id=? AND consent_status <> 'approved'",[campaign.audience_id]);
  if (Number(unapproved.total)) return res.status(400).json({success:false,message:'All contacts require recorded opt-in before sending'});
  const [[prior]] = await db.query("SELECT COUNT(*) AS sent FROM campaign_messages WHERE campaign_id=? AND status='sent'",[campaign.id]);
  const [contacts]=await db.query(
    `SELECT ac.id,ac.name,ac.phone FROM audience_contacts ac
     WHERE ac.audience_id=? AND ac.consent_status='approved' AND NOT EXISTS (
       SELECT 1 FROM campaign_messages cm WHERE cm.campaign_id=? AND cm.contact_id=ac.id AND cm.status='sent'
     ) ORDER BY ac.id`,[campaign.audience_id,campaign.id]);
  let parameters=[];
  try { parameters=typeof campaign.body_parameters==='string'?JSON.parse(campaign.body_parameters||'[]'):(campaign.body_parameters||[]); } catch { parameters=[]; }
  const [claim]=await db.query(
    "UPDATE campaigns SET status='sending',total_recipients=?,sent_count=?,failed_count=0 WHERE id=? AND user_id=? AND status=? AND (status <> 'scheduled' OR scheduled_at <= UTC_TIMESTAMP())",
    [Number(totalRow.total),Number(prior.sent),campaign.id,userId,campaign.status]
  );
  if (!claim.affectedRows) return res.status(409).json({success:false,message:'Campaign is already being sent or has already been sent'});
  await db.query("DELETE FROM campaign_messages WHERE campaign_id=? AND status='failed'",[campaign.id]);
  let sent=Number(prior.sent),failed=0;
  for (const contact of contacts) {
    let reserved=false;
    try {
      const [debit]=await db.query("UPDATE users SET credits=credits-1 WHERE id=? AND credits>=1",[userId]);
      if (!debit.affectedRows) throw new Error('Insufficient credits');
      reserved=true;
      const response=await whatsapp.sendTemplate({
        userId, accountId:campaign.whatsapp_account_id, to:String(contact.phone).replace(/^\+/,''),
        templateName:campaign.template_name,language:campaign.template_language,bodyParameters:parameters
      });
      const messageId=response?.messages?.[0]?.id || null;
      await db.query("INSERT INTO campaign_messages (campaign_id,contact_id,recipient_phone,status,meta_message_id) VALUES (?,?,?,'sent',?)",
        [campaign.id,contact.id,contact.phone,messageId]);
      sent++;
    } catch(error) {
      // Refund only a definite Meta HTTP rejection; network timeouts may have been accepted.
      if (reserved && error.response?.status >= 400 && error.response?.status < 500) {
        await db.query("UPDATE users SET credits=credits+1 WHERE id=?",[userId]);
      }
      const reason=error.response?.data?.error?.message || error.message || 'Meta send failed';
      await db.query("INSERT INTO campaign_messages (campaign_id,contact_id,recipient_phone,status,error_message) VALUES (?,?,?,'failed',?)",
        [campaign.id,contact.id,contact.phone,String(reason).slice(0,2000)]);
      failed++;
    }
    if ((sent+failed)%25===0) await db.query('UPDATE campaigns SET sent_count=?,failed_count=? WHERE id=?',[sent,failed,campaign.id]);
  }
  const status=failed===0 && sent>0?'sent':sent>0?'partial':'failed';
  await db.query('UPDATE campaigns SET status=?,sent_count=?,failed_count=?,sent_at=? WHERE id=?',
    [status,sent,failed,sent?new Date():null,campaign.id]);
  if (sent>0) await db.query('UPDATE audiences SET last_sent_at=CURRENT_TIMESTAMP WHERE id=?',[campaign.audience_id]);
  res.json({success:true,message:'Campaign send process finished',data:{campaignId:Number(campaign.id),status,total:contacts.length,sent,failed}});
};

exports.schedule = async (req,res) => {
  try {
    const value = req.body?.scheduledAt;
    if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value))
      return res.status(400).json({success:false,message:'Provide an ISO UTC scheduledAt'});
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now())
      return res.status(400).json({success:false,message:'Choose a future time'});
    const [result]=await db.query("UPDATE campaigns SET status='scheduled',scheduled_at=? WHERE id=? AND user_id=? AND status IN ('draft','failed')",
      [date.toISOString().slice(0,19).replace('T',' '),req.params.id,owner(req)]);
    if (!result.affectedRows) return res.status(409).json({success:false,message:'Campaign cannot be scheduled'});
    res.json({success:true,message:'Campaign scheduled'});
  } catch(e) { console.error(e); res.status(500).json({success:false,message:'Unable to schedule campaign'}); }
};
