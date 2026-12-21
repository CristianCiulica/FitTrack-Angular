import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../core/services/auth.service';
import { WaterTracker } from './water-tracker';

describe('Water tracker', () => {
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
