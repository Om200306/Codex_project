const test = require('node:test');
const assert = require('node:assert/strict');

const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');

function order(items, coupon) {
  return { items, coupon: coupon || '' };
}

function assertCurrentInvoice(orderData, expected) {
  const invoiceFigures = invoice.computeInvoiceFigures(orderData);
  const checkoutFigures = pricing.computeTotals(orderData.items, orderData.coupon);

  assert.deepStrictEqual(
    {
      subtotal: invoiceFigures.subtotal,
      discount: invoiceFigures.discount,
      tax: invoiceFigures.tax,
      cgst: invoiceFigures.cgst,
      sgst: invoiceFigures.sgst,
      total: invoiceFigures.total
    },
    {
      subtotal: checkoutFigures.subtotal,
      discount: checkoutFigures.discount,
      tax: checkoutFigures.tax,
      cgst: checkoutFigures.cgst,
      sgst: checkoutFigures.sgst,
      total: checkoutFigures.total
    }
  );

  assert.deepStrictEqual(invoiceFigures, expected);
}

test('CURRENT BEHAVIOUR: #1001 applies 18% and 5% HSN slabs without a coupon', () => {
  const items = [
    { id: 8, name: 'Packaged tea', price: 140, qty: 2, hsn: '0902' },
    { id: 2, name: 'Toor dal', price: 165, qty: 2, hsn: '0713' }
  ];

  assertCurrentInvoice(order(items), {
    subtotal: 610,
    discount: 0,
    tax: 66.9,
    cgst: 33.45,
    sgst: 33.45,
    total: 676.9,
    rows: [
      { name: 'Packaged tea', sku: '-', hsn: '0902', qty: 2, price: 140, gstPercent: 18, line: 280, lineTax: 50.4 },
      { name: 'Toor dal', sku: '-', hsn: '0713', qty: 2, price: 165, gstPercent: 5, line: 330, lineTax: 16.5 }
    ]
  });
});

test('CURRENT BEHAVIOUR: #1002 applies SAVE10 before 5% GST', () => {
  const items = [
    { id: 1, name: 'Rice', price: 640, qty: 1, hsn: '1006' },
    { id: 2, name: 'Toor dal', price: 165, qty: 2, hsn: '0713' },
    { id: 3, name: 'Poha', price: 50, qty: 1, hsn: '1104' }
  ];

  assertCurrentInvoice(order(items, 'SAVE10'), {
    subtotal: 1020,
    discount: 102,
    tax: 45.9,
    cgst: 22.95,
    sgst: 22.95,
    total: 963.9,
    rows: [
      { name: 'Rice', sku: '-', hsn: '1006', qty: 1, price: 640, gstPercent: 5, line: 640, lineTax: 28.8 },
      { name: 'Toor dal', sku: '-', hsn: '0713', qty: 2, price: 165, gstPercent: 5, line: 330, lineTax: 14.85 },
      { name: 'Poha', sku: '-', hsn: '1104', qty: 1, price: 50, gstPercent: 5, line: 50, lineTax: 2.25 }
    ]
  });
});

test('CURRENT BEHAVIOUR: #1004 caps SAVE10 at ₹150 on ₹2240', () => {
  const items = [
    { id: 5, name: 'Groundnut oil', price: 1120, qty: 2, hsn: '1508' }
  ];

  assertCurrentInvoice(order(items, 'SAVE10'), {
    subtotal: 2240,
    discount: 150,
    tax: 104.5,
    cgst: 52.25,
    sgst: 52.25,
    total: 2194.5,
    rows: [
      { name: 'Groundnut oil', sku: '-', hsn: '1508', qty: 2, price: 1120, gstPercent: 5, line: 2240, lineTax: 104.5 }
    ]
  });
});

test('CURRENT BEHAVIOUR: #1008 uses 18% GST for all lines without a coupon', () => {
  const items = [
    { id: 8, name: 'Packaged tea', price: 250, qty: 1, hsn: '0902' },
    { id: 9, name: 'Coffee blend', price: 250, qty: 1, hsn: '0901' }
  ];

  assertCurrentInvoice(order(items), {
    subtotal: 500,
    discount: 0,
    tax: 90,
    cgst: 45,
    sgst: 45,
    total: 590,
    rows: [
      { name: 'Packaged tea', sku: '-', hsn: '0902', qty: 1, price: 250, gstPercent: 18, line: 250, lineTax: 45 },
      { name: 'Coffee blend', sku: '-', hsn: '0901', qty: 1, price: 250, gstPercent: 18, line: 250, lineTax: 45 }
    ]
  });
});

test('CORRECT BEHAVIOUR: invoice matches checkout for slabs, coupon timing, cap, and totals', () => {
  const cases = [
    {
      name: '#1001',
      data: order([
        { price: 140, qty: 2, hsn: '0902' },
        { price: 165, qty: 2, hsn: '0713' }
      ]),
      expected: { subtotal: 610, discount: 0, tax: 66.9, total: 676.9, gst: [18, 5] }
    },
    {
      name: '#1002',
      data: order([
        { price: 640, qty: 1, hsn: '1006' },
        { price: 165, qty: 2, hsn: '0713' },
        { price: 50, qty: 1, hsn: '1104' }
      ], 'SAVE10'),
      expected: { subtotal: 1020, discount: 102, tax: 45.9, total: 963.9, gst: [5, 5, 5] }
    },
    {
      name: '#1004',
      data: order([{ price: 1120, qty: 2, hsn: '1508' }], 'SAVE10'),
      expected: { subtotal: 2240, discount: 150, tax: 104.5, total: 2194.5, gst: [5] }
    },
    {
      name: '#1008',
      data: order([
        { price: 250, qty: 1, hsn: '0902' },
        { price: 250, qty: 1, hsn: '0901' }
      ]),
      expected: { subtotal: 500, discount: 0, tax: 90, total: 590, gst: [18, 18] }
    }
  ];

  for (const currentCase of cases) {
    const invoiceFigures = invoice.computeInvoiceFigures(currentCase.data);
    const checkoutFigures = pricing.computeTotals(currentCase.data.items, currentCase.data.coupon);

    assert.deepStrictEqual(
      {
        subtotal: invoiceFigures.subtotal,
        discount: invoiceFigures.discount,
        tax: invoiceFigures.tax,
        total: invoiceFigures.total
      },
      {
        subtotal: currentCase.expected.subtotal,
        discount: currentCase.expected.discount,
        tax: currentCase.expected.tax,
        total: currentCase.expected.total
      },
      currentCase.name
    );
    assert.deepStrictEqual(invoiceFigures.rows.map((row) => row.gstPercent), currentCase.expected.gst, currentCase.name);
    assert.equal(invoiceFigures.total, checkoutFigures.total, currentCase.name);
    assert.equal(invoiceFigures.tax, checkoutFigures.tax, currentCase.name);
  }
});
