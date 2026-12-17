import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdsApiService, AdminApiService, UploadApiService } from '@serveiq/shared/data-access';
import { AdsComponent } from './ads.component';

describe('AdsComponent landing branch panel', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<AdsComponent>>;
  let adminApi: { listBusinesses: ReturnType<typeof vi.fn> };
  let writeText: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    adminApi = {
      listBusinesses: vi.fn().mockReturnValue(
        of({
          data: [
            {
              id: 'biz-1',
              name: 'Test Restaurant',
              branches: [{ id: 'branch-1', name: 'Main' }],
            },
          ],
          meta: {},
        }),
      ),
    };
    writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    TestBed.configureTestingModule({
      imports: [AdsComponent],
      providers: [
        { provide: AdsApiService, useValue: { getAll: vi.fn().mockReturnValue(of([])) } },
        { provide: UploadApiService, useValue: {} },
        { provide: AdminApiService, useValue: adminApi },
      ],
    });
    fixture = TestBed.createComponent(AdsComponent);
    fixture.detectChanges();
  });

  it('loads branches and selects the first one', () => {
    expect(adminApi.listBusinesses).toHaveBeenCalledWith(1, 100);
    expect(fixture.componentInstance.siteBranches()).toEqual([
      { id: 'branch-1', label: 'Test Restaurant — Main' },
    ]);
    expect(fixture.componentInstance.siteBranchId()).toBe('branch-1');

    const options = Array.from<Element>(fixture.nativeElement.querySelectorAll('.site-branch-panel option'));
    expect(options.map((o) => o.textContent?.trim())).toEqual(['Test Restaurant — Main']);
  });

  it('copies the selected branch id', () => {
    const copy = fixture.nativeElement.querySelector('.site-branch-panel button');
    copy.click();

    expect(writeText).toHaveBeenCalledWith('branch-1');
  });
});
