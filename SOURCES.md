# Sources

Checked on 26 December 2026. These public documents are where the wording and rules in the simulator come from. This project does not test any company's live system.

## Message wording

Both messages appear word for word on Razorpay's [Turbo UPI error codes](https://razorpay.com/docs/payments/payment-gateway/android-integration/standard/payment-methods/turbo-upi/error-codes) page:

- "Payment was unsuccessful due to a temporary issue. Please retry in some time." Listed under gateway errors, reason `server_error`.
- "Payment was unsuccessful due to a temporary issue. Any amount deducted will be refunded within 5-7 working days." Listed under gateway errors, reason `payment_timed_out`, and under several other reasons.

## Payment rules

| Rule in the simulator | Source |
|---|---|
| A failed payment can be tried again on the same order | Razorpay, [create an order](https://razorpay.com/docs/api/orders/create.md) |
| An order takes several payment attempts until one succeeds | Cashfree, [webhook idempotency](https://www.cashfree.com/docs/payments/online/webhooks/webhook-indempotency.md) |
| A paid order refuses more payments, and a late duplicate is refunded automatically | Razorpay, [orders](https://razorpay.com/docs/payments/orders/) |
| A payment with no bank reply can be marked failed and still succeed later | Razorpay, [late authorisation](https://razorpay.com/docs/payments/payments/late-authorisation.md) |

**Not covered by these documents:** whether a second attempt is accepted while the first is still pending. Razorpay's orders page does say another payment is not allowed once the first is in the authorised state.

## UPI rules

- NPCI, [UPI Consolidated Circular v1.0](https://www.npci.org.in/uploads/UPI_Consolidated_Circular_f9c023a0ef.pdf), 18 September 2026. Section 12.8: first status check after 60 seconds, at most 3 checks. Section 16: Reserve Pay.
- NPCI circular OC-228, 8 October 2025: Reserve Pay limits of ₹10,000 and 90 days.
- NPCI circular OC-201B, 8 October 2025: UPI Circle extended to devices and software, including "AI Profiles" for limited users.
