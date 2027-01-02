const express = require('express');
const { authenticate } = require('../middleware/authMiddleware');
const controller = require('../controllers/paymentController');
const router = express.Router();
router.use(authenticate);
router.post('/razorpay/order', controller.createTopupOrder);
router.post('/razorpay/verify', controller.verifyTopup);
module.exports = router;
