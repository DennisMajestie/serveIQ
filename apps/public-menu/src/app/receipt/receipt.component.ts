import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  PaidReceipt,
  receiptBranch,
  receiptCharges,
  receiptDate,
  receiptImage,
  receiptMoney,
  shareReceipt,
} from '@serveiq/shared/data-access';
import { CustomerApiService } from '../services/customer-api.service';

/** The guest's receipt for a paid bill, with a button to send it on WhatsApp. */
@Component({
  selector: 'app-receipt',
  standalone: true,
  templateUrl: './receipt.component.html',
  styleUrl: './receipt.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReceiptComponent implements OnInit, AfterViewInit {
  private readonly api = inject(CustomerApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sheet =
    viewChild.required<ElementRef<HTMLDialogElement>>('sheet');

  readonly tabId = input.required<string>();
  readonly code = input.required<string>();
  readonly closed = output<void>();

  readonly receipt = signal<PaidReceipt | null>(null);
  readonly failed = signal(false);
  readonly sharing = signal(false);
  private image: File | null = null;

  protected readonly money = receiptMoney;
  protected readonly date = computed(() => {
    const r = this.receipt();
    return r ? receiptDate(r) : '';
  });
  protected readonly branch = computed(() => {
    const r = this.receipt();
    return r ? receiptBranch(r) : '';
  });
  protected readonly charges = computed(() => {
    const r = this.receipt();
    return r ? receiptCharges(r) : [];
  });

  ngOnInit(): void {
    this.load();
  }

  ngAfterViewInit(): void {
    this.sheet().nativeElement.showModal();
  }

  load(): void {
    this.failed.set(false);
    this.api
      .getReceipt(this.tabId(), this.code())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async (r) => {
          this.receipt.set(r);
          this.image = await receiptImage(r);
        },
        error: () => this.failed.set(true),
      });
  }

  async share(): Promise<void> {
    const r = this.receipt();
    if (!r || this.sharing()) return;
    this.sharing.set(true);
    try {
      await shareReceipt(r, this.image);
    } finally {
      this.sharing.set(false);
    }
  }
}
