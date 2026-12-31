
const db = require("../config/database");

function parseCsv(buffer) {
  const input = buffer.toString("utf8").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], field = "", quoted = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];

    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"' && field.length === 0) {
      quoted = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i += 1;
      row.push(field.trim());
      field = "";
      if (row.some(value => value !== "")) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some(value => value !== "")) rows.push(row);
  if (!rows.length) return [];

  const headers = rows.shift().map(value => value.trim().toLowerCase());

  return rows.map(values =>
    Object.fromEntries(
      headers.map((header, index) => [header, values[index] ?? ""])
    )
  );
}

const userId = (req) => Number(req.user?.id);
const validId = (value) =>
  /^\d+$/.test(String(value || "")) && Number(value) > 0;

const phoneValue = (value) =>
  String(value || "").replace(/[\s().-]/g, "");

const validPhone = (value) =>
  /^\+?\d{8,15}$/.test(phoneValue(value));

const normalizeContact = (row) => ({
  name: String(row.name ?? row.Name ?? "").trim(),
  phone: phoneValue(row.phone ?? row.Phone ?? ""),
});

async function findAudience(id, ownerId, connection = db) {
  const [rows] = await connection.query(
    "SELECT id, user_id FROM audiences WHERE id = ? AND user_id = ? LIMIT 1",
    [id, ownerId]
  );

  return rows[0] || null;
}

// List audiences
exports.listAudiences = async (req, res) => {
  try {
    const ownerId = userId(req);

    const [rows] = await db.query(
      `SELECT a.id, a.name, a.created_at AS createdAt,
              a.last_sent_at AS lastSentAt,
              COUNT(c.id) AS contactCount
       FROM audiences a
       LEFT JOIN audience_contacts c ON c.audience_id = a.id
       WHERE a.user_id = ?
       GROUP BY a.id, a.name, a.created_at, a.last_sent_at
       ORDER BY a.id DESC`,
      [ownerId]
    );

    res.json({
      success: true,
      data: rows.map(row => ({
        ...row,
        id: Number(row.id),
        contactCount: Number(row.contactCount),
        numberOfContacts: Number(row.contactCount),
      }))
    });
  } catch (error) {
    console.error("List audiences failed:", error);
    res.status(500).json({
      success: false,
      message: "Unable to load audiences"
    });
  }
};

// Create audience
exports.createAudience = async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim();

    if (!name || name.length > 150) {
      return res.status(400).json({
        success: false,
        message: "Audience name is required (maximum 150 characters)"
      });
    }

    const [result] = await db.query(
      "INSERT INTO audiences (user_id, name) VALUES (?, ?)",
      [userId(req), name]
    );

    res.status(201).json({
      success: true,
      message: "Audience created",
      data: { id: Number(result.insertId), name }
    });
  } catch (error) {
    console.error("Create audience failed:", error);
    res.status(500).json({
      success: false,
      message: "Unable to create audience"
    });
  }
};

// Update audience
exports.updateAudience = async (req, res) => {
  try {
    const { id } = req.params;
    const name = String(req.body?.name || "").trim();

    if (!validId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid audience ID"
      });
    }

    if (!name || name.length > 150) {
      return res.status(400).json({
        success: false,
        message: "Audience name is required (maximum 150 characters)"
      });
    }

    const [result] = await db.query(
      "UPDATE audiences SET name = ? WHERE id = ? AND user_id = ?",
      [name, id, userId(req)]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        message: "Audience not found"
      });
    }

    res.json({ success: true, message: "Audience updated" });
  } catch (error) {
    console.error("Update audience failed:", error);
    res.status(500).json({
      success: false,
      message: "Unable to update audience"
    });
  }
};

// Delete audience
exports.deleteAudience = async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid audience ID"
      });
    }

    const [result] = await db.query(
      "DELETE FROM audiences WHERE id = ? AND user_id = ?",
      [req.params.id, userId(req)]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        message: "Audience not found"
      });
    }

    res.json({
      success: true,
      message: "Audience and its contacts deleted"
    });
  } catch (error) {
    console.error("Delete audience failed:", error);
    res.status(500).json({
      success: false,
      message: "Unable to delete audience"
    });
  }
};

