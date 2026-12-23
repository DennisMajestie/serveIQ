import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FAQS, SHOPS, TABLET_SHOTS } from './landing-content';
import { LandingFlyerComponent } from './landing-flyer.component';

@Component({
  selector: 'app-landing-mobile',
  standalone: true,
  imports: [RouterLink, LandingFlyerComponent],
  templateUrl: './landing-mobile.component.html',
  styleUrl: './landing-mobile.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingMobileComponent {
  readonly menuOpen = signal(false);
  readonly faqs = FAQS;
  readonly shops = SHOPS;
  readonly tablets = TABLET_SHOTS;
}
