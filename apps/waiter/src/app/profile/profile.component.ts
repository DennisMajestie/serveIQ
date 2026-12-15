import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { AuthService, UserApiService } from '@serveiq/shared/data-access';
import { User, UiThemeVariant } from '@serveiq/shared/models';
import { ThemePreferenceService } from '../core/theme-preference.service';
import { PhoneAlertsCardComponent } from '../phone-alerts/phone-alerts-card.component';
import { MyScoreCardComponent } from '../my-score/my-score-card.component';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, RouterModule, PhoneAlertsCardComponent, MyScoreCardComponent],
  templateUrl: './profile.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./profile.component.scss']
})
export class ProfileComponent implements OnInit {
  private authService = inject(AuthService);
  private userService = inject(UserApiService);
  private themePref = inject(ThemePreferenceService);

  user = signal<User | null>(null);
  isLoading = signal(true);

  private readonly swalTheme = {
    background: '#0c1324',
    color: '#dce1fb',
    backdrop: 'rgba(2, 6, 23, 0.72)',
    confirmButtonColor: '#4be277',
    cancelButtonColor: '#23293c',
  };

  ngOnInit() {
    this.loadProfile();
  }

  private loadProfile() {
    this.userService.getMe().subscribe({
      next: (user) => {
        this.user.set(user);
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
      }
    });
  }

  getInitials(): string {
    const name = this.user()?.fullName || '';
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || '?';
  }

  get uiThemeVariant(): UiThemeVariant {
    return this.themePref.getPreference();
  }

  toggleTheme() {
    const newVariant: UiThemeVariant = this.uiThemeVariant === 'legacy' ? 'current' : 'legacy';
    this.themePref.setPreference(newVariant);
    this.userService.updateMe({ uiThemeVariant: newVariant } as any).subscribe({
      next: (updated) => {
        this.user.set(updated);
      },
      error: () => undefined
    });
    Swal.fire({ ...this.swalTheme,
      icon: 'success',
      title: newVariant === 'legacy' ? 'Classic Theme' : 'Modern Theme',
      text: 'Theme updated. Reloading...',
      timer: 1500,
      showConfirmButton: false
    }).then(() => {
      window.location.reload();
    });
  }

  changePin() {
    Swal.fire({ ...this.swalTheme,
      title: 'Change PIN',
      html: `
        <div style="margin-bottom: 12px; color: #bccbb9; font-size: 14px;">Enter new 4-digit PIN</div>
        <input id="pin-new" type="password" maxlength="4" inputmode="numeric" pattern="[0-9]*"
          style="width: 100%; padding: 14px; border-radius: 10px; border: 2px solid rgba(75,226,119,0.4); background: #151b2d; color: #dce1fb; font-size: 24px; font-weight: 700; text-align: center; font-family: 'JetBrains Mono', monospace; outline: none; box-sizing: border-box; letter-spacing: 8px;"
          placeholder="• • • •" />
        <div style="margin-top: 16px; color: #bccbb9; font-size: 14px;">Confirm new PIN</div>
        <input id="pin-confirm" type="password" maxlength="4" inputmode="numeric" pattern="[0-9]*"
          style="width: 100%; padding: 14px; border-radius: 10px; border: 2px solid rgba(75,226,119,0.4); background: #151b2d; color: #dce1fb; font-size: 24px; font-weight: 700; text-align: center; font-family: 'JetBrains Mono', monospace; outline: none; box-sizing: border-box; letter-spacing: 8px; margin-top: 4px;"
          placeholder="• • • •" />
      `,
      showCancelButton: true,
      confirmButtonText: 'Update PIN',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#4be277',
      didOpen: () => {
        const first = document.getElementById('pin-new') as HTMLInputElement;
        if (first) first.focus();
      },
      preConfirm: () => {
        const newPin = (document.getElementById('pin-new') as HTMLInputElement)?.value;
        const confirmPin = (document.getElementById('pin-confirm') as HTMLInputElement)?.value;
        if (!newPin || newPin.length !== 4 || !/^\d{4}$/.test(newPin)) {
          Swal.showValidationMessage('PIN must be exactly 4 digits');
          return false;
        }
        if (newPin !== confirmPin) {
          Swal.showValidationMessage('PINs do not match');
          return false;
        }
        return newPin;
      }
    }).then(result => {
      if (result.isConfirmed) {
        this.updatePin(result.value);
      }
    });
  }

  private updatePin(newPin: string) {
    const userId = this.user()?.id;
    if (!userId) return;

    this.userService.resetStaffPin(userId, newPin).subscribe({
      next: () => {
        Swal.fire({ ...this.swalTheme,
          icon: 'success',
          title: 'PIN Updated',
          text: 'Your PIN has been changed successfully.',
          timer: 2000,
          showConfirmButton: false
        });
      },
      error: () => {
        Swal.fire({ ...this.swalTheme,
          icon: 'error',
          title: 'Failed',
          text: 'Could not update PIN. Please try again.'
        });
      }
    });
  }

  logout() {
    Swal.fire({ ...this.swalTheme,
      title: 'Logout?',
      text: 'You will be returned to the login screen.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'Logout',
      cancelButtonText: 'Cancel'
    }).then(result => {
      if (result.isConfirmed) {
        this.authService.logout();
      }
    });
  }

}
