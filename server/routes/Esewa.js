const route = require("express").Router();
const crypto = require("crypto");
const axios = require("axios");
require("dotenv").config();
const Order = require("../models/Order");
const Blogs = require("../models/Blogs");
const fetchUser = require("../middleware/fetchuser");

const DELIVERY_CHARGE = 100;
const SIGNED_FIELD_NAMES = "total_amount,transaction_uuid,product_code";

function signEsewaMessage(message) {
  return crypto
    .createHmac("sha256", process.env.ESEWA_SECRET_KEY)
    .update(message)
    .digest("base64");
}

// Start a payment: server computes the amount from the order (never trusts the client)
// and signs it, so the eSewa secret key never leaves the server.
// POST http://localhost:8000/api/esewa/initiate/:orderId
route.post("/initiate/:orderId", fetchUser, async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ error: "Order not found" });
    if (String(order.userId) !== String(req.user.id)) {
      return res.status(403).json({ error: "Not authorized for this order" });
    }
    if (order.billing) {
      return res.status(400).json({ error: "Order is already paid" });
    }

    const productCode = process.env.ESEWA_MERCHANT_CODE;
    const totalAmount = order.totalPrice;
    const amount = totalAmount - DELIVERY_CHARGE;
    const transactionUuid = order._id.toString();

    const message = `total_amount=${totalAmount},transaction_uuid=${transactionUuid},product_code=${productCode}`;
    const signature = signEsewaMessage(message);

    res.json({
      esewaPaymentUrl: process.env.ESEWA_PAYMENT_URL,
      params: {
        amount,
        tax_amount: 0,
        total_amount: totalAmount,
        transaction_uuid: transactionUuid,
        product_code: productCode,
        product_service_charge: 0,
        product_delivery_charge: DELIVERY_CHARGE,
        success_url: `${process.env.CLIENT_URL}/esewa_payment_success`,
        failure_url: `${process.env.CLIENT_URL}/esewa_payment_failed?oid=${transactionUuid}`,
        signed_field_names: SIGNED_FIELD_NAMES,
        signature,
      },
    });
  } catch (e) {
    res.status(500).json({ error: "Internal Server Error " + e.message });
  }
});

// Confirm a payment with eSewa's transaction status API (source of truth - never
// trust the redirect query params alone, they can be replayed/tampered by the client).
// GET http://localhost:8000/api/esewa/verify/:orderId
route.get("/verify/:orderId", fetchUser, async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ error: "Order not found" });
    if (String(order.userId) !== String(req.user.id)) {
      return res.status(403).json({ error: "Not authorized for this order" });
    }

    if (order.billing) {
      return res.json({ success: true, order });
    }

    const productCode = process.env.ESEWA_MERCHANT_CODE;
    const totalAmount = order.totalPrice;
    const transactionUuid = order._id.toString();

    const statusResponse = await axios.get(process.env.ESEWA_STATUS_URL, {
      params: {
        product_code: productCode,
        total_amount: totalAmount,
        transaction_uuid: transactionUuid,
      },
    });

    const { status, ref_id } = statusResponse.data;
    if (status !== "COMPLETE") {
      return res.status(400).json({ success: false, status });
    }

    order.billing = true;
    order.billingRef = ref_id;
    await order.save();

    for (const product of order.products) {
      const blog = await Blogs.findById(product.productId);
      if (blog) {
        await Blogs.updateOne(
          { _id: product.productId },
          { $set: { maxQuantity: Math.max(blog.maxQuantity - product.quantity, 0) } }
        );
      }
    }

    res.json({ success: true, order });
  } catch (e) {
    res.status(500).json({ error: "Internal Server Error " + e.message });
  }
});

// Cancel a pending, unpaid order (e.g. user backed out on eSewa's page).
// No stock is restored here because stock is only ever decremented after a verified payment.
// DELETE http://localhost:8000/api/esewa/cancel/:orderId
route.delete("/cancel/:orderId", fetchUser, async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ error: "Order not found" });
    if (String(order.userId) !== String(req.user.id)) {
      return res.status(403).json({ error: "Not authorized for this order" });
    }
    if (order.billing) {
      return res.status(400).json({ error: "Cannot cancel a paid order" });
    }

    await Order.findByIdAndDelete(order._id);
    res.json({ success: "Order cancelled" });
  } catch (e) {
    res.status(500).json({ error: "Internal Server Error " + e.message });
  }
});

module.exports = route;
