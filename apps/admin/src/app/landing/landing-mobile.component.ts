import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-landing-mobile',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './landing-mobile.component.html',
  styleUrl: './landing-mobile.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingMobileComponent {
  readonly menuOpen = signal(false);
}
