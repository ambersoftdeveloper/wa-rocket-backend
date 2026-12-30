const express = require("express");
const { authenticate } = require("../middleware/authMiddleware");
const controller = require("../controllers/audienceController");

const router = express.Router();

function receiveCsv(req, res, next) {
  const contentType = req.headers["content-type"] || "";
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (!contentType.toLowerCase().startsWith("multipart/form-data") || !boundaryMatch) {
    return res.status(400).json({ success: false, message: "Upload must use multipart/form-data with a CSV file" });
  }
  const boundary = Buffer.from(`--${boundaryMatch[1] || boundaryMatch[2]}`);
  const chunks = [];
  let total = 0;
  req.on("data", chunk => {
    total += chunk.length;
    if (total > 10 * 1024 * 1024) {
      res.status(413).json({ success: false, message: "CSV file must be 10 MB or smaller" });
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on("end", () => {
    if (res.headersSent) return;
    const body = Buffer.concat(chunks);
    let cursor = 0;
    while (cursor < body.length) {
      const start = body.indexOf(boundary, cursor);
      if (start < 0) break;
      let partStart = start + boundary.length;
      if (body.slice(partStart, partStart + 2).toString() === "--") break;
      if (body.slice(partStart, partStart + 2).toString() === "\r\n") partStart += 2;
      const headerEnd = body.indexOf(Buffer.from("\r\n\r\n"), partStart);
      if (headerEnd < 0) break;
      const headers = body.slice(partStart, headerEnd).toString("utf8");
      const nextBoundary = body.indexOf(boundary, headerEnd + 4);
      if (nextBoundary < 0) break;
      let contentEnd = nextBoundary;
      if (body.slice(contentEnd - 2, contentEnd).toString() === "\r\n") contentEnd -= 2;
      if (/name="file"/i.test(headers) && /filename="/i.test(headers)) {
        const filename = (headers.match(/filename="([^"]*)"/i) || [])[1] || "";
        if (!filename.toLowerCase().endsWith(".csv")) return res.status(400).json({ success: false, message: "Only CSV files are allowed" });
        req.file = { originalname: filename, buffer: body.slice(headerEnd + 4, contentEnd) };
        return next();
      }
      cursor = nextBoundary;
    }
    return res.status(400).json({ success: false, message: "Please select a CSV file in the file field" });
  });
  req.on("error", () => {
    if (!res.headersSent) res.status(400).json({ success: false, message: "Unable to read uploaded file" });
  });
}

router.use(authenticate);
router.get("/", controller.listAudiences);
router.post("/", controller.createAudience);
router.put("/:id", controller.updateAudience);
router.delete("/:id", controller.deleteAudience);
router.get("/:id/contacts", controller.listContacts);
router.post("/:id/contacts", controller.createContact);
router.put("/:id/contacts/:contactId", controller.updateContact);
router.delete("/:id/contacts/:contactId", controller.deleteContact);
router.post("/:id/contacts/import", receiveCsv, controller.importContactsCsv);
router.post("/:id/mark-sent", controller.markAudienceSent);

module.exports = router;
