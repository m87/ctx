import { TestBed } from '@angular/core/testing';
import { SearchDropdownSelectComponent } from './search-dropdown-select.component';

describe('SearchDropdownSelectComponent', () => {
  it('uses the compact trigger by default', () => {
    const fixture = createFixture();
    const trigger = fixture.nativeElement.querySelector(
      'button[aria-haspopup="listbox"]',
    ) as HTMLButtonElement;

    expect(trigger.classList.contains('h-8')).toBe(true);
    expect(trigger.textContent).not.toContain('Workspace');
  });

  it('closes on Escape and gives focus back to its trigger', () => {
    const fixture = createFixture();
    const host = fixture.nativeElement as HTMLElement;
    const trigger = host.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]');
    trigger?.click();
    fixture.detectChanges();
    const search = host.querySelector<HTMLInputElement>('input[type="search"]');
    expect(document.activeElement).toBe(search);
    search?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('wraps through workspaces with the keyboard and restores focus after selection', () => {
    const fixture = createFixture('verbose');
    const host = fixture.nativeElement as HTMLElement;
    const values: string[] = [];
    fixture.componentRef.setInput('options', [
      { value: 'workspace-1', label: 'Personal' },
      { value: 'workspace-2', label: 'Team' },
    ]);
    fixture.componentInstance.selectionChange.subscribe((value) => values.push(value));
    const trigger = host.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')!;
    trigger.click();
    fixture.detectChanges();
    const search = host.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    fixture.detectChanges();
    expect(search.getAttribute('aria-activedescendant')).toBe('workspace-select-option-1');
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    expect(values).toEqual(['workspace-2']);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('renders the verbose variant with secondary information', () => {
    const fixture = createFixture('verbose');
    const trigger = fixture.nativeElement.querySelector(
      'button[aria-haspopup="listbox"]',
    ) as HTMLButtonElement;

    expect(trigger.classList.contains('min-h-12')).toBe(true);
    expect(trigger.textContent).toContain('Personal');
    expect(trigger.textContent).toContain('Private time tracking');
  });
});

function createFixture(variant: 'default' | 'verbose' = 'default') {
  TestBed.configureTestingModule({ imports: [SearchDropdownSelectComponent] });
  const fixture = TestBed.createComponent(SearchDropdownSelectComponent);
  fixture.componentRef.setInput('inputId', 'workspace-select');
  fixture.componentRef.setInput('variant', variant);
  fixture.componentRef.setInput('options', [
    {
      value: 'workspace-1',
      label: 'Personal',
      description: 'Private time tracking',
      color: 'var(--primary)',
    },
  ]);
  fixture.componentRef.setInput('value', 'workspace-1');
  fixture.detectChanges();
  return fixture;
}
