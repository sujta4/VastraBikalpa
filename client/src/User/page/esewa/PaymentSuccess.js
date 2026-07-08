import React, { useEffect, useContext } from "react";
import ProductContext from "../../../context/productContext/ProductContext";
import { useNavigate } from "react-router-dom";
import Success from "./Success";

const PaymentSuccess = () => {
  const { verifyEsewaPayment, cancelPendingOrder } = useContext(ProductContext);
  const navigate = useNavigate();

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const encodedData = urlParams.get("data");

    if (!encodedData) {
      navigate("/esewa_payment_failed");
      return;
    }

    let orderId = null;
    try {
      const decoded = JSON.parse(atob(encodedData));
      orderId = decoded.transaction_uuid;
    } catch (e) {
      navigate("/esewa_payment_failed");
      return;
    }

    if (!orderId) {
      navigate("/esewa_payment_failed");
      return;
    }

    verifyEsewaPayment(orderId)
      .then((res) => {
        if (res?.success) {
          localStorage.removeItem("cartData");
        } else {
          cancelPendingOrder(orderId).finally(() => {
            navigate("/esewa_payment_failed");
          });
        }
      })
      .catch(() => {
        navigate("/esewa_payment_failed");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <Success />
    </div>
  );
};

export default PaymentSuccess;
