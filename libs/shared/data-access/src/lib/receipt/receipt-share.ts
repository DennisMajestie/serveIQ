/** A paid bill, as a guest should see it. */
export interface PaidReceipt {
  receiptNumber: string;
  businessName: string;
  branchName?: string | null;
  address?: string | null;
  /** Where it was served: "Table 5", "Takeaway" or "Delivery". */
  place?: string | null;
  currency: string;
  paidAt: string;
  paymentLabel?: string | null;
  items: { name: string; quantity: number; subtotalKobo: number }[];
  subtotalKobo: number;
  serviceChargeKobo: number;
  taxKobo: number;
  deliveryFeeKobo: number;
  discountKobo: number;
  totalKobo: number;
}

export function receiptMoney(r: PaidReceipt, kobo: number): string {
  return (kobo / 100).toLocaleString('en-NG', {
    style: 'currency',
    currency: r.currency || 'NGN',
    currencyDisplay: 'narrowSymbol',
  });
}

export function receiptDate(r: PaidReceipt): string {
  return new Date(r.paidAt).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

/** The branch is left out when it only repeats the business name. */
export function receiptBranch(r: PaidReceipt): string {
  return r.branchName && r.branchName !== r.businessName ? r.branchName : '';
}

/** Charges between the items and the total. Those that are zero are left out. */
export function receiptCharges(
  r: PaidReceipt,
): { label: string; amount: string }[] {
  const lines: [string, number][] = [
    ['Subtotal', r.subtotalKobo],
    ['Service charge', r.serviceChargeKobo],
    ['VAT', r.taxKobo],
    ['Delivery fee', r.deliveryFeeKobo],
    ['Discount', -r.discountKobo],
  ];
  return lines
    .filter(([, kobo]) => !!kobo)
    .map(([label, kobo]) => ({ label, amount: receiptMoney(r, kobo) }));
}

/** The receipt as a message, for phones that cannot share a picture. */
export function receiptText(r: PaidReceipt): string {
  return [
    `*${r.businessName}*`,
    receiptBranch(r),
    `Receipt ${r.receiptNumber}`,
    [r.place, receiptDate(r)].filter(Boolean).join(', '),
    ' ',
    ...r.items.map(
      (i) => `${i.quantity} x ${i.name}: ${receiptMoney(r, i.subtotalKobo)}`,
    ),
    ' ',
    ...receiptCharges(r).map((c) => `${c.label}: ${c.amount}`),
    `*Total: ${receiptMoney(r, r.totalKobo)}*`,
    `✅ *PAID*${r.paymentLabel ? ` (${r.paymentLabel})` : ''}`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** The receipt staff get from the server, as guests see it. Null until paid. */
export function staffReceipt(raw: unknown): PaidReceipt | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = raw as any;
  const bill = r?.bill;
  if (!bill?.paidAt || bill.voidedAt) return null;
  const orders = (r.orders ?? []) as any[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  const source = r.tab ?? orders[0];
  const table = r.table
    ? r.table.label || `Table ${r.table.tableNumber}`
    : source?.pickupMode === 'dispatch'
      ? 'Delivery'
      : 'Takeaway';
  return {
    receiptNumber: r.receiptNumber,
    businessName: r.business?.name ?? r.branch?.name ?? 'Receipt',
    branchName: r.branch?.name,
    address: r.branch?.address ?? r.business?.address,
    place: table,
    currency: r.business?.currency ?? 'NGN',
    paidAt: bill.paidAt,
    paymentLabel: r.paymentLabel,
    items: orders
      .filter((o) => !NOT_BILLED.includes(o.orderStatus))
      .map((o) => ({
        name: o.menuItem?.name ?? 'Item',
        quantity: o.quantity,
        subtotalKobo: o.subtotalKobo,
      })),
    subtotalKobo: bill.subtotalKobo,
    serviceChargeKobo: bill.serviceChargeKobo ?? 0,
    taxKobo: bill.taxKobo ?? 0,
    deliveryFeeKobo: bill.deliveryFeeKobo ?? 0,
    discountKobo: bill.discountKobo ?? 0,
    totalKobo: bill.totalKobo,
  };
}

const NOT_BILLED = ['declined', 'cancelled'];
const WIDTH = 400;
const PAD = 28;
const FONT = 'Inter, system-ui, -apple-system, Roboto, sans-serif';
const INK = '#1a1a2e';
const GREY = '#64748b';
const GREEN = '#047857';

/**
 * Draws the receipt as a picture. Make it before the guest taps Share: phones
 * only open their share menu straight after a tap, not after a wait.
 */
export async function receiptImage(r: PaidReceipt): Promise<File | null> {
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    // Once to measure, then again at the right height.
    const height = Math.ceil(draw(ctx, r));
    // Very long bills would pass the canvas limit of some phones at 3x.
    const scale = Math.min(3, 12000 / height);
    canvas.width = WIDTH * scale;
    canvas.height = height * scale;
    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, WIDTH, height);
    draw(ctx, r);
    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, 'image/png'),
    );
    return (
      blob && new File([blob], `${r.receiptNumber}.png`, { type: 'image/png' })
    );
  } catch {
    // The written receipt is used instead.
    return null;
  }
}

