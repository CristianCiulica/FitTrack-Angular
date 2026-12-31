import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { vi } from 'vitest';
import { AuthService } from '../../core/services/auth.service';
import { WelcomeTour } from './welcome-tour';

describe('First visit tour', () => {
  const storageKey = 'fittrack.tour.v1.demo';
  const original = history.state;

  afterEach(() => {
    localStorage.removeItem(storageKey);
    history.replaceState(original, '');
    TestBed.resetTestingModule();
  });

  function open(welcome: boolean) {
    history.replaceState({ fitTrackWelcome: welcome }, '');
    const fixture = TestBed.createComponent(WelcomeTour);
    const dialog = fixture.nativeElement.querySelector('dialog');
    dialog.showModal = vi.fn();
    dialog.close = vi.fn();
    fixture.detectChanges();
    TestBed.tick();
    return { component: fixture.componentInstance, dialog };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [WelcomeTour],
      providers: [
        { provide: AuthService, useValue: { currentUserId: 'demo' } },
        { provide: Router, useValue: { navigate: vi.fn() } },
      ],
    });
  });

  it('does not interrupt a normal dashboard visit', () => {
    expect(open(false).dialog.showModal).not.toHaveBeenCalled();
  });

  it('allows skipping without changing the route or navigating to a plan', () => {
    const { component } = open(true);
    component.finish();
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    expect(open(true).dialog.showModal).not.toHaveBeenCalled();
  });

  it('visits each topic and dismisses permanently on the last one', () => {
    const { component, dialog } = open(true);
    expect(dialog.showModal).toHaveBeenCalledOnce();
    component.move(-1);
    expect(component.index()).toBe(0);
    for (let i = 0; i < component.stops.length; i++) {
      TestBed.tick();
      expect(component.index()).toBe(i);
      const actions = dialog.querySelectorAll('footer button');
      expect(actions).toHaveLength(2);
      expect(actions[0].disabled).toBe(i === 0);
      expect(dialog.textContent).not.toContain('Open Push Pull Legs');
      component.next();
    }
    expect(dialog.close).toHaveBeenCalledOnce();
    expect(history.state.fitTrackWelcome).toBe(false);
    expect(open(true).dialog.showModal).not.toHaveBeenCalled();
  });
});
