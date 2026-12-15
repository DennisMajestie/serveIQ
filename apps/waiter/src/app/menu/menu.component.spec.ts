import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import {
  BranchesApiService, DepartmentsApiService, ENVIRONMENT_CONFIG, MenuApiService, OfflineCacheService,
  TablesApiService, TabsApiService,
} from '@serveiq/shared/data-access';
import { escapeHtml, parseRequest, requestChoices } from '@serveiq/shared/models';
import { OfflineDataService } from '../services/offline-data.service';
import { CurrencyContextService } from '../services/currency-context.service';
import { LegacyMenuComponent } from '../legacy/menu/menu.component';
import { MenuComponent } from './menu.component';

const ITEMS = [
  { id: 'rice', name: 'Jollof', category: 'Main dish', priceKobo: 350000 },
  { id: 'coke', name: 'Coke', category: 'Drinks', priceKobo: 50000, prepType: 'instant' },
];

describe.each([['current', MenuComponent], ['legacy', LegacyMenuComponent]] as const)(
  'special requests on the %s menu',
  (_name, type: any) => {
    const navigate = vi.fn();
    let fixture: any;
    let menu: any;
    const el = () => fixture.nativeElement as HTMLElement;
    const button = (text: string) =>
      [...el().querySelectorAll('app-special-request button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;
    const click = (target: HTMLElement) => { target.click(); fixture.detectChanges(); };
    const sent = () => {
      menu.sendOrder();
      return navigate.mock.lastCall![1].state.selectedItems.map((i: any) => [i.name, i.qty, i.notes ?? '']);
    };

    beforeEach(() => {
      navigate.mockClear();
      TestBed.configureTestingModule({
        imports: [type],
        providers: [
          { provide: Router, useValue: { navigate } },
          { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({ tableId: 't-1' })) } },
          { provide: MenuApiService, useValue: { getAllItems: () => of(ITEMS) } },
          { provide: OfflineDataService, useValue: { getMenu: () => of(ITEMS) } },
          { provide: OfflineCacheService, useValue: { getCached: () => of([]) } },
          { provide: TabsApiService, useValue: {} },
          { provide: TablesApiService, useValue: {} },
          { provide: BranchesApiService, useValue: { getFeatureFlags: () => of({}) } },
          { provide: DepartmentsApiService, useValue: { getAll: () => of([]) } },
          { provide: CurrencyContextService, useValue: { getSymbol: () => '₦', formatAmount: String, vipSurchargePercent: () => 0 } },
          { provide: ENVIRONMENT_CONFIG, useValue: { apiUrl: 'http://test' } },
        ],
      });
      fixture = TestBed.createComponent(type);
      menu = fixture.componentInstance;
      fixture.detectChanges();
      for (let i = 0; i < 3; i++) menu.addToSelection(menu.menuItems[0]);
      menu.confirmSelection();
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
    });

    it('sends a tapped and typed request without needing Done', () => {
      click(button('+ Add a request'));
      click(button('No onions'));
      const input = el().querySelector('app-special-request input') as HTMLInputElement;
      input.value = 'well done';
      input.dispatchEvent(new Event('input'));
      expect(sent()).toEqual([['Jollof', 3, 'No onions, well done']]);
    });

    it('keeps only one of two opposite choices', () => {
      click(button('+ Add a request'));
      click(button('No pepper'));
      click(button('Extra pepper'));
      expect(sent()).toEqual([['Jollof', 3, 'Extra pepper']]);
    });

    it('can cover some plates and leave the rest plain', () => {
      click(button('+ Add a request'));
      click(button('No onions'));
      click(button('−'));
      click(button('−'));
      click(button('Done'));
      expect(sent()).toEqual([['Jollof', 1, 'No onions'], ['Jollof', 2, '']]);
    });

    it('counts every plate on the menu and takes a plain one off first', () => {
      menu.setNotes(menu.selectedItems[0], 'No onions');
      menu.addToSelection(menu.menuItems[0]);
      expect(menu.getItemQty('rice')).toBe(4);
      menu.removeFromSelection('rice');
      expect(sent()).toEqual([['Jollof', 3, 'No onions']]);
    });
  },
);

describe('request wording', () => {
  it('offers drink choices for drinks', () => {
    const labels = (category: string) => requestChoices(category).map((c) => c.label);
    expect(labels('Soft Drinks')).toContain('No ice');
    expect(labels('Main dish')).toContain('No onions');
    expect(labels('Steak')).not.toContain('No ice');
  });

  it('reads a saved request back into choices and text', () => {
    expect(parseRequest('No onions, cut small, please', requestChoices('Main dish')))
      .toEqual({ picked: ['No onions'], text: 'cut small, please' });
  });

  it('shows typed markup as plain text', () => {
    expect(escapeHtml('<b>hi</b>')).not.toContain('<');
  });
});
