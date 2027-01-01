import { TestBed } from '@angular/core/testing';
import { LinkRulesService } from './link-rules.service';
import { NameComponent, parseTagNames, resolveTags } from './name.component';

describe('name tags', () => {
  it('keeps existing tag IDs and creates objects for new names', () => {
    expect(resolveTags('existing, new, existing', [{ id: 'tag-1', name: 'existing' }])).toEqual([
      { id: 'tag-1', name: 'existing' },
      { id: '', name: 'new' },
    ]);
  });

  it('trims and deduplicates names', () => {
    expect(parseTagNames(' first, second, first, , second ')).toEqual(['first', 'second']);
  });
});

describe('NameComponent', () => {
  it('prepares a trimmed draft without changing the displayed context', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: LinkRulesService, useValue: { linkify: (text: string) => [{ text }] } },
      ],
    });
    const fixture = TestBed.createComponent(NameComponent);
    fixture.componentRef.setInput('label', 'Context');
    fixture.componentRef.setInput('name', 'Planning');
    fixture.componentRef.setInput('description', 'Monday');
    fixture.componentRef.setInput('showTags', true);
    fixture.componentRef.setInput('tags', [{ id: 'a', name: 'team' }]);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.startEdit();
    component.editName.set('  Retrospective ');
    component.editDescription.set('  Friday ');
    component.editTagsInput.set('team, feedback, team');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent?.trim()).toBe(
      'Planning',
    );
    expect(component.draft()).toEqual({
      name: 'Retrospective',
      description: 'Friday',
      tags: [
        { id: 'a', name: 'team' },
        { id: '', name: 'feedback' },
      ],
    });
    component.startEdit();
    expect(component.editName()).toBe('Planning');
    expect(component.editDescription()).toBe('Monday');
    expect(component.editTagsInput()).toBe('team');
  });
});
