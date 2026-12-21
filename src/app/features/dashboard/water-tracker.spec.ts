import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../core/services/auth.service';
import { WaterTracker } from './water-tracker';

describe('Water tracker', () => {
  it('keeps preferences across days without changing other totals', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { currentUserId: 'water-settings-test', currentUser: signal(null) } }],
    });
    const fixture = TestBed.createComponent(WaterTracker);
    const water = fixture.componentInstance;
    try {
      fixture.componentRef.setInput('day', '2026-03-10');
      expect(water.save(750, 375, 1500)).toBe(true);
      expect(water.level()).toBe(50);
      expect(water.save(500, 100, 0)).toBe(false);
      expect(water.ml()).toBe(750);
      fixture.componentRef.setInput('day', '2026-03-11');
      expect(water.ml()).toBe(0);
      expect(water.portion()).toBe(375);
      expect(water.goal()).toBe(1500);
    } finally {
      localStorage.removeItem('fittrack.water.water-settings-test.2026-03-10');
      localStorage.removeItem('fittrack.water.settings.water-settings-test');
    }
  });

  it('separates local entries by day and account and clamps subtraction at zero', () => {
    const currentUser = signal({ uid: 'water-test' });
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: {
            currentUser,
            get currentUserId() {
              return currentUser().uid;
            },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(WaterTracker);
    const water = fixture.componentInstance;
    const key = 'fittrack.water.water-test.2026-02-01';
    try {
      fixture.componentRef.setInput('day', '2026-02-01');
      water.change(250, new Event('click'));
      expect(water.ml()).toBe(250);
      fixture.componentRef.setInput('day', '2026-02-02');
      expect(water.ml()).toBe(0);
      fixture.componentRef.setInput('day', '2026-02-01');
      currentUser.set({ uid: 'water-other' });
      expect(water.ml()).toBe(0);
      currentUser.set({ uid: 'water-test' });
      expect(water.ml()).toBe(250);
      water.change(-250, new Event('click'));
      water.change(-250, new Event('click'));
      expect(water.ml()).toBe(0);
    } finally {
      localStorage.removeItem(key);
    }
  });
});
