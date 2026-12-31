require('dotenv').config();
const db = require('../src/config/database');
const {send} = require('../src/controllers/campaignController');
async function main() {
  const [rows] = await db.query("SELECT id,user_id FROM campaigns WHERE status='scheduled' AND scheduled_at <= UTC_TIMESTAMP() ORDER BY scheduled_at LIMIT 100");
  for (const row of rows) {
    try {
      const res = {code:200, status(code){this.code=code;return this;}, json(body){console.log('campaign',row.id,this.code,body.message);return this;}};
      await send({params:{id:row.id},user:{id:row.user_id},worker:true},res);
      if (res.code >= 400 && res.code !== 409) await db.query("UPDATE campaigns SET status='failed' WHERE id=? AND status='scheduled'",[row.id]);
    } catch(e) { console.error('campaign',row.id,e.message); }
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.end());
