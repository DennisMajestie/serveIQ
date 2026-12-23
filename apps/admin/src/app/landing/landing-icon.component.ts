import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-landing-icon',
  standalone: true,
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.9"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path [attr.d]="path()" />
    </svg>
  `,
  styles: ':host { display: inline-grid; flex: none; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingIconComponent {
  readonly path = input.required<string>();
  readonly size = input(16);
}
