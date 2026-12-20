import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ApiService } from '../../core/services/api.service';
import { PlateReviewComponent } from './plate-review.component';

const rice = { name: 'Rice', grams: 100, kcal: 130, protein: 3, carbs: 28, fat: 1 };

function create(fail = false) {
  const post = vi.fn(() => fail ? throwError(() => ({status: 429})) :
    of({ items: [rice], uncertainty: 'Check the portion.' }));
  TestBed.configureTestingModule({providers: [{provide: ApiService, useValue: {post}}]});
  const editor = TestBed.createComponent(PlateReviewComponent).componentInstance;
  const save = vi.fn();
  editor.confirmed.subscribe(save);
  editor.image.set('data:image/jpeg;base64,/9j/AAAA');
  return {editor, post, save};
}

it('only sends the image on request and only logs the corrected portions on confirmation', () => {
  const {editor, post, save} = create();
  expect(post).not.toHaveBeenCalled();
  editor.analyze();
  expect(post).toHaveBeenCalledOnce();
  const row = editor.items()[0];
  editor.update(row, 'grams', 200);
  expect(editor.totals()).toEqual({kcal: 260, protein: 6, carbs: 56, fat: 2});
  expect(save).not.toHaveBeenCalled();
  editor.confirm();
  expect(save.mock.calls[0][0]).toEqual([{
    id: row.id, amount: 200, food: {name: 'Rice', basis: 'g', origin: 'manual',
      brand: 'Photo estimate', values: {kcal: 130, protein: 3, carbs: 28, fat: 1}},
  }]);
});

it('blocks invalid and removed items', () => {
  const {editor, save} = create();
  editor.analyze();
  editor.update(editor.items()[0], 'grams', 0);
  editor.confirm();
  editor.remove(editor.items()[0]);
  editor.confirm();
  expect(save).not.toHaveBeenCalled();
});

it('handles the daily cap without automatically resending a photo', () => {
  const {editor, post, save} = create(true);
  editor.analyze();
  expect(editor.status()).toContain('Daily photo limit');
  expect(post).toHaveBeenCalledOnce();
  expect(editor.loading()).toBe(false);
  expect(save).not.toHaveBeenCalled();
});
