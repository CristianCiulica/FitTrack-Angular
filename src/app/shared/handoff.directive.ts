import { Directive, effect, inject, input, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';

/**
 * Rows with unknown lengths (wrapped titles, meal entries, expanded activities)
 * need to be laid out with the response before the masks start fading.
 */
@Directive({
  selector: '[ftHandoff]',
  host: { '[class.data-pending]': 'ftHandoff() || settling()' },
})
export class HandoffDirective {
  readonly ftHandoff = input.required<boolean>();
  protected readonly settling = signal(false);
  private readonly window = inject(DOCUMENT).defaultView;

  constructor() {
    let wasPending = false;
    effect(onCleanup => {
      const pending = this.ftHandoff();
      const reveal = wasPending && !pending && !this.window?.matchMedia?.('(max-width:900px), (prefers-reduced-motion: reduce)').matches;
      wasPending = pending;
      this.settling.set(reveal);
      if (reveal) {
        const timer = setTimeout(() => this.settling.set(false), 150);
        onCleanup(() => clearTimeout(timer));
      }
    });
  }
}