// List contacts
exports.listContacts = async (req, res) => {
  try {
    const { id } = req.params;

    if (!validId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid audience ID"
      });
    }

    if (!await findAudience(id, userId(req))) {
      return res.status(404).json({
        success: false,
        message: "Audience not found"
      });
    }

    const q = String(req.query.search || "").trim();
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      10000,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 10000)
    );

    const where = q ? "AND (name LIKE ? OR phone LIKE ?)" : "";
    const params = q ? [id, `%${q}%`, `%${q}%`] : [id];

    const [[count]] = await db.query(
      `SELECT COUNT(*) AS total
       FROM audience_contacts
       WHERE audience_id = ? ${where}`,
      params
    );

    const [rows] = await db.query(
      `SELECT id, name, phone,
              audience_id AS audienceId,
              created_at AS createdAt,
              consent_status AS consentStatus,
              whatsapp_status AS whatsappStatus,
              whatsapp_verified_at AS whatsappVerifiedAt,
              whatsapp_last_checked_at AS whatsappLastCheckedAt,
              whatsapp_last_message_at AS whatsappLastMessageAt,
              whatsapp_last_error_code AS whatsappLastErrorCode
       FROM audience_contacts
       WHERE audience_id = ? ${where}
       ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit]
    );

    res.json({
      success: true,
      data: rows.map(row => ({
        ...row,
        id: Number(row.id),
        audienceId: Number(row.audienceId)
      })),
      meta: {
        page,
        limit,
        total: Number(count.total),
        pages: Math.ceil(Number(count.total) / limit)
      }
    });
  } catch (error) {
    console.error("List contacts failed:", error);
    res.status(500).json({
      success: false,
      message: "Unable to load contacts"
    });
  }
};

// Create contact
// Saves locally in TiDB.
// Meta does not provide general per-contact approval.
exports.createContact = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, phone } = normalizeContact(req.body || {});

    if (!validId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid audience ID"
      });
    }

    if (!name || name.length > 150 || !validPhone(phone)) {
      return res.status(400).json({
        success: false,
        message: "A name (maximum 150 characters) and valid phone number with country code are required"
      });
    }

    if (!await findAudience(id, userId(req))) {
      return res.status(404).json({
        success: false,
        message: "Audience not found"
      });
    }

    // Internal consent status, not Meta approval.
    const consentStatus =
      req.body?.consent === true ? "approved" : "pending";

    const [result] = await db.query(
      `INSERT INTO audience_contacts
       (audience_id, name, phone, consent_status)
       VALUES (?, ?, ?, ?)`,
      [id, name, phone, consentStatus]
    );

    res.status(201).json({
      success: true,
      message: "Contact added. Consent status saved locally.",
      data: {
        id: Number(result.insertId),
        name,
        phone,
        consentStatus
      }
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "This phone number already exists in the audience"
      });
    }

    console.error("Create contact failed:", error);

    res.status(500).json({
      success: false,
      message: "Unable to add contact"
    });
  }
};

// Update contact
exports.updateContact = async (req, res) => {
  try {
    const { id, contactId } = req.params;
    const { name, phone } = normalizeContact(req.body || {});

    if (!validId(id) || !validId(contactId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid ID"
      });
    }

    if (!name || name.length > 150 || !validPhone(phone)) {
      return res.status(400).json({
        success: false,
        message: "A valid name and phone number are required"
      });
    }

    if (!await findAudience(id, userId(req))) {
      return res.status(404).json({
        success: false,
        message: "Audience not found"
      });
    }

    const [[existingContact]] = await db.query(
      "SELECT phone FROM audience_contacts WHERE id = ? AND audience_id = ? LIMIT 1",
      [contactId, id]
    );

    if (!existingContact) {
      return res.status(404).json({
        success: false,
        message: "Contact not found"
      });
    }

    const phoneChanged = phone !== existingContact.phone;
    const consentStatus =
      req.body?.consent === true ? "approved" : "pending";

    const [result] = await db.query(
      `UPDATE audience_contacts
       SET name = ?, phone = ?, consent_status = ?,
           whatsapp_status = IF(?, 'unknown', whatsapp_status),
           whatsapp_verified_at = IF(?, NULL, whatsapp_verified_at),
           whatsapp_last_checked_at = IF(?, NULL, whatsapp_last_checked_at),
           whatsapp_last_message_at = IF(?, NULL, whatsapp_last_message_at),
           whatsapp_last_error_code = IF(?, NULL, whatsapp_last_error_code)
       WHERE id = ? AND audience_id = ?`,
      [
        name, phone, consentStatus,
        phoneChanged, phoneChanged, phoneChanged, phoneChanged, phoneChanged,
        contactId, id
      ]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        message: "Contact not found"
      });
    }

    res.json({
      success: true,
      message: "Contact updated"
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "This phone number already exists in the audience"
      });
    }

    console.error("Update contact failed:", error);

    res.status(500).json({
      success: false,
      message: "Unable to update contact"
    });
  }
};

// Delete contact
exports.deleteContact = async (req, res) => {
  try {
    const { id, contactId } = req.params;

    if (!validId(id) || !validId(contactId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid ID"
      });
    }

    if (!await findAudience(id, userId(req))) {
      return res.status(404).json({
        success: false,
        message: "Audience not found"
      });
    }

    const [result] = await db.query(
      "DELETE FROM audience_contacts WHERE id = ? AND audience_id = ?",
      [contactId, id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        message: "Contact not found"
      });
    }

    res.json({
      success: true,
      message: "Contact deleted"
    });
  } catch (error) {
    console.error("Delete contact failed:", error);

    res.status(500).json({
      success: false,
      message: "Unable to delete contact"
    });
  }
};

// Import contacts CSV
exports.importContactsCsv = async (req, res) => {
  const connection = await db.getConnection();

  try {
    const { id } = req.params;

    if (!validId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid audience ID"
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please upload a CSV file"
      });
    }

    if (!await findAudience(id, userId(req), connection)) {
      return res.status(404).json({
        success: false,
        message: "Audience not found"
      });
    }

    let records;

    try {
      records = parseCsv(req.file.buffer);
    } catch {
      return res.status(400).json({
        success: false,
        message: "Invalid CSV format. Please check the file and try again."
      });
    }

    if (!records.length) {
      return res.status(400).json({
        success: false,
        message: "CSV has no contact rows"
      });
    }

    const headers = Object.keys(records[0] || {});

    if (!headers.includes("name") || !headers.includes("phone")) {
      return res.status(400).json({
        success: false,
        message: "CSV must contain Name and phone columns"
      });
    }

    if (records.length > 10000) {
      return res.status(400).json({
        success: false,
        message: "A maximum of 10,000 contacts can be imported at once"
      });
    }

    const valid = [];
    const invalidRows = [];

    records.forEach((record, index) => {
      const contact = normalizeContact(record);

      if (
        !contact.name ||
        contact.name.length > 150 ||
        !validPhone(contact.phone)
      ) {
        invalidRows.push(index + 2);
      } else {
        valid.push({
          ...contact,
          consent: String(record.consent || "").toLowerCase() === "yes"
        });
      }
    });

    if (!valid.length) {
      return res.status(400).json({
        success: false,
        message: "No valid contacts found",
        data: { invalidRows }
      });
    }

    await connection.beginTransaction();

    let imported = 0;
    let duplicates = 0;

    for (const contact of valid) {
      const consentStatus = contact.consent ? "approved" : "pending";

      const [result] = await connection.query(
        `INSERT IGNORE INTO audience_contacts
         (audience_id, name, phone, consent_status)
         VALUES (?, ?, ?, ?)`,
        [id, contact.name, contact.phone, consentStatus]
      );

      if (result.affectedRows) {
        imported += 1;
      } else {
        duplicates += 1;
      }
    }

    await connection.commit();

    res.status(200).json({
      success: true,
      message: "CSV import completed",
      data: {
        imported,
        duplicates,
        invalid: invalidRows.length,
        invalidRows
      }
    });
  } catch (error) {
    await connection.rollback();

    console.error("CSV import failed:", error);

    res.status(500).json({
      success: false,
      message: "Unable to import contacts"
    });
  } finally {
    connection.release();
  }
};

// Update audience last sent time
exports.markAudienceSent = async (req, res) => {
  try {
    const { id } = req.params;

    if (!validId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid audience ID"
      });
    }

    const [result] = await db.query(
      `UPDATE audiences
       SET last_sent_at = CURRENT_TIMESTAMP
       WHERE id = ? AND user_id = ?`,
      [id, userId(req)]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        message: "Audience not found"
      });
    }

    res.json({
      success: true,
      message: "Last sent time updated"
    });
  } catch (error) {
    console.error("Update last sent failed:", error);

    res.status(500).json({
      success: false,
      message: "Unable to update last sent time"
    });
  }
};
