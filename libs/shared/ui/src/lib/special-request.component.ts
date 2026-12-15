import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import {
  MAX_REQUEST_TEXT,
  RequestChoice,
  buildRequest,
  parseRequest,
  toggleRequest,
} from '@serveiq/shared/models';

/**
 * "No onions" and the like for one dish. Saves on every tap, so a request is
 * never lost by sending the order before closing the panel.
 *
 * Each app sets the colours with --request-accent, --request-on-accent,
 * --request-field and --request-line.
 */
@Component({
  selector: 'app-special-request',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!open()) {
      <button type="button" class="opener" [class.filled]="!!notes()" (click)="start()"
        [attr.aria-label]="(notes() ? 'Change request for ' : 'Add a request for ') + dish()">
        @if (notes()) {
          <span class="saved">{{ notes() }}</span>
          <span class="change">Change</span>
        } @else {
          + Add a request
        }
      </button>
    } @else {
      <div class="panel" role="group" [attr.aria-label]="'Request for ' + dish()">
        <div class="choices">
          @for (choice of choices(); track choice.label) {
            <button type="button" class="choice" [class.on]="picked().includes(choice.label)"
              [attr.aria-pressed]="picked().includes(choice.label)" (click)="tap(choice)">
              {{ choice.label }}
            </button>
          }
        </div>
        <input type="text" class="text" placeholder="Anything else? e.g. allergy" enterkeyhint="done"
          [attr.aria-label]="'Type a request for ' + dish()" [maxLength]="maxText" [value]="text()"
          (input)="type($any($event.target).value)" (keydown.enter)="done()" />
        @if (maxPlates() > 1) {
          <div class="plates">
            <span>For how many?</span>
            <button type="button" aria-label="Fewer" [disabled]="plates() <= 1"
              (click)="platesChange.emit(plates() - 1)">−</button>
            <b aria-live="polite">{{ plates() }} of {{ maxPlates() }}</b>
            <button type="button" aria-label="More" [disabled]="plates() >= maxPlates()"
              (click)="platesChange.emit(plates() + 1)">+</button>
          </div>
        }
        <ng-content />
        <button type="button" class="done" (click)="done()">Done</button>
      </div>
    }
  `,
  styles: `
    :host { display: block; margin-top: 8px; font-family: 'Inter', sans-serif; }
    button, input { font: inherit; color: inherit; min-height: var(--request-tap, 48px); border-radius: 12px; }
    button { cursor: pointer; touch-action: manipulation; }
    button:disabled { opacity: 0.35; cursor: default; }
    button:focus-visible, input:focus-visible { outline: 2px solid var(--request-accent); outline-offset: 2px; }
    .opener {
      width: 100%; padding: 8px 14px; text-align: left; font-size: 14px; font-weight: 600;
      background: transparent; border: 1px dashed var(--request-line);
    }
    .opener.filled {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      border: 1px solid var(--request-accent);
    }
    .saved { min-width: 0; overflow-wrap: anywhere; }
    .change { flex: none; text-decoration: underline; font-weight: 500; }
    .panel { display: flex; flex-direction: column; gap: 12px; }
    .choices { display: flex; flex-wrap: wrap; gap: 8px; }
    .choice {
      padding: 8px 16px; font-size: 14px; font-weight: 600;
      background: var(--request-field); border: 1px solid var(--request-line);
    }
    .choice.on, .done {
      background: var(--request-accent); border: 1px solid var(--request-accent); color: var(--request-on-accent);
    }
    .text {
      width: 100%; padding: 8px 14px; font-size: 16px;
      background: var(--request-field); border: 1px solid var(--request-line);
    }
    .text::placeholder { color: inherit; opacity: 0.65; }
    .plates { display: flex; align-items: center; gap: 10px; font-size: 14px; }
    .plates span { margin-right: auto; }
    .plates b { min-width: 52px; text-align: center; }
    .plates button {
      width: var(--request-tap, 48px); font-size: 22px;
      background: var(--request-field); border: 1px solid var(--request-line);
    }
    .done { font-size: 15px; font-weight: 700; }
  `,
})
export class SpecialRequestComponent {
  readonly dish = input.required<string>();
  readonly notes = input<string | undefined>();
  readonly choices = input.required<readonly RequestChoice[]>();
  /** Plates this request covers, and the most it could cover. */
  readonly plates = input(1);
  readonly maxPlates = input(1);

  readonly notesChange = output<string>();
  readonly platesChange = output<number>();
  readonly closed = output<void>();

  protected readonly maxText = MAX_REQUEST_TEXT;
  protected readonly open = signal(false);
  protected readonly picked = signal<readonly string[]>([]);
  protected readonly text = signal('');
  private readonly built = computed(() => buildRequest(this.picked(), this.text(), this.choices()));

  protected start() {
    const { picked, text } = parseRequest(this.notes(), this.choices());
    this.picked.set(picked);
    this.text.set(text);
    this.open.set(true);
  }

  protected tap(choice: RequestChoice) {
    this.picked.update((picked) => toggleRequest(picked, choice, this.choices()));
    this.notesChange.emit(this.built());
  }

  protected type(text: string) {
    this.text.set(text);
    this.notesChange.emit(this.built());
  }

  protected done() {
    this.open.set(false);
    this.closed.emit();
  }
}
