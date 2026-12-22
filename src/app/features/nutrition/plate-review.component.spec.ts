import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ApiService } from '../../core/services/api.service';
import { PlateReviewComponent } from './plate-review.component';

const rice = { name: 'Rice', grams: 100, kcal: 130, protein: 3, carbs: 28, fat: 1 };

function create(fail = false) {
  const post = vi.fn(() =>
    fail
      ? throwError(() => ({ status: 429 }))
      : of({ items: [rice], uncertainty: 'Check the portion.' }),
  );
  TestBed.configureTestingModule({
    providers: [{ provide: ApiService, useValue: { post, getOnce: () => of({ remaining: 2 }) } }],
  });
  const editor = TestBed.createComponent(PlateReviewComponent).componentInstance;
  const save = vi.fn();
  editor.confirmed.subscribe(save);
  editor.image.set('data:image/jpeg;base64,/9j/AAAA');
  return { editor, post, save };
}

it('only sends the image on request and only logs the corrected portions on confirmation', () => {
  const { editor, post, save } = create();
  expect(post).not.toHaveBeenCalled();
  editor.analyze();
  expect(post).toHaveBeenCalledOnce();
  const row = editor.items()[0];
  editor.update(row, 'grams', 200);
  expect(editor.totals()).toEqual({ kcal: 260, protein: 6, carbs: 56, fat: 2 });
  expect(save).not.toHaveBeenCalled();
  editor.confirm();
  expect(save.mock.calls[0][0]).toEqual([
    {
      id: row.id,
      amount: 200,
      food: {
        name: 'Rice',
        basis: 'g',
        origin: 'manual',
        brand: 'Photo estimate',
        values: { kcal: 130, protein: 3, carbs: 28, fat: 1 },
      },
    },
  ]);
});

it('blocks invalid and removed items', () => {
  const { editor, save } = create();
  editor.analyze();
  editor.update(editor.items()[0], 'grams', 0);
  editor.confirm();
  editor.remove(editor.items()[0]);
  editor.confirm();
  expect(save).not.toHaveBeenCalled();
});

it('handles the daily cap without automatically resending a photo', () => {
  const { editor, post, save } = create(true);
  editor.analyze();
  expect(editor.status()).toContain('Daily photo limit');
  expect(post).toHaveBeenCalledOnce();
  expect(editor.loading()).toBe(false);
  expect(save).not.toHaveBeenCalled();
});

it('splits one scale reading across foods, recalculates offline and logs the adjusted grams', () => {
  const { editor, post, save } = create();
  editor.weight.set('450');
  editor.analyze();
  expect(post.mock.calls[0]).toEqual(['/nutrition/plate', expect.objectContaining({ grams: 450 })]);
  editor.items.set([
    { ...rice, id: 'a', grams: 170 },
    { ...rice, id: 'b', name: 'Chicken', grams: 280, kcal: 145, protein: 15 },
  ]);
  editor.weight.set('225');
  expect(editor.rows().map((r) => r.grams)).toEqual([85, 140]);
  expect(editor.totals()).toEqual({ kcal: 313.5, protein: 23.55, carbs: 63, fat: 2.25 });
  editor.weight.set('225,5');
  expect(editor.totalWeight()).toBeCloseTo(225.5);
  editor.weight.set('225');
  editor.confirm();
  expect(save.mock.calls[0][0].map((r: { amount: number }) => r.amount)).toEqual([85, 140]);
  editor.remove(editor.rows()[0]);
  expect(editor.rows()[0].grams).toBe(225);
  expect(post).toHaveBeenCalledOnce();
});

it('does not send invalid scale readings', () => {
  const { editor, post } = create();
  for (const value of ['0', '-5', '100kg', '1.25', '5001']) {
    editor.weight.set(value);
    editor.analyze();
  }
  expect(post).not.toHaveBeenCalled();
});

it('shows real quota on open and blocks an exhausted account', () => {
  const { editor, post } = create();
  editor.ngOnInit();
  expect(editor.remaining()).toBe(2);
  editor.remaining.set(0);
  editor.analyze();
  expect(post).not.toHaveBeenCalled();
});

it('charges a single explicit correction and rejects long notes before sending', () => {
  const { editor, post, save } = create();
  editor.weight.set('320');
  editor.analyze();
  editor.correctionAvailable.set(true);
  for (const text of ['', 'one two three four five six', 'a'.repeat(41), 'http://example.org']) {
    editor.correction.set(text);
    editor.analyze(true);
  }
  expect(post).toHaveBeenCalledOnce();
  editor.correction.set('Piept de pui cu orez');
  editor.analyze(true);
  editor.analyze(true);
  expect(post).toHaveBeenCalledTimes(2);
  expect(post.mock.calls[1]).toEqual([
    '/nutrition/plate',
    { image: editor.image(), grams: 320, correction: 'Piept de pui cu orez' },
  ]);
  expect(save).not.toHaveBeenCalled();
});

it('preserves the first estimate when a correction fails', () => {
  const { editor, post } = create();
  editor.analyze();
  const original = editor.items();
  editor.correctionAvailable.set(true);
  editor.correction.set('tofu');
  post.mockReturnValueOnce(throwError(() => ({ status: 502 })));
  editor.analyze(true);
  expect(editor.items()).toEqual(original);
  expect(editor.loading()).toBe(false);
  expect(editor.valid()).toBe(true);
});
