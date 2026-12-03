import { describe, expect, it } from 'vitest';
import { generateReceiptPdfBuffer, type ReceiptSnapshot } from '../src/modules/orders/receiptPdf.service.js';

function makeSnapshot(itemCount = 2, overrides?: Partial<ReceiptSnapshot>): ReceiptSnapshot {
  const items = Array.from({ length: itemCount }, (_, i) => ({
    productName: `Quicky Local Product #${i + 1}`,
    variantLabel: 'Pack of 1',
    sku: `QKY-SKU-${i + 1}`,
    hsnCode: '2106',
    quantity: 2,
    unitPricePaise: 5000,
    discountPaise: 0,
    gstRate: 5,
    cgstPaise: 250,
    sgstPaise: 250,
    igstPaise: 0,
    lineTotalPaise: 10000,
  }));

  return {
    documentNumber: 'QKY-RCP-2026-1001',
    documentType: 'ORDER_RECEIPT',
    documentTitle: 'Quicky Order Receipt',
    documentSubtitle: 'Consolidated Marketplace Order Summary (Not a Seller Tax Invoice)',
    issuedAt: '2026-12-03T10:00:00.000Z',
    brand: {
      name: 'Quicky',
      supportPhone: '+91 76270-49855',
      supportEmail: 'support@quicky.in',
    },
    order: {
      orderReference: 'QKY-20261203-TEST01',
      placedAt: '2026-12-03T09:55:00.000Z',
      customerName: 'Guddu',
      customerPhone: '+919111190909',
      deliveryAddress: 'Civil Lines, Damoh, Madhya Pradesh, PIN 470661',
      fulfilmentMethod: 'delivery',
      paymentMethod: 'cash',
      paymentStatus: 'pending_verification',
      orderStatus: 'placed',
    },
    sellers: [
      {
        sellerId: '507f1f77bcf86cd799439011',
        shopName: 'Damoh Fresh Dairy',
        address: 'Ghanta Ghar, Damoh',
        hasGst: false,
        taxStatusLabel: 'Non-GST Small Supplier (Bill of Supply)',
        documentNumber: 'QKY-BOS-2026-1001',
        documentType: 'SELLER_BILL_OF_SUPPLY',
        subtotalPaise: itemCount * 10000,
        taxPaise: 0,
        items,
      },
    ],
    summary: {
      subtotalPaise: itemCount * 10000,
      totalDiscountPaise: 0,
      totalTaxPaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      deliveryFeePaise: 2000,
      deliverySlabLabel: 'Up to 3 km (Base)',
      otherChargesPaise: 0,
      totalPayablePaise: itemCount * 10000 + 2000,
      amountPaidPaise: 0,
      outstandingPaise: itemCount * 10000 + 2000,
    },
    payment: {
      methodLabel: 'Cash on Delivery (COD)',
      statusLabel: 'Cash on Delivery - Payable at Doorstep',
      isConfirmed: false,
      note: 'Cash on Delivery order. Amount is NOT paid yet.',
    },
    disclaimer: 'Consolidated marketplace order receipt.',
    taxComplianceNotes: [],
    ...overrides,
  };
}

describe('Quicky Order Receipt A4 PDF Generator', () => {
  it('generates a valid single-page PDF 1.4 document with Quicky branding and order ID', () => {
    const buf = generateReceiptPdfBuffer(makeSnapshot(2));
    const text = buf.toString('utf8');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('QUICKY');
    expect(text).toContain('QKY-20261203-TEST01');
    expect(text).toContain('NOT YET PAID');
    expect(text).toContain('Page 1 of 1');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  it('paginates large multi-item orders cleanly across multiple A4 pages with page numbers', () => {
    const buf = generateReceiptPdfBuffer(makeSnapshot(35));
    const text = buf.toString('utf8');
    expect(text).toContain('Page 1 of 2');
    expect(text).toContain('Page 2 of 2');
  });

  it('renders Refund / Credit Note section when refund snapshot is present', () => {
    const buf = generateReceiptPdfBuffer(
      makeSnapshot(1, {
        documentType: 'CREDIT_NOTE_REFUND',
        documentTitle: 'Credit Note / Refund Record',
        refund: {
          type: 'Return Credit Note / Refund',
          reason: 'Damaged item',
          status: 'Refund Completed',
          refundAmountPaise: 10000,
          deductionAmountPaise: 0,
          transactionReference: 'UTR9988776655',
          affectedItems: [],
        },
      }),
    );
    const text = buf.toString('utf8');
    expect(text).toContain('CREDIT NOTE / REFUND RECORD');
    expect(text).toContain('UTR9988776655');
  });
});
