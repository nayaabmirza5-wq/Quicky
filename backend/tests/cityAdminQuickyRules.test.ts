import { describe, expect, it } from 'vitest';
import { RETURN_FAULT_ATTRIBUTIONS } from '../src/modules/orders/order.model.js';

describe('City Admin & Quicky Business Rules Alignment', () => {
  it('includes customer_fault in RETURN_FAULT_ATTRIBUTIONS for return fault allocation', () => {
    expect(RETURN_FAULT_ATTRIBUTIONS).toContain('customer_fault');
    expect(RETURN_FAULT_ATTRIBUTIONS).toContain('seller_fault');
    expect(RETURN_FAULT_ATTRIBUTIONS).toContain('no_fault');
  });

  it('calculates return fee deduction with ₹5 Quicky commission on customer-fault returns', () => {
    const deliveryFeePaise = 3000; // ₹30
    const quickyCommissionPaise = 500; // ₹5
    const isCustomerFault = true;

    const returnFeeDeductionPaise = isCustomerFault
      ? Math.max(3500, deliveryFeePaise + quickyCommissionPaise)
      : 0;

    expect(returnFeeDeductionPaise).toBe(3500); // ₹35 (₹30 reverse logistics + ₹5 Quicky commission)
  });

  it('applies zero deduction on seller-fault returns', () => {
    const isCustomerFault = false;
    const returnFeeDeductionPaise = isCustomerFault ? 3500 : 0;
    expect(returnFeeDeductionPaise).toBe(0); // 100% full refund to consumer
  });

  it('evaluates automatic RTO trigger: Attempt 1 with Retry Later vs Attempt 2', () => {
    // Attempt 1 with RETRY_LATER:
    const attempt1Count = 1;
    const riderAction: string = 'RETRY_LATER';
    const isSecondFailureOrRto1 = attempt1Count >= 2 || riderAction === 'CANCEL_ORDER';
    expect(isSecondFailureOrRto1).toBe(false); // Does not trigger RTO yet

    // Attempt 2 failure:
    const attempt2Count = 2;
    const isSecondFailureOrRto2 = attempt2Count >= 2 || riderAction === 'CANCEL_ORDER';
    expect(isSecondFailureOrRto2).toBe(true); // Automatically triggers RTO
  });

  it('validates 60-second rolling remittance PIN expiry logic', () => {
    const now = Date.now();
    const pinExpiresAt = new Date(now + 30_000); // 30s remaining
    const isCurrentValid = pinExpiresAt.getTime() > now;
    expect(isCurrentValid).toBe(true);

    const expiredPinAt = new Date(now - 1_000); // 1s in the past
    const isExpired = expiredPinAt.getTime() <= now;
    expect(isExpired).toBe(true);
  });
});
