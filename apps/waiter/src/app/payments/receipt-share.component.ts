import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
} from '@angular/core';
import {
  PaidReceipt,
  receiptImage,
  shareReceipt,
  staffReceipt,
} from '@serveiq/shared/data-access';

/** The PAID stamp and WhatsApp button at the foot of a receipt. */
@Component({
  selector: 'app-receipt-share',
  standalone: true,
  template: `
    @if (paid(); as r) {
      <p class="stamp">PAID</p>
      <button type="button" (click)="share(r)">Share on WhatsApp</button>
    } @else if (receipt()) {
      <p class="unpaid">This bill has not been paid yet.</p>
    }
  `,
  styles: [
    `
      :host {
        display: grid;
        justify-items: center;
        gap: 20px;
        margin-top: 28px;
      }
      .stamp {
        margin: 0;
        padding: 4px 22px;
        border: 4px solid #4be277;
        border-radius: 6px;
        color: #4be277;
        font-size: 36px;
        font-weight: 800;
        line-height: 1.2;
        letter-spacing: 2px;
        transform: rotate(-7deg);
      }
      .unpaid {
        margin: 0;
        color: #ffb4ab;
        font-weight: 600;
      }
      button {
        width: 100%;
        min-height: 56px;
        border: none;
        border-radius: 14px;
        background: #25d366;
        color: #062b16;
        font-size: 16px;
        font-weight: 700;
        cursor: pointer;
      }
      @media print {
        button {
          display: none;
        }
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReceiptShareComponent {
  /** The receipt as the server sends it to staff. */
  readonly receipt = input<unknown>(null);
  protected readonly paid = computed(() => staffReceipt(this.receipt()));
  private image: File | null = null;

  constructor() {
    effect(async () => {
      const r = this.paid();
      this.image = null;
      const image = r && (await receiptImage(r));
      if (this.paid() === r) this.image = image;
    });
  }

  share(r: PaidReceipt): void {
    void shareReceipt(r, this.image);
  }
}