/** Returns where the receipt ends. */
function draw(ctx: CanvasRenderingContext2D, r: PaidReceipt): number {
  let y = PAD;
  const font = (size: number, weight = 400) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
  };
  const centred = (text: string, size: number, weight = 400, color = INK) => {
    font(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    for (const line of wrap(ctx, text, WIDTH - PAD * 2)) {
      y += size * 1.35;
      ctx.fillText(line, WIDTH / 2, y);
    }
  };
  const row = (
    left: string,
    right: string,
    size = 15,
    weight = 400,
    color = INK,
  ) => {
    font(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = 'right';
    const top = y + size * 1.5;
    ctx.fillText(right, WIDTH - PAD, top);
    const room = WIDTH - PAD * 2 - ctx.measureText(right).width - 16;
    ctx.textAlign = 'left';
    for (const line of wrap(ctx, left, room)) {
      y += size * 1.5;
      ctx.fillText(line, PAD, y);
    }
  };
  const rule = () => {
    y += 14;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(PAD, y);
    ctx.lineTo(WIDTH - PAD, y);
    ctx.stroke();
    ctx.setLineDash([]);
    y += 2;
  };

  centred(r.businessName, 22, 700);
  if (receiptBranch(r)) centred(receiptBranch(r), 14, 400, GREY);
  if (r.address) centred(r.address, 13, 400, GREY);
  y += 8;
  centred(`Receipt ${r.receiptNumber}`, 13, 400, GREY);
  centred([r.place, receiptDate(r)].filter(Boolean).join(' · '), 13, 400, GREY);
  rule();
  for (const i of r.items)
    row(`${i.quantity} × ${i.name}`, receiptMoney(r, i.subtotalKobo));
  rule();
  for (const c of receiptCharges(r)) row(c.label, c.amount, 14, 400, GREY);
  y += 4;
  row('Total', receiptMoney(r, r.totalKobo), 20, 700);
  if (r.paymentLabel) row('Paid with', r.paymentLabel, 14, 400, GREY);

  y += 30;
  ctx.save();
  ctx.translate(WIDTH / 2, y + 32);
  ctx.rotate(-0.12);
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 4;
  ctx.strokeRect(-76, -32, 152, 64);
  ctx.fillStyle = GREEN;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  font(40, 800);
  ctx.fillText('PAID', 0, 3);
  ctx.restore();
  y += 84;
  centred('Thank you. Powered by ServeIQ', 12, 400, GREY);
  return y + PAD;
}

function wrap(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return [...lines, line];
}

/**
 * WhatsApp links can only carry words. So a phone opens its own share menu with
 * the picture, and everything else opens WhatsApp with the receipt written out.
 */
export async function shareReceipt(
  r: PaidReceipt,
  image: File | null,
): Promise<void> {
  const onPhone = window.matchMedia?.('(pointer: coarse)').matches;
  if (onPhone && image && navigator.canShare?.({ files: [image] })) {
    try {
      await navigator.share({ files: [image] });
      return;
    } catch (err) {
      // The person closed the share menu. Opening WhatsApp now would annoy them.
      if ((err as { name?: string })?.name === 'AbortError') return;
    }
  }
  const url = `https://wa.me/?text=${encodeURIComponent(receiptText(r))}`;
  if (!window.open(url, '_blank')) window.location.assign(url);
}
