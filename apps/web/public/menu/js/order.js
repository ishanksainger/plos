// The WhatsApp order text and link. Pure functions (tested in node and in the browser).

const paise = n => Math.round(Number(n) * 100) / 100;
// ₹1,250 for whole rupees, ₹12.50 when there are paise
export const rupee = n => {
  const v = paise(n);
  return '₹' + (Number.isInteger(v) ? v.toLocaleString('en-IN') : v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
};

// cart: array of { name, qty, price }
export function orderLines(cart) {
  return cart.filter(c => c.qty > 0).map(c => `• ${c.name} x ${c.qty} = ${rupee(c.qty * c.price)}`);
}
export function cartTotal(cart) {
  return paise(cart.reduce((s, c) => s + c.qty * c.price, 0));
}
export function cartCount(cart) {
  return cart.reduce((s, c) => s + c.qty, 0);
}
export function orderText(shopName, cart, opts = {}) {
  const lines = [
    `Hello ${shopName}, I want to order:`,
    '',
    ...orderLines(cart),
    '',
    `Total: ${rupee(cartTotal(cart))}`,
    '',
    'Name: ',
    opts.tableFirst ? 'Table no. / Address: ' : 'Address / Table no.: ',
  ];
  return lines.join('\n');
}
// The one number used by every sample and demo menu ("Try a sample", film mode, test samples).
// It may belong to a real person, so it never opens a chat with that number: WhatsApp gets
// the order text with no number and asks the customer whom to send it to.
export const SAMPLE_PHONE = '9876543210';
export const isSamplePhone = phone10 => phone10 === SAMPLE_PHONE;

export function waLink(phone10, text) {
  if (isSamplePhone(phone10)) return `https://wa.me/?text=${encodeURIComponent(text)}`;
  return `https://wa.me/91${phone10}?text=${encodeURIComponent(text)}`;
}
