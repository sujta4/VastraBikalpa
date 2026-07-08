import React, { useState, useEffect } from "react";
import ProductContext from "./ProductContext";
import axios from "axios";
import { API_BASE_URL } from "../../redux/config";
import { useNavigate } from "react-router-dom";

const ProductState = (props) => {
  const [orderData, setOrderData] = useState(
    JSON.parse(localStorage.getItem("cartData")) || []
  );
  const [summaryData, setSummaryData] = useState([]);
  const [userAddress, setUserAddress] = useState({});
  const [render, setRender] = useState(false);
  const [checkoutPop, setCheckoutPop] = useState([]);
  const navigate = useNavigate();

  const [alluserAddress, setAllUserAddress] = useState([]);
  const [userOrderData, setUserOrderData] = useState([]);

  const combineObjects = (arr) => {
    const combined = {};
    arr.forEach((obj) => {
      const key = obj.productId + obj.userId + obj.pColor + obj.size;
      if (combined[key]) {
        combined[key].quantity += obj.quantity;
      } else {
        combined[key] = { ...obj };
      }
    });
    return Object.values(combined);
  };

  useEffect(() => {
    localStorage.setItem("cartData", JSON.stringify(orderData));
  }, [orderData]);

  const handleSetOrderData = (data) => {
    const combinedData = combineObjects(data);
    setOrderData(combinedData);
  };

  const fetchOrderAddresses = async () => {
    try {
      const response = await axios.get(
        `${API_BASE_URL}/api/order/orderaddress`,
        {
          headers: {
            "auth-token": `${JSON.parse(localStorage.getItem("token"))}`,
          },
        }
      );
      setAllUserAddress(response.data);
    } catch (error) {
      console.log(error);
    }
  };
  const fetchOrderData = async () => {
    try {
      const response = await axios.get(
        `${API_BASE_URL}/api/order/product/orders/eachuser`,
        {
          headers: {
            "auth-token": `${JSON.parse(localStorage.getItem("token"))}`,
          },
        }
      );
      setUserOrderData(response.data);
    } catch (error) {
      console.log(error);
    }
  };

  const postOrderAddresses = async (data) => {
    try {
      const response = await axios.post(
        `${API_BASE_URL}/api/order/orderaddress`,
        data,
        {
          headers: {
            "auth-token": JSON.parse(localStorage.getItem("token")),
          },
        }
      );
      return response.data;
    } catch (error) {
      console.log(error);
    }
  };
  const postOrderData = async (data) => {
    try {
      const response = await axios.post(
        `${API_BASE_URL}/api/order/product/order`,
        data,
        {
          headers: {
            "auth-token": JSON.parse(localStorage.getItem("token")),
          },
        }
      );
      return response.data;
    } catch (error) {
      console.log(error);
    }
  };

  useEffect(() => {
    fetchOrderAddresses();
    fetchOrderData();
  }, [render]);
  const [finalPostData, setFinalPostData] = useState({});
  const [isOrderNow, setIsOrderNow] = useState(false);
  const [orderNowData, setOrderNowData] = useState([]);

  // ======================== for verifying esewa payment ================
  const verifyEsewaPayment = async (orderId, { signal } = {}) => {
    try {
      const response = await axios.get(
        `${API_BASE_URL}/api/esewa/verify/${orderId}`,
        {
          headers: {
            "auth-token": JSON.parse(localStorage.getItem("token")),
          },
          signal,
        }
      );
      return response.data;
    } catch (error) {
      if (!axios.isCancel(error)) {
        console.error("Payment verification error:", error);
        throw error;
      }
    }
  };

  // ======================== for cancelling a pending (unpaid) order ================
  const cancelPendingOrder = async (orderId) => {
    try {
      const response = await axios.delete(
        `${API_BASE_URL}/api/esewa/cancel/${orderId}`,
        {
          headers: {
            "auth-token": JSON.parse(localStorage.getItem("token")),
          },
        }
      );
      return response.data;
    } catch (error) {
      console.error("Error cancelling order:", error);
      throw error;
    }
  };

  // ======================== for esewa ======================

  // Updated PaymentPost function for v2
  function PaymentPostV2(path, params) {
    var form = document.createElement("form");
    form.setAttribute("method", "POST");
    form.setAttribute("action", path);

    for (var key in params) {
      var hiddenField = document.createElement("input");
      hiddenField.setAttribute("type", "hidden");
      hiddenField.setAttribute("name", key);
      hiddenField.setAttribute("value", params[key]);
      form.appendChild(hiddenField);
    }

    document.body.appendChild(form);
    form.submit();
  }

  const finalOrderDeliver = async (data, instant, COD) => {
    try {
      if (COD) {
        await postOrderData({ ...data, COD: true });
        navigate("/Success"); // Navigate to success page for COD
        return;
      } else {
        const resData = await postOrderData(data);
        if (resData.data) {
          // Ask the server to compute the amount and sign the eSewa payload -
          // the secret key must never be present in the browser.
          const initRes = await axios.post(
            `${API_BASE_URL}/api/esewa/initiate/${resData.data._id}`,
            {},
            {
              headers: {
                "auth-token": JSON.parse(localStorage.getItem("token")),
              },
            }
          );

          PaymentPostV2(initRes.data.esewaPaymentUrl, initRes.data.params);
        } else {
          throw new Error("Failed to create order");
        }

        setRender((p) => !p);
        if (!instant) {
          setTimeout(() => {
            setOrderData([]);
          }, 3000);
        }
      }
    } catch (error) {
      console.error("Error processing order:", error);
    }
  };

  const finalOrder = async (data, COD) => {
    if (!COD) {
      if (isOrderNow) {
        let finaldata = { ...data, products: orderNowData };
        setFinalPostData(finaldata);
        finalOrderDeliver(finaldata, true, false);
      } else {
        if (data.products[0]) {
          setFinalPostData(data);
          finalOrderDeliver(data, false, false);
        }
      }
    } else {
      if (isOrderNow) {
        let finaldata = { ...data, products: orderNowData };
        setFinalPostData(finaldata);
        finalOrderDeliver(finaldata, true, true);
      } else {
        if (data.products[0]) {
          setFinalPostData(data);
          finalOrderDeliver(data, false, true);
        }
      }
    }
  };

  return (
    <ProductContext.Provider
      value={{
        setOrderData: handleSetOrderData,
        orderData,
        setSummaryData,
        summaryData,
        setUserAddress,
        userAddress,
        postOrderAddresses,
        setRender,
        alluserAddress,
        finalOrder,
        finalPostData,
        userOrderData,
        setIsOrderNow,
        isOrderNow,
        setOrderNowData,
        setCheckoutPop,
        checkoutPop,
        verifyEsewaPayment,
        cancelPendingOrder,
      }}
    >
      {props.children}
    </ProductContext.Provider>
  );
};

export default ProductState;
