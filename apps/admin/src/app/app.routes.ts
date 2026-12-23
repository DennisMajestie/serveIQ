import { Route } from '@angular/router';
import { authGuard } from './core/auth.guard';
import { superAdminGuard } from './core/super-admin.guard';
import { permissionGuard } from './core/permission.guard';
import { managerOrOwnerGuard } from './core/manager-or-owner.guard';
import { AdminWaiterCallsComponent } from './admin/waiter-calls/admin-waiter-calls.component';

export const appRoutes: Route[] = [
  {
    path: '',
    title: 'ServeIQ | Restaurant POS for Nigeria that works offline',
    data: {
      description:
        'Restaurant POS for Nigeria. ServeIQ reads orders aloud in the kitchen, works without internet and shows any cash gap at closing. Free plan for 5 tables.',
    },
    loadComponent: () => import('./landing/landing.component').then(m => m.LandingComponent)
  },
  {
    path: 'login',
    title: 'Log in | ServeIQ',
    data: { description: 'Log in to your ServeIQ dashboard.' },
    loadComponent: () => import('./login/login.component').then(m => m.LoginComponent)
  },
  {
    path: 'app',
    loadComponent: () => import('./shell/admin-shell.component').then(m => m.AdminShellComponent),
    canActivate: [authGuard],
    children: [
      {
        path: 'admin/dashboard',
        loadComponent: () => import('./admin/dashboard/admin-dashboard.component').then(m => m.AdminDashboardComponent),
        canActivate: [superAdminGuard]
      },
      {
        path: 'admin/businesses',
        loadComponent: () => import('./admin/businesses/businesses.component').then(m => m.BusinessesComponent),
        canActivate: [superAdminGuard]
      },
      {
        path: 'admin/payment-providers',
        loadComponent: () => import('./admin/payment-providers/payment-providers.component').then(m => m.PaymentProvidersComponent),
        canActivate: [superAdminGuard]
      },
      {
        path: 'admin/plans',
        loadComponent: () => import('./admin/plans/plans.component').then(m => m.PlansComponent),
        canActivate: [superAdminGuard]
      },
      {
        path: 'admin/system-health',
        loadComponent: () => import('./admin/system-health/system-health.component').then(m => m.SystemHealthComponent),
        canActivate: [superAdminGuard]
      },
      {
        path: 'admin/audit-logs',
        loadComponent: () => import('./admin/audit-logs/audit-logs.component').then(m => m.AuditLogsComponent),
        canActivate: [superAdminGuard]
      },
      {
        path: 'admin/feedback',
        loadComponent: () => import('./admin/feedback/feedback.component').then(m => m.FeedbackListComponent),
        canActivate: [superAdminGuard]
      },
      {
        path: 'admin/revenue',
        loadComponent: () => import('./admin/revenue/revenue-analytics.component').then(m => m.RevenueAnalyticsComponent),
        canActivate: [superAdminGuard]
      },
      {
        path: 'autopilot',
        loadComponent: () => import('./autopilot/autopilot.component').then(m => m.AutopilotComponent),
        canActivate: [superAdminGuard]
      },
      {
        path: '',
        children: [
          {
            path: 'dashboard',
            canActivate: [permissionGuard('view_dashboard')],
            loadComponent: () => import('./dashboard/dashboard.component').then(m => m.DashboardComponent)
          },
          {
            path: 'waiter-calls',
            canActivate: [managerOrOwnerGuard],
            loadComponent: () => import('./admin/waiter-calls/admin-waiter-calls.component').then(m => m.AdminWaiterCallsComponent)
          },
          {
            path: 'analytics',
            canActivate: [permissionGuard('view_analytics')],
            loadComponent: () => import('./analytics/analytics.component').then(m => m.AnalyticsComponent)
          },
          {
            path: 'tables',
            children: [
              {
                path: '',
                canActivate: [permissionGuard('open_table')],
                loadComponent: () => import('./tables/tables-management.component').then(m => m.TablesManagementComponent)
              },
              {
                path: ':id',
                canActivate: [permissionGuard('open_table')],
                loadComponent: () => import('./tables/table-detail.component').then(m => m.TableDetailComponent)
              }
            ]
          },
          {
            path: 'menu',
            canActivate: [permissionGuard('create_menu')],
            loadComponent: () => import('./menu/menu-management.component').then(m => m.MenuManagementComponent)
          },
          {
            path: 'staff',
            canActivate: [permissionGuard('view_staff')],
            loadComponent: () => import('./staff/waiter-management.component').then(m => m.WaiterManagementComponent)
          },
          {
            path: 'riders',
            canActivate: [permissionGuard('manage_riders')],
            loadComponent: () => import('./riders/riders-management.component').then(m => m.RidersManagementComponent)
          },
          {
            path: 'rider-payouts',
            canActivate: [permissionGuard('manage_riders')],
            loadComponent: () => import('./rider-payouts/rider-payouts.component').then(m => m.RiderPayoutsComponent)
          },
          {
            path: 'reservations',
            canActivate: [permissionGuard('manage_reservations')],
            loadComponent: () => import('./reservations/reservations.component').then(m => m.ReservationsComponent)
          },
          {
            path: 'customers',
            children: [
              {
                path: '',
                canActivate: [permissionGuard('view_customers')],
                loadComponent: () => import('./customers/customers.component').then(m => m.CustomersComponent)
              },
              {
                path: ':id',
                canActivate: [permissionGuard('view_customers')],
                loadComponent: () => import('./customers/customer-profile.component').then(m => m.CustomerProfileComponent)
              }
            ]
          },
          {
            path: 'delivery',
            canActivate: [permissionGuard('accept_delivery')],
            loadComponent: () => import('./delivery-board/delivery-board.component').then(m => m.DeliveryBoardComponent)
          },
          {
            path: 'tabs',
            children: [
              {
                path: '',
                canActivate: [permissionGuard('view_tabs')],
                loadComponent: () => import('./tabs/tabs-management.component').then(m => m.TabsManagementComponent)
              },
              {
                path: 'detail/:id',
                canActivate: [permissionGuard('view_tabs')],
                loadComponent: () => import('./tabs/tab-detail.component').then(m => m.TabDetailComponent)
              }
            ]
          },
          {
            path: 'departments',
            canActivate: [permissionGuard('view_departments')],
            loadComponent: () => import('./departments/departments.component').then(m => m.DepartmentsComponent)
          },
          {
            path: 'suppliers',
            canActivate: [permissionGuard('manage_suppliers')],
            loadComponent: () => import('./suppliers/suppliers.component').then(m => m.SuppliersComponent)
          },
          {
            path: 'shifts',
            canActivate: [permissionGuard('view_shifts')],
            loadComponent: () => import('./shifts/shifts.component').then(m => m.ShiftsComponent)
          },
          {
            path: 'inventory',
            canActivate: [permissionGuard('view_inventory')],
            loadComponent: () => import('./inventory/inventory.component').then(m => m.InventoryComponent)
          },
          {
            path: 'inventory/audit',
            canActivate: [permissionGuard('view_inventory_audit')],
            loadComponent: () => import('./inventory/audit/audit.component').then(m => m.AuditComponent)
          },
          {
            path: 'inventory/reconcile',
            canActivate: [permissionGuard('reconcile_inventory')],
            loadComponent: () => import('./inventory/reconcile/reconcile.component').then(m => m.ReconcileComponent)
          },
          {
            path: 'inventory/daily-tally',
            canActivate: [permissionGuard('view_inventory_tally')],
            loadComponent: () => import('./inventory/daily-tally/daily-tally.component').then(m => m.DailyTallyComponent)
          },
          {
            path: 'bills',
            canActivate: [permissionGuard('accept_payment')],
            loadComponent: () => import('./bills/bills.component').then(m => m.BillsComponent)
          },
          {
            path: 'order-queue',
            canActivate: [permissionGuard('approve_orders')],
            loadComponent: () => import('./order-queue/order-queue.component').then(m => m.OrderQueueComponent)
          },
          {
            path: 'kds',
            canActivate: [permissionGuard('approve_orders')],
            loadComponent: () => import('./kds/kds.component').then(m => m.KdsComponent)
          },
          {
            path: 'pos',
            canActivate: [permissionGuard('view_pos')],
            loadComponent: () => import('./features/pos/pos-management.component').then(m => m.PosManagementComponent)
          },
          {
            path: 'reports',
            canActivate: [permissionGuard('view_reports')],
            loadComponent: () => import('./reports/reports.component').then(m => m.ReportsComponent)
          },
          {
            path: 'analytics/branches',
            canActivate: [permissionGuard('view_branch_analytics')],
            loadComponent: () => import('./analytics/branch-analytics.component').then(m => m.BranchAnalyticsComponent)
          },
          {
            path: 'notifications',
            canActivate: [permissionGuard('view_notifications')],
            loadComponent: () => import('./notifications/notifications.component').then(m => m.NotificationsComponent)
          },
          {
            path: 'billing',
            canActivate: [permissionGuard('view_billing')],
            loadComponent: () => import('./billing/billing.component').then(m => m.BillingComponent)
          },
          {
            path: 'settings',
            canActivate: [permissionGuard('restaurant_settings')],
            loadComponent: () => import('./settings/settings.component').then(m => m.SettingsComponent)
          },
          {
            path: 'roles',
            canActivate: [permissionGuard('assign_roles')],
            loadComponent: () => import('./roles/roles.component').then(m => m.RolesComponent)
          },
          {
            path: 'pulse',
            canActivate: [permissionGuard('view_pulse')],
            loadComponent: () => import('./pulse/pulse.component').then(m => m.PulseComponent)
          },
          {
            path: 'premium-dashboard',
            canActivate: [permissionGuard('view_premium_dashboard')],
            loadComponent: () => import('./premium-dashboard/premium-dashboard.component').then(m => m.PremiumDashboardComponent)
          },
          {
            path: 'setup',
            canActivate: [permissionGuard('view_business_setup')],
            loadComponent: () => import('./business-setup/business-setup.component').then(m => m.BusinessSetupComponent)
          },
          {
            path: '',
            redirectTo: 'dashboard',
            pathMatch: 'full'
          }
        ]
      },
          {
            path: 'feedback',
            canActivate: [permissionGuard('view_feedback')],
            loadComponent: () => import('./core/feedback/feedback.component').then(m => m.FeedbackComponent)
          },
          {
            path: 'reviews',
            canActivate: [permissionGuard('view_feedback')],
            loadComponent: () => import('./reviews/reviews.component').then(m => m.ReviewsComponent)
          },
      {
        path: 'ads',
        canActivate: [superAdminGuard],
        loadComponent: () => import('./ads/ads.component').then(m => m.AdsComponent)
      }
    ]
  },
  {
    path: 'setup',
    loadComponent: () => import('./business-setup/business-setup.component').then(m => m.BusinessSetupComponent)
  },
  {
    path: 'register',
    title: 'Start your free trial | ServeIQ',
    data: { description: 'Create a ServeIQ account for your restaurant. The Basic plan is free for up to 5 tables and 3 staff PINs.' },
    loadComponent: () => import('./register/register-business.component').then(m => m.RegisterBusinessComponent)
  },
  {
    path: 'reset-password',
    loadComponent: () => import('./reset-password/reset-password.component').then(m => m.ResetPasswordComponent)
  },
  {
    path: 'public/menu/:branchId',
    loadComponent: () => import('./public-menu/public-menu.component').then(m => m.PublicMenuComponent)
  },
  {
    path: 'tracking/:code',
    loadComponent: () => import('./tracking/tracking.component').then(m => m.TrackingComponent)
  },
  {
    path: 'payment-success',
    loadComponent: () => import('./payment-success/payment-success.component').then(m => m.PaymentSuccessComponent)
  },
  {
    path: 'privacy',
    title: 'Privacy policy | ServeIQ',
    data: {
      description:
        'How ServeIQ collects, uses and protects the information of restaurants, staff and guests.',
    },
    loadComponent: () => import('./site/privacy.page').then(m => m.PrivacyPageComponent)
  },
  {
    path: 'terms',
    title: 'Terms of service | ServeIQ',
    data: {
      description:
        'The terms for using ServeIQ, including plans, payments and responsibilities.',
    },
    loadComponent: () => import('./site/terms.page').then(m => m.TermsPageComponent)
  },
  {
    path: 'contact',
    title: 'Contact ServeIQ | WhatsApp and email',
    data: {
      description:
        'Talk to the ServeIQ team about your restaurant. Message us on WhatsApp or send an email, Monday to Saturday, 8am to 6pm.',
    },
    loadComponent: () => import('./site/contact.page').then(m => m.ContactPageComponent)
  },
  {
    path: 'pricing',
    title: 'ServeIQ pricing | Free plan, Pro at ₦35,000 a month',
    data: {
      description:
        'ServeIQ plans in naira. Basic is free for 5 tables and 3 staff PINs. Pro is ₦35,000 a month with stock and shifts. Enterprise is ₦100,000 a month.',
    },
    loadComponent: () => import('./site/pricing.page').then(m => m.PricingPageComponent)
  },
  {
    path: 'about',
    title: 'About ServeIQ | Restaurant software made in Nigeria',
    data: {
      description:
        'ServeIQ is a Nigerian company building one system for the floor, the kitchen and the books of restaurants, bars, hotels and nightclubs.',
    },
    loadComponent: () => import('./site/about.page').then(m => m.AboutPageComponent)
  },
  {
    path: 'features/split-payments',
    title: 'Bill payments | ServeIQ',
    data: {
      description:
        'How ServeIQ records cash, card, transfer and USSD payments on one itemised bill.',
      noindex: true,
    },
    loadComponent: () => import('./site/features-split-payments.page').then(m => m.SplitPaymentsPageComponent)
  },
  {
    path: 'features/qr-menu',
    title: 'QR menu for restaurants | ServeIQ',
    data: {
      description:
        'A QR menu that opens in the browser, with photos, prices and clear availability marks. Guests call a waiter, follow their food and order takeaway. No app needed.',
    },
    loadComponent: () => import('./site/features-qr-menu.page').then(m => m.QrMenuPageComponent)
  },
  {
    path: 'features/pos',
    title: 'Restaurant POS and billing | ServeIQ',
    data: {
      description:
        'Take orders by table, send each dish to its station, and record cash, card, transfer or USSD on the right bill. Runs on phones you already have.',
    },
    loadComponent: () => import('./site/features-pos.page').then(m => m.PosPageComponent)
  },
  {
    path: 'features/offline-mode',
    title: 'Restaurant POS that works offline | ServeIQ',
    data: {
      description:
        'When the internet drops, waiters keep taking orders and payments. ServeIQ saves them on the phone and sends them once the connection returns.',
    },
    loadComponent: () => import('./site/features-offline-mode.page').then(m => m.OfflineModePageComponent)
  },
  {
    path: 'compare/serveiq-vs-toast',
    title: 'ServeIQ vs Toast for restaurants in Nigeria',
    data: {
      description:
        'Compare ServeIQ and Toast on offline orders, QR menus, naira pricing, and bank transfer and USSD payments.',
    },
    loadComponent: () => import('./site/compare-serveiq-vs-toast.page').then(m => m.ServeiqVsToastPageComponent)
  },
  {
    path: 'learn/bill-splitting-guide',
    title: 'How to split a restaurant bill | ServeIQ',
    data: {
      description:
        'Seven ways to split a restaurant bill, and when each one works best.',
      noindex: true,
    },
    loadComponent: () => import('./site/learn-bill-splitting-guide.page').then(m => m.BillSplittingGuidePageComponent)
  }
];